struct Draw {
  camera: vec4<f32>,
  multiply: vec4<f32>,
  screen: vec3<f32>,
  clip_tile_x: f32,
  has_clip: f32,
  inverted_clip: f32,
  clip_atlas_inverse_size: vec2<f32>,
  clip_rect: vec4<f32>,
  target_origin: vec2<f32>,
  clip_tile_y: f32,
};
@group(0) @binding(0) var<uniform> draw:Draw;
@group(1) @binding(0) var atlas:texture_2d<f32>;
@group(1) @binding(1) var atlas_sampler:sampler;
@group(2) @binding(0) var clip:texture_2d<f32>;
@group(2) @binding(1) var clip_sampler:sampler;
struct Vertex { @builtin(position) position:vec4<f32>, @location(0) uv:vec2<f32> };
@vertex fn vertex(@location(0) position:vec2<f32>,@location(1) uv:vec2<f32>)->Vertex {
 var result:Vertex;result.position=vec4<f32>(position*draw.camera.xy+draw.camera.zw,0.,1.);result.uv=uv;return result;
}
@fragment fn fragment(input:Vertex)->@location(0) vec4<f32> {
 let color=textureSample(atlas,atlas_sampler,input.uv);
 let rgb=color.rgb*draw.multiply.rgb*(vec3<f32>(1.)-draw.screen.rgb)+draw.screen.rgb*color.a;
 var weight=draw.multiply.a;
 if(draw.has_clip>0.5){
  let clip_pixel=input.position.xy+draw.target_origin-draw.clip_rect.xy;
  let uv=clip_pixel/draw.clip_rect.zw;
  var sample_uv=uv;
  if(draw.clip_atlas_inverse_size.x>0.){
   // Clamp the filter to the tile's outer texel centers, as with a separate texture.
   let center=clamp(clip_pixel,vec2<f32>(0.5),draw.clip_rect.zw-vec2<f32>(0.5));
   sample_uv=(vec2<f32>(draw.clip_tile_x,draw.clip_tile_y)+center)*draw.clip_atlas_inverse_size;
  }
  let sampled=textureSample(clip,clip_sampler,sample_uv).a;
  let alpha=select(0.,sampled,all(uv>=vec2<f32>(0.))&&all(uv<vec2<f32>(1.)));
  weight*=select(alpha,1.-alpha,draw.inverted_clip>0.5);
 }
 return vec4<f32>(rgb,color.a)*weight;
}
