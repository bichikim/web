mod input;
mod preview;
mod scene;
mod script;

#[cfg(target_arch = "wasm32")]
mod allocator;
#[cfg(target_arch = "wasm32")]
mod hot_reload;
#[cfg(target_arch = "wasm32")]
pub use hot_reload::{reload_preview_asset, replace_preview_script};

use std::{cell::RefCell, rc::Rc};

use bevy::{
    app::{AppExit, SceneSpawnerSystems},
    prelude::*,
    tasks::IoTaskPool,
    window::{ExitSystems, WindowCloseRequested},
};
pub use input::Action;
use script::{GameScript, ScriptHandle};

#[cfg(target_arch = "wasm32")]
#[derive(Clone)]
enum ScriptSession {
    Running(ScriptHandle),
    Stopped(Result<(), String>),
}

thread_local! {
    static PREVIEW_REQUESTS: RefCell<Option<preview::Requests>> = const { RefCell::new(None) };
}

#[cfg(target_arch = "wasm32")]
thread_local! {
    static ACTIVE_SCRIPT: RefCell<Option<ScriptSession>> = const { RefCell::new(None) };
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub async fn stop() -> Result<(), String> {
    let session = ACTIVE_SCRIPT.with(|active| active.borrow().clone());
    match session {
        Some(ScriptSession::Running(script)) => {
            scene::audio::close();
            PREVIEW_REQUESTS.with(|active| {
                if let Some(requests) = active.borrow_mut().take() {
                    requests.click_pair.set(false);
                    requests.click_once.set(false);
                    requests.sun_time.set(None);
                    *requests.commands.borrow_mut() = bevy::ecs::world::CommandQueue::default();
                }
            });
            let completion = script.borrow_mut().shutdown();
            let result = completion.await;
            PREVIEW_REQUESTS.with(|active| *active.borrow_mut() = None);
            ACTIVE_SCRIPT
                .with(|active| *active.borrow_mut() = Some(ScriptSession::Stopped(result.clone())));
            result
        }
        Some(ScriptSession::Stopped(result)) => result,
        None => Ok(()),
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn start(source: String) -> Result<(), String> {
    run(source, None)
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn start_preview(source: String, show_geometry: Option<bool>) -> Result<(), String> {
    let show = show_geometry.unwrap_or(true);
    run(
        source,
        Some(preview::Settings {
            grid: show,
            occupancy: show,
            guides: show,
            models: true,
        }),
    )
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn request_game_action(action: Action) -> Result<(), String> {
    with_running_script(|script| script.queue_action(action))
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn request_screen_choice(revision: u32, index: u8) -> Result<(), String> {
    with_running_script(|script| script.queue_screen_choice(revision, index))
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn set_game_movement_key(code: &str, pressed: bool) -> Result<(), String> {
    let key = input::movement_key(code).ok_or("지원하지 않는 이동 키입니다.")?;
    with_running_script(|script| script.set_movement_key(key, pressed))
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn clear_game_input() {
    ACTIVE_SCRIPT.with(|active| {
        if let Some(ScriptSession::Running(script)) = active.borrow().as_ref() {
            script.borrow_mut().clear_input();
        }
    });
}

#[cfg(target_arch = "wasm32")]
fn with_running_script(operation: impl FnOnce(&mut GameScript)) -> Result<(), String> {
    ACTIVE_SCRIPT.with(|active| {
        let active = active.borrow();
        let Some(ScriptSession::Running(script)) = active.as_ref() else {
            return Err("스크립트가 실행 중이 아닙니다.".into());
        };
        let mut script = script.borrow_mut();
        if !script.is_running() {
            return Err(script.input_error());
        }
        operation(&mut script);
        Ok(())
    })
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn set_preview_overlays(
    grid: bool,
    occupancy: bool,
    guides: bool,
    models: bool,
) -> Result<(), String> {
    PREVIEW_REQUESTS.with(|requests| {
        let requests = requests.borrow();
        let queue = requests
            .as_ref()
            .ok_or("개발 미리보기가 실행 중이 아닙니다.")?;
        queue.commands.borrow_mut().push(move |world: &mut World| {
            preview::set_settings(
                world,
                preview::Settings {
                    grid,
                    occupancy,
                    guides,
                    models,
                },
            )
        });
        Ok(())
    })
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn set_preview_sun_time(hours: f32) -> Result<(), String> {
    if !(0. ..=24.).contains(&hours) {
        return Err("해 시간은 0시에서 24시 사이여야 합니다.".into());
    }
    PREVIEW_REQUESTS.with(|requests| {
        let requests = requests.borrow();
        requests
            .as_ref()
            .ok_or("개발 미리보기가 실행 중이 아닙니다.")?
            .sun_time
            .set(Some(hours));
        Ok(())
    })
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn request_preview_click_pair() -> Result<(), String> {
    PREVIEW_REQUESTS.with(|requests| {
        let requests = requests.borrow();
        let requests = requests
            .as_ref()
            .ok_or("개발 미리보기가 실행 중이 아닙니다.")?;
        requests.click_pair.set(true);
        Ok(())
    })
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn request_preview_click() -> Result<(), String> {
    PREVIEW_REQUESTS.with(|requests| {
        let requests = requests.borrow();
        let requests = requests
            .as_ref()
            .ok_or("개발 미리보기가 실행 중이 아닙니다.")?;
        requests.click_once.set(true);
        Ok(())
    })
}

fn run(source: String, preview_settings: Option<preview::Settings>) -> Result<(), String> {
    #[cfg(target_arch = "wasm32")]
    if ACTIVE_SCRIPT.with(|active| active.borrow().is_some()) {
        return Err("이미 시작한 엔진입니다. 다시 시작하려면 페이지를 새로고침하세요.".into());
    }
    #[cfg(target_arch = "wasm32")]
    allocator::initialize();

    let (script, initial) = prepare_script(GameScript::new(source)?, preview_settings.is_some())?;
    #[cfg(target_arch = "wasm32")]
    ACTIVE_SCRIPT
        .with(|active| *active.borrow_mut() = Some(ScriptSession::Running(script.clone())));

    let mut app = App::new();
    if let Some(settings) = preview_settings {
        let requests = preview::Requests::default();
        PREVIEW_REQUESTS.with(|active| *active.borrow_mut() = Some(requests.clone()));
        app.insert_resource(settings)
            .insert_non_send(requests)
            .add_systems(PreUpdate, preview::apply_requests);
        #[cfg(target_arch = "wasm32")]
        hot_reload::install(&mut app);
    }
    app.insert_non_send(script)
        .insert_resource(scene::InitialWorld(initial))
        .insert_resource(ClearColor(Color::srgb(0.055, 0.07, 0.1)))
        .add_plugins((
            DefaultPlugins.set(WindowPlugin {
                close_when_requested: false,
                primary_window: Some(Window {
                    title: "Tilekit".into(),
                    canvas: Some("#game".into()),
                    resolution: (960, 600).into(),
                    ..default()
                }),
                ..default()
            }),
            MeshPickingPlugin,
        ))
        .add_systems(Startup, scene::setup)
        .add_systems(First, tick_script_tweens.after(bevy::time::TimeSystems))
        .add_systems(PreUpdate, advance_script_frame)
        .add_systems(
            SpawnScene,
            scene::flush_script.before(SceneSpawnerSystems::WorldInstanceSpawn),
        )
        .add_systems(Last, shutdown_script.before(ExitSystems));
    scene::install_initial_models(&mut app);
    scene::install_render_ranges(&mut app);
    scene::install_camera_fit(&mut app);
    scene::register_imported_types(&mut app);
    scene::install_animation(&mut app);
    #[cfg(target_arch = "wasm32")]
    {
        scene::audio::install(&mut app);
        app.add_systems(PostUpdate, script::present_screen);
    }
    #[cfg(not(target_arch = "wasm32"))]
    app.add_systems(Update, input::keyboard.before(input::dispatch));
    app.run();

    #[cfg(not(target_arch = "wasm32"))]
    PREVIEW_REQUESTS.with(|active| *active.borrow_mut() = None);

    Ok(())
}

fn prepare_script(
    mut script: GameScript,
    show_preview: bool,
) -> Result<(ScriptHandle, script::WorldChanges), String> {
    if show_preview {
        script.enable_frame_metrics();
    }
    let mut initial = script.start_layout()?;
    let scenes = script.scene_snapshot();
    initial.scenes = scenes.scenes;
    initial.active_scene = Some(scenes.active);
    Ok((Rc::new(RefCell::new(script)), initial))
}

fn advance_script_frame(script: NonSend<ScriptHandle>) {
    script.borrow().advance_frame();
}

fn tick_script_tweens(time: Res<Time>, script: NonSend<ScriptHandle>) {
    if let Err(error) = script.borrow().tick_tweens(time.delta_secs_f64()) {
        report_error(&error);
    }
}

fn shutdown_script(
    mut close: MessageReader<WindowCloseRequested>,
    script: NonSend<ScriptHandle>,
    windows: Query<Entity, With<Window>>,
    mut commands: Commands,
    mut exit: MessageWriter<AppExit>,
    mut exited: Local<bool>,
    #[cfg(target_arch = "wasm32")] replacement: Option<NonSend<hot_reload::PendingScript>>,
) {
    if *exited {
        return;
    }
    if close.read().count() > 0 {
        IoTaskPool::get()
            .spawn_local(script.borrow_mut().shutdown())
            .detach();
    }
    #[cfg(target_arch = "wasm32")]
    if replacement.is_some() {
        return;
    }
    if let Some(result) = script.borrow().shutdown_result() {
        #[cfg(target_arch = "wasm32")]
        scene::audio::close();
        #[cfg(target_arch = "wasm32")]
        ACTIVE_SCRIPT
            .with(|active| *active.borrow_mut() = Some(ScriptSession::Stopped(result.clone())));
        let code = match result {
            Ok(()) => AppExit::Success,
            Err(error) => {
                report_error(&error);
                AppExit::error()
            }
        };
        for window in &windows {
            commands.entity(window).despawn();
        }
        exit.write(code);
        *exited = true;
    }
}

fn report_error(error: &str) {
    error!("{error}");
    #[cfg(target_arch = "wasm32")]
    if let Some(element) = web_sys::window()
        .and_then(|window| window.document())
        .and_then(|document| document.get_element_by_id("error"))
    {
        element.set_text_content(Some(error));
        let _ = element.remove_attribute("hidden");
    }
}
