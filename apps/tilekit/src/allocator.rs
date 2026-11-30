// Adapted from mlua's MIT-licensed tests/wasm/src/lib.rs at the pinned revision.
// Rust and WASI libc must allocate through the same allocator.
use std::alloc::{GlobalAlloc, Layout};
use std::ffi::c_void;

struct WasiAllocator;

unsafe extern "C" {
    fn __wasm_call_ctors();
    fn posix_memalign(pointer: *mut *mut c_void, align: usize, size: usize) -> i32;
    fn free(pointer: *mut c_void);
}

pub fn initialize() {
    static INITIALIZED: std::sync::Once = std::sync::Once::new();
    INITIALIZED.call_once(|| unsafe { __wasm_call_ctors() });
}

unsafe impl GlobalAlloc for WasiAllocator {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let mut pointer = std::ptr::null_mut();
        let result = unsafe {
            posix_memalign(
                &mut pointer,
                layout.align().max(size_of::<usize>()),
                layout.size().max(1),
            )
        };
        if result != 0 {
            return std::ptr::null_mut();
        }
        pointer.cast()
    }

    unsafe fn dealloc(&self, pointer: *mut u8, _: Layout) {
        unsafe { free(pointer.cast()) };
    }
}

#[global_allocator]
static ALLOCATOR: WasiAllocator = WasiAllocator;
