use poffo_runtime::{BlendMode, PartPlan};

pub(crate) fn pack_display(display: &mut Vec<f32>, parts: &[PartPlan]) {
    display.clear();
    for part in parts {
        let properties = part.properties;
        let multiply = properties.multiply_color.map(|value| value as f32);
        let screen = properties.screen_color.map(|value| value as f32);
        display.extend([
            part.part as f32,
            u8::from(part.visible).into(),
            u8::from(part.render).into(),
            properties.opacity as f32,
            multiply[0],
            multiply[1],
            multiply[2],
            screen[0],
            screen[1],
            screen[2],
            u8::from(properties.inverted_mask).into(),
            u8::from(properties.culling).into(),
            u8::from(properties.blend_mode == BlendMode::MultiplyCompatible).into(),
        ]);
    }
}
