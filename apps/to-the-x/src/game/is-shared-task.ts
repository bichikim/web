/** Planet construction and player research advance once for the whole fleet. */
export const isSharedTask = (id: string): boolean =>
  id.startsWith('ground-build:') || id.startsWith('research:')
