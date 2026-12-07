const WORLD_SEED_COUNT = 4_294_967_296

export const randomWorldSeed = (): number => Math.floor(Math.random() * WORLD_SEED_COUNT)
