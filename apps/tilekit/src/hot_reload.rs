use super::*;
use bevy::{
    asset::{UntypedAssetId, UntypedAssetLoadFailedEvent, UntypedHandle},
    gltf::Gltf,
    world_serialization::WorldAsset,
};
use futures_channel::oneshot;
use wasm_bindgen::prelude::*;

pub(crate) struct PendingScript {
    script: ScriptHandle,
    layout: script::WorldChanges,
    imports: Vec<Handle<WorldAsset>>,
    cleanup: Option<script::ShutdownFuture>,
    reply: oneshot::Sender<Result<(), String>>,
}

#[derive(Default, Resource)]
struct ReloadingAssets(std::collections::BTreeMap<UntypedAssetId, PendingAsset>);

struct PendingAsset {
    _handle: UntypedHandle,
    replies: Vec<oneshot::Sender<Result<(), String>>>,
}

pub(crate) fn install(app: &mut App) {
    app.init_resource::<ReloadingAssets>()
        .add_systems(PreUpdate, finish_script_swap.after(preview::apply_requests))
        .add_systems(
            SpawnScene,
            settle_assets.after(SceneSpawnerSystems::WorldInstanceSpawn),
        );
}

fn enqueue(command: impl FnOnce(&mut World) + Send + 'static) -> Result<(), String> {
    PREVIEW_REQUESTS.with(|current| {
        let current = current.borrow();
        let requests = current
            .as_ref()
            .ok_or("개발 미리보기가 실행 중이 아닙니다.")?;
        requests.commands.borrow_mut().push(command);
        Ok(())
    })
}

#[wasm_bindgen]
pub async fn reload_preview_asset(path: String) -> Result<(), String> {
    if !path.starts_with("models/")
        || !path.split('/').all(|part| {
            !matches!(part, "" | "." | "..")
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
        })
    {
        return Err("모델 또는 텍스처 경로가 유효하지 않습니다.".into());
    }
    let (reply, result) = oneshot::channel();
    enqueue(move |world| {
        let assets = world.resource::<AssetServer>();
        let handle = if path.ends_with(".glb") {
            assets.get_handle::<Gltf>(path.clone()).map(Handle::untyped)
        } else {
            assets
                .get_handle::<Image>(path.clone())
                .map(Handle::untyped)
        };
        let Some(handle) = handle else {
            let _ = reply.send(Ok(()));
            return;
        };
        let mut pending = world.resource_mut::<ReloadingAssets>();
        if let Some(current) = pending.0.get_mut(&handle.id()) {
            current.replies.push(reply);
        } else {
            pending.0.insert(
                handle.id(),
                PendingAsset {
                    _handle: handle,
                    replies: vec![reply],
                },
            );
            world.resource::<AssetServer>().reload(path);
        }
    })?;
    result.await.map_err(|_| "에셋 갱신이 취소됐습니다.")?
}

#[wasm_bindgen]
pub async fn replace_preview_script(source: String, name: String) -> Result<(), String> {
    replace_script(move || GameScript::with_name(source, &name), None).await
}

#[wasm_bindgen]
pub async fn replace_preview_project(
    source: String,
    name: String,
    paths: Vec<String>,
    sources: Vec<String>,
    argument: Option<String>,
) -> Result<(), String> {
    let modules = module_sources(paths, sources)?;
    replace_script(
        move || GameScript::with_modules(source, &name, modules),
        argument,
    )
    .await
}

async fn replace_script(
    load: impl FnOnce() -> Result<GameScript, String> + Send + 'static,
    argument: Option<String>,
) -> Result<(), String> {
    let (reply, result) = oneshot::channel();
    enqueue(move |world| {
        let prepared = if world.get_non_send::<PendingScript>().is_some() {
            Err("다른 스크립트를 교체 중입니다.".into())
        } else {
            load().and_then(|script| prepare_script(script, true, argument.as_deref()))
        };
        match prepared {
            Ok((script, layout)) => {
                let imports = scene::preload_layout(world, &layout);
                world.insert_non_send(PendingScript {
                    script,
                    layout,
                    imports,
                    cleanup: None,
                    reply,
                });
            }
            Err(error) => {
                let _ = reply.send(Err(error));
            }
        }
    })?;
    result.await.map_err(|_| "스크립트 교체가 취소됐습니다.")?
}

fn finish_script_swap(world: &mut World) {
    let Some(pending) = world.get_non_send::<PendingScript>() else {
        return;
    };
    if PREVIEW_REQUESTS.with(|requests| requests.borrow().is_none()) {
        let pending = world.remove_non_send::<PendingScript>().unwrap();
        let _ = pending
            .reply
            .send(Err("스크립트 교체가 취소됐습니다.".into()));
        return;
    }
    let assets = world.resource::<AssetServer>();
    if pending.cleanup.is_none() {
        if let Some(asset) = pending
            .imports
            .iter()
            .find(|asset| scene::import_failed(assets, asset.id()))
        {
            let path = asset.path().map_or_else(String::new, ToString::to_string);
            let pending = world.remove_non_send::<PendingScript>().unwrap();
            let _ = pending
                .reply
                .send(Err(format!("새 Luau의 모델을 읽을 수 없습니다. {path}")));
            return;
        }
        if !pending
            .imports
            .iter()
            .all(|asset| assets.is_loaded_with_dependencies(asset.id()))
        {
            return;
        }
        let cleanup = world.non_send::<ScriptHandle>().borrow_mut().shutdown();
        IoTaskPool::get().spawn_local(cleanup.clone()).detach();
        world.non_send_mut::<PendingScript>().cleanup = Some(cleanup);
        return;
    }
    let Some(result) = pending
        .cleanup
        .as_ref()
        .and_then(|cleanup| cleanup.peek())
        .cloned()
    else {
        return;
    };
    let pending = world.remove_non_send::<PendingScript>().unwrap();
    if let Err(error) = result {
        report_error(&format!("이전 Luau의 정리 오류\n{error}"));
    }
    ACTIVE_SCRIPT
        .with(|active| *active.borrow_mut() = Some(ScriptSession::Running(pending.script.clone())));
    world.insert_non_send(pending.script);
    scene::replace_preview_world(world, pending.layout);
    let requests = world.non_send::<preview::Requests>();
    requests.click_once.set(false);
    requests.click_pair.set(false);
    let _ = pending.reply.send(Ok(()));
}

fn settle_assets(
    mut models: MessageReader<AssetEvent<Gltf>>,
    mut textures: MessageReader<AssetEvent<Image>>,
    mut failed: MessageReader<UntypedAssetLoadFailedEvent>,
    mut pending: ResMut<ReloadingAssets>,
) {
    for failure in failed.read() {
        finish_asset(
            &mut pending,
            failure.id,
            Err(format!("에셋 갱신 실패 · {}", failure.path)),
        );
    }
    for id in models
        .read()
        .filter_map(asset_modified)
        .chain(textures.read().filter_map(asset_modified))
    {
        finish_asset(&mut pending, id, Ok(()));
    }
}

fn asset_modified<A: Asset>(event: &AssetEvent<A>) -> Option<UntypedAssetId> {
    match event {
        AssetEvent::Added { id } | AssetEvent::Modified { id } => Some(id.untyped()),
        _ => None,
    }
}

fn finish_asset(pending: &mut ReloadingAssets, id: UntypedAssetId, result: Result<(), String>) {
    if let Some(entry) = pending.0.remove(&id) {
        for reply in entry.replies {
            let _ = reply.send(result.clone());
        }
    }
}
