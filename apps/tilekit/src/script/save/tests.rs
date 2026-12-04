use super::*;

#[test]
fn nested_records_and_arrays_round_trip_as_independent_values() {
    let lua = Lua::new();
    let original: Table = lua.load(r#"return {cell = {x = 4, z = -2}, items = {"등불", "지도"}, coins = 2.5, visited = true}"#).eval().unwrap();
    let data = encode(Value::Table(original.clone())).unwrap();
    original.get::<Table>("cell").unwrap().set("x", 5).unwrap();

    let first = decode(&lua, &data).unwrap();
    assert_eq!(
        first
            .get::<Table>("items")
            .unwrap()
            .get::<String>(1)
            .unwrap(),
        "등불"
    );
    assert_eq!(first.get::<f64>("coins").unwrap(), 2.5);
    assert!(first.get::<bool>("visited").unwrap());
    first.get::<Table>("cell").unwrap().set("x", 8).unwrap();

    let loaded = decode(&lua, &data).unwrap().get::<Table>("cell").unwrap();
    assert_eq!(loaded.get::<i32>("x").unwrap(), 4);
    assert_eq!(loaded.get::<i32>("z").unwrap(), -2);
}

#[test]
fn non_data_values_and_sparse_tables_are_rejected() {
    let lua = Lua::new();
    for source in [
        "return function() end",
        "return {callback = function() end}",
        "return {value = 0/0}",
        "return {value = 1/0}",
        "return {[3] = '등불'}",
        "return {true, coins = 1}",
        "return setmetatable({}, {})",
    ] {
        assert!(
            encode(lua.load(source).eval().unwrap()).is_err(),
            "{source}"
        );
    }
    assert!(decode(&lua, r#"{"value":null}"#).is_err());
    assert!(decode(&lua, "[] invalid").is_err());
}

#[test]
fn save_data_limits_apply_before_accessing_storage() {
    let lua = Lua::new();
    let cyclic = lua
        .load("local data = {} data.self = data return data")
        .eval()
        .unwrap();
    assert_eq!(encode(cyclic), Err(TOO_DEEP));
    let table = lua.create_table().unwrap();
    table.set("text", "\n".repeat(MAX_BYTES / 2)).unwrap();
    assert_eq!(encode(Value::Table(table)), Err(TOO_LARGE));
    let table = lua
        .create_sequence_from(std::iter::repeat_n(true, MAX_ITEMS))
        .unwrap();
    assert_eq!(encode(Value::Table(table)), Err(TOO_MANY));
}
