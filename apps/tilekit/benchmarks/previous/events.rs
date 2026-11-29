use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
    rc::Rc,
};

use bevy::{picking::pointer::PointerButton, prelude::*};
use mlua::{AnyUserData, Function, Lua, Scope, Table, Value};

use super::{HostState, MAX_COMMANDS};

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
    handles: Table,
    local_query: RefCell<&'a mut LocalQuery<'a>>,
    ray_query: RefCell<&'a mut RayQuery<'a>>,
    hit_cache: RefCell<Option<Option<Table>>>,
    ray_cache: RefCell<Option<Table>>,
    stopped: Cell<bool>,
    common: RefCell<Option<EventCommon>>,
    views: RefCell<BTreeMap<usize, Rc<EventView>>>,
}

struct EventCommon {
    target: AnyUserData,
    screen: Table,
    button: mlua::LuaString,
    metatable: Table,
}

struct EventView {
    current: String,
    active: Cell<bool>,
    local_cache: RefCell<Option<Option<Table>>>,
    raycast: RefCell<Option<Function>>,
    stop: RefCell<Option<Function>>,
}

struct CallbackEvent {
    table: Table,
    view: Rc<EventView>,
}

impl CallbackEvent {
    fn call(&self, handler: Function) -> mlua::Result<()> {
        self.view.active.set(true);
        let result = handler.call::<()>(self.table.clone());
        self.view.active.set(false);
        result
    }
}

pub(super) fn dispatch(
    lua: &Lua,
    state: &Rc<RefCell<HostState>>,
    handles: &Table,
    input: ClickInput,
    path: Vec<DispatchTarget>,
    queries: ClickQueries<'_>,
) -> mlua::Result<()> {
    let context = DispatchContext {
        input,
        state: state.clone(),
        handles: handles.clone(),
        local_query: RefCell::new(queries.local_position),
        ray_query: RefCell::new(queries.raycast_all),
        hit_cache: RefCell::new(None),
        ray_cache: RefCell::new(None),
        stopped: Cell::new(false),
        common: RefCell::new(None),
        views: RefCell::new(BTreeMap::new()),
    };
    lua.scope(|scope| {
        for current in path
            .into_iter()
            .take_while(|_| !context.stopped.get())
            .filter(|current| !current.subscriptions.is_empty())
        {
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
        Ok(())
    })
}

impl DispatchContext<'_> {
    fn handle(&self, id: &str) -> mlua::Result<AnyUserData> {
        self.handles.raw_get(id)
    }

    fn event<'scope>(
        &'scope self,
        lua: &Lua,
        scope: &'scope Scope<'scope, '_>,
        current: &str,
    ) -> mlua::Result<CallbackEvent> {
        if self.common.borrow().is_none() {
            *self.common.borrow_mut() = Some(self.common(lua, scope)?);
        }
        let common = self.common.borrow();
        let common = common.as_ref().unwrap();
        let current_target = if current == self.input.target {
            common.target.clone()
        } else {
            self.handle(current)?
        };
        let event = lua.create_table_from([
            ("target", Value::UserData(common.target.clone())),
            ("current_target", Value::UserData(current_target)),
            ("button", Value::String(common.button.clone())),
            ("screen_position", Value::Table(common.screen.clone())),
        ])?;
        event.set_metatable(Some(common.metatable.clone()))?;
        event.set_readonly(true);
        let view = Rc::new(EventView {
            current: current.into(),
            active: Cell::new(false),
            local_cache: RefCell::new(None),
            raycast: RefCell::new(None),
            stop: RefCell::new(None),
        });
        self.views
            .borrow_mut()
            .insert(event.to_pointer() as usize, view.clone());
        Ok(CallbackEvent { table: event, view })
    }

    fn common<'scope>(
        &'scope self,
        lua: &Lua,
        scope: &'scope Scope<'scope, '_>,
    ) -> mlua::Result<EventCommon> {
        let screen = lua.create_table_with_capacity(0, 2)?;
        screen.set("x", self.input.screen_position.x)?;
        screen.set("y", self.input.screen_position.y)?;
        screen.set_readonly(true);
        let meta = lua.create_table_with_capacity(0, 2)?;
        meta.set(
            "__index",
            scope.create_function(move |lua, (event, key): (Table, mlua::LuaString)| {
                self.lookup(lua, scope, event, key)
            })?,
        )?;
        meta.set("__metatable", "ClickEvent")?;
        meta.set_readonly(true);
        Ok(EventCommon {
            target: self.handle(&self.input.target)?,
            screen,
            button: lua.create_string(match self.input.button {
                PointerButton::Primary => "primary",
                PointerButton::Secondary => "secondary",
                PointerButton::Middle => "middle",
            })?,
            metatable: meta,
        })
    }

    fn lookup<'scope>(
        &'scope self,
        lua: &Lua,
        scope: &'scope Scope<'scope, '_>,
        event: Table,
        key: mlua::LuaString,
    ) -> mlua::Result<Value> {
        let view = self
            .views
            .borrow()
            .get(&(event.to_pointer() as usize))
            .cloned()
            .ok_or_else(|| mlua::Error::runtime("존재하지 않는 클릭 이벤트입니다."))?;
        require_active(&view.active)?;
        match key.to_str()?.as_ref() {
            "hit" => Ok(self.hit(lua)?.map_or(Value::Nil, Value::Table)),
            "local_position" => {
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
                if view.raycast.borrow().is_none() {
                    let owner = view.clone();
                    let function = scope.create_function(move |lua, ()| {
                        require_active(&owner.active)?;
                        self.raycast_all(lua)
                    })?;
                    *view.raycast.borrow_mut() = Some(function);
                }
                Ok(Value::Function(
                    view.raycast.borrow().as_ref().unwrap().clone(),
                ))
            }
            "stop_propagation" => {
                if view.stop.borrow().is_none() {
                    // An escaped function owns its view even if Lua later reuses the table address.
                    let owner = view.clone();
                    let function = scope.create_function(move |_, ()| {
                        require_active(&owner.active)?;
                        self.stopped.set(true);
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
