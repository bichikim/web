use super::*;

#[test]
fn sound_follows_blocks_and_reappears_using_the_existing_declaration() {
    let mut script = GameScript::new(include_str!("../../../assets/sound.luau").into()).unwrap();
    let mut app = App::new();
    app.add_plugins(TransformPlugin)
        .insert_resource(Assets::<Mesh>::default())
        .insert_resource(Assets::<StandardMaterial>::default())
        .init_resource::<SceneRegistry>();
    let mut initial = script.start_layout().unwrap();
    initial.scenes = script.scene_snapshot().scenes;
    let sound = initial.nodes.as_ref().unwrap()[0].id;
    apply_changes(app.world_mut(), initial).unwrap();
    app.update();

    let inspect = |world: &World| {
        let entity = world.resource::<SceneRegistry>().nodes[&sound];
        let spatial = world.get::<audio::Emitter>(entity).unwrap();
        assert_eq!(spatial.scene, crate::script::SceneId::DEFAULT);
        assert!(spatial.settings.spatial && spatial.settings.looping);
        (
            entity,
            world.get::<GlobalTransform>(entity).unwrap().translation(),
            spatial.settings.playing,
            spatial.settings.volume,
        )
    };
    let click = |script: &mut GameScript| {
        script
            .click(
                ClickInput {
                    target: "block-1".into(),
                    button: bevy::picking::pointer::PointerButton::Primary,
                    screen_position: Vec2::ZERO,
                    hit: None,
                },
                ClickQueries {
                    local_position: &mut |_, point| Ok(point),
                    raycast_all: &mut || Ok(Vec::new()),
                },
            )
            .unwrap()
    };
    let first = inspect(app.world());
    assert_eq!(first.1, Vec3::new(2.5, 1., 0.5));
    assert_eq!(first.3, 0.6);
    let moved = click(&mut script);
    assert_eq!(moved.sounds.len(), 1);
    assert_eq!(moved.sounds[0].parent.as_deref(), Some("block-1"));
    assert!(!moved.sounds[0].settings.looping);
    apply_changes(app.world_mut(), moved).unwrap();
    app.update();
    assert_eq!(
        inspect(app.world()),
        (first.0, Vec3::new(3.5, 1., 0.5), true, 0.4)
    );

    apply_changes(app.world_mut(), click(&mut script)).unwrap();
    assert!(
        !app.world()
            .resource::<SceneRegistry>()
            .nodes
            .contains_key(&sound)
    );
    apply_changes(app.world_mut(), click(&mut script)).unwrap();
    app.update();
    let returned = inspect(app.world());
    assert_ne!(returned.0, first.0);
    assert_eq!(returned.1, Vec3::new(3.5, 1., 0.5));
    assert!(returned.2);
    apply_changes(app.world_mut(), click(&mut script)).unwrap();
    app.update();
    assert_eq!(inspect(app.world()), (returned.0, returned.1, false, 0.4));
    assert!(script.component_preview().contains("컴포넌트 실행 1"));
}

#[test]
fn root_sound_is_non_spatial_and_clip_references_are_typed() {
    let mut script = GameScript::new(
        r#"return function()
            local clip = engine.load_sound("music/theme.ogg")
            return engine.mount(engine.Sound({clip = clip, loop = true}))
        end"#
            .into(),
    )
    .unwrap();
    let initial = script.start_layout().unwrap();
    let nodes = initial.nodes.unwrap();
    let crate::script::NodeValue::Sound(settings) = &nodes[0].value else {
        panic!()
    };
    assert!(!settings.spatial);
    assert_eq!(&*settings.clip, "sounds/music/theme.ogg");
    for body in [
        r#"engine.load_sound("../theme.ogg")"#,
        r#"engine.load_sound("https://example.com/theme.ogg")"#,
        r#"engine.mount(engine.Sound({clip = "theme.ogg"}))"#,
    ] {
        let mut script = GameScript::new(format!("return function() {body} end")).unwrap();
        assert!(script.start_layout().is_err(), "{body}");
    }
}
