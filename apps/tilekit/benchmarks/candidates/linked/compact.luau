--!strict
return function(slots)
    local live = {}
    for _, slot in slots do
        if slot[1] then
            live[#live + 1] = slot
        end
    end
    return live
end
