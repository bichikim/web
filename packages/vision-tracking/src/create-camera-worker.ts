export const createCameraWorker = (): Worker =>
  new Worker(new URL('./face-worker.ts', import.meta.url), {type: 'module'})
