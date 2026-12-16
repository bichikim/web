use std::ffi::{CStr, c_char};

#[link(name = "android")]
unsafe extern "C" {
    fn ATrace_beginSection(name: *const c_char);
    fn ATrace_endSection();
}

pub(crate) struct Section;

pub(crate) fn section(name: &'static CStr) -> Section {
    // Android borrows the NUL-terminated name for this call.
    unsafe { ATrace_beginSection(name.as_ptr()) };
    Section
}

impl Drop for Section {
    fn drop(&mut self) {
        unsafe { ATrace_endSection() };
    }
}
