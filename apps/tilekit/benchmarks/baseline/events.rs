use std::{
    cell::{Cell, RefCell},
    rc::Rc,
};

use bevy::{picking::pointer::PointerButton, prelude::*};
use mlua::{Function, Lua, Scope, Table, Value};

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

pub(super) struct DispatchTarget {
    pub id: String,
    pub subscriptions: Vec<u64>,
}

struct DispatchContext<'a> {
    input: ClickInput,
    state: Rc<RefCell<HostState>>,
    local_query: RefCell<&'a mut LocalQuery<'a>>,
    ray_query: RefCell<&'a mut RayQuery<'a>>,
    hit_cache: RefCell<Option<Option<Table>>>,
    ray_cache: RefCell<Option<Table>>,
    stopped: Cell<bool>,
}

struct CallbackEvent {
    table: Table,
    active: Rc<Cell<bool>>,
}

impl CallbackEvent {
    fn call(&self, handler: Function) -> mlua::Result<()> {
        self.active.set(true);
        let result = handler.call::<()>(self.table.clone());
        self.active.set(false);
        result
    }
}

pub(super) fn dispatch(
    lua: &Lua,
    state: &Rc<RefCell<HostState>>,
    input: ClickInput,
    path: Vec<DispatchTarget>,
    queries: ClickQueries<'_>,
) -> mlua::Result<()> {
    let context = DispatchContext {
        input,
        state: state.clone(),
        local_query: RefCell::new(queries.local_position),
        ray_query: RefCell::new(queries.raycast_all),
        hit_cache: RefCell::new(None),
        ray_cache: RefCell::new(None),
        stopped: Cell::new(false),
    };
    lua.scope(|scope| {
        for current in path {
            if !context.stopped.get() && !current.subscriptions.is_empty() {
                let event = context.event(lua, scope, &current.id)?;
                for subscription in current.subscriptions {
                    let handler = state
                        .borrow()
                        .handlers
                        .get(&current.id)
                        .and_then(|handlers| handlers.get(&subscription))
                        .map(|key| lua.registry_value::<Function>(key))
                        .transpose()?;
                    if let Some(handler) = handler {
                        event.call(handler)?;
                    }
                }
            }
        }
        Ok(())
    })
}

impl DispatchContext<'_> {
    fn handle(&self, id: &str) -> BlockHandle {
        BlockHandle {
            id: id.into(),
            state: self.state.clone(),
        }
    }

    fn event<'scope>(
        &'scope self,
        lua: &Lua,
        scope: &'scope Scope<'scope, '_>,
        current: &str,
    ) -> mlua::Result<CallbackEvent> {
        let active = Rc::new(Cell::new(false));
        let event = lua.create_table()?;
        event.set("target", self.handle(&self.input.target))?;
        event.set("current_target", self.handle(current))?;
        event.set(
            "button",
            match self.input.button {
                PointerButton::Primary => "primary",
                PointerButton::Secondary => "secondary",
                PointerButton::Middle => "middle",
            },
        )?;
        let screen = lua.create_table()?;
        screen.set("x", self.input.screen_position.x)?;
        screen.set("y", self.input.screen_position.y)?;
        screen.set_readonly(true);
        event.set("screen_position", screen)?;

        let meta = lua.create_table()?;
        let local_cache = RefCell::new(None::<Option<Table>>);
        let callback_active = active.clone();
        let current = current.to_string();
        meta.set(
            "__index",
            scope.create_function(move |lua, (_event, key): (Table, String)| {
                require_active(&callback_active)?;
                let value = match key.as_str() {
                    "hit" => self.hit(lua)?,
                    "local_position" => {
                        if local_cache.borrow().is_none() {
                            let point = self
                                .input
                                .hit
                                .and_then(|hit| hit.position)
                                .map(|point| {
                                    let local = (self.local_query.borrow_mut())(&current, point)
                                        .map_err(mlua::Error::runtime)?;
                                    vector_table(lua, local)
                                })
                                .transpose()?;
                            *local_cache.borrow_mut() = Some(point);
                        }
                        local_cache.borrow().as_ref().cloned().flatten()
                    }
                    _ => None,
                };
                Ok(value.map_or(Value::Nil, Value::Table))
            })?,
        )?;
        meta.set("__metatable", "ClickEvent")?;
        meta.set_readonly(true);
        event.set_metatable(Some(meta))?;

        let callback_active = active.clone();
        event.set(
            "raycast_all",
            scope.create_function(move |lua, ()| {
                require_active(&callback_active)?;
                self.raycast_all(lua)
            })?,
        )?;
        let callback_active = active.clone();
        event.set(
            "stop_propagation",
            scope.create_function(move |_, ()| {
                require_active(&callback_active)?;
                self.stopped.set(true);
                Ok(())
            })?,
        )?;
        event.set_readonly(true);
        Ok(CallbackEvent {
            table: event,
            active,
        })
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
                let entry = surface_table(lua, hit.hit, Some(self.handle(&hit.target)))?;
                list.raw_set(index + 1, entry)?;
            }
            list.set_readonly(true);
            *self.ray_cache.borrow_mut() = Some(list);
        }
        Ok(self.ray_cache.borrow().as_ref().unwrap().clone())
    }
}

fn require_active(active: &Cell<bool>) -> mlua::Result<()> {
    if active.get() {
        Ok(())
    } else {
        Err(mlua::Error::runtime(
            "이벤트 조회는 해당 콜백 실행 중에만 허용합니다.",
        ))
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

fn surface_table(lua: &Lua, hit: SurfaceHit, target: Option<BlockHandle>) -> mlua::Result<Table> {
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
