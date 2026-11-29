import {createWasi} from './create-wasi.js'

/** @type {WebAssembly.Memory | undefined} */
let memory

/** @param {WebAssembly.Memory | undefined} engineMemory */
export function connectMemory(engineMemory) {
  memory = engineMemory
}

const {
  clockTimeGet,
  writeDescriptor,
  getEnvironmentSizes,
  getEnvironment,
  closeDescriptor,
  seekDescriptor,
  getDescriptorStatus,
  exitProcess,
} = createWasi({
  getMemory: () => memory,
  monotonic: () => performance.now(),
  realtime: () => Date.now(),
  stderr: (message) => console.error(message),
  stdout: (message) => console.info(message),
})

// Export names follow the WASI Preview 1 ABI.
export {
  clockTimeGet as 'clock_time_get',
  writeDescriptor as 'fd_write',
  getEnvironmentSizes as 'environ_sizes_get',
  getEnvironment as 'environ_get',
  closeDescriptor as 'fd_close',
  seekDescriptor as 'fd_seek',
  getDescriptorStatus as 'fd_fdstat_get',
  exitProcess as 'proc_exit',
}
