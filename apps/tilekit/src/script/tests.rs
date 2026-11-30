use super::*;

fn new_script(source: String) -> Result<GameScript, String> {
    GameScript::new(format!("{}\n{source}", include_str!("tests/fixture.luau")))
}

fn click(script: &mut GameScript, target: &str) -> Result<Vec<ColorChange>, String> {
    let mut local = |_: &str, point| Ok(point);
    let mut raycast = || Ok(Vec::new());
    script
        .click(
            ClickInput {
                target: target.into(),
                button: bevy::picking::pointer::PointerButton::Primary,
                screen_position: Vec2::ZERO,
                hit: None,
            },
            ClickQueries {
                local_position: &mut local,
                raycast_all: &mut raycast,
            },
        )
        .map(|changes| changes.colors)
}

#[path = "tests/events.rs"]
mod events;

#[path = "tests/subscriptions.rs"]
mod subscriptions;

#[path = "tests/queries.rs"]
mod queries;

#[path = "tests/lifecycle.rs"]
mod lifecycle;

#[path = "tests/sandbox.rs"]
mod sandbox;

#[path = "tests/examples.rs"]
mod examples;
