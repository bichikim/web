use super::*;

pub(super) struct Candidate {
    pub(super) block: BlockPlacement,
    pub(super) is_placed: bool,
    pub(super) cell: GridCell,
    pub(super) declared_position: DVec3,
}

pub(super) fn read_placement(
    state: &HostState,
    item: &Table,
    parent_placement: impl Fn(&str) -> Option<(SceneId, DVec3, bool)>,
) -> mlua::Result<Candidate> {
    let handle: AnyUserData = item.raw_get("block")?;
    let block = handle.borrow::<BlockHandle>()?;
    if !state.managed.contains(&block.id) || state.retiring.contains(&block.id) {
        return Err(mlua::Error::runtime("유효하지 않은 선언형 블록입니다."));
    }
    let scene: AnyUserData = item.raw_get("scene")?;
    let scene = scene.borrow::<scenes::SceneHandle>()?;
    if !Rc::ptr_eq(&scene.state, &block.state) {
        return Err(mlua::Error::runtime("다른 엔진의 씬입니다."));
    }
    let local: Table = item.raw_get("cell")?;
    let (cell, position) = if item.raw_get::<bool>("continuous")? {
        let position = blocks::position(&local)?;
        (GridCell::containing(position)?, position)
    } else {
        let cell = blocks::cell(local)?;
        (cell, cell.position().as_dvec3())
    };
    let parent: Option<AnyUserData> = item.raw_get("parent")?;
    let parent = parent
        .map(|parent| parent.borrow::<BlockHandle>().map(|value| value.id.clone()))
        .transpose()?;
    let parent_data = parent
        .as_deref()
        .map(|id| {
            parent_placement(id)
                .ok_or_else(|| mlua::Error::runtime("선언형 부모 배치 순서가 유효하지 않습니다."))
        })
        .transpose()?;
    let requested_placement = match item.raw_get::<mlua::Value>("placed")? {
        mlua::Value::Boolean(value) => value,
        _ => return Err(mlua::Error::runtime("placed는 boolean이어야 합니다.")),
    };
    let frame = group::for_item(item)?;
    let is_placed = requested_placement
        && frame.as_ref().is_none_or(|frame| frame.placed)
        && parent_data.is_none_or(|(_, _, placed)| placed);
    let instance = &state.instances[&block.id];
    let definition: AnyUserData = item.raw_get("definition")?;
    let definition = definition.borrow::<Definition>()?;
    if !Rc::ptr_eq(&definition.owner, &state.owner) {
        return Err(mlua::Error::runtime("다른 엔진의 모델 정의입니다."));
    }
    let definition = definition.value.clone();
    let translated = frame
        .as_ref()
        .map_or(Ok(cell), |frame| frame.block_cell(cell))?;
    let declared_position = position;
    // Keep a forced displacement until the script supplies a different local position.
    let push_offset = if declared_position == instance.declared_position {
        instance.push_offset
    } else {
        DVec3::ZERO
    };
    let position = position + (translated.position() - cell.position()).as_dvec3() + push_offset;
    let world_position = if let Some((parent_scene, parent_position, _)) = parent_data {
        if parent_scene != scene.id {
            return Err(mlua::Error::runtime("부모 블록은 같은 씬에 있어야 합니다."));
        }
        parent_position + position
    } else {
        position
    };
    let world_cell = GridCell::containing(world_position)?;
    let model_id =
        |definition: &blocks::BlockDefinition| definition.model.as_ref().map(|model| model.id);
    let default_color = if model_id(&instance.definition) != model_id(&definition) {
        definition.default_color()
    } else {
        instance.color
    };
    let color = item
        .raw_get::<Option<Table>>("color")?
        .map(blocks::read_color)
        .transpose()?
        .unwrap_or(default_color);
    let placement = BlockPlacement {
        id: block.id.clone(),
        scene: scene.id,
        parent,
        position: position.as_vec3(),
        world_cell,
        world_position,
        color,
        definition,
    };
    Ok(Candidate {
        block: placement,
        is_placed,
        cell: translated,
        declared_position,
    })
}
