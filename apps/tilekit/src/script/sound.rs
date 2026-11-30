use super::*;

#[derive(Clone, Debug, PartialEq)]
pub struct SoundSettings {
    pub clip: Arc<str>,
    pub volume: f32,
    pub playing: bool,
    pub looping: bool,
    pub spatial: bool,
}

#[derive(Debug, PartialEq)]
pub struct SoundPlayback {
    pub scene: SceneId,
    pub parent: Option<String>,
    pub settings: SoundSettings,
}

pub(super) struct Clip {
    pub owner: Rc<()>,
    path: Arc<str>,
}

impl UserData for Clip {}

fn clip_path(name: &str) -> mlua::Result<Arc<str>> {
    let valid_segment = |part: &str| {
        !part.is_empty()
            && part != "."
            && part != ".."
            && part
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
    };
    if name.len() > 128
        || !name.split('/').all(valid_segment)
        || !name
            .rsplit_once('.')
            .is_some_and(|(_, ext)| matches!(ext, "wav" | "mp3" | "ogg"))
    {
        return Err(mlua::Error::runtime(
            "사운드는 assets/sounds 아래의 .wav, .mp3, .ogg 파일이어야 합니다.",
        ));
    }
    Ok(format!("sounds/{name}").into())
}

fn read_clip(state: &HostState, handle: &AnyUserData) -> mlua::Result<Arc<str>> {
    let clip = handle.borrow::<Clip>()?;
    if !Rc::ptr_eq(&clip.owner, &state.owner) {
        return Err(mlua::Error::runtime("다른 엔진의 사운드 클립입니다."));
    }
    Ok(clip.path.clone())
}

pub(super) fn settings(
    state: &HostState,
    options: &Table,
    attached: bool,
) -> mlua::Result<SoundSettings> {
    Ok(SoundSettings {
        clip: read_clip(state, &options.raw_get("clip")?)?,
        playing: nodes::boolean(options, "playing", true)?,
        looping: nodes::boolean(options, "loop", false)?,
        spatial: nodes::boolean(options, "spatial", attached)?,
        volume: nodes::scalar(options, "volume", 1., 0., 1.)?,
    })
}

pub(super) fn install(
    lua: &Lua,
    engine: &Table,
    state: &Rc<RefCell<HostState>>,
) -> mlua::Result<()> {
    let owner = state.borrow().owner.clone();
    engine.set(
        "load_sound",
        lua.create_function(move |lua, name: String| {
            lua.create_userdata(Clip {
                owner: owner.clone(),
                path: clip_path(&name)?,
            })
        })?,
    )?;
    let data = state.clone();
    engine.set(
        "play_sound",
        lua.create_function(move |_, (clip, options): (AnyUserData, Option<Table>)| {
            let mut state = data.borrow_mut();
            blocks::running(&state)?;
            let (parent, volume) = if let Some(options) = options {
                blocks::plain_record(&options, &["at", "volume"])?;
                let parent = options
                    .raw_get::<Option<AnyUserData>>("at")?
                    .map(|handle| {
                        let block = handle.borrow::<BlockHandle>()?;
                        if !Rc::ptr_eq(&block.state, &data)
                            || state
                                .placements
                                .get(&block.id)
                                .is_none_or(|placement| placement.scene != state.active_scene)
                        {
                            return Err(mlua::Error::runtime(
                                "활성 씬에 배치된 블록을 전달해야 합니다.",
                            ));
                        }
                        Ok(block.id.clone())
                    })
                    .transpose()?;
                (parent, nodes::scalar(&options, "volume", 1., 0., 1.)?)
            } else {
                (None, 1.)
            };
            let settings = SoundSettings {
                clip: read_clip(&state, &clip)?,
                volume,
                playing: true,
                looping: false,
                spatial: parent.is_some(),
            };
            let playback = SoundPlayback {
                scene: state.active_scene,
                parent,
                settings,
            };
            push_command(&mut state.commands, GameCommand::PlaySound(playback))
        })?,
    )
}
