use std::{cell::RefCell, collections::BTreeMap, rc::Rc};

use bevy::{picking::pointer::PointerButton, prelude::*};
use mlua::{AnyUserData, Function, Lua, Scope, Table, Value};

use super::{BlockHandle, HostState, MAX_COMMANDS};

#[derive(Clone, Copy, Debug)]
pub struct SurfaceHit {
    pub position: Option<Vec3>,
    pub normal: Option<Vec3>,
    pub distance: f32,
}

pub struct RayHit {
    pub target: String,
    pub hit: SurfaceHit,
}

pub struct ClickInput {
    pub target: String,
    pub button: PointerButton,
    pub screen_position: Vec2,
    pub hit: Option<SurfaceHit>,
}

type LocalQuery<'a> = dyn FnMut(&str, Vec3) -> Result<Vec3, String> + 'a;
type RayQuery<'a> = dyn FnMut() -> Result<Vec<RayHit>, String> + 'a;

pub struct ClickQueries<'a> {
    pub local_position: &'a mut LocalQuery<'a>,
    pub raycast_all: &'a mut RayQuery<'a>,
}

pub(super) struct DispatchPlan {
    pub nodes: Table,
}

struct DispatchContext<'a> {
    input: ClickInput,
    state: Rc<RefCell<HostState>>,
    handles: Table,
    control: Table,
    local_query: RefCell<&'a mut LocalQuery<'a>>,
    ray_query: RefCell<&'a mut RayQuery<'a>>,
    hit_cache: RefCell<Option<Option<Table>>>,
    ray_cache: RefCell<Option<Table>>,

    views: RefCell<BTreeMap<usize, Rc<EventView>>>,
}

struct EventView {
    owner: Table,
    current: String,
    local_cache: RefCell<Option<Option<Table>>>,
    raycast: RefCell<Option<Function>>,
    stop: RefCell<Option<Function>>,
}

pub(super) fn dispatch(
    lua: &Lua,
    state: &Rc<RefCell<HostState>>,
    handles: &Table,
    runner: &Function,
    input: ClickInput,
    path: Rc<DispatchPlan>,
    queries: ClickQueries<'_>,
) -> mlua::Result<()> {
    let control = lua.create_table_from([("stopped", Value::Boolean(false))])?;
    let context = DispatchContext {
        input,
        state: state.clone(),
        handles: handles.clone(),
        control,
        local_query: RefCell::new(queries.local_position),
        ray_query: RefCell::new(queries.raycast_all),
        hit_cache: RefCell::new(None),
        ray_cache: RefCell::new(None),
        views: RefCell::new(BTreeMap::new()),
    };
    lua.scope(|scope| {
        let screen = lua.create_table_from([
            ("x", context.input.screen_position.x),
            ("y", context.input.screen_position.y),
        ])?;
        screen.set_readonly(true);
        let meta = lua.create_table_with_capacity(0, 2)?;
        meta.set(
            "__index",
            scope.create_function(|lua, (event, key): (Table, mlua::LuaString)| {
                context.lookup(lua, scope, event, key)
            })?,
        )?;
        meta.set("__metatable", "ClickEvent")?;
        meta.set_readonly(true);
        let button = match context.input.button {
            PointerButton::Primary => "primary",
            PointerButton::Secondary => "secondary",
            PointerButton::Middle => "middle",
        };
        let result = runner.call::<()>((
            path.nodes.clone(),
            context.handle(&context.input.target)?,
            button,
            screen,
            meta,
            context.control.clone(),
        ));
        let cleared = context.control.raw_set("active", mlua::Nil);
        result.and(cleared)
    })
}

impl DispatchContext<'_> {
    fn handle(&self, id: &str) -> mlua::Result<AnyUserData> {
        self.handles.raw_get(id)
    }

    fn view(&self, event: &Table) -> mlua::Result<Rc<EventView>> {
        let key = event.to_pointer() as usize;
        if let Some(view) = self.views.borrow().get(&key) {
            return Ok(view.clone());
        }
        let target: AnyUserData = event.raw_get("current_target")?;
        let current = target.borrow::<BlockHandle>()?.id.clone();
        let view = Rc::new(EventView {
            owner: event.clone(),
            current,
            local_cache: RefCell::new(None),
            raycast: RefCell::new(None),
            stop: RefCell::new(None),
        });
        self.views.borrow_mut().insert(key, view.clone());
        Ok(view)
    }

    fn require_active(&self, event: &Table) -> mlua::Result<()> {
        if self.control.raw_get::<Option<Table>>("active")?.as_ref() == Some(event) {
            Ok(())
        } else {
            Err(mlua::Error::runtime(
                "이벤트 조회는 해당 콜백 실행 중에만 허용합니다.",
            ))
        }
    }

    fn lookup<'scope>(
        &'scope self,
        lua: &Lua,
        scope: &'scope Scope<'scope, '_>,
        event: Table,
        key: mlua::LuaString,
    ) -> mlua::Result<Value> {
        self.require_active(&event)?;
        match key.to_str()?.as_ref() {
            "hit" => Ok(self.hit(lua)?.map_or(Value::Nil, Value::Table)),
            "local_position" => {
                let view = self.view(&event)?;
                if view.local_cache.borrow().is_none() {
                    let point = self
                        .input
                        .hit
                        .and_then(|hit| hit.position)
                        .map(|point| {
                            let local = (self.local_query.borrow_mut())(&view.current, point)
                                .map_err(mlua::Error::runtime)?;
                            vector_table(lua, local)
                        })
                        .transpose()?;
                    *view.local_cache.borrow_mut() = Some(point);
                }
                Ok(view
                    .local_cache
                    .borrow()
                    .as_ref()
                    .cloned()
                    .flatten()
                    .map_or(Value::Nil, Value::Table))
            }
            "raycast_all" => {
                let view = self.view(&event)?;
                if view.raycast.borrow().is_none() {
                    let owner = view.owner.clone();
                    let function = scope.create_function(move |lua, ()| {
                        self.require_active(&owner)?;
                        self.raycast_all(lua)
                    })?;
                    *view.raycast.borrow_mut() = Some(function);
                }
                Ok(Value::Function(
                    view.raycast.borrow().as_ref().unwrap().clone(),
                ))
            }
            "stop_propagation" => {
                let view = self.view(&event)?;
                if view.stop.borrow().is_none() {
                    // Keep the originating event alive while its function can be retained by Luau.
                    let owner = view.owner.clone();
                    let function = scope.create_function(move |_, ()| {
                        self.require_active(&owner)?;
                        super::blocks::running(&self.state.borrow())?;
                        self.control.raw_set("stopped", true)?;
                        Ok(())
                    })?;
                    *view.stop.borrow_mut() = Some(function);
                }
                Ok(Value::Function(
                    view.stop.borrow().as_ref().unwrap().clone(),
                ))
            }
            _ => Ok(Value::Nil),
        }
    }

    fn hit(&self, lua: &Lua) -> mlua::Result<Option<Table>> {
        if self.hit_cache.borrow().is_none() {
            *self.hit_cache.borrow_mut() = Some(
                self.input
                    .hit
                    .map(|hit| surface_table(lua, hit, None))
                    .transpose()?,
            );
        }
        Ok(self.hit_cache.borrow().as_ref().cloned().flatten())
    }

    fn raycast_all(&self, lua: &Lua) -> mlua::Result<Table> {
        if self.ray_cache.borrow().is_none() {
            let mut hits = (self.ray_query.borrow_mut())().map_err(mlua::Error::runtime)?;
            if hits.len() > MAX_COMMANDS {
                return Err(mlua::Error::runtime(
                    "레이 조회 결과는 16개까지 허용합니다.",
                ));
            }
            hits.sort_by(|left, right| left.hit.distance.total_cmp(&right.hit.distance));
            let list = lua.create_table()?;
            for (index, hit) in hits.into_iter().enumerate() {
                if !self.state.borrow().blocks.contains(&hit.target) {
                    return Err(mlua::Error::runtime(
                        "조회 결과에 존재하지 않는 블록이 있습니다.",
                    ));
                }
                let entry = surface_table(lua, hit.hit, Some(self.handle(&hit.target)?))?;
                list.raw_set(index + 1, entry)?;
            }
            list.set_readonly(true);
            *self.ray_cache.borrow_mut() = Some(list);
        }
        Ok(self.ray_cache.borrow().as_ref().unwrap().clone())
    }
}

fn vector_table(lua: &Lua, value: Vec3) -> mlua::Result<Table> {
    if !value.is_finite() {
        return Err(mlua::Error::runtime("좌표는 유한한 수여야 합니다."));
    }
    let table = lua.create_table()?;
    table.set("x", value.x)?;
    table.set("y", value.y)?;
    table.set("z", value.z)?;
    table.set_readonly(true);
    Ok(table)
}

fn surface_table(lua: &Lua, hit: SurfaceHit, target: Option<AnyUserData>) -> mlua::Result<Table> {
    if !hit.distance.is_finite()
        || hit.distance < 0.0
        || hit.normal.is_some_and(|normal| !normal.is_finite())
    {
        return Err(mlua::Error::runtime("교차 정보가 유효하지 않습니다."));
    }
    let table = lua.create_table()?;
    table.set(
        "position",
        hit.position
            .map(|point| vector_table(lua, point))
            .transpose()?,
    )?;
    table.set(
        "normal",
        hit.normal
            .map(|normal| vector_table(lua, normal.normalize_or_zero()))
            .transpose()?,
    )?;
    table.set("distance", hit.distance)?;
    if let Some(target) = target {
        table.set("target", target)?;
    }
    table.set_readonly(true);
    Ok(table)
}
