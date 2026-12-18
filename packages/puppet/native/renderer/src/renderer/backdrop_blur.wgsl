struct Region {
    bounds: vec4f,
    clip: vec4f,
    radii: vec4f,
    fade: vec4f,
}

struct Parameters {
    viewport: vec4f,
    bounds: vec4f,
    regions: array<Region, 16>,
    row_masks: array<vec4f, 8>,
}

@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var scene_sampler: sampler;
@group(1) @binding(0) var<uniform> params: Parameters;
@group(2) @binding(0) var blurred: texture_2d<f32>;
@group(2) @binding(1) var blur_sampler: sampler;

struct Vertex {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

@vertex fn full_screen(@builtin(vertex_index) index: u32) -> Vertex {
    let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
    return Vertex(vec4f(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0), uv);
}

fn sample_scene(uv: vec2f) -> vec4f {
    return textureSampleLevel(scene, scene_sampler, uv, 0.0);
}

@fragment fn downsample(input: Vertex) -> @location(0) vec4f {
    let radius = params.viewport.z * vec2f(1.0, params.viewport.x / params.viewport.y);
    let x = vec2f(radius.x, 0.0);
    let y = vec2f(0.0, radius.y);
    let uv = input.uv;
    let inner = sample_scene(uv + 0.33 * x) + sample_scene(uv - 0.33 * x)
        + sample_scene(uv + 0.33 * y) + sample_scene(uv - 0.33 * y);
    let diagonal = sample_scene(uv + 0.43 * (x + y)) + sample_scene(uv - 0.43 * (x + y))
        + sample_scene(uv + 0.43 * (x - y)) + sample_scene(uv - 0.43 * (x - y));
    let outer = sample_scene(uv + 0.75 * x) + sample_scene(uv - 0.75 * x)
        + sample_scene(uv + 0.75 * y) + sample_scene(uv - 0.75 * y);
    return 0.17 * sample_scene(uv) + 0.105 * inner + 0.07 * diagonal + 0.0325 * outer;
}

fn contains(bounds: vec4f, point: vec2f) -> bool {
    return all(point >= bounds.xy) && all(point < bounds.zw);
}

fn coverage(region: Region, point: vec2f, pixel: f32) -> f32 {
    if !contains(region.clip, point) {
        return 0.0;
    }
    let extent = (region.bounds.zw - region.bounds.xy) * 0.5;
    let local = point - region.bounds.xy - extent;
    let upper = select(region.radii.x, region.radii.y, local.x > 0.0);
    let lower = select(region.radii.w, region.radii.z, local.x > 0.0);
    let radius = min(select(upper, lower, local.y > 0.0), min(extent.x, extent.y));
    let corner = abs(local) - extent + radius;
    let distance = min(max(corner.x, corner.y), 0.0) + length(max(corner, vec2f(0.0))) - radius;
    let fade = clamp((point.y - region.clip.y) / max(pixel, region.fade.x - region.clip.y), 0.0, 1.0);
    return (1.0 - smoothstep(-0.5 * pixel, 0.5 * pixel, distance)) * fade;
}

@fragment fn composite(input: Vertex) -> @location(0) vec4f {
    let original = sample_scene(input.uv);
    let pixel = 1.0 / params.viewport.x;
    let point = input.position.xy * pixel;
    if !contains(params.bounds, point) {
        return original;
    }
    let row_count = u32(params.viewport.w);
    let row = min(u32(input.position.y * params.viewport.w / params.viewport.y), row_count - 1u);
    var candidates = u32(params.row_masks[row / 4u][row % 4u]);
    var amount = 0.0;
    while candidates != 0u {
        amount = max(amount, coverage(params.regions[firstTrailingBit(candidates)], point, pixel));
        candidates &= candidates - 1u;
    }
    if amount == 0.0 {
        return original;
    }
    let soft = textureSampleLevel(blurred, blur_sampler, input.uv, 0.0);
    return mix(original, soft, amount);
}
