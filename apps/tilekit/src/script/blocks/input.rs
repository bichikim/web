use super::*;

const MAX_RECTANGULAR_CELLS: i32 = 256;

pub(in crate::script) fn number(table: &Table, key: &str) -> mlua::Result<f32> {
    optional_number(table, key)?
        .ok_or_else(|| mlua::Error::runtime(format!("{key}는 숫자여야 합니다.")))
}

pub(in crate::script) fn optional_number(table: &Table, key: &str) -> mlua::Result<Option<f32>> {
    let value = match table.raw_get::<mlua::Value>(key)? {
        mlua::Value::Nil => return Ok(None),
        mlua::Value::Integer(value) => value as f32,
        mlua::Value::Number(value) => value as f32,
        _ => return Err(mlua::Error::runtime(format!("{key}는 숫자여야 합니다."))),
    };
    if !value.is_finite() {
        return Err(mlua::Error::runtime("유한한 숫자를 지정해야 합니다."));
    }
    Ok(Some(value))
}

pub(in crate::script) fn optional_vector(
    options: &Table,
    key: &str,
    default: Vec3,
) -> mlua::Result<Vec3> {
    let Some(table) = options.raw_get::<Option<Table>>(key)? else {
        return Ok(default);
    };
    plain_record(&table, &["x", "y", "z"])?;
    Ok(Vec3::new(
        optional_number(&table, "x")?.unwrap_or(default.x),
        optional_number(&table, "y")?.unwrap_or(default.y),
        optional_number(&table, "z")?.unwrap_or(default.z),
    ))
}

pub(in crate::script) fn cell(table: Table) -> mlua::Result<GridCell> {
    plain_record(&table, &["x", "y", "z"])?;
    let coordinate = |key| -> mlua::Result<i32> {
        // Validate before conversion so fractional values cannot round onto the grid.
        let value = match table.raw_get::<mlua::Value>(key)? {
            mlua::Value::Integer(value) => value as f64,
            mlua::Value::Number(value) => value,
            _ => return Err(mlua::Error::runtime("격자 좌표는 정수여야 합니다.")),
        };
        if !value.is_finite() || value.fract() != 0.0 || value.abs() > MAX_COORDINATE as f64 {
            return Err(mlua::Error::runtime(
                "격자 좌표는 허용 범위의 정수여야 합니다.",
            ));
        }
        Ok(value as i32)
    };
    Ok(GridCell {
        x: coordinate("x")?,
        y: coordinate("y")?,
        z: coordinate("z")?,
    })
}

pub(in crate::script) fn position(table: &Table) -> mlua::Result<DVec3> {
    plain_record(table, &["x", "y", "z"])?;
    let coordinate = |key| match table.raw_get::<mlua::Value>(key)? {
        mlua::Value::Integer(value) => Ok(value as f64),
        mlua::Value::Number(value) if value.is_finite() => Ok(value),
        _ => Err(mlua::Error::runtime("위치 좌표는 유한한 숫자여야 합니다.")),
    };
    Ok(DVec3::new(
        coordinate("x")?,
        coordinate("y")?,
        coordinate("z")?,
    ))
}

pub(in crate::script) fn read_color(table: Table) -> mlua::Result<[f32; 3]> {
    validate_color([
        number(&table, "r")?,
        number(&table, "g")?,
        number(&table, "b")?,
    ])
}

pub(in crate::script) fn plain_record(table: &Table, fields: &[&str]) -> mlua::Result<()> {
    if table.metatable().is_some() {
        return Err(mlua::Error::runtime(
            "메타테이블이 없는 일반 객체를 전달해야 합니다.",
        ));
    }
    for pair in table
        .clone()
        .pairs::<mlua::Value, mlua::Value>()
        .take(fields.len() + 1)
    {
        let (key, _) = pair?;
        let mlua::Value::String(key) = key else {
            return Err(mlua::Error::runtime(
                "객체 필드는 이름으로 지정해야 합니다.",
            ));
        };
        if !fields.contains(&key.to_str()?.as_ref()) {
            return Err(mlua::Error::runtime("지원하지 않는 객체 필드입니다."));
        }
    }
    Ok(())
}

pub(in crate::script) fn read_definition(
    state: &HostState,
    options: &Table,
    allow_missing_model: bool,
) -> mlua::Result<Arc<BlockDefinition>> {
    plain_record(
        options,
        &[
            "model",
            "model_offset",
            "model_scale",
            "model_rotation",
            "occupied_cells",
            "occupied_size",
            "occupied_regions",
            "collidable",
            "animation",
        ],
    )?;
    let model = if allow_missing_model && options.raw_get::<mlua::Value>("model")?.is_nil() {
        None
    } else {
        Some(models::read(state, &options.raw_get("model")?)?)
    };
    let transform =
        models::read_transform(options, "model_offset", "model_rotation", "model_scale")?;
    let animation = models::animation(state, model.as_deref(), options)?;
    let collidable = match options.raw_get::<mlua::Value>("collidable")? {
        mlua::Value::Nil => true,
        mlua::Value::Boolean(value) => value,
        _ => return Err(mlua::Error::runtime("collidable은 boolean이어야 합니다.")),
    };
    let occupied_cells = match (
        options.raw_get::<Option<Table>>("occupied_cells")?,
        options.raw_get::<Option<Table>>("occupied_size")?,
        options.raw_get::<Option<Table>>("occupied_regions")?,
    ) {
        (Some(cells), None, None) => read_occupied_cells(cells)?,
        (None, Some(size), None) => rectangular_cells(size)?,
        (None, None, Some(regions)) => read_occupied_regions(regions)?,
        _ => {
            return Err(mlua::Error::runtime(
                "occupied_cells, occupied_size, occupied_regions 중 하나를 지정하세요.",
            ));
        }
    };
    Ok(Arc::new(BlockDefinition {
        model,
        animation,
        model_offset: transform.translation,
        model_scale: transform.scale,
        model_rotation: transform.rotation,
        occupied_cells,
        collidable,
    }))
}

fn read_occupied_regions(regions: Table) -> mlua::Result<Vec<GridCell>> {
    components::dense(&regions, MAX_RECTANGULAR_CELLS as usize)?;
    let mut cells = BTreeSet::new();
    for region in regions.sequence_values::<Table>() {
        let region = region?;
        plain_record(&region, &["offset", "size"])?;
        let offset = cell(region.raw_get("offset")?)?;
        let rectangle = rectangular_cells(region.raw_get("size")?)?;
        if cells.len() + rectangle.len() > MAX_RECTANGULAR_CELLS as usize {
            return Err(mlua::Error::runtime(
                "점유 영역의 총 크기는 256칸 이하여야 합니다.",
            ));
        }
        for local in rectangle {
            let point = GridCell {
                x: offset.x + local.x,
                y: offset.y + local.y,
                z: offset.z + local.z,
            };
            if [point.x, point.y, point.z]
                .into_iter()
                .any(|axis| axis.abs() > MAX_COORDINATE)
            {
                return Err(mlua::Error::runtime("점유 영역이 격자 범위를 벗어납니다."));
            }
            if !cells.insert(point) {
                return Err(mlua::Error::runtime(
                    "점유 영역을 서로 겹치게 지정할 수 없습니다.",
                ));
            }
        }
    }
    if cells.is_empty() {
        return Err(mlua::Error::runtime("점유 영역을 한 개 이상 지정하세요."));
    }
    Ok(cells.into_iter().collect())
}

fn rectangular_cells(size: Table) -> mlua::Result<Vec<GridCell>> {
    let GridCell { x, y, z } = cell(size)?;
    let count = x.checked_mul(y).and_then(|area| area.checked_mul(z));
    if x < 1 || y < 1 || z < 1 || count.is_none_or(|count| count > MAX_RECTANGULAR_CELLS) {
        return Err(mlua::Error::runtime(
            "occupied_size는 양의 정수이며 총 256칸 이하여야 합니다.",
        ));
    }
    Ok((0..z)
        .flat_map(|z| (0..y).flat_map(move |y| (0..x).map(move |x| GridCell { x, y, z })))
        .collect())
}

fn read_occupied_cells(cells: Table) -> mlua::Result<Vec<GridCell>> {
    if cells.metatable().is_some() {
        return Err(mlua::Error::runtime("점유 셀은 일반 배열이어야 합니다."));
    }
    let count = cells.raw_len();
    if !(1..=MAX_CELLS).contains(&count) {
        return Err(mlua::Error::runtime(
            "점유 셀은 1개에서 16개까지 지정할 수 있습니다.",
        ));
    }
    // Bound even malformed sparse tables before building host-owned data.
    if cells
        .clone()
        .pairs::<mlua::Value, mlua::Value>()
        .take(MAX_CELLS + 1)
        .count()
        != count
    {
        return Err(mlua::Error::runtime("점유 셀은 연속된 배열이어야 합니다."));
    }
    let occupied_cells = (1..=count)
        .map(|index| cell(cells.raw_get(index)?))
        .collect::<mlua::Result<Vec<_>>>()?;
    if occupied_cells
        .iter()
        .copied()
        .collect::<BTreeSet<_>>()
        .len()
        != count
    {
        return Err(mlua::Error::runtime("점유 셀을 중복 지정할 수 없습니다."));
    }
    Ok(occupied_cells)
}
