use super::{check_response, Companion};
use crate::session_storage::{self, StoredSession};
use reqwest::{header::SET_COOKIE, Method, Response, StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, State};

const SESSION_COOKIE: &str = "__Secure-neon-auth.session_token=";

fn session_cookie(value: &str) -> Option<&str> {
    let cookie = value.split(';').next()?;
    cookie
        .strip_prefix(SESSION_COOKIE)
        .filter(|token| !token.is_empty())?;
    Some(value)
}

fn cookie_for_origin<'a>(session: &'a StoredSession, origin: &Url) -> Option<&'a str> {
    if origin.as_str() != session.origin {
        return None;
    }
    session_cookie(&session.cookie)
}

#[derive(Deserialize, Serialize)]
struct AccountPo {
    remaining: Option<f64>,
}

#[derive(Deserialize, Serialize)]
pub struct AccountProfile {
    email: Option<String>,
    #[serde(rename = "archiveScope", skip_serializing_if = "Option::is_none")]
    archive_scope: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    po: Option<AccountPo>,
}

fn archive_scope(origin: &Url, email: &str) -> String {
    format!("{origin}|{}", email.trim().to_lowercase())
}

impl Companion {
    async fn restore(&self, app: &AppHandle, restored: &mut bool) -> Result<(), &'static str> {
        if *restored {
            return Ok(());
        }
        if let (Some(origin), Ok(endpoint), Some(session)) = (
            &self.origin,
            self.endpoint("v1/auth/sign-in"),
            session_storage::read(app).await?,
        ) {
            if let Some(cookie) = cookie_for_origin(&session, origin) {
                self.cookies.add_cookie_str(cookie, &endpoint);
            }
        }
        *restored = true;
        Ok(())
    }

    pub(super) async fn restore_session(&self, app: &AppHandle) -> Result<(), &'static str> {
        let mut restored = self.restored.lock().await;
        self.restore(app, &mut restored).await
    }

    pub(super) async fn account_request(
        &self,
        app: &AppHandle,
        path: &str,
        method: Method,
        query: &[(&str, String)],
        body: Option<Value>,
    ) -> Result<Response, &'static str> {
        let _account = self.account_operation.lock().await;
        self.restore_session(app).await?;
        let mut endpoint = self.endpoint(path)?;
        if !query.is_empty() {
            endpoint.query_pairs_mut().extend_pairs(query);
        }
        let origin = endpoint.origin().ascii_serialization();
        let request = self.request(method, endpoint).header("Origin", origin);
        let request = match body {
            Some(body) => request.json(&body),
            None => request,
        };
        let response = request.send().await.map_err(|_| "connection")?;
        check_response(response).await
    }
}

#[tauri::command]
pub async fn companion_saved_archive_scope(
    app: AppHandle,
    state: State<'_, Companion>,
) -> Result<Option<String>, &'static str> {
    let Some(origin) = state.origin.as_ref() else {
        return Ok(None);
    };
    Ok(session_storage::read(&app)
        .await?
        .filter(|session| cookie_for_origin(session, origin).is_some())
        .and_then(|session| session.email)
        .map(|email| archive_scope(origin, &email)))
}

#[tauri::command]
pub async fn companion_account(
    app: AppHandle,
    state: State<'_, Companion>,
) -> Result<Option<AccountProfile>, &'static str> {
    let _account = state.account_operation.lock().await;
    state.restore_session(&app).await?;
    let response = state
        .request(Method::GET, state.endpoint("v1/account")?)
        .send()
        .await
        .map_err(|_| "connection")?;
    match check_response(response).await {
        Ok(response) => {
            let mut account: AccountProfile = response.json().await.map_err(|_| "service")?;
            if account.email.is_none() {
                let stored = session_storage::read(&app).await?;
                account.email = stored
                    .filter(|session| {
                        state
                            .origin
                            .as_ref()
                            .is_some_and(|origin| cookie_for_origin(session, origin).is_some())
                    })
                    .and_then(|session| session.email);
            }
            account.archive_scope = account.email.as_deref().and_then(|email| {
                state
                    .origin
                    .as_ref()
                    .map(|origin| archive_scope(origin, email))
            });
            Ok(Some(account))
        }
        Err("login") => {
            let saved = session_storage::read(&app).await?;
            let expired = saved.as_ref().is_some_and(|session| {
                state
                    .origin
                    .as_ref()
                    .is_some_and(|origin| cookie_for_origin(session, origin).is_some())
            });
            if expired {
                session_storage::write(&app, None).await?;
                return Err("session-expired");
            }
            Ok(None)
        }
        Err(error) => Err(error),
    }
}

#[tauri::command]
pub async fn companion_request_code(
    state: State<'_, Companion>,
    email: String,
) -> Result<Value, &'static str> {
    let response = state
        .post_response("v1/auth/code", json!({ "email": email.trim() }))
        .await?;
    if response.status() == StatusCode::TOO_MANY_REQUESTS {
        let retry_after = response
            .headers()
            .get(reqwest::header::RETRY_AFTER)
            .and_then(|header| header.to_str().ok())
            .map(str::to_owned);
        let body = response.json::<Value>().await.ok();
        let status = match body.as_ref().and_then(|body| body["reason"].as_str()) {
            Some("recent_code") => "recent_code",
            Some("delivery_pending") => "delivery_pending",
            _ => "limit",
        };
        return Ok(json!({"status": status, "retryAfter": retry_after}));
    }
    check_response(response).await?;
    Ok(json!({"status": "sent"}))
}

#[tauri::command]
pub async fn companion_sign_in(
    app: AppHandle,
    state: State<'_, Companion>,
    email: String,
    otp: String,
) -> Result<AccountProfile, &'static str> {
    let _account = state.account_operation.lock().await;
    let mut restored = state.restored.lock().await;
    let email = email.trim().to_lowercase();
    let response = state
        .post(
            "v1/auth/sign-in",
            json!({ "email": email, "otp": otp.trim() }),
        )
        .await?;
    let cookie = response
        .headers()
        .get_all(SET_COOKIE)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .find_map(session_cookie)
        .ok_or("service")?;
    let origin = state.origin.as_ref().ok_or("not-configured")?;
    *restored = true;
    session_storage::write(
        &app,
        Some(StoredSession {
            origin: origin.to_string(),
            cookie: cookie.to_owned(),
            email: Some(email.clone()),
        }),
    )
    .await?;
    Ok(AccountProfile {
        archive_scope: Some(archive_scope(origin, &email)),
        email: Some(email),
        po: None,
    })
}

#[tauri::command]
pub async fn companion_sign_out(
    app: AppHandle,
    state: State<'_, Companion>,
) -> Result<(), &'static str> {
    let _account = state.account_operation.lock().await;
    let mut restored = state.restored.lock().await;
    state.restore(&app, &mut restored).await?;
    state.post("v1/auth/sign-out", json!({})).await?;
    session_storage::write(&app, None).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::companion::parse_origin;
    use reqwest::cookie::{CookieStore, Jar};

    #[test]
    fn restored_cookie_applies_only_to_the_saved_origin_and_api_path() {
        let origin = parse_origin("https://poffo.io/api").unwrap();
        let value =
            format!("{SESSION_COOKIE}test; Path=/api/v1; Secure; HttpOnly; SameSite=Strict");
        let session = StoredSession {
            origin: origin.to_string(),
            cookie: value,
            email: None,
        };
        let restored: StoredSession =
            serde_json::from_str(&serde_json::to_string(&session).unwrap()).unwrap();
        assert!(restored.email.is_none());
        assert!(cookie_for_origin(
            &restored,
            &parse_origin("https://other.example/api").unwrap()
        )
        .is_none());
        let jar = Jar::default();
        jar.add_cookie_str(
            cookie_for_origin(&restored, &origin).unwrap(),
            &origin.join("v1/auth/sign-in").unwrap(),
        );
        assert_eq!(
            jar.cookies(&origin.join("v1/account").unwrap())
                .unwrap()
                .to_str()
                .unwrap(),
            format!("{SESSION_COOKIE}test")
        );
        assert!(jar.cookies(&origin.join("../about").unwrap()).is_none());
        assert!(session_cookie("setting=standard").is_none());
        assert!(session_cookie("__Secure-neon-auth.session_token=; Max-Age=0").is_none());
    }
}
