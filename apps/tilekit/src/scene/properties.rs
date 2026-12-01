use super::*;

pub(super) fn preview(world: &World) -> String {
    let Some(registry) = world.get_resource::<SceneRegistry>() else {
        return String::new();
    };
    if registry.node_layout.is_empty() {
        return String::new();
    }
    if registry
        .node_layout
        .iter()
        .any(|node| matches!(node.value, crate::script::NodeValue::Mesh { .. }))
    {
        let values = registry
            .node_layout
            .iter()
            .filter_map(|node| {
                let crate::script::NodeValue::Mesh { ref model, .. } = node.value else {
                    return None;
                };
                let entity = *registry.nodes.get(&node.id)?;
                let transform = world.get::<Transform>(entity)?;
                if matches!(
                    model.geometry,
                    crate::script::ModelGeometry::Box(_) | crate::script::ModelGeometry::Sphere(_)
                ) {
                    let mesh = world.get::<Mesh3d>(entity)?;
                    if registry.meshes.get(&model.id) != Some(&mesh.0) {
                        return None;
                    }
                }
                let shape = match &model.geometry {
                    crate::script::ModelGeometry::Box(_) => "상자",
                    crate::script::ModelGeometry::Sphere(_) => "구",
                    crate::script::ModelGeometry::Gltf(_) => "GLB",
                    crate::script::ModelGeometry::Terrain(_) => "지형",
                };
                let (roll, _, _) = transform.rotation.to_euler(EulerRot::ZYX);
                Some(format!(
                    "{shape} x {:.2} · 회전 z {:.0}° · 배율 x {:.2}",
                    node.position.x,
                    roll.to_degrees(),
                    transform.scale.x
                ))
            })
            .collect::<Vec<_>>();
        return format!("메시 {} · {}", values.len(), values.join(" / "));
    }
    let visual = registry
        .blocks
        .values()
        .filter_map(|owner| world.get::<Children>(*owner))
        .flat_map(|children| children.iter())
        .find(|entity| {
            world.get::<Visual>(*entity).is_some() && world.get::<Mesh3d>(*entity).is_some()
        });
    let Some(visual) = visual else {
        return String::new();
    };
    let owner = world.get::<Visual>(visual).unwrap().owner;
    let position = world.get::<Transform>(owner).unwrap().translation;
    let Some(transform) = world.get::<Transform>(visual) else {
        return String::new();
    };
    let mesh = world.get::<Mesh3d>(visual).unwrap();
    let model = registry
        .meshes
        .iter()
        .find(|(_, handle)| **handle == mesh.0)
        .map(|(id, _)| id + 1)
        .unwrap_or(0);
    let lights = registry
        .nodes
        .values()
        .filter_map(|entity| world.get::<PointLight>(*entity))
        .collect::<Vec<_>>();
    let camera = registry.nodes.values().find(|entity| {
        world
            .get::<Camera>(**entity)
            .is_some_and(|camera| camera.is_active)
    });
    let (x, fov) = camera
        .and_then(|entity| {
            Some((
                world.get::<Transform>(*entity)?.translation.x,
                match world.get::<Projection>(*entity)? {
                    Projection::Perspective(projection) => projection.fov.to_degrees(),
                    _ => 0.,
                },
            ))
        })
        .unwrap_or_default();
    let (_, rotation, _) = transform.rotation.to_euler(EulerRot::XYZ);
    format!(
        "모델 {model} · 오프셋 x {:.1} · 회전 y {:.0}° · 배율 x {:.1} · 밝기 {:.0} · 카메라 x {x:.1} · FOV {fov:.0}° · 조명 {} · 카메라 {} · 블록 x {:.1} z {:.1}",
        transform.translation.x,
        rotation.to_degrees(),
        transform.scale.x,
        lights.first().map(|light| light.intensity).unwrap_or(0.),
        lights.len(),
        usize::from(camera.is_some()),
        position.x,
        position.z
    )
}
