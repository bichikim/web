use super::*;

#[test]
fn repeated_subtree_despawn_and_respawn_rebuilds_entities_without_retaining_assets() {
    let mut script=GameScript::new(r#"return function()
            local scene=engine.default_scene
            local model=engine.create_box_model({size={x=1,y=1,z=1},color={r=0,g=0,b=1}})
            local definition={model=model,occupied_cells={{x=0,y=0,z=0}}}
            local control=engine.create_block(definition)
            scene.spawn(control,{cell={x=-3,y=0,z=0}})
            local parent=engine.create_block(definition)
            scene.spawn(parent,{cell={x=0,y=0,z=0}})
            local child=engine.create_block(definition)
            scene.spawn(child,{parent=parent,cell={x=2,y=0,z=0}})
            local placed=true
            control.subscribe("click",function()
                if placed then scene.despawn(parent) else scene.spawn(parent,{cell={x=10,y=0,z=0}}) end
                placed=not placed
            end)
        end"#.into()).unwrap();
    let blocks = script.spawn().unwrap();
    let mut app = App::new();
    app.add_plugins((MinimalPlugins, bevy::asset::AssetPlugin::default()))
        .init_asset::<Mesh>()
        .init_asset::<StandardMaterial>()
        .init_resource::<SceneRegistry>()
        .init_resource::<crate::preview::Settings>();
    apply_changes(
        app.world_mut(),
        WorldChanges {
            scenes: script.scene_snapshot().scenes,
            spawns: blocks,
            ..default()
        },
    )
    .unwrap();
    app.update();
    let initial_meshes = app.world().resource::<Assets<Mesh>>().len();
    let initial_materials = app.world().resource::<Assets<StandardMaterial>>().len();
    let old = app.world().resource::<SceneRegistry>().blocks["block-2"];
    for index in 0..20 {
        let mut local = |_: &str, point| Ok(point);
        let mut raycast = || Ok(Vec::new());
        let changes = script
            .click(
                ClickInput {
                    target: "block-1".into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::ZERO,
                    hit: None,
                },
                ClickQueries {
                    local_position: &mut local,
                    raycast_all: &mut raycast,
                },
            )
            .unwrap();
        apply_changes(app.world_mut(), changes).unwrap();
        app.update();
        let registry = app.world().resource::<SceneRegistry>();
        if index % 2 == 0 {
            assert_eq!(registry.blocks.len(), 1);
            assert!(app.world().get_entity(old).is_err());
            assert_eq!(
                app.world_mut().query::<&Visual>().iter(app.world()).count(),
                1
            );
            assert_eq!(
                app.world_mut()
                    .query::<&crate::preview::Layer>()
                    .iter(app.world())
                    .count(),
                4
            );
        } else {
            assert_eq!(registry.blocks.len(), 3);
            let parent = registry.blocks["block-2"];
            let child = registry.blocks["block-3"];
            assert_eq!(app.world().get::<ChildOf>(child).unwrap().parent(), parent);
            assert_eq!(
                app.world().get::<Transform>(parent).unwrap().translation,
                Vec3::new(10., 0., 0.)
            );
            assert_eq!(
                app.world().get::<Transform>(child).unwrap().translation,
                Vec3::new(2., 0., 0.)
            );
        }
    }
    // Asset cleanup follows handle drops through Bevy's asset lifecycle.
    app.update();
    assert_eq!(app.world().resource::<Assets<Mesh>>().len(), initial_meshes);
    assert_eq!(
        app.world().resource::<Assets<StandardMaterial>>().len(),
        initial_materials
    );
    assert_eq!(app.world().resource::<SceneRegistry>().meshes.len(), 1);
}
