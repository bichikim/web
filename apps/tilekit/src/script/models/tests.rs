use super::*;

#[test]
fn plain_definitions_reject_model_handles_owned_by_another_engine() {
    let mut script = GameScript::new(
        r#"return function()
            engine.create_block({model=foreign,occupied_cells={{x=0,y=0,z=0}}})
        end"#
            .into(),
    )
    .unwrap();
    let model = script
        .lua
        .create_userdata(ModelHandle {
            owner: Rc::new(()),
            model: Arc::new(ModelAsset {
                id: 0,
                geometry: ModelGeometry::Box(Vec3::ONE),
                color: [0.0; 3],
            }),
        })
        .unwrap();
    script.lua.globals().raw_set("foreign", model).unwrap();
    assert!(script.spawn().unwrap_err().contains("다른 엔진"));
    assert!(script.state.borrow().instances.is_empty());
}

#[test]
fn model_clips_are_typed_and_must_belong_to_the_rendered_asset() {
    let mut script = GameScript::new(r#"return function()
        local model = engine.load_model("one.glb")
        local clip = model.clip("Walk")
        local other = engine.load_model("two.glb")
        engine.mount(engine.Block({model = other, occupied_cells = {{x=0,y=0,z=0}}, animation = {clip=clip}}))
    end"#.into()).unwrap();
    assert!(script.spawn().unwrap_err().contains("같은 GLB 모델"));
}
