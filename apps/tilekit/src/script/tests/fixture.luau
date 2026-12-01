-- Test-only layout: isolate root branches while preserving logical ancestry.
local fixture_index = 0
local function fixture_block(options)
    fixture_index += 1
    local color = options.color
    local model = engine.create_box_model({
        size = {x=1,y=1,z=1}, color = {r=color[1],g=color[2],b=color[3]},
    })
    local definition = {
        model=model, model_offset={x=0.5,y=0.5,z=0.5},
        occupied_cells={{x=0,y=0,z=0}},
    }
    local block = engine.create_block(definition)
    engine.default_scene.spawn(block,{parent=options.parent,
        cell={x=if options.parent then fixture_index else (fixture_index-1)*1024,y=0,z=0}})
    return block
end
