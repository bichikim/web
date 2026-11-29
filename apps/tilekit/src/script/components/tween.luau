local kind, fail, next_key = type, error, next
local infinity = 1 / 0

local function finite(value)
    return kind(value) == "number" and value > -infinity and value < infinity
end

return function(host, api, own, owner, invoke)
    local playing = {}

    local function remove(track)
        if not playing[track] then return end
        playing[track] = nil
        if next_key(playing) == nil then host.tween_pending(false) end
    end

    local function create_tween(initial, options, carry_time)
        if not finite(initial) then fail("tween의 초깃값은 유한한 숫자여야 합니다.", 0) end
        if options ~= nil and kind(options) ~= "table" then fail("tween 옵션은 객체여야 합니다.", 0) end
        local easing = if options then options.easing else nil
        if easing ~= nil and easing ~= "linear" and easing ~= "smooth" then
            fail("tween easing은 linear 또는 smooth여야 합니다.", 0)
        end
        local get, set = api.create_signal(initial)
        local track = {set = set, linear = easing == "linear"}
        local scope = owner()
        local function cancel()
            track.complete = nil
            remove(track)
        end
        own(cancel)

        local function play(target, seconds, complete)
            host.check()
            if not finite(target) or not finite(seconds) or seconds < 0 then
                fail("tween에는 유한한 목표값과 0 이상의 재생 시간을 지정하세요.", 0)
            end
            if complete ~= nil and kind(complete) ~= "function" then
                fail("tween 완료 콜백은 함수여야 합니다.", 0)
            end
            local from = get()
            track.complete = complete and function(remaining)
                invoke(scope, complete, if carry_time then remaining else nil)
            end
            if seconds == 0 or from == target then
                remove(track)
                set(target)
                local callback = track.complete
                track.complete = nil
                if callback then callback(0) end
                return
            end
            if next_key(playing) == nil then host.tween_pending(true) end
            track.from, track.target, track.duration, track.elapsed = from, target, seconds, 0
            playing[track] = true
        end

        return get, play, function()
            host.check()
            cancel()
        end, cancel
    end

    function api.create_tween(initial, options)
        local get, play, cancel = create_tween(initial, options, false)
        return get, play, cancel
    end

    local function tick(delta)
        local completed = {}
        for track in playing do
            track.elapsed += delta
            if track.elapsed >= track.duration then
                track.set(track.target)
                remove(track)
                if track.complete then
                    completed[#completed + 1] = {track, track.complete, track.elapsed - track.duration}
                end
            else
                local fraction = track.elapsed / track.duration
                local progress = if track.linear then fraction else fraction * fraction * (3 - 2 * fraction)
                track.set(track.from * (1 - progress) + track.target * progress)
            end
        end
        for _, completion in completed do
            local track, callback = completion[1], completion[2]
            if track.complete == callback then
                track.complete = nil
                callback(completion[3])
            end
        end
    end
    return tick, create_tween
end
