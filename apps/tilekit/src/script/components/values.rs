use super::*;

pub(super) fn copy_value(
    lua: &Lua,
    value: mlua::Value,
    owner: &Rc<()>,
    functions: bool,
    path: &mut BTreeSet<usize>,
    count: &mut usize,
) -> mlua::Result<mlua::Value> {
    *count += 1;
    if *count > 2048 || path.len() > 32 {
        return Err(mlua::Error::runtime(
            "반응성 데이터 크기·깊이를 초과했습니다.",
        ));
    }
    match value {
        mlua::Value::Nil
        | mlua::Value::Boolean(_)
        | mlua::Value::Integer(_)
        | mlua::Value::String(_) => Ok(value),
        mlua::Value::Number(number) if number.is_finite() => Ok(value),
        mlua::Value::Function(_) if functions => Ok(value),
        mlua::Value::UserData(ref data)
            if data
                .borrow::<Declaration>()
                .is_ok_and(|node| Rc::ptr_eq(&node.owner, owner))
                || data
                    .borrow::<models::ModelHandle>()
                    .is_ok_and(|model| Rc::ptr_eq(&model.owner, owner))
                || data
                    .borrow::<models::ModelClip>()
                    .is_ok_and(|clip| Rc::ptr_eq(&clip.owner, owner))
                || data
                    .borrow::<sound::Clip>()
                    .is_ok_and(|clip| Rc::ptr_eq(&clip.owner, owner))
                || data
                    .borrow::<scenes::SceneHandle>()
                    .is_ok_and(|scene| Rc::ptr_eq(&scene.state.borrow().owner, owner))
                || data
                    .borrow::<physics::Body>()
                    .is_ok_and(|body| functions && Rc::ptr_eq(&body.owner, owner)) =>
        {
            Ok(value)
        }
        mlua::Value::Table(table) => {
            if table.metatable().is_some() || !path.insert(table.to_pointer() as usize) {
                return Err(mlua::Error::runtime(
                    "순환·메타테이블 데이터는 지원하지 않습니다.",
                ));
            }
            let output = lua.create_table()?;
            for pair in table.clone().pairs::<mlua::Value, mlua::Value>() {
                let (key, value) = pair?;
                if !matches!(
                    key,
                    mlua::Value::String(_) | mlua::Value::Integer(_) | mlua::Value::Number(_)
                ) {
                    return Err(mlua::Error::runtime("데이터 키가 유효하지 않습니다."));
                }
                output.raw_set(key, copy_value(lua, value, owner, functions, path, count)?)?;
            }
            path.remove(&(table.to_pointer() as usize));
            output.set_readonly(true);
            Ok(mlua::Value::Table(output))
        }
        _ => Err(mlua::Error::runtime(
            "지원하지 않는 반응성 값 또는 다른 엔진의 참조입니다.",
        )),
    }
}

pub(in crate::script) fn dense(table: &Table, limit: usize) -> mlua::Result<()> {
    if table.metatable().is_some() || table.raw_len() > limit {
        return Err(mlua::Error::runtime(
            "자식 배열 크기·형식이 유효하지 않습니다.",
        ));
    }
    let length = table.raw_len();
    let mut count = 0;
    for key in table.clone().pairs::<mlua::Value, mlua::Value>() {
        let (key, _) = key?;
        let index = match key {
            mlua::Value::Integer(value) => value as f64,
            mlua::Value::Number(value) => value,
            _ => -1.,
        };
        if index < 1. || index > length as f64 || index.fract() != 0. {
            return Err(mlua::Error::runtime(
                "자식 배열은 빈 칸 없는 연속 배열이어야 합니다.",
            ));
        }
        count += 1;
        if count > limit {
            return Err(mlua::Error::runtime("자식 배열 한도를 초과했습니다."));
        }
    }
    if count != length {
        return Err(mlua::Error::runtime(
            "자식 배열은 빈 칸 없는 연속 배열이어야 합니다.",
        ));
    }
    Ok(())
}
