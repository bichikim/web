use super::ensure_local_webview as ensure_local;
use base64::{engine::general_purpose::STANDARD, Engine};
use jni::{
    objects::{JByteArray, JObject},
    sys::{jboolean, jint, jlong, JNI_FALSE, JNI_TRUE},
    JNIEnv,
};
use ndk::native_window::NativeWindow;
use poffo_gpu::android::{self, AndroidPlayer};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, AtomicI32, AtomicI64, Ordering},
        mpsc, Arc, LazyLock, Mutex,
    },
};
use tauri::{
    ipc::{InvokeBody, Request, Response},
    plugin::{PluginHandle, TauriPlugin},
    Manager, State, Wry,
};

type Reply = tauri::async_runtime::Sender<Result<Vec<u8>, String>>;

enum Message {
    Playback(android::Playback, Vec<u8>, Reply),
    Present(android::Draw, Vec<u8>, Reply),
    Redraw(android::Target, bool, Reply),
    Rebind(NativeWindow),
    StageColors([[f32; 4]; 2], Reply),
    StagePicture(Option<android::StagePicture>, Reply),
    BackdropBlur(android::BackdropBlurLayout, Reply),
    Vsync,
}

#[derive(Default)]
struct FrameSignal {
    time: AtomicI64,
    queued: AtomicBool,
    closed: AtomicBool,
    available: AtomicBool,
    drawing: Mutex<()>,
}

#[derive(Default)]
struct Surface {
    window: Option<NativeWindow>,
    commands: Option<mpsc::Sender<Message>>,
    signal: Arc<FrameSignal>,
    staged: Option<(u32, Vec<u8>)>,
}

static SURFACES: LazyLock<Mutex<HashMap<i32, Surface>>> = LazyLock::new(Mutex::default);
static NEXT_SURFACE: AtomicI32 = AtomicI32::new(1);
const PACKET_PREFIX: usize = 8;
const MAX_STAGED_BYTES: i32 = 96 * 1024 * 1024;

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_pomofi_poffocompanion_PuppetSurfacePlugin_stagePacket(
    env: JNIEnv<'_>,
    _plugin: JObject<'_>,
    packet: JByteArray<'_>,
) -> jboolean {
    if !matches!(env.get_array_length(&packet), Ok(8..=MAX_STAGED_BYTES)) {
        return JNI_FALSE;
    }
    let Ok(bytes) = env.convert_byte_array(&packet) else {
        return JNI_FALSE;
    };
    let id = i32::from_le_bytes(bytes[..4].try_into().unwrap());
    let token = u32::from_le_bytes(bytes[4..PACKET_PREFIX].try_into().unwrap());
    let mut surfaces = SURFACES.lock().unwrap();
    let Some(surface) = surfaces.get_mut(&id) else {
        return JNI_FALSE;
    };
    surface.staged = Some((token, bytes));
    JNI_TRUE
}

fn remove_surface(id: i32) {
    let surface = SURFACES.lock().unwrap().remove(&id);
    if let Some(surface) = surface {
        surface.signal.closed.store(true, Ordering::Release);
        // SurfaceHolder requires the last in-flight draw to finish before destruction returns.
        let _draw = surface.signal.drawing.lock().unwrap();
    }
}

pub struct PuppetSurfacePlugin(PluginHandle<Wry>);

pub fn init() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("puppet-android-surface")
        .setup(|app, api| {
            let plugin =
                api.register_android_plugin("io.pomofi.poffocompanion", "PuppetSurfacePlugin")?;
            app.manage(PuppetSurfacePlugin(plugin));
            Ok(())
        })
        .build()
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_pomofi_poffocompanion_PuppetSurfacePlugin_surfaceAvailable(
    env: JNIEnv<'_>,
    _plugin: JObject<'_>,
    id: jint,
    surface: JObject<'_>,
) -> jboolean {
    // The SurfaceHolder callback lends a live Java Surface. NDK retains its own reference.
    let Some(window) = (unsafe {
        NativeWindow::from_surface(env.get_native_interface().cast(), surface.as_raw().cast())
    }) else {
        return JNI_FALSE;
    };
    let mut surfaces = SURFACES.lock().unwrap();
    let Some(entry) = surfaces.get_mut(&id) else {
        return JNI_FALSE;
    };
    if let Some(commands) = &entry.commands {
        if commands.send(Message::Rebind(window.clone())).is_err() {
            return JNI_FALSE;
        }
    } else {
        entry.signal.available.store(true, Ordering::Release);
    }
    entry.window = Some(window);
    JNI_TRUE
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_pomofi_poffocompanion_PuppetSurfacePlugin_surfaceUnavailable(
    _env: JNIEnv<'_>,
    _plugin: JObject<'_>,
    id: jint,
) {
    let signal = {
        let mut surfaces = SURFACES.lock().unwrap();
        let Some(entry) = surfaces.get_mut(&id) else {
            return;
        };
        entry.signal.available.store(false, Ordering::Release);
        entry.window = None;
        Arc::clone(&entry.signal)
    };
    let _draw = signal.drawing.lock().unwrap();
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_pomofi_poffocompanion_PuppetSurfacePlugin_surfaceDisposed(
    _env: JNIEnv<'_>,
    _plugin: JObject<'_>,
    id: jint,
) {
    remove_surface(id);
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_io_pomofi_poffocompanion_PuppetSurfacePlugin_frameTick(
    _env: JNIEnv<'_>,
    _plugin: JObject<'_>,
    id: jint,
    time: jlong,
) {
    let surfaces = SURFACES.lock().unwrap();
    let Some(entry) = surfaces.get(&id) else {
        return;
    };
    let Some(commands) = &entry.commands else {
        return;
    };
    if !entry.signal.available.load(Ordering::Acquire) {
        return;
    }
    entry.signal.time.store(time, Ordering::Release);
    if !entry.signal.queued.swap(true, Ordering::AcqRel) {
        let _ = commands.send(Message::Vsync);
    }
}

#[derive(Deserialize, Serialize)]
pub struct Placement {
    left: i32,
    top: i32,
    width: u32,
    height: u32,
    backing: [u32; 2],
}

#[tauri::command]
pub async fn puppet_android_attach(
    caller: tauri::Webview,
    plugin: State<'_, PuppetSurfacePlugin>,
    placement: Placement,
    background: [u8; 3],
    dark: bool,
) -> Result<i32, String> {
    ensure_local(&caller)?;
    let id = NEXT_SURFACE.fetch_add(1, Ordering::Relaxed);
    SURFACES.lock().unwrap().insert(id, Surface::default());
    let result = plugin
        .0
        .run_mobile_plugin_async::<()>(
            "attach",
            serde_json::json!({"id":id, "placement":placement, "background":background, "dark":dark}),
        )
        .await;
    if let Err(error) = result {
        SURFACES.lock().unwrap().remove(&id);
        return Err(error.to_string());
    }
    Ok(id)
}

#[tauri::command]
pub async fn puppet_android_position(
    caller: tauri::Webview,
    plugin: State<'_, PuppetSurfacePlugin>,
    id: i32,
    placement: Placement,
    synchronize: Option<bool>,
) -> Result<(), String> {
    ensure_local(&caller)?;
    plugin
        .0
        .run_mobile_plugin_async(
            "position",
            serde_json::json!({"id":id, "placement":placement, "synchronize":synchronize.unwrap_or(false)}),
        )
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn puppet_android_rate(
    caller: tauri::Webview,
    plugin: State<'_, PuppetSurfacePlugin>,
    id: i32,
    rate: u32,
) -> Result<(), String> {
    ensure_local(&caller)?;
    plugin
        .0
        .run_mobile_plugin_async("frameRate", serde_json::json!({"id":id,"rate":rate}))
        .await
        .map_err(|error| error.to_string())
}

#[derive(Deserialize)]
struct Header<T> {
    id: i32,
    #[serde(flatten)]
    operation: T,
}

fn packet<T: serde::de::DeserializeOwned>(
    request: &Request<'_>,
) -> Result<(Header<T>, Vec<u8>), String> {
    let InvokeBody::Json(body) = request.body() else {
        return Err("The Android Puppet surface requires a packet".into());
    };
    if let Some(staged) = body.get("staged") {
        #[derive(Deserialize)]
        struct Transfer {
            id: i32,
            token: u32,
        }
        let Transfer { id, token } =
            serde_json::from_value(staged.clone()).map_err(|error| error.to_string())?;
        let (_, mut bytes) = SURFACES
            .lock()
            .unwrap()
            .get_mut(&id)
            .and_then(|surface| surface.staged.take_if(|(pending, _)| *pending == token))
            .ok_or("The staged Puppet packet was not found")?;
        let (header, content) = android::packet::read::<Header<T>>(&bytes[PACKET_PREFIX..])?;
        if header.id != id {
            return Err("The staged Puppet packet has a different surface".into());
        }
        let start = bytes.len() - content.len();
        bytes.drain(..start);
        return Ok((header, bytes));
    }
    let text = body
        .get("packet")
        .and_then(serde_json::Value::as_str)
        .ok_or("Missing Android Puppet packet")?;
    let decoded = STANDARD.decode(text).map_err(|error| error.to_string())?;
    let (header, bytes) = android::packet::read(&decoded)?;
    Ok((header, bytes.to_vec()))
}

#[tauri::command]
pub async fn puppet_android_open(
    caller: tauri::Webview,
    request: Request<'_>,
) -> Result<(), String> {
    ensure_local(&caller)?;
    let (Header { id, operation }, bytes) = packet::<android::Open>(&request)?;
    let (send, receive) = mpsc::channel();
    let (window, signal) = {
        let mut surfaces = SURFACES.lock().unwrap();
        let entry = surfaces
            .get_mut(&id)
            .ok_or("The Puppet surface was destroyed")?;
        if entry.commands.is_some() {
            return Err("The Puppet surface is already open".into());
        }
        let window = entry
            .window
            .clone()
            .ok_or("The Puppet surface is unavailable")?;
        entry.commands = Some(send);
        (window, Arc::clone(&entry.signal))
    };
    let (opened, ready) = tauri::async_runtime::channel(1);
    std::thread::Builder::new()
        .name("Puppet Android".into())
        .spawn(move || {
            let boot =
                tauri::async_runtime::block_on(AndroidPlayer::open(window, operation, bytes));
            let mut player = match boot {
                Ok(player) => {
                    if opened.blocking_send(Ok(())).is_err() {
                        return;
                    }
                    player
                }
                Err(error) => {
                    let _ = opened.blocking_send(Err(error));
                    return;
                }
            };
            let mut failure: Option<String> = None;
            while let Ok(message) = receive.recv() {
                let draws = match &message {
                    Message::Playback(operation, ..) => operation.target.is_some(),
                    Message::Present(..) | Message::Vsync | Message::Rebind(..) => true,
                    Message::Redraw(_, synchronize, _) => *synchronize,
                    Message::BackdropBlur(..)
                    | Message::StageColors(..)
                    | Message::StagePicture(..) => false,
                };
                let _draw = draws.then(|| signal.drawing.lock().unwrap());
                if signal.closed.load(Ordering::Acquire) {
                    break;
                }
                let available = signal.available.load(Ordering::Acquire);
                match message {
                    Message::Playback(operation, bytes, response) => {
                        let result = match &failure {
                            Some(error) => Err(error.clone()),
                            None => player.playback(operation, &bytes, available),
                        };
                        let _ = response.blocking_send(result);
                    }
                    Message::Present(operation, bytes, response) => {
                        let result = if available {
                            player.present(operation, &bytes)
                        } else {
                            Ok(())
                        };
                        let _ = response.blocking_send(result.map(|()| Vec::new()));
                    }
                    Message::Redraw(target, synchronize, response) => {
                        let result = if synchronize && available {
                            player.redraw_resized(&target)
                        } else {
                            player.redraw(&target)
                        };
                        let _ = response.blocking_send(result.map(|()| Vec::new()));
                    }
                    Message::BackdropBlur(layout, response) => {
                        let _ = response
                            .blocking_send(player.set_backdrop_blur(layout).map(|()| Vec::new()));
                    }
                    Message::StageColors(colors, response) => {
                        player.set_stage_colors(colors);
                        let _ = response.blocking_send(Ok(Vec::new()));
                    }
                    Message::StagePicture(picture, response) => {
                        player.set_stage_picture(picture);
                        let _ = response.blocking_send(Ok(Vec::new()));
                    }
                    Message::Vsync => {
                        signal.queued.store(false, Ordering::Release);
                        if available {
                            failure = failure.or_else(|| {
                                player.vsync(signal.time.load(Ordering::Acquire)).err()
                            });
                        }
                    }
                    Message::Rebind(window) => {
                        let result = player.rebind(window.clone());
                        let surfaces = SURFACES.lock().unwrap();
                        let current = surfaces.get(&id).and_then(|entry| entry.window.as_ref());
                        if current == Some(&window) {
                            signal.available.store(result.is_ok(), Ordering::Release);
                            failure = result.err();
                        }
                    }
                }
            }
        })
        .map_err(|error| error.to_string())?;
    let mut ready = ready;
    ready
        .recv()
        .await
        .ok_or_else(|| "The Puppet render thread stopped during startup".to_owned())?
}

async fn dispatch(id: i32, message: impl FnOnce(Reply) -> Message) -> Result<Response, String> {
    let (reply, mut result) = tauri::async_runtime::channel(1);
    {
        let surfaces = SURFACES.lock().unwrap();
        let commands = surfaces
            .get(&id)
            .and_then(|surface| surface.commands.as_ref())
            .ok_or("The Puppet render surface is closed")?;
        commands
            .send(message(reply))
            .map_err(|_| "The Puppet render thread is closed")?;
    }
    result
        .recv()
        .await
        .ok_or_else(|| "The Puppet render thread stopped".to_owned())?
        .map(Response::new)
}

#[tauri::command]
pub async fn puppet_android_play(
    caller: tauri::Webview,
    request: Request<'_>,
) -> Result<Response, String> {
    ensure_local(&caller)?;
    let (Header { id, operation }, bytes) = packet::<android::Playback>(&request)?;
    dispatch(id, |reply| Message::Playback(operation, bytes, reply)).await
}

#[tauri::command]
pub async fn puppet_android_present(
    caller: tauri::Webview,
    request: Request<'_>,
) -> Result<Response, String> {
    ensure_local(&caller)?;
    let (Header { id, operation }, bytes) = packet::<android::Draw>(&request)?;
    dispatch(id, |reply| Message::Present(operation, bytes, reply)).await
}

#[tauri::command]
pub async fn puppet_android_redraw(
    caller: tauri::Webview,
    plugin: State<'_, PuppetSurfacePlugin>,
    id: i32,
    target: android::Target,
    synchronize: Option<bool>,
) -> Result<Response, String> {
    ensure_local(&caller)?;
    let synchronize = synchronize.unwrap_or(false);
    let backing = target.size();
    let result = dispatch(id, |reply| Message::Redraw(target, synchronize, reply)).await;
    if synchronize {
        let acknowledgement = plugin
            .0
            .run_mobile_plugin_async::<()>(
                "finishRedraw",
                serde_json::json!({"id":id, "backing":backing}),
            )
            .await;
        if let Err(error) = acknowledgement {
            return result.and(Err(error.to_string()));
        }
    }
    result
}

#[tauri::command]
pub async fn puppet_android_backdrop_blur(
    caller: tauri::Webview,
    id: i32,
    layout: android::BackdropBlurLayout,
) -> Result<Response, String> {
    ensure_local(&caller)?;
    dispatch(id, |reply| Message::BackdropBlur(layout, reply)).await
}

#[tauri::command]
pub async fn puppet_android_stage_colors(
    caller: tauri::Webview,
    plugin: State<'_, PuppetSurfacePlugin>,
    id: i32,
    background: [u8; 3],
    backdrop: [[f32; 4]; 2],
    dark: bool,
) -> Result<(), String> {
    ensure_local(&caller)?;
    if !backdrop
        .iter()
        .flatten()
        .all(|value| (0.0..=1.0).contains(value))
    {
        return Err("Invalid Puppet stage colors".into());
    }
    dispatch(id, |reply| Message::StageColors(backdrop, reply)).await?;
    plugin
        .0
        .run_mobile_plugin_async(
            "setStageBackground",
            serde_json::json!({ "id": id, "background": background, "dark": dark }),
        )
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn puppet_android_stage_picture(
    caller: tauri::Webview,
    request: Request<'_>,
) -> Result<Response, String> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Picture {
        position_x: f32,
    }

    ensure_local(&caller)?;
    let (Header { id, operation }, bytes) = packet::<Picture>(&request)?;
    let picture = if bytes.is_empty() {
        None
    } else {
        Some(
            tauri::async_runtime::spawn_blocking(move || {
                android::StagePicture::decode(&bytes, operation.position_x)
            })
            .await
            .map_err(|error| error.to_string())??,
        )
    };
    dispatch(id, |reply| Message::StagePicture(picture, reply)).await
}

#[tauri::command]
pub async fn puppet_android_close(
    caller: tauri::Webview,
    plugin: State<'_, PuppetSurfacePlugin>,
    id: i32,
) -> Result<(), String> {
    ensure_local(&caller)?;
    remove_surface(id);
    plugin
        .0
        .run_mobile_plugin_async("detach", serde_json::json!({"id":id}))
        .await
        .map_err(|error| error.to_string())
}
