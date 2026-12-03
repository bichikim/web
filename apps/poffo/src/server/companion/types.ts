export interface CompanionEnvironment {
  COMPANION_MODEL_PROVIDER?: string | undefined
  COMPANION_OPENAI_KEY?: string | undefined
  COMPANION_OPENAI_MODEL?: string | undefined
  COMPANION_OPENROUTER_KEY?: string | undefined
  COMPANION_OPENROUTER_MODEL?: string | undefined
  NEON_AUTH_BASE_URL?: string | undefined
}

export type CompanionRateLimit = (
  key: string,
  limit: number,
  windowSeconds?: number,
) => Promise<boolean>

export interface CompanionOptions {
  readonly clientAddress: string
  readonly env: CompanionEnvironment
  readonly rateLimit: CompanionRateLimit
}
