use super::Companion;
use reqwest::Method;
use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn companion_list_memories(
    app: AppHandle,
    state: State<'_, Companion>,
    before: Option<String>,
) -> Result<Value, &'static str> {
    let query = before.map(|id| ("before", id));
    state
        .account_request(
            &app,
            "v1/account/memories",
            Method::GET,
            query.as_slice(),
            None,
        )
        .await?
        .json()
        .await
        .map_err(|_| "service")
}

#[tauri::command]
pub async fn companion_delete_memory(
    app: AppHandle,
    state: State<'_, Companion>,
    id: String,
) -> Result<(), &'static str> {
    state
        .account_request(
            &app,
            "v1/account/memories",
            Method::DELETE,
            &[("id", id)],
            None,
        )
        .await?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(
    tag = "action",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ConversationOperation {
    Open {
        character_id: String,
    },
    Rooms {
        character_id: String,
    },
    Page {
        character_id: String,
        generation: String,
        before: String,
    },
    Write {
        body: Value,
    },
    Reset {
        character_id: String,
        generation: String,
    },
}

#[tauri::command]
pub async fn companion_conversation(
    app: AppHandle,
    state: State<'_, Companion>,
    operation: ConversationOperation,
) -> Result<Value, &'static str> {
    let (method, query, body) = match operation {
        ConversationOperation::Open { character_id } => {
            (Method::GET, vec![("character", character_id)], None)
        }
        ConversationOperation::Rooms { character_id } => (
            Method::GET,
            vec![("character", character_id), ("rooms", "true".to_owned())],
            None,
        ),
        ConversationOperation::Page {
            character_id,
            generation,
            before,
        } => (
            Method::GET,
            vec![
                ("character", character_id),
                ("generation", generation),
                ("before", before),
            ],
            None,
        ),
        ConversationOperation::Write { body } => (Method::POST, Vec::new(), Some(body)),
        ConversationOperation::Reset {
            character_id,
            generation,
        } => (
            Method::DELETE,
            vec![("character", character_id), ("generation", generation)],
            None,
        ),
    };
    state
        .account_request(&app, "v1/account/conversation", method, &query, body)
        .await?
        .json()
        .await
        .map_err(|_| "service")
}
