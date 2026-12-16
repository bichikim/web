use futures_util::future::{AbortHandle, Abortable};
use reqwest::{
    cookie::Jar,
    header::{CONTENT_TYPE, LOCATION},
    redirect::Policy,
    Client, Method, RequestBuilder, Response, StatusCode, Url,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    future::Future,
    sync::{Arc, Mutex},
    time::Duration,
};
#[cfg(all(debug_assertions, target_os = "android"))]
use tauri::Manager;
use tauri::{
    async_runtime::Mutex as AsyncMutex,
    ipc::{Channel, Response as IpcResponse},
    AppHandle, State,
};
use uuid::Uuid;

pub(super) mod account;
pub(super) mod history;

const API_ORIGIN: &str = match option_env!("POFFO_COMPANION_API_ORIGIN") {
    Some(origin) => origin,
    None => "https://poffo.io/api",
};

pub struct Companion {
    account_operation: AsyncMutex<()>,
    cookies: Arc<Jar>,
    restored: AsyncMutex<bool>,
    requests: Mutex<HashMap<Uuid, AbortHandle>>,
    client: Client,
    origin: Option<Url>,
    #[cfg(all(debug_assertions, target_os = "android"))]
    preview_token_file: Option<std::path::PathBuf>,
}

#[derive(Deserialize, Serialize)]
struct MemorySource {
    at: u64,
    id: String,
}

#[derive(Deserialize, Serialize)]
pub struct Message {
    content: String,
    role: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    source: Option<MemorySource>,
}

#[derive(Deserialize, Serialize)]
pub struct EmotionOption {
    id: String,
    description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    examples: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    avoid: Option<String>,
}

#[derive(Serialize)]
struct ChatRequest {
    emotions: Vec<EmotionOption>,
    messages: Vec<Message>,
    #[serde(skip_serializing_if = "Option::is_none")]
    narrate: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    remember: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    summarize: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    stream: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<String>,
    #[serde(rename = "timedVoice", skip_serializing_if = "Option::is_none")]
    timed_voice: Option<bool>,
    #[serde(rename = "voiceProfileId", skip_serializing_if = "Option::is_none")]
    voice_profile_id: Option<String>,
    #[serde(rename = "voiceContext", skip_serializing_if = "Option::is_none")]
    voice_context: Option<Value>,
}

#[derive(Deserialize, Serialize)]
struct ReplySegment {
    text: String,
    emotion: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ContextUsage {
    context_window: u32,
    input_tokens: u32,
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "method", rename_all = "lowercase")]
enum CloudCompaction {
    Tokens { percent: u32 },
    Turns { turns: u32 },
}

#[derive(Deserialize, Serialize)]
pub struct Reply {
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    compaction: Option<CloudCompaction>,
    #[serde(skip_serializing_if = "Option::is_none")]
    segments: Option<Vec<ReplySegment>>,
    #[serde(rename = "contextUsage", skip_serializing_if = "Option::is_none")]
    context_usage: Option<ContextUsage>,
    #[serde(rename = "memoryAvailable", skip_serializing_if = "Option::is_none")]
    memory_available: Option<bool>,
    #[serde(rename = "memorySaved", skip_serializing_if = "Option::is_none")]
    memory_saved: Option<bool>,
}

const REPLY_STREAM_MEDIA_TYPE: &str = "application/x-ndjson";
const MAXIMUM_REPLY_STREAM_BYTES: usize = 1_048_576;
const MAXIMUM_NARRATED_REPLY_STREAM_BYTES: usize = 6_000_000;

async fn read_reply(
    mut response: Response,
    updates: Channel<Value>,
    narrate: bool,
) -> Result<Reply, &'static str> {
    let streaming = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with(REPLY_STREAM_MEDIA_TYPE));
    if !streaming {
        if narrate {
            updates
                .send(json!({"type": "voice-end", "ok": false}))
                .map_err(|_| "cancelled")?;
        }
        return response.json::<Reply>().await.map_err(|_| "service");
    }
    let mut pending = Vec::new();
    let mut received = 0;
    let mut final_reply = None;
    let mut voice_ended = false;
    let maximum = if narrate {
        MAXIMUM_NARRATED_REPLY_STREAM_BYTES
    } else {
        MAXIMUM_REPLY_STREAM_BYTES
    };
    while let Some(chunk) = response.chunk().await.map_err(|_| "connection")? {
        received += chunk.len();
        if received > maximum {
            return Err("service");
        }
        pending.extend_from_slice(&chunk);
        while let Some(end) = pending.iter().position(|byte| *byte == b'\n') {
            let mut frame: Value =
                serde_json::from_slice(&pending[..end]).map_err(|_| "service")?;
            pending.drain(..=end);
            match frame["type"].as_str() {
                Some("text" | "segment") => updates.send(frame).map_err(|_| "cancelled")?,
                Some("voice" | "voice-end" | "voice-timing") if narrate => {
                    voice_ended |= frame["type"] == "voice-end";
                    updates.send(frame).map_err(|_| "cancelled")?
                }
                Some("complete") if narrate && final_reply.is_none() => {
                    final_reply = Some(
                        serde_json::from_value(frame["reply"].clone()).map_err(|_| "service")?,
                    );
                    updates.send(frame).map_err(|_| "cancelled")?;
                }
                Some("complete") => {
                    return serde_json::from_value(frame["reply"].take()).map_err(|_| "service")
                }
                Some("error") if frame["error"] == "limit" => return Err("limit"),
                _ => return Err("service"),
            }
        }
    }
    if narrate && !voice_ended {
        updates
            .send(json!({"type": "voice-end", "ok": false}))
            .map_err(|_| "cancelled")?;
    }
    final_reply.ok_or("connection")
}

fn parse_origin(value: &str) -> Option<Url> {
    let mut origin = Url::parse(value).ok()?;
    let local_debug = cfg!(debug_assertions)
        && origin.scheme() == "http"
        && matches!(origin.host_str(), Some("127.0.0.1" | "10.0.2.2"));
    if (origin.scheme() == "https" || local_debug)
        && origin.has_host()
        && matches!(origin.path(), "/" | "/api" | "/api/")
        && origin.query().is_none()
        && origin.fragment().is_none()
        && origin.password().is_none()
        && origin.username().is_empty()
    {
        if origin.path() == "/api" {
            origin.set_path("/api/");
        }
        return Some(origin);
    }
    None
}

fn is_preview_origin(url: &Url) -> bool {
    url.scheme() == "https"
        && url
            .host_str()
            .is_some_and(|host| host.ends_with(".vercel.app"))
}

impl Companion {
    pub fn new(_app: &AppHandle) -> Result<Self, reqwest::Error> {
        let roots =
            rustls::RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
        let tls = rustls::ClientConfig::builder_with_provider(
            rustls::crypto::aws_lc_rs::default_provider().into(),
        )
        .with_safe_default_protocol_versions()
        .expect("Rustls provider does not support the default TLS versions")
        .with_root_certificates(roots)
        .with_no_client_auth();
        let cookies = Arc::new(Jar::default());
        let origin = parse_origin(API_ORIGIN);
        #[cfg(all(debug_assertions, target_os = "android"))]
        let preview_token_file = origin
            .as_ref()
            .filter(|url| is_preview_origin(url))
            .and_then(|_| _app.path().app_cache_dir().ok())
            .map(|dir| dir.join("poffo-vercel-oidc"));
        let client = Client::builder()
            .tls_backend_preconfigured(tls)
            .cookie_provider(Arc::clone(&cookies))
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(70))
            .redirect(Policy::none())
            .build()?;
        Ok(Self {
            account_operation: AsyncMutex::new(()),
            client,
            cookies,
            restored: AsyncMutex::new(false),
            origin,
            requests: Mutex::new(HashMap::new()),
            #[cfg(all(debug_assertions, target_os = "android"))]
            preview_token_file,
        })
    }

    fn endpoint(&self, path: &str) -> Result<Url, &'static str> {
        self.origin
            .as_ref()
            .ok_or("not-configured")?
            .join(path)
            .map_err(|_| "not-configured")
    }

    fn request(&self, method: Method, url: Url) -> RequestBuilder {
        let request = self.client.request(method, url);
        #[cfg(all(debug_assertions, target_os = "android"))]
        {
            use reqwest::header::HeaderValue;
            let token = self
                .preview_token_file
                .as_ref()
                .and_then(|path| std::fs::read_to_string(path).ok())
                .and_then(|token| HeaderValue::from_str(token.trim()).ok());
            if let Some(mut token) = token {
                token.set_sensitive(true);
                return request.header("x-vercel-trusted-oidc-idp-token", token);
            }
        }
        request
    }

    async fn post_response(&self, path: &str, body: Value) -> Result<Response, &'static str> {
        let endpoint = self.endpoint(path)?;
        let origin = endpoint.origin().ascii_serialization();
        self.request(Method::POST, endpoint)
            .header("Origin", origin)
            .json(&body)
            .send()
            .await
            .map_err(|_| "connection")
    }

    async fn post(&self, path: &str, body: Value) -> Result<Response, &'static str> {
        check_response(self.post_response(path, body).await?).await
    }

    async fn cancellable<T>(
        &self,
        id: Uuid,
        request: impl Future<Output = Result<T, &'static str>>,
    ) -> Result<T, &'static str> {
        let (handle, registration) = AbortHandle::new_pair();
        {
            let mut requests = self.requests.lock().map_err(|_| "service")?;
            if requests.contains_key(&id) {
                return Err("invalid-request");
            }
            requests.insert(id, handle);
        }
        let result = Abortable::new(request, registration).await;
        self.requests.lock().map_err(|_| "service")?.remove(&id);
        result.map_err(|_| "cancelled")?
    }
}

fn preview_access_denied(response: &Response) -> bool {
    if !is_preview_origin(response.url()) {
        return false;
    }
    if response.status().is_redirection() {
        return response
            .headers()
            .get(LOCATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| Url::parse(value).ok())
            .is_some_and(|target| {
                target.scheme() == "https"
                    && target.host_str() == Some("vercel.com")
                    && target.path() == "/sso-api"
            });
    }
    matches!(
        response.status(),
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN
    ) && response
        .headers()
        .get(CONTENT_TYPE)
        .is_some_and(|value| value.as_bytes().starts_with(b"text/html"))
}

async fn check_response(response: Response) -> Result<Response, &'static str> {
    if preview_access_denied(&response) {
        return Err("preview-access");
    }
    match response.status() {
        status if status.is_success() => Ok(response),
        StatusCode::UNAUTHORIZED => {
            let body = response.json::<Value>().await.ok();
            match body.as_ref().and_then(|body| body["error"].as_str()) {
                Some("code") => Err("code"),
                Some("login") => Err("login"),
                _ => Err("service"),
            }
        }
        StatusCode::BAD_REQUEST => Err("invalid-request"),
        StatusCode::CONFLICT => {
            let body = response.json::<Value>().await.ok();
            match body.as_ref().and_then(|body| body["error"].as_str()) {
                Some("voice_pending") => Err("voice-pending"),
                Some("voice_archive_full") => Err("voice-archive-full"),
                Some("archive_full") => Err("archive-full"),
                _ => Err("conversation-changed"),
            }
        }
        StatusCode::NOT_FOUND => {
            let body = response.json::<Value>().await.ok();
            match body.as_ref().and_then(|body| body["error"].as_str()) {
                Some("voice_clip_missing") => Err("voice-clip-missing"),
                _ => Err("not-configured"),
            }
        }
        StatusCode::TOO_MANY_REQUESTS => {
            let body = response.json::<Value>().await.ok();
            match body.as_ref().and_then(|body| body["error"].as_str()) {
                Some("po_exhausted") => Err("po-exhausted"),
                Some("reply_in_progress") => Err("reply-in-progress"),
                _ => Err("limit"),
            }
        }
        _ => Err("service"),
    }
}

#[tauri::command]
pub async fn companion_reply(
    app: AppHandle,
    state: State<'_, Companion>,
    request_id: String,
    messages: Vec<Message>,
    emotions: Option<Vec<EmotionOption>>,
    narrate: Option<bool>,
    remember: Option<bool>,
    summarize: Option<bool>,
    summary: Option<String>,
    stream: bool,
    updates: Channel<Value>,
    voice_profile_id: Option<String>,
    character_id: Option<String>,
) -> Result<Reply, &'static str> {
    let id = Uuid::parse_str(&request_id).map_err(|_| "invalid-request")?;
    state.restore_session(&app).await?;
    state
        .cancellable(id, async {
            let body = ChatRequest {
                emotions: emotions.unwrap_or_default(),
                messages,
                narrate: narrate.filter(|enabled| *enabled),
                remember,
                summarize,
                stream: stream.then_some(true),
                summary,
                timed_voice: (narrate == Some(true)).then_some(true),
                voice_profile_id,
                voice_context: character_id
                    .map(|character| json!({ "characterId": character, "clipId": id })),
            };
            let response = state.post("v1/chat", json!(body)).await?;
            read_reply(response, updates, narrate == Some(true)).await
        })
        .await
}

#[tauri::command]
pub async fn companion_replay_voice(
    app: AppHandle,
    state: State<'_, Companion>,
    request_id: String,
    clip_id: String,
    voice_profile_id: Option<String>,
    emotions: Vec<EmotionOption>,
    updates: Channel<Value>,
) -> Result<Reply, &'static str> {
    let id = Uuid::parse_str(&request_id).map_err(|_| "invalid-request")?;
    state.restore_session(&app).await?;
    state
        .cancellable(id, async {
            let response = state
                .post(
                    "v1/voice/replay",
                    json!({
                        "clipId": clip_id,
                        "voiceProfileId": voice_profile_id,
                        "emotions": emotions,
                    }),
                )
                .await?;
            read_reply(response, updates, true).await
        })
        .await
}

#[tauri::command]
pub async fn companion_cloud_voice(
    app: AppHandle,
    state: State<'_, Companion>,
    request_id: String,
    text: String,
    voice_profile_id: Option<String>,
) -> Result<IpcResponse, &'static str> {
    const MAXIMUM_AUDIO_BYTES: usize = 2_000_000;
    let id = Uuid::parse_str(&request_id).map_err(|_| "invalid-request")?;
    state.restore_session(&app).await?;
    state
        .cancellable(id, async {
            let mut response = state
                .post(
                    "v1/voice",
                    json!({ "text": text, "voiceProfileId": voice_profile_id }),
                )
                .await?;
            let mut pcm = Vec::new();
            while let Some(chunk) = response.chunk().await.map_err(|_| "connection")? {
                if pcm.len() + chunk.len() > MAXIMUM_AUDIO_BYTES {
                    return Err("service");
                }
                pcm.extend_from_slice(&chunk);
            }
            if pcm.is_empty() || !pcm.len().is_multiple_of(2) {
                return Err("service");
            }
            Ok(IpcResponse::new(pcm))
        })
        .await
}

#[tauri::command]
pub async fn companion_voice_catalog(
    app: AppHandle,
    state: State<'_, Companion>,
) -> Result<Value, &'static str> {
    state
        .account_request(&app, "v1/voice", Method::GET, &[], None)
        .await?
        .json()
        .await
        .map_err(|_| "service")
}

#[tauri::command]
pub fn companion_cancel(
    state: State<'_, Companion>,
    request_id: String,
) -> Result<(), &'static str> {
    let id = Uuid::parse_str(&request_id).map_err(|_| "invalid-request")?;
    if let Some(handle) = state.requests.lock().map_err(|_| "service")?.get(&id) {
        handle.abort();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn companion_origin_keeps_api_prefix_when_joining_endpoints() {
        for value in ["https://poffo.io/api", "https://poffo.io/api/"] {
            let origin = parse_origin(value).unwrap();
            assert_eq!(
                origin.join("v1/auth/code").unwrap().as_str(),
                "https://poffo.io/api/v1/auth/code"
            );
            assert_eq!(origin.origin().ascii_serialization(), "https://poffo.io");
        }
    }

    #[test]
    fn companion_origin_rejects_credentials_unknown_paths_and_untrusted_cleartext() {
        assert!(parse_origin("https://companion.example").is_some());
        assert!(parse_origin("http://companion.example").is_none());
        assert!(parse_origin("https://companion.example:8443/v1").is_none());
        assert!(parse_origin("https://example@companion.example").is_none());
    }
}
