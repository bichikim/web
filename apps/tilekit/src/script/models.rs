use super::*;
use blocks::{number, optional_vector, plain_record, read_color, running};
use std::sync::Weak;

#[derive(Clone, Debug, PartialEq)]
pub enum ModelGeometry {
    Box(Vec3),
    Sphere(f32),
    Gltf(Arc<str>),
    Terrain(Arc<TerrainMesh>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct ModelAsset {
    pub id: usize,
    pub geometry: ModelGeometry,
    pub color: [f32; 3],
}

#[derive(Clone, Debug, PartialEq)]
pub struct AnimationSpec {
    pub name: Arc<str>,
    pub speed: f32,
    pub fade: f32,
    pub looping: bool,
    pub lod: bool,
}

pub(super) struct ModelClip {
    pub(super) owner: Rc<()>,
    path: Arc<str>,
    name: Arc<str>,
}

impl UserData for ModelClip {}

#[derive(Clone)]
pub(super) struct ModelHandle {
    pub(super) owner: Rc<()>,
    model: Arc<ModelAsset>,
}

#[derive(Default)]
pub(super) struct TerrainModels {
    created: usize,
    live: Vec<Weak<ModelAsset>>,
}

impl TerrainModels {
    const LIMIT: usize = 32;

    fn reserve(&mut self, lua: &Lua) -> mlua::Result<()> {
        self.live.retain(|model| model.strong_count() > 0);
        if self.live.len() == Self::LIMIT {
            lua.gc_collect()?;
            self.live.retain(|model| model.strong_count() > 0);
        }
        if self.live.len() == Self::LIMIT {
            return Err(mlua::Error::runtime("활성 지형 모델 한도를 초과했습니다."));
        }
        Ok(())
    }

    fn insert(&mut self, lua: &Lua, owner: Rc<()>, mesh: TerrainMesh) -> mlua::Result<AnyUserData> {
        // Procedural IDs are disjoint from the existing model registry.
        let id = MAX_MODELS
            .checked_add(self.created)
            .ok_or_else(|| mlua::Error::runtime("지형 모델 식별자 범위를 초과했습니다."))?;
        let model = Arc::new(ModelAsset {
            id,
            geometry: ModelGeometry::Terrain(mesh.into()),
            color: [1.; 3],
        });
        self.live.push(Arc::downgrade(&model));
        self.created += 1;
        lua.create_userdata(ModelHandle { owner, model })
    }
}
impl UserData for ModelHandle {
    fn add_fields<F: UserDataFields<Self>>(fields: &mut F) {
        fields.add_field_method_get("clip", |lua, model| {
            let model = model.clone();
            lua.create_function(move |lua, name: String| {
                let ModelGeometry::Gltf(path) = &model.model.geometry else {
                    return Err(mlua::Error::runtime("GLB 모델에서 클립을 가져오세요."));
                };
                if name.is_empty() || name.len() > 128 || name.contains('\0') {
                    return Err(mlua::Error::runtime("클립 이름이 유효하지 않습니다."));
                }
                lua.create_userdata(ModelClip {
                    owner: model.owner.clone(),
                    path: path.clone(),
                    name: name.into(),
                })
            })
        });
    }
}

pub(super) fn animation(
    state: &HostState,
    model: Option<&ModelAsset>,
    options: &Table,
) -> mlua::Result<Option<AnimationSpec>> {
    let Some(options) = options.raw_get::<Option<Table>>("animation")? else {
        return Ok(None);
    };
    plain_record(&options, &["clip", "speed", "fade", "loop", "lod"])?;
    let value = options.raw_get::<AnyUserData>("clip")?;
    let clip = value.borrow::<ModelClip>()?;
    if !Rc::ptr_eq(&clip.owner, &state.owner)
        || !matches!(model.map(|model| &model.geometry), Some(ModelGeometry::Gltf(path)) if *path == clip.path)
    {
        return Err(mlua::Error::runtime(
            "클립은 같은 GLB 모델에 속해야 합니다.",
        ));
    }
    Ok(Some(AnimationSpec {
        name: clip.name.clone(),
        speed: nodes::scalar(&options, "speed", 1.0, 0.01, 8.0)?,
        fade: nodes::scalar(&options, "fade", 0.06, 0., 2.)?,
        looping: nodes::boolean(&options, "loop", true)?,
        lod: nodes::boolean(&options, "lod", true)?,
    }))
}

pub(super) fn vector(table: Table) -> mlua::Result<Vec3> {
    plain_record(&table, &["x", "y", "z"])?;
    Ok(Vec3::new(
        number(&table, "x")?,
        number(&table, "y")?,
        number(&table, "z")?,
    ))
}

pub(super) fn read(state: &HostState, value: &AnyUserData) -> mlua::Result<Arc<ModelAsset>> {
    let handle = value.borrow::<ModelHandle>()?;
    if !Rc::ptr_eq(&handle.owner, &state.owner) {
        return Err(mlua::Error::runtime("다른 엔진의 모델입니다."));
    }
    Ok(handle.model.clone())
}

pub(super) fn read_transform(
    options: &Table,
    offset_key: &str,
    rotation_key: &str,
    scale_key: &str,
) -> mlua::Result<Transform> {
    let translation = optional_vector(options, offset_key, Vec3::ZERO)?;
    if translation.abs().max_element() > 100. {
        return Err(mlua::Error::runtime("모델 오프셋 범위를 초과했습니다."));
    }
    let scale = optional_vector(options, scale_key, Vec3::ONE)?;
    if scale.min_element() < 0.01 || scale.max_element() > 100. {
        return Err(mlua::Error::runtime(
            "모델 배율은 0.01에서 100 사이여야 합니다.",
        ));
    }
    let degrees = optional_vector(options, rotation_key, Vec3::ZERO)?;
    if degrees.abs().max_element() > 360_000. {
        return Err(mlua::Error::runtime(
            "모델 회전은 축별 ±360000도 이내여야 합니다.",
        ));
    }
    let radians = (degrees % Vec3::splat(360.)) * std::f32::consts::PI / 180.;
    let rotation = Quat::from_euler(EulerRot::ZYX, radians.z, radians.y, radians.x);
    Ok(Transform {
        translation,
        rotation,
        scale,
    })
}

pub(super) fn install(
    lua: &Lua,
    engine: &Table,
    state: &Rc<RefCell<HostState>>,
) -> mlua::Result<()> {
    let model_state = state.clone();
    engine.set(
        "create_terrain_model",
        lua.create_function(move |lua, options: Table| {
            {
                let mut state = model_state.borrow_mut();
                running(&state)?;
                state.terrain_models.reserve(lua)?;
                state.evaluating += 1;
            }
            let generated = terrain::read(&options);
            let mut state = model_state.borrow_mut();
            state.evaluating -= 1;
            let owner = state.owner.clone();
            state.terrain_models.insert(lua, owner, generated?)
        })?,
    )?;
    let model_state = state.clone();
    engine.set(
        "create_box_model",
        lua.create_function(move |lua, options: Table| {
            let size = vector(options.raw_get("size")?)?;
            if size.min_element() <= 0.0 || size.max_element() > 100.0 {
                return Err(mlua::Error::runtime(
                    "모델 크기는 0보다 크고 100 이하여야 합니다.",
                ));
            }
            create_model(
                lua,
                &mut model_state.borrow_mut(),
                ModelGeometry::Box(size),
                read_color(options.raw_get("color")?)?,
            )
        })?,
    )?;
    let model_state = state.clone();
    engine.set(
        "create_sphere_model",
        lua.create_function(move |lua, options: Table| {
            plain_record(&options, &["radius", "color"])?;
            let radius = nodes::scalar(&options, "radius", 0.5, 0.01, 50.)?;
            create_model(
                lua,
                &mut model_state.borrow_mut(),
                ModelGeometry::Sphere(radius),
                read_color(options.raw_get("color")?)?,
            )
        })?,
    )?;
    let model_state = state.clone();
    engine.set(
        "load_model",
        lua.create_function(move |lua, name: String| {
            let path = model_path(&name)?;
            create_model(
                lua,
                &mut model_state.borrow_mut(),
                ModelGeometry::Gltf(path),
                [1.0; 3],
            )
        })?,
    )?;
    Ok(())
}

fn model_path(name: &str) -> mlua::Result<Arc<str>> {
    if name.len() > 128
        || !name.ends_with(".glb")
        || !name.split('/').all(|part| {
            !part.is_empty()
                && part != "."
                && part != ".."
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
        })
    {
        return Err(mlua::Error::runtime(
            "모델은 assets/models 아래의 .glb 파일이어야 합니다.",
        ));
    }
    Ok(format!("models/{name}").into())
}

fn create_model(
    lua: &Lua,
    state: &mut HostState,
    geometry: ModelGeometry,
    color: [f32; 3],
) -> mlua::Result<AnyUserData> {
    running(state)?;
    if state.model_count >= MAX_MODELS {
        return Err(mlua::Error::runtime("모델 생성 한도를 초과했습니다."));
    }
    let model = Arc::new(ModelAsset {
        id: state.model_count,
        geometry,
        color,
    });
    let handle = lua.create_userdata(ModelHandle {
        owner: state.owner.clone(),
        model,
    })?;
    state.model_count += 1;
    Ok(handle)
}

#[cfg(test)]
#[path = "models/tests.rs"]
mod tests;
