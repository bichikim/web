//! The Android Puppet player owns simulation, resources and drawing on its render thread.

mod cadence;
mod coordinates;
pub mod packet;
mod performance_hint;
pub(crate) mod trace;
mod workers;

pub use crate::renderer::backdrop_blur::BackdropBlurLayout;
use crate::{native_display::pack_display, renderer::Renderer};
use coordinates::Coordinates;
use ndk::native_window::NativeWindow;
use poffo_runtime::WorkerRuntime;
use raw_window_handle::{AndroidDisplayHandle, HasWindowHandle, RawDisplayHandle};
use serde::Deserialize;
use std::{io::Cursor, sync::mpsc, thread, time::Instant};

#[derive(Deserialize)]
pub struct Open {
    pub size: [u32; 2],
    pub metadata: String,
    pub textures: Vec<usize>,
    pub backdrop: [[f32; 4]; 2],
    pub samples: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playback {
    pub section: Option<u32>,
    pub target: Option<Target>,
    pub running: Option<bool>,
    pub observe: Option<bool>,
    pub maximum_frame_rate: Option<u32>,
    pub acknowledged_notices: Option<u64>,
    #[serde(default)]
    pub reset: bool,
}

#[derive(Clone, Deserialize, PartialEq)]
pub struct Target {
    size: [u32; 2],
    view: [f32; 4],
    #[serde(rename = "clipHeight")]
    clip_height: Option<u32>,
    #[serde(rename = "pictureView")]
    picture_view: Option<[f32; 3]>,
}

impl Target {
    pub fn size(&self) -> [u32; 2] {
        self.size
    }
}

#[derive(Deserialize)]
pub struct Draw {
    pub target: Target,
    pub display: usize,
}

pub struct StagePicture {
    pixels: image::RgbaImage,
    position_x: f32,
}

impl StagePicture {
    pub fn decode(bytes: &[u8], position_x: f32) -> Result<Self, String> {
        if bytes.len() > 8 * 1024 * 1024 || !(0.0..=1.0).contains(&position_x) {
            return Err("Invalid Android stage picture".into());
        }
        let mut reader = image::ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .map_err(|error| error.to_string())?;
        let mut limits = image::Limits::default();
        limits.max_image_width = Some(4096);
        limits.max_image_height = Some(4096);
        reader.limits(limits);
        let pixels = reader
            .decode()
            .map_err(|error| error.to_string())?
            .into_rgba8();
        Ok(Self { pixels, position_x })
    }
}

pub struct AndroidPlayer {
    // The Vulkan swapchain must be torn down before releasing its ANativeWindow.
    renderer: Renderer,
    _window: NativeWindow,
    instance: wgpu::Instance,
    runtime: WorkerRuntime,
    reply: Vec<u8>,
    display: Vec<f32>,
    coordinates: Coordinates,
    clock: cadence::Cadence,
    workers: workers::GeometryWorkers,
    target: Option<Target>,
    running: bool,
    dirty: bool,
    displayed: bool,
    maximum_frame_rate: u32,
    performance_hint: Option<performance_hint::Session>,
    acknowledged_notices: u64,
}

fn create_surface(
    instance: &wgpu::Instance,
    window: &NativeWindow,
) -> Result<wgpu::Surface<'static>, String> {
    let target = wgpu::SurfaceTargetUnsafe::RawHandle {
        raw_display_handle: Some(RawDisplayHandle::Android(AndroidDisplayHandle::new())),
        raw_window_handle: window
            .window_handle()
            .map_err(|error| error.to_string())?
            .as_raw(),
    };
    // The caller retains the NDK window until after its wgpu Surface is destroyed.
    unsafe { instance.create_surface_unsafe(target) }.map_err(|error| error.to_string())
}

fn check_size(size: [u32; 2]) -> Result<(), String> {
    if size.iter().all(|value| (1..=8192).contains(value)) {
        Ok(())
    } else {
        Err("Invalid Android Puppet backing size".into())
    }
}

fn decode_textures(
    send: mpsc::SyncSender<image::RgbaImage>,
    lengths: &[usize],
    mut bytes: &[u8],
) -> Result<(), String> {
    let _trace = trace::section(c"Puppet texture decode");
    for &length in lengths {
        let (encoded, remaining) = bytes
            .split_at_checked(length)
            .ok_or("Incomplete Android Puppet texture")?;
        bytes = remaining;
        let mut reader = image::ImageReader::new(Cursor::new(encoded))
            .with_guessed_format()
            .map_err(|error| error.to_string())?;
        let mut limits = image::Limits::default();
        limits.max_image_width = Some(8192);
        limits.max_image_height = Some(8192);
        reader.limits(limits);
        let mut decoded = reader
            .decode()
            .map_err(|error| error.to_string())?
            .into_rgba8();
        for pixel in decoded.chunks_exact_mut(4) {
            let alpha = u16::from(pixel[3]);
            for channel in &mut pixel[..3] {
                *channel = ((u16::from(*channel) * alpha + 127) / 255) as u8;
            }
        }
        send.send(decoded).map_err(|error| error.to_string())?;
    }
    if !bytes.is_empty() {
        return Err("Trailing Android Puppet texture bytes".into());
    }
    Ok(())
}

impl AndroidPlayer {
    pub async fn open(window: NativeWindow, open: Open, textures: Vec<u8>) -> Result<Self, String> {
        let _trace = trace::section(c"Puppet open");
        poffo_runtime::android_worker_threads();
        let [width, height] = open.size;
        check_size(open.size)?;
        let (send, receive) = mpsc::sync_channel(1);
        let decoder = thread::Builder::new()
            .name("Puppet textures".into())
            .spawn(move || decode_textures(send, &open.textures, &textures))
            .map_err(|error| error.to_string())?;
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::VULKAN | wgpu::Backends::GL,
            ..wgpu::InstanceDescriptor::new_without_display_handle()
        });
        let surface = create_surface(&instance, &window)?;
        let samples = if open.samples == 4 { 4 } else { 1 };
        let mut renderer = {
            let _trace = trace::section(c"Puppet create renderer");
            Renderer::for_surface(
                instance.clone(),
                surface,
                width,
                height,
                &open.metadata,
                samples,
                false,
            )
            .await?
        };
        renderer.set_backdrop(open.backdrop);
        for texture in receive {
            renderer.upload_rgba(texture.width(), texture.height(), &texture)?;
        }
        decoder
            .join()
            .map_err(|_| "The Puppet texture decoder stopped")??;
        Ok(Self {
            renderer,
            _window: window,
            instance,
            runtime: WorkerRuntime::default(),
            reply: Vec::new(),
            display: Vec::new(),
            coordinates: Coordinates::default(),
            clock: cadence::Cadence::default(),
            workers: workers::GeometryWorkers::default(),
            target: None,
            running: false,
            dirty: false,
            displayed: false,
            maximum_frame_rate: 60,
            performance_hint: None,
            acknowledged_notices: 0,
        })
    }

    pub fn rebind(&mut self, window: NativeWindow) -> Result<(), String> {
        let surface = create_surface(&self.instance, &window)?;
        self.renderer.replace_android_surface(surface)?;
        self._window = window;
        self.clock = cadence::Cadence::default();
        self.workers.reset_observation();
        self.dirty = true;
        Ok(())
    }

    pub fn playback(
        &mut self,
        command: Playback,
        bytes: &[u8],
        visible: bool,
    ) -> Result<Vec<u8>, String> {
        if command.reset {
            self.stop_clock();
        }
        if let Some(section) = command.section {
            let _trace = trace::section(c"Puppet load runtime section");
            self.coordinates.clear();
            self.runtime = WorkerRuntime::default();
            self.runtime
                .write_runtime_section(bytes, section, false, &mut self.reply);
            return Ok(packet::response(&self.reply, None, &[], &[], &[]));
        }
        let observe = self.displayed && command.observe == Some(true);
        let produced = if observe {
            self.runtime.write_native_snapshot(bytes, &mut self.reply)
        } else {
            self.runtime.write_packed_json(bytes, &[], &mut self.reply)
        };
        if !produced {
            return Ok(packet::response(&self.reply, None, &[], &[], &[]));
        }
        if let Some(target) = &command.target {
            self.acknowledged_notices = command.acknowledged_notices.unwrap_or(0);
            let maximum = command.maximum_frame_rate.unwrap_or(60).clamp(1, 240);
            let running = command.running.unwrap_or(false);
            if self.running != running || maximum != self.maximum_frame_rate {
                self.clock = cadence::Cadence::default();
                self.workers = workers::GeometryWorkers::default();
            }
            if maximum >= 60 && running {
                if let Some(hint) = &self.performance_hint {
                    if maximum != self.maximum_frame_rate {
                        hint.set_rate(maximum);
                    }
                } else if !self.running || maximum != self.maximum_frame_rate {
                    self.performance_hint = performance_hint::Session::new(maximum);
                }
            } else {
                self.performance_hint = None;
            }
            self.maximum_frame_rate = maximum;
            self.running = running;
            if self.target.is_none() {
                self.redraw(target)?;
            }
            if !observe {
                self.dirty = true;
            }
            if !self.displayed {
                let target = self
                    .target
                    .clone()
                    .ok_or("Missing Android Puppet viewport")?;
                if visible {
                    self.draw(&target)?;
                } else {
                    self.displayed = true;
                    self.dirty = true;
                }
            }
        }
        let vertices = if command.target.is_some() {
            self.coordinates.encode(self.runtime.vertices())
        } else {
            bytemuck::cast_slice(self.runtime.vertices())
        };
        Ok(packet::response(
            &self.reply,
            None,
            vertices,
            self.runtime.part_values(),
            self.runtime.layer_values(),
        ))
    }

    pub fn redraw(&mut self, target: &Target) -> Result<(), String> {
        check_size(target.size)?;
        if self.target.as_ref() != Some(target) {
            self.target = Some(target.clone());
            self.dirty = true;
        }
        Ok(())
    }

    pub fn set_backdrop_blur(&mut self, layout: BackdropBlurLayout) -> Result<(), String> {
        if !layout.valid() {
            return Err("Invalid Android backdrop regions".into());
        }
        self.dirty |= self.renderer.set_backdrop_blur(layout);
        Ok(())
    }

    pub fn set_stage_colors(&mut self, colors: [[f32; 4]; 2]) {
        self.renderer.set_backdrop(colors);
        self.dirty = true;
    }

    pub fn set_stage_picture(&mut self, picture: Option<StagePicture>) {
        self.renderer
            .set_stage_picture(picture.map(|picture| (picture.pixels, picture.position_x)));
        self.dirty = true;
    }

    pub fn redraw_resized(&mut self, target: &Target) -> Result<(), String> {
        self.redraw(target)?;
        if self.displayed {
            self.draw(target)?;
        }
        Ok(())
    }

    fn stop_clock(&mut self) {
        self.clock = cadence::Cadence::default();
        self.workers = workers::GeometryWorkers::default();
        self.performance_hint = None;
        self.running = false;
        self.dirty = false;
        self.displayed = false;
    }

    pub fn vsync(&mut self, frame_time: i64) -> Result<(), String> {
        if !self.displayed || (!self.running && !self.dirty) {
            return Ok(());
        }
        let Some(seconds) = self.clock.next(frame_time, self.maximum_frame_rate) else {
            return Ok(());
        };
        let started = self.performance_hint.as_ref().map(|_| Instant::now());
        let target = self
            .target
            .clone()
            .ok_or("Missing Android Puppet viewport")?;
        let submitted = self.renderer.submitted_frames;
        if self.running && seconds > 0. {
            let _trace = trace::section(c"Puppet advance");
            self.runtime
                .set_native_geometry_helper(self.workers.helper());
            self.runtime
                .advance_native(seconds.min(0.1), self.acknowledged_notices)
                .map_err(|error| error.to_string())?;
        }
        self.draw(&target)?;
        if self.running {
            self.workers.submitted(
                frame_time,
                self.renderer.submitted_frames != submitted,
                self.maximum_frame_rate,
            );
        }
        if let Some((hint, started)) = self.performance_hint.as_ref().zip(started) {
            hint.report(started.elapsed());
        }
        Ok(())
    }

    fn draw(&mut self, target: &Target) -> Result<(), String> {
        let frame = self.runtime.frame().ok_or("Missing Android Puppet frame")?;
        pack_display(&mut self.display, &frame.plans);
        let _trace = trace::section(c"Puppet draw");
        self.renderer.resize(target.size[0], target.size[1]);
        self.renderer.view(target.view);
        self.renderer.android_clip_height = target.clip_height;
        self.renderer.picture_view = target.picture_view;
        self.renderer
            .render(self.runtime.vertices(), &self.display)?;
        self.displayed = true;
        self.dirty = false;
        Ok(())
    }

    pub fn present(&mut self, command: Draw, bytes: &[u8]) -> Result<(), String> {
        let target = command.target;
        check_size(target.size)?;
        let byte_count = command
            .display
            .checked_mul(4)
            .ok_or("Invalid Android Puppet display length")?;
        let (display, vertices) = bytes
            .split_at_checked(byte_count)
            .ok_or("Incomplete Android Puppet draw")?;
        self.renderer.resize(target.size[0], target.size[1]);
        self.renderer.view(target.view);
        self.renderer.android_clip_height = target.clip_height;
        self.renderer.picture_view = target.picture_view;
        self.renderer
            .render(&packet::floats(vertices)?, &packet::floats(display)?)
    }
}
