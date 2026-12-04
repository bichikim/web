use wasm_bindgen::JsCast;
use web_sys::{
    HtmlCanvasElement, WebGl2RenderingContext as WebGl, WebGlContextAttributes,
    WebGlPowerPreference,
};

pub(super) fn prepare_canvas(selector: &str) -> Result<u8, String> {
    let canvas = web_sys::window()
        .and_then(|window| window.document())
        .and_then(|document| document.query_selector(selector).ok().flatten())
        .and_then(|element| element.dyn_into::<HtmlCanvasElement>().ok())
        .ok_or("게임 캔버스를 찾을 수 없습니다.")?;

    // wgpu reuses this context. Its camera handles multisampling.
    let options = WebGlContextAttributes::new();
    options.set_antialias(false);
    options.set_power_preference(WebGlPowerPreference::HighPerformance);
    let context = canvas
        .get_context_with_context_options("webgl2", &options)
        .ok()
        .flatten()
        .and_then(|context| context.dyn_into::<WebGl>().ok())
        .ok_or("WebGL2를 시작할 수 없습니다. 브라우저의 그래픽 가속을 확인해 주세요.")?;
    // Both attachments must accept the same exact sample count.
    Ok(sample_counts(&context, WebGl::SRGB8_ALPHA8)
        & sample_counts(&context, WebGl::DEPTH_COMPONENT32F))
}

fn sample_counts(context: &WebGl, format: u32) -> u8 {
    context
        .get_internalformat_parameter(WebGl::RENDERBUFFER, format, WebGl::SAMPLES)
        .ok()
        .and_then(|counts| counts.dyn_into::<js_sys::Int32Array>().ok())
        .map_or(0, |counts| {
            counts
                .to_vec()
                .into_iter()
                .filter(|count| matches!(count, 2 | 4 | 8))
                .fold(0, |mask, count| mask | count as u8)
        })
}
