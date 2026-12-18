use std::{
    ffi::{CStr, c_void},
    ptr::NonNull,
    sync::OnceLock,
    time::Duration,
};

type GetManager = unsafe extern "C" fn() -> *mut c_void;
type CreateSession = unsafe extern "C" fn(*mut c_void, *const i32, usize, i64) -> *mut c_void;
type UpdateDuration = unsafe extern "C" fn(*mut c_void, i64) -> i32;
type CloseSession = unsafe extern "C" fn(*mut c_void);

#[link(name = "dl")]
unsafe extern "C" {
    fn dlsym(handle: *mut c_void, name: *const std::ffi::c_char) -> *mut c_void;
}

unsafe extern "C" {
    fn gettid() -> i32;
}

struct Api {
    get_manager: GetManager,
    create_session: CreateSession,
    update_target: UpdateDuration,
    report_work: UpdateDuration,
    close_session: CloseSession,
}

impl Api {
    fn load() -> Option<Self> {
        let symbol = |name: &CStr| {
            // libandroid is already linked. These entry points are optional on older Android versions.
            #[cfg(target_pointer_width = "64")]
            let global = std::ptr::null_mut();
            #[cfg(target_pointer_width = "32")]
            let global = std::ptr::without_provenance_mut(usize::MAX);
            NonNull::new(unsafe { dlsym(global, name.as_ptr()) })
        };
        // The names and signatures below are defined in android/performance_hint.h.
        unsafe {
            Some(Self {
                get_manager: std::mem::transmute::<*mut c_void, GetManager>(
                    symbol(c"APerformanceHint_getManager")?.as_ptr(),
                ),
                create_session: std::mem::transmute::<*mut c_void, CreateSession>(
                    symbol(c"APerformanceHint_createSession")?.as_ptr(),
                ),
                update_target: std::mem::transmute::<*mut c_void, UpdateDuration>(
                    symbol(c"APerformanceHint_updateTargetWorkDuration")?.as_ptr(),
                ),
                report_work: std::mem::transmute::<*mut c_void, UpdateDuration>(
                    symbol(c"APerformanceHint_reportActualWorkDuration")?.as_ptr(),
                ),
                close_session: std::mem::transmute::<*mut c_void, CloseSession>(
                    symbol(c"APerformanceHint_closeSession")?.as_ptr(),
                ),
            })
        }
    }
}

pub(super) struct Session {
    api: &'static Api,
    session: NonNull<c_void>,
}

fn frame_budget(rate: u32) -> i64 {
    1_000_000_000 / i64::from(rate)
}

impl Session {
    pub(super) fn new(rate: u32) -> Option<Self> {
        static API: OnceLock<Option<Api>> = OnceLock::new();
        let api = API.get_or_init(Api::load).as_ref()?;
        // The calling thread owns the session and uses it only while producing frames.
        let threads = poffo_runtime::android_worker_threads();
        let mut related = Vec::with_capacity(threads.len() + 1);
        related.push(unsafe { gettid() });
        related.extend_from_slice(threads);
        let session = unsafe {
            let manager = NonNull::new((api.get_manager)())?;
            (api.create_session)(
                manager.as_ptr(),
                related.as_ptr(),
                related.len(),
                frame_budget(rate),
            )
        };
        Some(Self {
            api,
            session: NonNull::new(session)?,
        })
    }

    pub(super) fn set_rate(&self, rate: u32) {
        unsafe { (self.api.update_target)(self.session.as_ptr(), frame_budget(rate)) };
    }

    pub(super) fn report(&self, elapsed: Duration) {
        let nanos = elapsed.as_nanos().max(1).min(i64::MAX as u128) as i64;
        unsafe { (self.api.report_work)(self.session.as_ptr(), nanos) };
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        unsafe { (self.api.close_session)(self.session.as_ptr()) };
    }
}
