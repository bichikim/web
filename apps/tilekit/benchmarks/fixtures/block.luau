-- Frozen entry example for tests of the historical event implementations.
return function()
    local colors = {{0.25, 0.55, 1.0}, {1.0, 0.45, 0.18}, {0.3, 0.85, 0.55}}
    local block = engine.spawn_block({position = {0, 0, 0}, color = colors[1]})
    local color_index = 1
    local dispose = block.subscribe("click", function(event)
        color_index = color_index % #colors + 1
        event.target.set_color(colors[color_index])
    end)
    return function() dispose() end
end
