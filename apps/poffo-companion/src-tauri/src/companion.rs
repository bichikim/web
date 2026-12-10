use futures_util::future::{AbortHandle, Abortable};
use reqwest::{redirect::Policy, Client, Response, StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::HashMap, sync::Mutex, time::Duration};
use tauri::State;
use uuid::Uuid;

const API_ORIGIN: &str = match option_env!("POFFO_COMPANION_API_ORIGIN") {
    Some(origin) => origin,
    None => "https://poffo.io/api",
};

pub struct Companion {
    requests: Mutex<HashMap<Uuid, AbortHandle>>,
    client: Client,
    origin: Option<Url>,
}

#[derive(Deserialize, Serialize)]
pub struct Message {
    content: String,
    role: String,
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

#[derive(Deserialize, Serialize)]
struct ReplySegment {
    text: String,
    emotion: Option<String>,
}

#[derive(Deserialize, Serialize)]
pub struct Reply {
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    segments: Option<Vec<ReplySegment>>,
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

impl Companion {
    pub fn new() -> Result<Self, reqwest::Error> {
        let roots =
            rustls::RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
        let tls = rustls::ClientConfig::builder_with_provider(
            rustls::crypto::aws_lc_rs::default_provider().into(),
        )
        .with_safe_default_protocol_versions()
        .expect("Rustls provider does not support the default TLS versions")
        .with_root_certificates(roots)
        .with_no_client_auth();
        let client = Client::builder()
            .tls_backend_preconfigured(tls)
            .cookie_store(true)
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(70))
            .redirect(Policy::none())
            .build()?;
        Ok(Self {
            client,
            origin: parse_origin(API_ORIGIN),
            requests: Mutex::new(HashMap::new()),
        })
    }

    fn endpoint(&self, path: &str) -> Result<Url, &'static str> {
        self.origin
            .as_ref()
            .ok_or("not-configured")?
            .join(path)
            .map_err(|_| "not-configured")
    }

    async fn post(&self, path: &str, body: Value) -> Result<Response, &'static str> {
        let endpoint = self.endpoint(path)?;
        let origin = endpoint.origin().ascii_serialization();
        let response = self
            .client
            .post(endpoint)
            .header("Origin", origin)
            .json(&body)
            .send()
            .await
            .map_err(|_| "connection")?;
        check_response(response).await
    }
}

async fn check_response(response: Response) -> Result<Response, &'static str> {
    match response.status() {
        status if status.is_success() => Ok(response),
        StatusCode::UNAUTHORIZED => {
            let body = response.json::<Value>().await.ok();
            if body.as_ref().and_then(|body| body["error"].as_str()) == Some("code") {
                Err("code")
            } else {
                Err("login")
            }
        }
        StatusCode::BAD_REQUEST => Err("invalid-request"),
        StatusCode::NOT_FOUND => Err("not-configured"),
        StatusCode::TOO_MANY_REQUESTS => Err("limit"),
        _ => Err("service"),
    }
}

#[tauri::command]
pub async fn companion_signed_in(state: State<'_, Companion>) -> Result<bool, &'static str> {
    let response = state
        .client
        .get(state.endpoint("v1/account")?)
        .send()
        .await
        .map_err(|_| "connection")?;
    match check_response(response).await {
        Ok(_) => Ok(true),
        Err("login") => Ok(false),
        Err(error) => Err(error),
    }
}

#[tauri::command]
pub async fn companion_request_code(
    state: State<'_, Companion>,
    email: String,
) -> Result<(), &'static str> {
    state
        .post("v1/auth/code", json!({ "email": email.trim() }))
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn companion_sign_in(
    state: State<'_, Companion>,
    email: String,
    otp: String,
) -> Result<(), &'static str> {
    state
        .post(
            "v1/auth/sign-in",
            json!({ "email": email.trim(), "otp": otp.trim() }),
        )
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn companion_sign_out(state: State<'_, Companion>) -> Result<(), &'static str> {
    state.post("v1/auth/sign-out", json!({})).await?;
    Ok(())
}

#[tauri::command]
pub async fn companion_reply(
    state: State<'_, Companion>,
    request_id: String,
    messages: Vec<Message>,
    emotions: Option<Vec<EmotionOption>>,
) -> Result<Reply, &'static str> {
    let id = Uuid::parse_str(&request_id).map_err(|_| "invalid-request")?;
    let (handle, registration) = AbortHandle::new_pair();
    {
        let mut requests = state.requests.lock().map_err(|_| "service")?;
        if requests.contains_key(&id) {
            return Err("invalid-request");
        }
        requests.insert(id, handle);
    }
    let result = Abortable::new(
        async {
            let response = state
                .post(
                    "v1/chat",
                    json!({ "messages": messages, "emotions": emotions.unwrap_or_default() }),
                )
                .await?;
            response.json::<Reply>().await.map_err(|_| "service")
        },
        registration,
    )
    .await;
    state.requests.lock().map_err(|_| "service")?.remove(&id);
    result.map_err(|_| "cancelled")?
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
