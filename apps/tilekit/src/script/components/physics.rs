use super::*;
use bevy::math::DVec3;
use space::CellVolume;

pub(super) struct Body {
    pub owner: Rc<()>,
    methods: Table,
    binding: Table,
}

impl UserData for Body {
    fn add_fields<F: UserDataFields<Self>>(fields: &mut F) {
        for name in ["cell", "phase", "pose", "offset", "start", "reset"] {
            fields
                .add_field_method_get(name, move |_, body| body.methods.raw_get::<Function>(name));
        }
    }
}

pub(super) fn install(lua: &Lua, host: &Table, owner: Rc<()>) -> mlua::Result<()> {
    host.set(
        "physics_body",
        lua.create_function(move |lua, (methods, binding): (Table, Table)| {
            lua.create_userdata(Body {
                owner: owner.clone(),
                methods,
                binding,
            })
        })?,
    )?;
    host.set(
        "physics_binding",
        lua.create_function(|_, body: AnyUserData| Ok(body.borrow::<Body>()?.binding.clone()))?,
    )?;
    host.set(
        "physics_options",
        lua.create_function(|_, options: Table| {
            blocks::plain_record(&options, &["cell", "gravity", "friction"])
        })?,
    )?;
    host.set(
        "physics_velocity",
        lua.create_function(|_, velocity: Option<Table>| {
            let Some(velocity) = velocity else {
                return Ok((0, 0, 0.));
            };
            blocks::plain_record(&velocity, &["x", "z"])?;
            let axis = |key| {
                if velocity.raw_get::<mlua::Value>(key)?.is_nil() {
                    Ok(0.)
                } else {
                    blocks::number(&velocity, key)
                }
            };
            let (x, z) = (axis("x")?, axis("z")?);
            let speed = x.abs().max(z.abs());
            if (x != 0. && z != 0.) || speed > 1000. {
                return Err(mlua::Error::runtime(
                    "격자 물리 속도는 X 또는 Z 한 축에서 초당 ±1000칸 이내여야 합니다.",
                ));
            }
            let direction = |value| i32::from(value > 0.) - i32::from(value < 0.);
            Ok((direction(x), direction(z), speed))
        })?,
    )?;
    host.set(
        "physics_motion",
        lua.create_function(
            |_,
             (handle, seconds, gravity, friction, dx, dz, fall_speed, speed): (
                AnyUserData,
                f64,
                f64,
                f64,
                i32,
                i32,
                f64,
                f64,
            )| {
                let block = handle.borrow::<BlockHandle>()?;
                let state = block.state.borrow();
                let scene = MovingShape::new(&state, &block.id)?;
                let step = simulate(
                    &scene,
                    seconds.min(0.25),
                    gravity,
                    friction,
                    [dx, dz],
                    fall_speed,
                    speed,
                );
                Ok((
                    step.shift.x,
                    step.shift.y,
                    step.shift.z,
                    step.fall_speed,
                    step.speed,
                    step.phase,
                ))
            },
        )?,
    )?;
    host.set(
        "physics_blocked",
        lua.create_function(|_, (handle, x, y, z): (AnyUserData, f64, f64, f64)| {
            let block = handle.borrow::<BlockHandle>()?;
            let state = block.state.borrow();
            let scene = MovingShape::new(&state, &block.id)?;
            Ok(scene.overlaps(DVec3::new(x, y, z)))
        })?,
    )?;
    Ok(())
}

struct MovingShape<'a> {
    state: &'a HostState,
    scene: SceneId,
    ids: Vec<String>,
    volumes: Vec<CellVolume>,
    anchors: Vec<DVec3>,
}

impl<'a> MovingShape<'a> {
    fn new(state: &'a HostState, root: &str) -> mlua::Result<Self> {
        let placement = state
            .placements
            .get(root)
            .ok_or_else(|| mlua::Error::runtime("아직 배치되지 않은 블록입니다."))?;
        let ids = blocks::subtree(state, root);
        let placed = || ids.iter().filter_map(|id| state.placements.get(id));
        let volumes = placed().flat_map(space::collidable_volumes).collect();
        let anchors = placed()
            .map(|block| block.world_position)
            .chain(placed().flat_map(space::volumes).map(|volume| volume.min))
            .collect();
        Ok(Self {
            state,
            scene: placement.scene,
            ids,
            volumes,
            anchors,
        })
    }

    fn obstacles(
        &self,
        bounds: CellVolume,
        touching: bool,
    ) -> impl Iterator<Item = CellVolume> + '_ {
        let grid = bounds.cells(touching).filter_map(move |cell| {
            self.state
                .occupied
                .get(&(self.scene, cell))
                .filter(|id| !self.ids.contains(id))
                .map(|_| space::cell_volume(cell))
        });
        let fractional = space::fractional_blocks(self.state, self.scene)
            .filter(|part| !self.ids.contains(&part.id))
            .flat_map(space::collidable_volumes);
        grid.chain(fractional)
    }

    fn overlaps(&self, shift: DVec3) -> bool {
        self.anchors
            .iter()
            .copied()
            .any(|anchor| GridCell::containing(anchor + shift).is_err())
            || self
                .volumes
                .iter()
                .copied()
                .map(|volume| volume.translated(shift))
                .any(|volume| {
                    self.obstacles(volume, false)
                        .any(|other| volume.overlaps(other))
                })
    }

    fn sweep(&self, shift: DVec3, axis: usize, distance: f64) -> Option<f64> {
        let direction = distance.signum();
        let length = distance.abs();
        let limit = f64::from(blocks::MAX_COORDINATE);
        let boundary = self
            .anchors
            .iter()
            .copied()
            .map(|anchor| limit - (anchor + shift)[axis] * direction)
            .fold(f64::INFINITY, f64::min);
        let mut closest = (boundary <= length).then_some(boundary.max(0.));
        for volume in &self.volumes {
            let volume = volume.translated(shift);
            let reach = closest.unwrap_or(length);
            let bounds = volume.swept(axis, direction * reach);
            for obstacle in self.obstacles(bounds, true) {
                if let Some(contact) = volume.contact(obstacle, axis, direction)
                    && contact <= closest.unwrap_or(length)
                {
                    closest = Some(contact);
                }
            }
        }
        closest
    }
}

struct Step {
    shift: DVec3,
    fall_speed: f64,
    speed: f64,
    phase: &'static str,
}

fn simulate(
    shape: &MovingShape<'_>,
    mut seconds: f64,
    gravity: f64,
    friction: f64,
    [dx, dz]: [i32; 2],
    fall_speed: f64,
    speed: f64,
) -> Step {
    let mut shift = DVec3::ZERO;
    let mut grounded = shape.sweep(shift, 1, -1e-7).is_some();
    if !grounded && gravity > 0. {
        let distance = fall_speed.mul_add(seconds, 0.5 * gravity * seconds * seconds);
        if distance == 0. {
            return Step {
                shift,
                fall_speed,
                speed,
                phase: "falling",
            };
        }
        if let Some(contact) = shape.sweep(shift, 1, -distance) {
            shift.y = -contact;
            let impact_speed = fall_speed
                .mul_add(fall_speed, 2. * gravity * contact)
                .sqrt();
            let fall_time = if contact == 0. {
                0.
            } else {
                2. * contact / (fall_speed + impact_speed)
            };
            seconds = (seconds - fall_time).max(0.);
            grounded = true;
        } else {
            shift.y = -distance;
            return Step {
                shift,
                fall_speed: (fall_speed + gravity * seconds).min(1000.),
                speed,
                phase: "falling",
            };
        }
    }
    if speed == 0. {
        return Step {
            shift,
            fall_speed: 0.,
            speed,
            phase: "rest",
        };
    }
    let deceleration = if grounded { friction } else { 0. };
    if deceleration > 0. {
        seconds = seconds.min(speed / deceleration);
    }
    let mut speed_after = (speed - deceleration * seconds).max(0.);
    let distance = (speed + speed_after) * 0.5 * seconds;
    let (axis, direction) = if dx != 0 {
        (0, f64::from(dx))
    } else {
        (2, f64::from(dz))
    };
    let hit = if distance > 0. {
        shape.sweep(shift, axis, direction * distance)
    } else {
        None
    };
    shift[axis] = direction * hit.unwrap_or(distance);
    if hit.is_some() {
        speed_after = 0.;
    }
    let phase = if hit.is_some() {
        "blocked"
    } else if speed_after <= f64::EPSILON {
        "rest"
    } else {
        "sliding"
    };
    Step {
        shift,
        fall_speed: 0.,
        speed: speed_after,
        phase,
    }
}
