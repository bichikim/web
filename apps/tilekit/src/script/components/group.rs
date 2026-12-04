use super::*;
use bevy::math::{Affine3A, DMat3, DVec3};

const POSITION_LIMIT: f32 = 1_000_000.;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
pub enum MeshGroupId {
    Declaration(u32),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MeshGroup {
    pub id: MeshGroupId,
    pub transform: Transform,
}

#[derive(Clone)]
pub(in crate::script) struct Frame {
    transform: Affine3A,
    render_transform: Affine3A,
    mesh_groups: Arc<[MeshGroup]>,
    block_compatible: bool,
    pub placed: bool,
}

impl Default for Frame {
    fn default() -> Self {
        Self {
            transform: Affine3A::IDENTITY,
            render_transform: Affine3A::IDENTITY,
            mesh_groups: Arc::default(),
            block_compatible: true,
            placed: true,
        }
    }
}

impl UserData for Frame {}

pub(super) fn install(lua: &Lua, host: &Table) -> mlua::Result<()> {
    host.set(
        "group_options",
        lua.create_function(|_, options: Table| {
            blocks::plain_record(&options, &["position", "rotation", "scale", "placed"])
        })?,
    )?;
    let next_id = Cell::new(0u32);
    host.set(
        "group_id",
        lua.create_function(move |_, ()| {
            let id = next_id
                .get()
                .checked_add(1)
                .ok_or_else(|| mlua::Error::runtime("Group 식별자 한도를 초과했습니다."))?;
            next_id.set(id);
            Ok(id)
        })?,
    )?;
    host.set(
        "group_frame",
        lua.create_function(
            |lua, (parent, options, id): (Option<AnyUserData>, Table, u32)| {
                let parent = read(parent)?.unwrap_or_default();
                lua.create_userdata(parent.compose(local_frame(&options, id)?))
            },
        )?,
    )?;
    Ok(())
}

fn local_frame(options: &Table, id: u32) -> mlua::Result<Frame> {
    let position = vector(options, "position", DVec3::ZERO)?;
    let rotation = vector(options, "rotation", DVec3::ZERO)?;
    let scale = vector(options, "scale", DVec3::ONE)?;
    if position.abs().max_element() > f64::from(POSITION_LIMIT)
        || rotation.abs().max_element() > 360_000.
        || scale.min_element() < 0.01
        || scale.max_element() > 100.
    {
        return Err(mlua::Error::runtime(
            "Group 위치·회전·배율 범위를 초과했습니다.",
        ));
    }
    let placed = match options.raw_get::<mlua::Value>("placed")? {
        mlua::Value::Nil => true,
        mlua::Value::Boolean(value) => value,
        _ => {
            return Err(mlua::Error::runtime(
                "Group의 placed는 boolean이어야 합니다.",
            ));
        }
    };
    let degrees = rotation % DVec3::splat(360.);
    let aligned = position == position.round() && scale == DVec3::ONE;
    let block_compatible = aligned && rotation == DVec3::ZERO;
    let radians = (degrees * (std::f64::consts::PI / 180.)).as_vec3();
    let rotation = Quat::from_euler(EulerRot::ZYX, radians.z, radians.y, radians.x);
    let render_transform =
        Affine3A::from_scale_rotation_translation(scale.as_vec3(), rotation, position.as_vec3());
    let mut transform = render_transform;
    if aligned && degrees % DVec3::splat(90.) == DVec3::ZERO {
        // Keep exact signed axes for right-angle mesh transforms.
        transform.matrix3.x_axis = transform.matrix3.x_axis.round();
        transform.matrix3.y_axis = transform.matrix3.y_axis.round();
        transform.matrix3.z_axis = transform.matrix3.z_axis.round();
    }
    Ok(Frame {
        transform,
        render_transform,
        mesh_groups: Arc::from([MeshGroup {
            id: MeshGroupId::Declaration(id),
            transform: Transform {
                translation: position.as_vec3(),
                rotation,
                scale: scale.as_vec3(),
            },
        }]),
        block_compatible,
        placed,
    })
}

fn vector(options: &Table, key: &str, default: DVec3) -> mlua::Result<DVec3> {
    let Some(value) = options.raw_get::<Option<Table>>(key)? else {
        return Ok(default);
    };
    blocks::plain_record(&value, &["x", "y", "z"])?;
    let axis = |name, default| match value.raw_get::<mlua::Value>(name)? {
        mlua::Value::Nil => Ok(default),
        mlua::Value::Integer(number) => Ok(number as f64),
        mlua::Value::Number(number) if number.is_finite() => Ok(number),
        _ => Err(mlua::Error::runtime(format!(
            "Group의 {key}.{name}은 유한한 숫자여야 합니다."
        ))),
    };
    Ok(DVec3::new(
        axis("x", default.x)?,
        axis("y", default.y)?,
        axis("z", default.z)?,
    ))
}

fn read(value: Option<AnyUserData>) -> mlua::Result<Option<Frame>> {
    value
        .map(|value| value.borrow::<Frame>().map(|frame| frame.clone()))
        .transpose()
}

pub(in crate::script) fn for_item(item: &Table) -> mlua::Result<Option<Frame>> {
    read(item.raw_get("group")?)
}

impl Frame {
    pub fn compose(self, child: Self) -> Self {
        let mesh_groups = if self.mesh_groups.is_empty() {
            child.mesh_groups
        } else {
            self.mesh_groups
                .iter()
                .chain(child.mesh_groups.iter())
                .copied()
                .collect()
        };
        Self {
            transform: self.transform * child.transform,
            render_transform: self.render_transform * child.render_transform,
            mesh_groups,
            block_compatible: self.block_compatible && child.block_compatible,
            placed: self.placed && child.placed,
        }
    }

    pub fn point(&self, point: Vec3) -> mlua::Result<Vec3> {
        let position = self.transform.transform_point3(point);
        if !position.is_finite() || position.abs().max_element() > POSITION_LIMIT {
            return Err(mlua::Error::runtime(
                "Group 변환 후 좌표 범위를 초과했습니다.",
            ));
        }
        Ok(position)
    }

    pub fn mesh(
        &self,
        mut transform: Transform,
        position: Vec3,
    ) -> mlua::Result<(Transform, Arc<[MeshGroup]>)> {
        let linear = (self.transform * transform.compute_affine()).matrix3;
        if [linear.x_axis, linear.y_axis, linear.z_axis]
            .iter()
            .map(|axis| axis.length_squared())
            .any(|length| !length.is_finite() || length <= 0.)
        {
            return Err(mlua::Error::runtime(
                "Group 변환 후 메시 회전·배율이 유효하지 않습니다.",
            ));
        }
        // Rounded grid axes keep placement exact. Preserve Bevy's hierarchy
        // and correct its accumulated rotation error at the mesh origin.
        let difference = position
            - self
                .render_transform
                .transform_point3(transform.translation);
        if difference != Vec3::ZERO {
            let axes = self.render_transform.matrix3;
            let inverse = DMat3::from_cols(
                Vec3::from(axes.x_axis).as_dvec3(),
                Vec3::from(axes.y_axis).as_dvec3(),
                Vec3::from(axes.z_axis).as_dvec3(),
            )
            .inverse();
            let translation =
                (transform.translation.as_dvec3() + inverse * difference.as_dvec3()).as_vec3();
            if !translation.is_finite() {
                return Err(mlua::Error::runtime(
                    "Group 변환 후 메시 오프셋이 유효하지 않습니다.",
                ));
            }
            transform.translation = translation;
        }
        Ok((transform, self.mesh_groups.clone()))
    }

    pub fn block_cell(&self, cell: GridCell) -> mlua::Result<GridCell> {
        if !self.block_compatible {
            return Err(mlua::Error::runtime(
                "블록이 있는 Group의 위치는 정수, 배율은 1, 회전은 0도여야 합니다.",
            ));
        }
        Ok(to_cell(self.point(cell.position())?))
    }
}

fn to_cell(value: Vec3) -> GridCell {
    GridCell {
        x: value.x as i32,
        y: value.y as i32,
        z: value.z as i32,
    }
}
