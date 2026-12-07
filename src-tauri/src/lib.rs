mod ai_context;
#[cfg(target_os = "android")]
mod android_startup;
mod app_settings;
mod backup;
mod db;
mod dynamic_context;
mod generation_context;
mod generation_modules;
mod i18n;
mod models;
mod prompt_builder;
mod prompt_preview;
mod provider_client;
mod provider_favicon;
mod provider_support;
mod response_rules;
mod runtime;
mod secure_storage;
mod semantic_memory;
#[cfg(windows)]
mod windows_window;

use std::collections::HashMap;

use i18n::{keys, CommandError, CommandResult};
use models::{
    AppBackupArchive, AppBackupPreview, AppSettings, AppSnapshot, BudgetStatus, ChatConfigInput,
    ChatGenerationSettings, ChatState, CompletionResult, CreatedChat, DatabaseHealthReport,
    EmbeddingProbeResult, EntityRestoreResult, EntityRevision, GalaxyItem, GalaxyItemInput,
    GenerationJob, GenerationMode, GenerationReport, HealthRepairReport, PromptPreviewInput,
    PromptPreviewResult, Provider, ProviderImportInput, ProviderInput, ProviderModelResult,
    ReportedTokenUsage, StreamDelta, UsagePoint, VariantFeedback,
};
use models::{Message, RetrySettings};
use serde_json::Value;
use tauri::{Manager, State};
use tokio::sync::oneshot;
use uuid::Uuid;

use provider_client::complete_streaming;
use runtime::{await_cancellable, AppState};

/// Builds the ordered completion chain: the chat's primary provider first,
/// then configured fallbacks (deduplicated, existing, non-Character.AI).
/// Sparse chat generation overrides apply to every provider in the chain.
fn resolve_completion_chain(
    database: &rusqlite::Connection,
    chat_provider: &Provider,
    generation_settings: &ChatGenerationSettings,
) -> CommandResult<Vec<Provider>> {
    let mut chain = vec![chat_provider.clone()];
    for id in &generation_settings.fallback_provider_ids {
        let id = id.trim();
        if id.is_empty() || id == chat_provider.id || chain.iter().any(|p| p.id == id) {
            continue;
        }
        if let Some(provider) = db::provider_optional(database, id)? {
            if provider.kind != "character-ai" {
                chain.push(provider);
            }
        }
    }
    for provider in &mut chain {
        generation_settings.apply_to(provider);
    }
    Ok(chain)
}

fn ensure_not_cancelled(cancellation: &mut oneshot::Receiver<()>) -> CommandResult<()> {
    match cancellation.try_recv() {
        Err(oneshot::error::TryRecvError::Empty) => Ok(()),
        Ok(()) | Err(oneshot::error::TryRecvError::Closed) => {
            Err(CommandError::new(keys::PROVIDER_REQUEST_CANCELLED))
        }
    }
}

/// Streams a completion over the provider chain: the primary provider first,
/// then fallbacks while no text was streamed. Cancellation never falls
/// back; a cancelled stream keeps its partial text. Provider health is
/// updated here for every attempt.
#[allow(clippy::too_many_arguments)]
async fn stream_with_fallback(
    state: &AppState,
    chain: &[Provider],
    history: &[Message],
    system_prompt: Option<&str>,
    user_content: Option<&str>,
    retry: &RetrySettings,
    cancellation: &mut oneshot::Receiver<()>,
    channel: &tauri::ipc::Channel<StreamDelta>,
    stream_message_id: &str,
) -> CommandResult<(CompletionResult, bool, Provider)> {
    let mut last_error: Option<CommandError> = None;
    for attempt in chain {
        ensure_not_cancelled(cancellation)?;
        let secret = provider_support::saved_secret(attempt);
        ensure_not_cancelled(cancellation)?;
        let secret = match secret {
            Ok(secret) => secret,
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };
        let mut delta_sent = false;
        let stream_message_id = stream_message_id.to_owned();
        let attempt_id = attempt.id.clone();
        let streamed = complete_streaming(
            attempt,
            secret.as_deref(),
            history,
            system_prompt,
            user_content,
            retry,
            cancellation,
            |delta| {
                delta_sent = true;
                let _ = channel.send(StreamDelta {
                    message_id: stream_message_id.clone(),
                    delta: delta.to_owned(),
                });
            },
        )
        .await;
        match streamed {
            Ok(result) => {
                if result.cancelled && result.completion.content.trim().is_empty() {
                    return Err(CommandError::new(keys::PROVIDER_REQUEST_CANCELLED));
                }
                if let Ok(database) = state.database.lock() {
                    let _ = db::update_provider_health(
                        &database,
                        &attempt_id,
                        "connected",
                        Some(result.completion.latency_ms),
                    );
                }
                return Ok((result.completion, result.cancelled, attempt.clone()));
            }
            Err(error) => {
                ensure_not_cancelled(cancellation)?;
                if error.key == keys::PROVIDER_REQUEST_CANCELLED {
                    return Err(error);
                }
                if let Ok(database) = state.database.lock() {
                    let _ = db::update_provider_health(&database, &attempt_id, "error", None);
                }
                // A mid-stream failure already produced visible text: falling
                // back would restart the response from scratch.
                if delta_sent {
                    return Err(error);
                }
                last_error = Some(error);
            }
        }
    }
    ensure_not_cancelled(cancellation)?;
    Err(last_error.unwrap_or_else(|| CommandError::new(keys::PROVIDER_EMPTY_RESPONSE)))
}

/// Attaches the completion outcome to the request report. Reported token
/// counts are dropped when the provider did not disclose any usage.
fn finalize_report(
    mut report: GenerationReport,
    completion: &CompletionResult,
) -> GenerationReport {
    report.created_at = db::now_unix();
    report.latency_ms = Some(completion.latency_ms);
    let usage = ReportedTokenUsage {
        input_tokens: completion.input_tokens,
        output_tokens: completion.output_tokens,
    };
    report.reported_usage = (usage.input_tokens > 0 || usage.output_tokens > 0).then_some(usage);
    report
}

#[cfg(target_os = "android")]
#[export_name = "Java_ru_streetraceing_galactrix_MainActivity_initializeRustlsPlatformVerifier"]
pub extern "system" fn initialize_rustls_platform_verifier<'local>(
    mut env: jni::EnvUnowned<'local>,
    _activity: jni::objects::JObject<'local>,
    context: jni::objects::JObject<'local>,
) {
    env.with_env(|env| rustls_platform_verifier::android::init_with_env(env, context))
        .resolve::<jni::errors::ThrowRuntimeExAndDefault>()
}

#[tauri::command]
fn cancel_generation(generation_id: String, state: State<'_, AppState>) -> CommandResult<bool> {
    state.cancel_generation(generation_id)
}

#[tauri::command]
fn cancel_chat_generation(chat_id: String, state: State<'_, AppState>) -> CommandResult<usize> {
    state.cancel_chat_generation(&chat_id)
}

#[tauri::command]
async fn list_generation_jobs(state: State<'_, AppState>) -> CommandResult<Vec<GenerationJob>> {
    state.generation_jobs()
}

#[tauri::command]
fn get_chat_state(chat_id: String, state: State<'_, AppState>) -> CommandResult<ChatState> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::chat_state(&database, &chat_id)
}

#[tauri::command]
async fn get_app_snapshot(app: tauri::AppHandle) -> CommandResult<AppSnapshot> {
    // Synchronous SQLite work must not run on the Android UI thread. No keyring IO here.
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        // A separate WAL reader sees a consistent committed snapshot even when
        // a background operation owns the main connection's mutex.
        let database = rusqlite::Connection::open_with_flags(
            &state.database_path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )?;
        database.busy_timeout(std::time::Duration::from_secs(3))?;
        let transaction = database.unchecked_transaction()?;
        let snapshot = db::snapshot(&transaction, env!("CARGO_PKG_VERSION"))?;
        transaction.commit()?;
        Ok(snapshot)
    }).await.map_err(CommandError::internal)?
}

#[tauri::command]
async fn refresh_provider_secret_presence(app: tauri::AppHandle) -> CommandResult<HashMap<String, bool>> {
    // Only one reconciliation may run, including when a stalled startup is retried.
    static RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    use std::sync::atomic::Ordering;
    if RUNNING.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return Ok(HashMap::new());
    }
    // Best-effort legacy migration, deliberately outside startup and outside the DB lock.
    tauri::async_runtime::spawn_blocking(move || {
        struct RunningGuard;
        impl Drop for RunningGuard {
            fn drop(&mut self) { RUNNING.store(false, Ordering::Release); }
        }
        let _running = RunningGuard;
        let state = app.state::<AppState>();
        let ids = {
            let database = state.database.lock().map_err(CommandError::internal)?;
            db::unknown_provider_secret_ids(&database)?
        };
        let mut result = HashMap::new();
        for id in ids {
            if let Ok(secret) = secure_storage::read_provider_secret(&id) {
                let present = secret.is_some();
                let database = state.database.lock().map_err(CommandError::internal)?;
                // Do not overwrite metadata if a concurrent save already resolved it.
                database.execute("UPDATE providers SET has_secret = ?1 WHERE id = ?2 AND has_secret IS NULL", rusqlite::params![present, id])?;
                if database.changes() > 0 { result.insert(id, present); }
            }
        }
        Ok(result)
    }).await.map_err(CommandError::internal)?
}

#[tauri::command]
fn get_usage_history(state: State<'_, AppState>) -> CommandResult<Vec<UsagePoint>> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::usage_history(&database)
}

#[tauri::command]
fn get_budget_status(state: State<'_, AppState>) -> CommandResult<Vec<BudgetStatus>> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::budget_status(&database)
}

#[tauri::command]
fn create_app_backup(
    include_credentials: bool,
    state: State<'_, AppState>,
) -> CommandResult<AppBackupArchive> {
    if state.has_active_generations()? {
        return Err(CommandError::new(keys::BACKUP_ACTIVE_GENERATION));
    }
    let database = state.database.lock().map_err(CommandError::internal)?;
    backup::create_archive(&database, include_credentials, env!("CARGO_PKG_VERSION"))
}

#[tauri::command]
fn inspect_app_backup(archive: Value) -> CommandResult<AppBackupPreview> {
    backup::inspect_archive(archive)
}

#[tauri::command]
fn restore_app_backup(archive: Value, state: State<'_, AppState>) -> CommandResult<AppSnapshot> {
    if state.has_active_generations()? {
        return Err(CommandError::new(keys::BACKUP_ACTIVE_GENERATION));
    }
    let archive = backup::parse_archive(archive)?;
    let database = state.database.lock().map_err(CommandError::internal)?;
    backup::restore_archive(&database, &archive)?;
    let mut snapshot = db::snapshot(&database, env!("CARGO_PKG_VERSION"))?;
    for provider in &mut snapshot.providers {
        provider.has_secret = secure_storage::has_provider_secret(&provider.id);
    }
    Ok(snapshot)
}

#[tauri::command]
fn run_database_diagnostics(state: State<'_, AppState>) -> CommandResult<DatabaseHealthReport> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::build_health_report(&database, &state.database_path, env!("CARGO_PKG_VERSION"))
}

#[tauri::command]
fn repair_database_issues(state: State<'_, AppState>) -> CommandResult<HealthRepairReport> {
    if state.has_active_generations()? {
        return Err(CommandError::new(keys::HEALTH_ACTIVE_GENERATION));
    }
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::repair_health_issues(&database, &state.database_path, env!("CARGO_PKG_VERSION"))
}

#[tauri::command]
fn create_chat(input: ChatConfigInput, state: State<'_, AppState>) -> CommandResult<CreatedChat> {
    let id = Uuid::new_v4().to_string();
    let database = state.database.lock().map_err(CommandError::internal)?;
    let title = db::create_chat(&database, &id, &input)?;
    Ok(CreatedChat { id, title })
}

#[tauri::command]
fn update_chat_config(
    chat_id: String,
    input: ChatConfigInput,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::update_chat_config(&database, &chat_id, &input)?;
    Ok(())
}

#[tauri::command]
fn rename_chat(chat_id: String, title: String, state: State<'_, AppState>) -> CommandResult<()> {
    let title = title.trim();
    if title.is_empty() {
        return Err(CommandError::new(keys::CHAT_TITLE_REQUIRED));
    }
    if title.chars().count() > 120 {
        return Err(CommandError::new(keys::CHAT_TITLE_TOO_LONG));
    }
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::rename_chat(&database, &chat_id, title)?;
    Ok(())
}

#[tauri::command]
fn delete_chat(chat_id: String, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::delete_chat(&database, &chat_id)?;
    Ok(())
}

#[tauri::command]
fn set_chat_pinned(chat_id: String, pinned: bool, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::set_chat_pinned(&database, &chat_id, pinned)?;
    Ok(())
}

#[tauri::command]
fn set_chat_archived(
    chat_id: String,
    archived: bool,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::set_chat_archived(&database, &chat_id, archived)?;
    Ok(())
}

#[tauri::command]
fn mark_chat_read(chat_id: String, state: State<'_, AppState>) -> CommandResult<i64> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::mark_chat_read(&database, &chat_id)
}

#[tauri::command]
fn assign_chat_tags(
    chat_ids: Vec<String>,
    add_tags: Vec<String>,
    remove_tags: Vec<String>,
    state: State<'_, AppState>,
) -> CommandResult<usize> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::assign_chat_tags(&database, &chat_ids, &add_tags, &remove_tags)
}

#[tauri::command]
fn clear_chat(chat_id: String, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::clear_chat(&database, &chat_id)?;
    Ok(())
}

#[tauri::command]
fn clone_chat(
    chat_id: String,
    title: String,
    include_messages: bool,
    input: Option<ChatConfigInput>,
    state: State<'_, AppState>,
) -> CommandResult<CreatedChat> {
    let new_id = Uuid::new_v4().to_string();
    let requested_title = input
        .as_ref()
        .map(|config| config.title.as_str())
        .unwrap_or(title.as_str())
        .trim()
        .to_owned();
    let database = state.database.lock().map_err(CommandError::internal)?;
    let resolved_title = db::clone_chat(
        &database,
        &chat_id,
        &new_id,
        &requested_title,
        include_messages,
        None,
    )?;

    if let Some(mut input) = input {
        input.title = resolved_title.clone();
        if let Err(error) = db::update_chat_config(&database, &new_id, &input) {
            let _ = db::delete_chat(&database, &new_id);
            return Err(error);
        }
    }

    Ok(CreatedChat {
        id: new_id,
        title: resolved_title,
    })
}

#[tauri::command]
fn branch_chat(
    message_id: String,
    title: String,
    state: State<'_, AppState>,
) -> CommandResult<CreatedChat> {
    let new_id = Uuid::new_v4().to_string();
    let database = state.database.lock().map_err(CommandError::internal)?;
    let source_chat_id = database
        .query_row(
            "SELECT chat_id FROM messages WHERE id = ?1",
            rusqlite::params![message_id],
            |row| row.get::<_, String>(0),
        )
        .map_err(|_| CommandError::new(keys::MESSAGE_NOT_FOUND))?;
    let title = db::clone_chat(
        &database,
        &source_chat_id,
        &new_id,
        &title,
        true,
        Some(&message_id),
    )?;
    Ok(CreatedChat { id: new_id, title })
}

#[tauri::command]
fn edit_message(
    message_id: String,
    content: String,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let content = content.trim();
    if content.is_empty() {
        return Err(CommandError::new(keys::MESSAGE_EMPTY));
    }
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::edit_message(&database, &message_id, &Uuid::new_v4().to_string(), content)?;
    Ok(())
}

#[tauri::command]
fn delete_message(message_id: String, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::delete_message(&database, &message_id)?;
    Ok(())
}

#[tauri::command]
fn delete_messages(message_ids: Vec<String>, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::delete_messages(&database, &message_ids)?;
    Ok(())
}

#[tauri::command]
fn rewind_chat_to_message(message_id: String, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::rewind_chat_to_message(&database, &message_id)?;
    Ok(())
}

#[tauri::command]
fn set_message_remembered(
    message_id: String,
    remembered: bool,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::set_message_remembered(&database, &message_id, remembered)?;
    Ok(())
}

#[tauri::command]
fn select_message_variant(
    message_id: String,
    variant_index: i64,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::select_message_variant(&database, &message_id, variant_index)?;
    Ok(())
}

#[tauri::command]
fn rate_message_variant(
    message_id: String,
    variant_index: i64,
    rating: Option<i64>,
    note: Option<String>,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::set_variant_feedback(
        &database,
        &message_id,
        variant_index,
        rating,
        note.as_deref(),
    )?;
    Ok(())
}

#[tauri::command]
fn preview_prompt(input: PromptPreviewInput) -> PromptPreviewResult {
    prompt_preview::build(input)
}

#[tauri::command]
fn list_entity_revisions(
    kind: String,
    entity_id: String,
    state: State<'_, AppState>,
) -> CommandResult<Vec<EntityRevision>> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::list_entity_revisions(&database, &kind, &entity_id)
}

#[tauri::command]
async fn translate_message(
    message_id: String,
    target_language: String,
    state: State<'_, AppState>,
) -> CommandResult<String> {
    let (chat_id, content) = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        let (chat_id, content): (String, String) = connection_query(&database, &message_id)?;
        (chat_id, content)
    };
    let provider_id = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::chat_provider_id(&database, &chat_id)?
    };
    let provider = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_provider(&database, &provider_id)?
    };
    let retry = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_settings(&database)?.ai_modules.retry
    };

    let language_name = match target_language.as_str() {
        "ru" => "Russian",
        "en" => "English",
        other => other,
    };
    let instruction = format!(
        "Translate the following text to {language_name}. Return only the translation, preserving the original tone, formatting and line breaks. Do not add explanations.\n\nText: {{}}",
    );

    // Reuse the buffered completion path: translations are short and the
    // caller shows a spinner.
    let completion = provider_client::complete(
        &provider,
        provider_support::saved_secret(&provider)?.as_deref(),
        &[],
        None,
        Some(&instruction.replace("{}", &content)),
        &retry,
    )
    .await?;

    let translated = completion.content.trim().to_owned();
    if translated.is_empty() {
        return Err(CommandError::new(keys::PROVIDER_EMPTY_RESPONSE));
    }
    Ok(translated)
}

fn connection_query(
    database: &rusqlite::Connection,
    message_id: &str,
) -> CommandResult<(String, String)> {
    use rusqlite::params;
    database
        .query_row(
            "SELECT chat_id, content FROM messages WHERE id = ?1",
            params![message_id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .map_err(|_| CommandError::new(keys::MESSAGE_NOT_FOUND))
}

#[tauri::command]
fn list_variant_feedback(
    entity_id: String,
    state: State<'_, AppState>,
) -> CommandResult<Vec<VariantFeedback>> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::list_variant_feedback(&database, &entity_id)
}

#[tauri::command]
fn restore_entity_revision(
    kind: String,
    entity_id: String,
    revision_id: String,
    state: State<'_, AppState>,
) -> CommandResult<EntityRestoreResult> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::restore_entity_revision(&database, &kind, &entity_id, &revision_id)
}

#[tauri::command]
async fn regenerate_message(
    message_id: String,
    generation_id: String,
    response_language: Option<String>,
    custom_instruction: Option<String>,
    channel: tauri::ipc::Channel<StreamDelta>,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let (chat_id, provider, chain, full_history, regeneration_mode) = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::ensure_message_chat_mutable(&database, &message_id)?;
        let (chat_id, history) = db::messages_before_message(&database, &message_id)?;
        let regeneration_mode =
            response_rules::regeneration_mode(history.last().map(|message| message.role.as_str()))
                .ok_or_else(|| CommandError::new(keys::MESSAGE_USER_BEFORE_ASSISTANT_MISSING))?;
        let provider_id = db::chat_provider_id(&database, &chat_id)?;
        let mut provider = db::get_provider(&database, &provider_id)?;
        let generation_settings = db::chat_generation_settings(&database, &chat_id)?;
        generation_settings.apply_to(&mut provider);
        let chain = resolve_completion_chain(&database, &provider, &generation_settings)?;
        db::invalidate_chat_ai_context(&database, &chat_id)?;
        (chat_id, provider, chain, history, regeneration_mode)
    };
    let (cancellation, _generation_lease) = state.register_generation(GenerationJob::new(
        generation_id.clone(),
        chat_id.clone(),
        message_id.clone(),
        GenerationMode::Regenerate,
    ))?;
    let custom = custom_instruction
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let regeneration_instruction: Option<String> = custom.or_else(|| {
        response_rules::regeneration_instruction(regeneration_mode, response_language.as_deref())
            .map(str::to_owned)
    });
    let query_text = full_history
        .last()
        .map(|message| message.content.as_str())
        .or(regeneration_instruction.as_deref())
        .unwrap_or("Regenerate the response");
    let (prepared, mut cancellation) = await_cancellable(
        generation_context::prepare(
            &state,
            &chat_id,
            &full_history,
            &provider,
            query_text,
            response_language.as_deref(),
            GenerationMode::Regenerate,
        ),
        cancellation,
    )
    .await?;
    let stream_message_id = message_id.clone();
    let (completion, cancelled, serving) = stream_with_fallback(
        state.inner(),
        &chain,
        &prepared.history,
        prepared.system_prompt.as_deref(),
        regeneration_instruction.as_deref(),
        &prepared.retry,
        &mut cancellation,
        &channel,
        &stream_message_id,
    )
    .await?;

    let response_content = response_rules::normalize_response_with_cleanup(
        &completion.content,
        &prepared.response_cleanup,
    );
    if response_content.is_empty() {
        return Err(CommandError::new(keys::PROVIDER_EMPTY_RESPONSE));
    }
    if cancelled {
        // Partial text was persisted below; nothing else to stream.
        let database = state.database.lock().map_err(CommandError::internal)?;
        let variant_position = db::append_message_variant(
            &database,
            &message_id,
            &Uuid::new_v4().to_string(),
            &response_content,
            false,
        )?;
        let mut report = prepared.report;
        report.provider_id = serving.id.clone();
        report.provider_name = serving.name.clone();
        report.model = serving.model.clone();
        let _ = db::save_message_variant_report(
            &database,
            &message_id,
            variant_position,
            &finalize_report(report, &completion),
        );
        return Ok(());
    }

    let database = state.database.lock().map_err(CommandError::internal)?;
    let variant_position = db::append_message_variant(
        &database,
        &message_id,
        &Uuid::new_v4().to_string(),
        &response_content,
        false,
    )?;
    let mut report = prepared.report;
    report.provider_id = serving.id.clone();
    report.provider_name = serving.name.clone();
    report.model = serving.model.clone();
    let _ = db::save_message_variant_report(
        &database,
        &message_id,
        variant_position,
        &finalize_report(report, &completion),
    );
    db::record_usage(
        &database,
        &Uuid::new_v4().to_string(),
        &serving.id,
        &serving.model,
        completion.input_tokens,
        completion.output_tokens,
    )?;
    Ok(())
}

#[tauri::command]
async fn continue_message(
    message_id: String,
    generation_id: String,
    response_language: Option<String>,
    channel: tauri::ipc::Channel<StreamDelta>,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let (chat_id, provider, chain, full_history) = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::ensure_message_chat_mutable(&database, &message_id)?;
        let chat_id = db::message_chat_id(&database, &message_id, "assistant")?;
        let history = db::messages_for_chat(&database, &chat_id)?;
        let provider_id = db::chat_provider_id(&database, &chat_id)?;
        let mut provider = db::get_provider(&database, &provider_id)?;
        let generation_settings = db::chat_generation_settings(&database, &chat_id)?;
        generation_settings.apply_to(&mut provider);
        let chain = resolve_completion_chain(&database, &provider, &generation_settings)?;
        (chat_id, provider, chain, history)
    };
    let (cancellation, _generation_lease) = state.register_generation(GenerationJob::new(
        generation_id.clone(),
        chat_id.clone(),
        message_id.clone(),
        GenerationMode::Continue,
    ))?;
    let instruction = full_history
        .last()
        .is_some_and(|message| message.role == "assistant")
        .then(|| response_rules::continuation_instruction(response_language.as_deref()));
    let query_text = full_history
        .last()
        .map(|message| message.content.as_str())
        .or(instruction)
        .unwrap_or("Continue the conversation");
    let (prepared, mut cancellation) = await_cancellable(
        generation_context::prepare(
            &state,
            &chat_id,
            &full_history,
            &provider,
            query_text,
            response_language.as_deref(),
            GenerationMode::Continue,
        ),
        cancellation,
    )
    .await?;
    let continuation_message_id = Uuid::new_v4().to_string();
    let stream_message_id = continuation_message_id.clone();
    let (completion, cancelled, serving) = stream_with_fallback(
        state.inner(),
        &chain,
        &prepared.history,
        prepared.system_prompt.as_deref(),
        instruction,
        &prepared.retry,
        &mut cancellation,
        &channel,
        &stream_message_id,
    )
    .await?;

    let continuation = response_rules::normalize_response_with_cleanup(
        &completion.content,
        &prepared.response_cleanup,
    );
    if continuation.is_empty() {
        return Err(CommandError::new(keys::PROVIDER_EMPTY_RESPONSE));
    }
    if cancelled {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::add_assistant_message(&database, &chat_id, &continuation_message_id, &continuation)
            .map_err(CommandError::internal)?;
        let mut report = prepared.report;
        report.provider_id = serving.id.clone();
        report.provider_name = serving.name.clone();
        report.model = serving.model.clone();
        let _ = db::save_message_variant_report(
            &database,
            &continuation_message_id,
            0,
            &finalize_report(report, &completion),
        );
        return Ok(());
    }
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::add_assistant_message(&database, &chat_id, &continuation_message_id, &continuation)?;
    let mut report = prepared.report;
    report.provider_id = serving.id.clone();
    report.provider_name = serving.name.clone();
    report.model = serving.model.clone();
    let _ = db::save_message_variant_report(
        &database,
        &continuation_message_id,
        0,
        &finalize_report(report, &completion),
    );
    db::record_usage(
        &database,
        &Uuid::new_v4().to_string(),
        &serving.id,
        &serving.model,
        completion.input_tokens,
        completion.output_tokens,
    )?;
    Ok(())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn send_chat_message(
    chat_id: String,
    content: String,
    generation_id: String,
    user_message_id: Option<String>,
    assistant_message_id: Option<String>,
    response_language: Option<String>,
    channel: tauri::ipc::Channel<StreamDelta>,
    retry_user_message: Option<bool>,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let content = content.trim().to_owned();
    if content.is_empty() {
        return Err(CommandError::new(keys::MESSAGE_EMPTY));
    }

    fn persisted(error: CommandError) -> CommandError {
        error.with_variable("messagePersisted", "true")
    }

    let user_message_id = user_message_id
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let mut assistant_message_id = assistant_message_id
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    if assistant_message_id == user_message_id {
        assistant_message_id = Uuid::new_v4().to_string();
    }
    let (cancellation, _generation_lease) = state.register_generation(GenerationJob::new(
        generation_id.clone(),
        chat_id.clone(),
        assistant_message_id.clone(),
        GenerationMode::Send,
    ))?;
    let (provider, chain, full_history) = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        if retry_user_message.unwrap_or(false) {
            // A retry reuses the persisted tail user message; never duplicate or edit history.
            db::validate_user_message_retry(&database, &chat_id, &user_message_id, &content)?;
        } else {
            db::add_user_message(&database, &chat_id, &user_message_id, &content)?;
        }
        (|| -> CommandResult<_> {
            let provider_id = db::chat_provider_id(&database, &chat_id)?;
            let mut provider = db::get_provider(&database, &provider_id)?;
            let generation_settings = db::chat_generation_settings(&database, &chat_id)?;
            generation_settings.apply_to(&mut provider);
            let chain = resolve_completion_chain(&database, &provider, &generation_settings)?;
            let history = db::messages_for_chat(&database, &chat_id)?;
            Ok((provider, chain, history))
        })()
        .map_err(persisted)?
    };
    let (prepared, mut cancellation) = await_cancellable(
        generation_context::prepare(
            &state,
            &chat_id,
            &full_history,
            &provider,
            &content,
            response_language.as_deref(),
            GenerationMode::Send,
        ),
        cancellation,
    )
    .await
    .map_err(persisted)?;
    let stream_message_id = assistant_message_id.clone();
    let (completion, cancelled, serving) = stream_with_fallback(
        state.inner(),
        &chain,
        &prepared.history,
        prepared.system_prompt.as_deref(),
        None,
        &prepared.retry,
        &mut cancellation,
        &channel,
        &stream_message_id,
    )
    .await
    .map_err(persisted)?;

    let response_content = response_rules::normalize_response_with_cleanup(
        &completion.content,
        &prepared.response_cleanup,
    );
    if response_content.is_empty() {
        return Err(persisted(CommandError::new(keys::PROVIDER_EMPTY_RESPONSE)));
    }
    if cancelled {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::add_assistant_message(
            &database,
            &chat_id,
            &assistant_message_id,
            &response_content,
        )
        .map_err(persisted)?;
        let mut report = prepared.report;
        report.provider_id = serving.id.clone();
        report.provider_name = serving.name.clone();
        report.model = serving.model.clone();
        let _ = db::save_message_variant_report(
            &database,
            &assistant_message_id,
            0,
            &finalize_report(report, &completion),
        );
        return Ok(());
    }

    let database = state
        .database
        .lock()
        .map_err(|error| persisted(CommandError::internal(error)))?;
    db::add_assistant_message(
        &database,
        &chat_id,
        &assistant_message_id,
        &response_content,
    )
    .map_err(persisted)?;
    let mut report = prepared.report;
    report.provider_id = serving.id.clone();
    report.provider_name = serving.name.clone();
    report.model = serving.model.clone();
    let _ = db::save_message_variant_report(
        &database,
        &assistant_message_id,
        0,
        &finalize_report(report, &completion),
    );
    db::record_usage(
        &database,
        &Uuid::new_v4().to_string(),
        &serving.id,
        &serving.model,
        completion.input_tokens,
        completion.output_tokens,
    )
    .map_err(persisted)?;
    db::update_provider_health(
        &database,
        &provider.id,
        "connected",
        Some(completion.latency_ms),
    )
    .map_err(persisted)?;
    Ok(())
}

#[tauri::command]
fn upsert_galaxy_item(
    input: GalaxyItemInput,
    state: State<'_, AppState>,
) -> CommandResult<GalaxyItem> {
    if input.name.trim().is_empty() {
        return Err(CommandError::new(keys::COMMON_NAME_REQUIRED));
    }
    let id = input
        .id
        .clone()
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::upsert_galaxy_item(&database, &id, &input)
}

#[tauri::command]
fn import_galaxy_items(
    inputs: Vec<GalaxyItemInput>,
    state: State<'_, AppState>,
) -> CommandResult<usize> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    let transaction = database
        .unchecked_transaction()
        .map_err(CommandError::internal)?;
    for input in &inputs {
        let id = input
            .id
            .clone()
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        db::upsert_galaxy_item(&transaction, &id, input)?;
    }
    transaction.commit().map_err(CommandError::internal)?;
    Ok(inputs.len())
}

#[tauri::command]
fn delete_galaxy_item(id: String, state: State<'_, AppState>) -> CommandResult<()> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    db::delete_galaxy_item(&database, &id)?;
    Ok(())
}

#[tauri::command]
async fn fetch_provider_models(
    provider: ProviderInput,
    api_key: Option<String>,
    state: State<'_, AppState>,
) -> CommandResult<ProviderModelResult> {
    let retry = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_settings(&database)?.ai_modules.retry
    };
    let secret = provider_support::resolve_input_secret(&provider, api_key.as_deref())?;
    provider_client::list_models(&provider, secret.as_deref(), &retry).await
}

#[tauri::command]
async fn test_provider_embeddings(
    provider: ProviderInput,
    api_key: Option<String>,
    state: State<'_, AppState>,
) -> CommandResult<EmbeddingProbeResult> {
    provider_support::validate_embedding_input(&provider)?;
    let embedding_model = provider
        .embedding_model
        .as_deref()
        .map(str::trim)
        .filter(|model| !model.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| CommandError::new(keys::PROVIDER_EMBEDDING_MODEL_REQUIRED))?;
    let retry = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_settings(&database)?.ai_modules.retry
    };
    let secret = provider_support::resolve_input_secret(&provider, api_key.as_deref())?;
    let id = provider
        .id
        .clone()
        .unwrap_or_else(|| "embedding-probe".to_owned());
    let mut saved = provider.into_provider(id, "disabled".into(), None);
    saved.embedding_model = Some(embedding_model);
    let result = provider_client::embed(
        &saved,
        secret.as_deref(),
        &["Galactrix semantic memory connection test".to_owned()],
        &retry,
    )
    .await?;
    let dimensions = result.embeddings.first().map_or(0, Vec::len);
    if dimensions == 0 {
        return Err(CommandError::new(keys::PROVIDER_EMPTY_RESPONSE));
    }
    Ok(EmbeddingProbeResult {
        dimensions,
        latency_ms: result.latency_ms,
    })
}

#[tauri::command]
async fn save_provider(
    provider: ProviderInput,
    api_key: Option<String>,
    state: State<'_, AppState>,
) -> CommandResult<Provider> {
    provider_support::validate_input(&provider)?;
    if provider.kind == "character-ai" {
        return Err(CommandError::new(keys::PROVIDER_CHARACTER_AI_UNSUPPORTED));
    }

    let id = provider
        .id
        .clone()
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let supplied_secret = api_key
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let clear_secret = api_key.as_deref().is_some_and(|value| value.trim().is_empty());
    let previous_secret = if api_key.is_some() || (!provider.options.no_auth && provider_support::requires_key(&provider.kind)) {
        secure_storage::read_provider_secret(&id)?
    } else {
        secure_storage::read_provider_secret(&id).unwrap_or(None)
    };
    let effective_secret = if clear_secret { None } else { supplied_secret.clone().or_else(|| previous_secret.clone()) };
    let retry = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_settings(&database)?.ai_modules.retry
    };

    let mut probe_input = provider.clone();
    probe_input.id = Some(id.clone());
    let probe = if !probe_input.options.no_auth && provider_support::requires_key(&probe_input.kind) && effective_secret.is_none() {
        Err(CommandError::new(keys::PROVIDER_API_KEY_MISSING))
    } else {
        provider_client::list_models(&probe_input, effective_secret.as_deref(), &retry).await
    };
    let (status, latency_ms) = match probe {
        Ok(result) => ("connected".to_string(), Some(result.latency_ms)),
        Err(_) => ("disabled".to_string(), None),
    };

    let mut saved = provider.into_provider(id.clone(), status, latency_ms);
    saved.has_secret = effective_secret.is_some();
    // Mutate the keyring first; failed secure storage must not invalidate vectors.
    if api_key.is_some() {
        match supplied_secret.as_deref() {
            Some(secret) => secure_storage::save_provider_secret(&id, secret)?,
            None => secure_storage::delete_provider_secret(&id)?,
        }
    }
    let persist = (|| -> CommandResult<()> {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::save_provider(&database, &saved)
    })();
    if let Err(error) = persist {
        if api_key.is_some() { provider_support::restore_secret(&id, previous_secret.as_deref()); }
        return Err(error);
    }

    // The key mutation succeeded before SQL persistence; retain its known result.
    Ok(saved)
}

#[tauri::command]
fn export_provider_secrets(
    provider_ids: Vec<String>,
    state: State<'_, AppState>,
) -> CommandResult<HashMap<String, Vec<String>>> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    let mut secrets = HashMap::new();
    for id in provider_ids {
        db::get_provider(&database, &id)?;
        if let Some(secret) = secure_storage::read_provider_secret(&id)? {
            let keys = secret
                .lines()
                .map(str::trim)
                .filter(|key| !key.is_empty())
                .map(str::to_owned)
                .collect::<Vec<_>>();
            if !keys.is_empty() {
                secrets.insert(id, keys);
            }
        }
    }
    Ok(secrets)
}

#[tauri::command]
fn import_providers(
    entries: Vec<ProviderImportInput>,
    state: State<'_, AppState>,
) -> CommandResult<usize> {
    for entry in &entries {
        provider_support::validate_input(&entry.provider)?;
        if entry.provider.kind == "character-ai" {
            return Err(CommandError::new(keys::PROVIDER_CHARACTER_AI_UNSUPPORTED));
        }
    }

    let imported_count = entries.len();
    let mut prepared = Vec::with_capacity(imported_count);
    {
        let database = state.database.lock().map_err(CommandError::internal)?;
        for entry in entries {
            let id = entry
                .provider
                .id
                .clone()
                .unwrap_or_else(|| Uuid::new_v4().to_string());
            let new_secret = entry.normalized_secret();
            let previous_secret = secure_storage::read_provider_secret(&id)?;
            let previous_provider = db::provider_optional(&database, &id)?;
            let mut provider = entry.provider.into_provider(id, "disabled".into(), None);
            provider.has_secret = new_secret.is_some()
                || previous_secret.is_some()
                || secure_storage::has_provider_secret(&provider.id);
            prepared.push((provider, new_secret, previous_provider, previous_secret));
        }

        let transaction = database
            .unchecked_transaction()
            .map_err(CommandError::internal)?;
        for (provider, _, _, _) in &prepared {
            db::save_provider(&transaction, provider)?;
        }
        transaction.commit().map_err(CommandError::internal)?;
    }

    for (provider, new_secret, _, _) in &prepared {
        let Some(new_secret) = new_secret.as_deref() else {
            continue;
        };
        if let Err(error) = secure_storage::save_provider_secret(&provider.id, new_secret) {
            if let Ok(database) = state.database.lock() {
                for (current, _, previous_provider, _) in &prepared {
                    if let Some(previous_provider) = previous_provider {
                        let _ = db::save_provider(&database, previous_provider);
                    } else {
                        let _ = db::delete_provider_record(&database, &current.id);
                    }
                }
            }
            for (current, _, _, previous_secret) in &prepared {
                provider_support::restore_secret(&current.id, previous_secret.as_deref());
            }
            return Err(error);
        }
    }

    Ok(imported_count)
}

#[tauri::command]
async fn check_provider(id: String, state: State<'_, AppState>) -> CommandResult<Provider> {
    let mut provider = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_provider(&database, &id)?
    };
    let input = ProviderInput::from(&provider);
    let retry = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_settings(&database)?.ai_modules.retry
    };
    let secret = match provider_support::saved_secret(&provider) {
        Ok(secret) => secret,
        Err(_) => {
            provider.status = "error".into();
            provider.latency_ms = None;
            provider.has_secret = false;
            let database = state.database.lock().map_err(CommandError::internal)?;
            db::update_provider_health(&database, &provider.id, "error", None)?;
            return Ok(provider);
        }
    };
    let probe = provider_client::list_models(&input, secret.as_deref(), &retry).await;

    match probe {
        Ok(result) => {
            provider.status = "connected".into();
            provider.latency_ms = Some(result.latency_ms);
        }
        Err(_) => {
            provider.status = "error".into();
            provider.latency_ms = None;
        }
    }
    provider.has_secret = secure_storage::has_provider_secret(&provider.id);

    let database = state.database.lock().map_err(CommandError::internal)?;
    db::update_provider_health(
        &database,
        &provider.id,
        &provider.status,
        provider.latency_ms,
    )?;
    db::set_provider_secret_presence(&database, &provider.id, provider.has_secret)?;
    Ok(provider)
}

#[tauri::command]
fn delete_provider(id: String, state: State<'_, AppState>) -> CommandResult<()> {
    {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::get_provider(&database, &id)?;
    }
    let previous_secret = secure_storage::read_provider_secret(&id)?;
    if previous_secret.is_some() {
        secure_storage::delete_provider_secret(&id)?;
    }

    let result = {
        let database = state.database.lock().map_err(CommandError::internal)?;
        db::delete_provider(&database, &id)
    };
    if let Err(error) = result {
        provider_support::restore_secret(&id, previous_secret.as_deref());
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
fn update_app_settings(
    settings: AppSettings,
    state: State<'_, AppState>,
) -> CommandResult<AppSettings> {
    let database = state.database.lock().map_err(CommandError::internal)?;
    let provider_ids = db::provider_ids(&database)?;
    let settings = app_settings::normalize(settings, &provider_ids)?;
    db::update_settings(&database, &settings)?;
    Ok(settings)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = windows_window::install_keyboard_system_menu_guard(&window) {
                    eprintln!("Failed to install the Windows system menu guard: {error}");
                }
            }

            let app_data_dir = app.path().app_local_data_dir().map_err(|error| {
                std::io::Error::other(format!("failed to resolve app data directory: {error}"))
            })?;
            std::fs::create_dir_all(&app_data_dir).map_err(|error| {
                std::io::Error::other(format!("failed to create app data directory: {error}"))
            })?;

            let database_path = app_data_dir.join("galactrix.sqlite3");
            let database = db::open(&database_path).map_err(|error| {
                std::io::Error::other(format!("failed to open local database: {error}"))
            })?;
            app.manage(AppState::new(database, database_path));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_snapshot,
            refresh_provider_secret_presence,
            get_usage_history,
            get_budget_status,
            create_app_backup,
            inspect_app_backup,
            restore_app_backup,
            run_database_diagnostics,
            repair_database_issues,
            get_chat_state,
            cancel_generation,
            cancel_chat_generation,
            list_generation_jobs,
            create_chat,
            update_chat_config,
            rename_chat,
            delete_chat,
            set_chat_pinned,
            set_chat_archived,
            mark_chat_read,
            assign_chat_tags,
            clear_chat,
            clone_chat,
            branch_chat,
            edit_message,
            delete_message,
            delete_messages,
            rewind_chat_to_message,
            set_message_remembered,
            select_message_variant,
            rate_message_variant,
            list_entity_revisions,
            list_variant_feedback,
            restore_entity_revision,
            translate_message,
            preview_prompt,
            regenerate_message,
            continue_message,
            send_chat_message,
            upsert_galaxy_item,
            import_galaxy_items,
            delete_galaxy_item,
            fetch_provider_models,
            provider_favicon::fetch_provider_favicon,
            test_provider_embeddings,
            save_provider,
            export_provider_secrets,
            import_providers,
            check_provider,
            delete_provider,
            update_app_settings,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    #[cfg(target_os = "android")]
    android_startup::capture_event_loop();
    app.run(|_, _| {});
}
