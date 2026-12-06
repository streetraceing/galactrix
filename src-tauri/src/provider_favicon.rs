use serde::Serialize;
use std::time::Duration;

const MAX_ICON_BYTES: usize = 64 * 1024;

#[derive(Serialize)]
pub(crate) struct ProviderFavicon {
    mime: &'static str,
    bytes: Vec<u8>,
}

fn valid_domain(domain: &str) -> bool {
    let labels: Vec<_> = domain.split('.').collect();
    domain.len() <= 253 && labels.len() >= 2 && labels.iter().all(|label| {
        !label.is_empty() && label.len() <= 63 && !label.starts_with('-') && !label.ends_with('-') &&
            label.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    }) && labels.last().is_some_and(|label| label.len() >= 2 && label.bytes().all(|b| b.is_ascii_lowercase()) &&
        !matches!(*label, "local" | "localhost" | "internal" | "lan" | "test" | "invalid" | "example" | "onion"))
}

fn raster_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { Some("image/png") }
    else if bytes.starts_with(b"\x00\x00\x01\x00") { Some("image/x-icon") }
    else if bytes.starts_with(b"\xff\xd8\xff") { Some("image/jpeg") }
    else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") { Some("image/gif") }
    else if bytes.starts_with(b"RIFF") && bytes.get(8..12).is_some_and(|tag| tag == b"WEBP") { Some("image/webp") }
    else { None }
}

// No provider credentials, arbitrary paths, HTTP fallback, or external favicon service.
#[tauri::command]
pub(crate) async fn fetch_provider_favicon(domain: String) -> Option<ProviderFavicon> {
    if !valid_domain(&domain) { return None; }
    let allowed_domain = domain.clone();
    let allowed_suffix = format!(".{domain}");
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(3))
        .timeout(Duration::from_secs(6))
        .redirect(reqwest::redirect::Policy::custom(move |attempt| {
            let url = attempt.url();
            let same_site = url.host_str().is_some_and(|host| host == allowed_domain.as_str() || host.ends_with(allowed_suffix.as_str()));
            if attempt.previous().len() >= 3 || url.scheme() != "https" || !same_site || url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
                attempt.stop()
            } else { attempt.follow() }
        }))
        .build().ok()?;
    let mut response = client.get(format!("https://{domain}/favicon.ico"))
        .send().await.ok()?;
    if !response.status().is_success() || response.content_length().is_some_and(|len| len > MAX_ICON_BYTES as u64) { return None; }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > MAX_ICON_BYTES { return None; }
        bytes.extend_from_slice(&chunk);
    }
    let mime = raster_mime(&bytes)?;
    Some(ProviderFavicon { mime, bytes })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn favicon_requests_accept_only_public_looking_dns_names() {
        assert!(valid_domain("requesty.ai"));
        assert!(!valid_domain("127.0.0.1"));
        assert!(!valid_domain("foo.local"));
        assert!(!valid_domain("example.com/path"));
        assert!(!valid_domain("user@example.com"));
        assert!(!valid_domain("example.com:443"));
    }

    #[test]
    fn only_raster_image_signatures_are_accepted() {
        assert_eq!(raster_mime(b"\x89PNG\r\n\x1a\n"), Some("image/png"));
        assert_eq!(raster_mime(b"\0\0\x01\0"), Some("image/x-icon"));
        assert_eq!(raster_mime(b"<svg></svg>"), None);
        assert_eq!(raster_mime(b"<html>not an icon</html>"), None);
    }
}
