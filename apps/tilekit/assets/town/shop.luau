--!strict
type ShopContext = {
    coins: number?, lamp: boolean?, map: boolean?, restore_message: string?,
    artifact: () -> boolean, quest: () -> string, shop_name: string,
    location: () -> string, on_buy: () -> (), on_save: () -> (boolean, string?),
}

return function(context: ShopContext)
    local UI = engine.UI
    local menu, set_menu = engine.create_signal(nil :: string?)
    local coins, set_coins = engine.create_signal(context.coins or 12)
    local lamp, set_lamp = engine.create_signal(context.lamp == true)
    local map, set_map = engine.create_signal(context.map == true)
    local shop_status, set_shop_status = engine.create_signal(nil :: string?)
    local save_status, set_save_status = engine.create_signal(nil :: string?)
    local restore_message = context.restore_message

    local function buy_item(index: number)
        local lamp_selected = index == 1
        local owned, price = if lamp_selected then lamp() else map(), if lamp_selected then 5 else 3
        if owned then
            set_shop_status("가방에 이미 들어 있어요.")
        elseif coins() < price then
            set_shop_status("갖고 있는 돈이 모자라요.")
        else
            set_coins(coins() - price)
            if lamp_selected then set_lamp(true) else set_map(true) end
            set_shop_status("가방에 담았어요.")
            context.on_buy()
        end
    end

    local function journal_text()
        local page = menu()
        local artifact, quest = context.artifact, context.quest
        if page == "shop" then
            return "소지금 " .. coins() .. "닢\n" .. (shop_status() or "어떤 물건이 필요하세요?")
        elseif page == "bag" then
            return "소지금 " .. coins() .. "닢"
        elseif page == "map" then
            return if map() then "버드나루 → 남쪽 과수원 → 개울 다리 → 울림굴\n울림굴 동쪽 출구 → 솔바람 숲 → 긴해안\n"
                .. "서쪽 집 · 바람 연구소    광장 위쪽 · 갈대상회" else "갈대상회에서 바람 지도를 구할 수 있어요."
        elseif page == "quest" then
            if quest() == "done" then return "바람의 기록 · 완료\n풍향판을 해온에게 돌려주었어요." end
            if artifact() then return "풍향판을 바람 연구소의 해온에게 가져가세요." end
            if quest() == "search" then return "울림굴에서 오래된 풍향판을 찾으세요." end
            return "바람 연구소에서 해온을 만나 보세요."
        end
        local location, status = context.location(), save_status()
        return if status then location .. "\n" .. status else location
    end

    local function save_journal()
        local written, write_error = context.on_save()
        set_save_status(if written then "저장했어요." else write_error)
    end

    local function close_menu()
        local page = menu()
        set_menu(if page == "shop" or page == "journal" then nil else "journal")
    end

    return {
        coins = coins,
        has_lamp = lamp,
        has_map = map,
        is_open = function() return menu() ~= nil end,
        add_coins = function(amount) set_coins(coins() + amount) end,
        open_shop = function()
            set_shop_status(nil)
            set_menu("shop")
        end,
        open_journal = function()
            set_save_status(restore_message)
            restore_message = nil
            set_menu("journal")
        end,
        screen = function()
            local function on_page(page: string)
                return function() return menu() == page end
            end
            local function open_page(page: string)
                return function() set_menu(page) end
            end
            return engine.Screen({open = function() return menu() ~= nil end,
                title = function() return ({shop = context.shop_name, bag = "가방", map = "바람 지도",
                    quest = "의뢰"})[menu()] or "여행 수첩" end,
                text = journal_text, on_cancel = close_menu, children = {
                    UI.Row({visible = on_page("shop"), children = {
                        UI.Button({label = "등불 · 5닢", on_click = function() buy_item(1) end}),
                        UI.Button({label = "바람 지도 · 3닢", on_click = function() buy_item(2) end}),
                    }}),
                    UI.Row({visible = on_page("journal"), children = {
                        UI.Button({label = "가방", on_click = open_page("bag")}),
                        UI.Button({label = "지도", on_click = open_page("map")}),
                        UI.Button({label = "의뢰", on_click = open_page("quest")}),
                        UI.Button({label = "저장", on_click = save_journal}),
                    }}),
                    UI.List({visible = on_page("bag"), children = {
                        UI.Text({text = function() return "등불 · " .. (if lamp() then "있음" else "없음") end}),
                        UI.Text({text = function() return "바람 지도 · " .. (if map() then "있음" else "없음") end}),
                        UI.Text({text = "오래된 풍향판", visible = context.artifact}),
                    }}),
                    UI.Button({label = "수첩으로", on_click = open_page("journal"),
                        visible = function() return menu() ~= "shop" and menu() ~= "journal" end}),
                }})
        end,
    }
end
