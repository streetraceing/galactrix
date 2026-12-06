use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection};

use crate::i18n::{CommandError, CommandResult};
use crate::models::{
    AiModuleSettings, AppSettings, BudgetSettings, BudgetStatus, PromptSnippet, UsagePoint,
};

use super::now_unix;

const DAY_SECONDS: i64 = 86_400;

pub(crate) fn get_settings(connection: &Connection) -> CommandResult<AppSettings> {
    connection
        .query_row(
            "SELECT profile_name, profile_avatar, animations, haptics,
                    compact_mode, send_on_enter, save_drafts,
                    interface_scale, sidebar_width, chat_sidebar_width,
                    sidebar_collapsed, theme_mode, theme_variant, language,
                    chat_view_mode, show_message_avatars,
                    show_message_timestamps, response_language, ai_modules_json,
                    focus_composer_after_send, setup_complete, budgets_json,
                    snippets_json
             FROM app_settings WHERE id = 1",
            [],
            |row| {
                Ok(AppSettings {
                    profile_name: row.get(0)?,
                    profile_avatar: row.get(1)?,
                    animations: row.get::<_, i64>(2)? != 0,
                    haptics: row.get::<_, i64>(3)? != 0,
                    compact_mode: row.get::<_, i64>(4)? != 0,
                    send_on_enter: row.get::<_, i64>(5)? != 0,
                    save_drafts: row.get::<_, i64>(6)? != 0,
                    interface_scale: row.get(7)?,
                    sidebar_width: row.get(8)?,
                    chat_sidebar_width: row.get(9)?,
                    sidebar_collapsed: row.get::<_, i64>(10)? != 0,
                    theme_mode: row.get(11)?,
                    theme_variant: row.get(12)?,
                    language: row.get(13)?,
                    chat_view_mode: row.get(14)?,
                    show_message_avatars: row.get::<_, i64>(15)? != 0,
                    show_message_timestamps: row.get::<_, i64>(16)? != 0,
                    response_language: row.get(17)?,
                    ai_modules: serde_json::from_str::<AiModuleSettings>(
                        &row.get::<_, String>(18)?,
                    )
                    .unwrap_or_default(),
                    focus_composer_after_send: row.get::<_, i64>(19)? != 0,
                    setup_complete: row.get::<_, i64>(20)? != 0,
                    budgets: serde_json::from_str::<Vec<BudgetSettings>>(
                        &row.get::<_, String>(21)?,
                    )
                    .unwrap_or_default(),
                    snippets: serde_json::from_str::<Vec<PromptSnippet>>(
                        &row.get::<_, String>(22)?,
                    )
                    .unwrap_or_default(),
                })
            },
        )
        .map_err(CommandError::internal)
}

pub(crate) fn record_usage(
    connection: &Connection,
    id: &str,
    provider_id: &str,
    model: &str,
    input_tokens: i64,
    output_tokens: i64,
) -> CommandResult<()> {
    connection.execute(
        "INSERT INTO usage_events (
                id, provider_id, model, input_tokens, output_tokens, request_count, created_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
        params![
            id,
            provider_id,
            model,
            input_tokens.max(0),
            output_tokens.max(0),
            now_unix()
        ],
    )?;
    Ok(())
}

pub(crate) fn usage_history(connection: &Connection) -> CommandResult<Vec<UsagePoint>> {
    const MIN_HISTORY_DAYS: i64 = 42;

    let today = now_unix().div_euclid(DAY_SECONDS);
    let earliest_timestamp =
        connection.query_row("SELECT MIN(created_at) FROM usage_events", [], |row| {
            row.get::<_, Option<i64>>(0)
        })?;
    let first_day = earliest_timestamp
        .map(|timestamp| timestamp.div_euclid(DAY_SECONDS))
        .unwrap_or(today - (MIN_HISTORY_DAYS - 1))
        .min(today - (MIN_HISTORY_DAYS - 1))
        .min(today);

    let mut statement = connection.prepare(
        "SELECT created_at / ?1 AS usage_day, provider_id,
                COALESCE(SUM(input_tokens), 0),
                COALESCE(SUM(output_tokens), 0),
                COALESCE(SUM(request_count), 0)
         FROM usage_events
         WHERE created_at >= ?2
         GROUP BY usage_day, provider_id
         ORDER BY usage_day, provider_id",
    )?;
    let mut totals: HashMap<i64, Vec<crate::models::ProviderUsage>> = HashMap::new();
    let rows = statement.query_map(params![DAY_SECONDS, first_day * DAY_SECONDS], |row| {
        Ok((row.get::<_, i64>(0)?, crate::models::ProviderUsage {
            provider_id: row.get(1)?,
            input_tokens: row.get(2)?,
            output_tokens: row.get(3)?,
            requests: row.get(4)?,
        }))
    })?;
    for row in rows {
        let (day, point) = row?;
        totals.entry(day).or_default().push(point);
    }
    let mut points = Vec::with_capacity((today - first_day + 1) as usize);
    for day in first_day..=today {
        let by_provider = totals.remove(&day).unwrap_or_default();
        let (input_tokens, output_tokens, requests) = by_provider.iter().fold(
            (0, 0, 0), |(i, o, r), p| (i + p.input_tokens, o + p.output_tokens, r + p.requests));
        points.push(UsagePoint {
            day,
            input_tokens,
            output_tokens,
            tokens: input_tokens + output_tokens,
            requests,
            by_provider,
        });
    }
    Ok(points)
}

pub(crate) fn update_settings(
    connection: &Connection,
    settings: &AppSettings,
) -> CommandResult<()> {
    connection.execute(
        "UPDATE app_settings
         SET profile_name = ?1, profile_avatar = ?2,
             animations = ?3, haptics = ?4, compact_mode = ?5,
             send_on_enter = ?6, save_drafts = ?7, interface_scale = ?8,
             sidebar_width = ?9, chat_sidebar_width = ?10,
             sidebar_collapsed = ?11, theme_mode = ?12, theme_variant = ?13,
             language = ?14, chat_view_mode = ?15,
             show_message_avatars = ?16, show_message_timestamps = ?17,
             response_language = ?18, ai_modules_json = ?19,
             focus_composer_after_send = ?20, setup_complete = ?21,
             budgets_json = ?22, snippets_json = ?23
         WHERE id = 1",
        params![
            settings.profile_name,
            settings.profile_avatar,
            settings.animations as i64,
            settings.haptics as i64,
            settings.compact_mode as i64,
            settings.send_on_enter as i64,
            settings.save_drafts as i64,
            settings.interface_scale,
            settings.sidebar_width,
            settings.chat_sidebar_width,
            settings.sidebar_collapsed as i64,
            settings.theme_mode,
            settings.theme_variant,
            settings.language,
            settings.chat_view_mode,
            settings.show_message_avatars as i64,
            settings.show_message_timestamps as i64,
            settings.response_language,
            serde_json::to_string(&settings.ai_modules)?,
            settings.focus_composer_after_send as i64,
            settings.setup_complete as i64,
            serde_json::to_string(&settings.budgets)?,
            serde_json::to_string(&settings.snippets)?
        ],
    )?;
    Ok(())
}

pub(crate) fn provider_ids(connection: &Connection) -> CommandResult<HashSet<String>> {
    let mut statement = connection.prepare("SELECT id FROM providers")?;
    let ids = statement
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<HashSet<_>, _>>()?;
    Ok(ids)
}

/// Half-open UTC period, aligned with the day buckets in [`usage_history`].
fn period_bounds(period: &str, now: i64) -> (i64, i64) {
    let days = now.div_euclid(DAY_SECONDS);
    if period == "month" {
        // civil_from_days (Hinnant): convert UTC day number to y/m/d.
        let z = days + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let y = yoe + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let month = if mp < 10 { mp + 3 } else { mp - 9 };
        let year = if month <= 2 { y + 1 } else { y };
        let (next_year, next_month) = if month == 12 {
            (year + 1, 1)
        } else {
            (year, month + 1)
        };
        return (
            days_from_civil(year, month, 1) * DAY_SECONDS,
            days_from_civil(next_year, next_month, 1) * DAY_SECONDS,
        );
    }
    (days * DAY_SECONDS, (days + 1) * DAY_SECONDS)
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = if month > 2 { month - 3 } else { month + 9 };
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub(crate) fn budget_status(connection: &Connection) -> CommandResult<Vec<BudgetStatus>> {
    budget_status_at(connection, now_unix())
}

pub(super) fn budget_status_at(connection: &Connection, now: i64) -> CommandResult<Vec<BudgetStatus>> {
    let settings = get_settings(connection)?;
    if settings.budgets.is_empty() {
        return Ok(Vec::new());
    }
    let mut global_usage = connection.prepare_cached(
        "SELECT COALESCE(SUM(input_tokens + output_tokens), 0),
                COALESCE(SUM(request_count), 0)
         FROM usage_events WHERE created_at >= ?1 AND created_at < ?2",
    )?;
    let mut provider_usage = connection.prepare_cached(
        "SELECT COALESCE(SUM(input_tokens + output_tokens), 0),
                COALESCE(SUM(request_count), 0)
         FROM usage_events
         WHERE provider_id = ?1 AND created_at >= ?2 AND created_at < ?3",
    )?;
    let mut totals = HashMap::new();
    let mut statuses = Vec::with_capacity(settings.budgets.len());
    for rule in &settings.budgets {
        let (start, end) = period_bounds(&rule.period, now);
        let key = (rule.provider_id.as_deref(), start, end);
        let (used_tokens, used_requests): (i64, i64) = if let Some(total) = totals.get(&key) {
            *total
        } else {
            let total = match rule.provider_id.as_deref() {
                Some(provider_id) => provider_usage.query_row(
                    params![provider_id, start, end],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )?,
                None => global_usage.query_row(params![start, end], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })?,
            };
            totals.insert(key, total);
            total
        };
        let exceeded = (rule.token_limit > 0 && used_tokens >= rule.token_limit)
            || (rule.request_limit > 0 && used_requests >= rule.request_limit);
        statuses.push(BudgetStatus {
            rule_id: rule.id.clone(),
            provider_id: rule.provider_id.clone(),
            period: rule.period.clone(),
            token_limit: rule.token_limit,
            request_limit: rule.request_limit,
            used_tokens,
            used_requests,
            exceeded,
        });
    }
    Ok(statuses)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budget_periods_follow_utc_calendar_boundaries() {
        for (day, start, end) in [
            (1_706_745_600, 1_706_745_600, 1_709_251_200), // 2024-02-01
            (1_709_164_800, 1_706_745_600, 1_709_251_200), // 2024-02-29
            (1_796_083_200, 1_796_083_200, 1_798_761_600), // 2026-12-01
            (1_796_256_000, 1_796_083_200, 1_798_761_600), // 2026-12-03
            (1_798_761_600, 1_798_761_600, 1_801_440_000), // 2027-01-01
            (1_740_700_800, 1_738_368_000, 1_740_787_200), // 2025-02-28
        ] {
            assert_eq!(period_bounds("month", day), (start, end));
            assert_eq!(period_bounds("month", day + DAY_SECONDS - 1), (start, end));
            assert_eq!(period_bounds("day", day), (day, day + DAY_SECONDS));
        }
    }
}
