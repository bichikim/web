use std::{
    ffi::{CStr, c_char, c_void},
    sync::OnceLock,
    time::{Duration, Instant},
};

#[link(name = "android")]
unsafe extern "C" {
    fn ATrace_beginSection(name: *const c_char);
    fn ATrace_endSection();
    fn ATrace_isEnabled() -> bool;
}

#[link(name = "dl")]
unsafe extern "C" {
    fn dlsym(handle: *mut c_void, name: *const c_char) -> *mut c_void;
}

type SetCounter = unsafe extern "C" fn(*const c_char, i64);
static SET_COUNTER: OnceLock<Option<SetCounter>> = OnceLock::new();

#[derive(Default)]
pub struct DeformerCost {
    pub compose: Duration,
    pub vertices: Duration,
    pub skin: Duration,
}

impl DeformerCost {
    pub fn begin() -> Option<Self> {
        if !unsafe { ATrace_isEnabled() } {
            return None;
        }
        let counter = SET_COUNTER.get_or_init(|| unsafe {
            let address = dlsym(std::ptr::null_mut(), c"ATrace_setCounter".as_ptr());
            (!address.is_null()).then(|| std::mem::transmute::<*mut c_void, SetCounter>(address))
        });
        counter.map(|_| Self::default())
    }

    pub fn stamp(&self) -> Instant {
        Instant::now()
    }
}

impl Drop for DeformerCost {
    fn drop(&mut self) {
        let Some(Some(set_counter)) = SET_COUNTER.get() else {
            return;
        };
        for (name, duration) in [
            (c"Puppet compose transforms ns", self.compose),
            (c"Puppet transform mesh vertices ns", self.vertices),
            (c"Puppet skin mesh vertices ns", self.skin),
        ] {
            unsafe { set_counter(name.as_ptr(), duration.as_nanos() as i64) };
        }
    }
}

pub struct Section;

pub fn section(name: &'static CStr) -> Section {
    // Android borrows the NUL-terminated name for this call.
    unsafe { ATrace_beginSection(name.as_ptr()) };
    Section
}

impl Drop for Section {
    fn drop(&mut self) {
        unsafe { ATrace_endSection() };
    }
}
