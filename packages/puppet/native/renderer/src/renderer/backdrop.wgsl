struct Position {
    @builtin(position) position: vec4f,
    @location(0) clip: vec2f,
}

struct Palette {
    base: vec4f,
    glow: vec4f,
}

@group(0) @binding(0) var<uniform> palette: Palette;
@group(0) @binding(1) var stage_image: texture_2d<f32>;
@group(0) @binding(2) var stage_sampler: sampler;
@group(0) @binding(3) var<uniform> image_crop: vec4f;

@vertex fn vertex(@builtin(vertex_index) index: u32) -> Position {
    let triangle = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    let clip = triangle[index];
    return Position(vec4f(clip, 0.0, 1.0), clip);
}

@fragment fn fragment(input: Position) -> @location(0) vec4f {
    // Farthest-corner ellipse, with the accent fading out at 67% of its radius.
    let opacity = palette.glow.a * (1.0 - clamp(length(input.clip) / (sqrt(2.0) * 0.67), 0.0, 1.0));
    return vec4f(mix(palette.base.rgb, palette.glow.rgb, opacity), 1.0);
}

@fragment fn picture(input: Position) -> @location(0) vec4f {
    let uv = input.clip * vec2f(0.5, -0.5) + vec2f(0.5);
    let colors = textureSample(stage_image, stage_sampler, uv * image_crop.xy + image_crop.zw);
    return vec4f(colors.rgb, 1.0);
}
