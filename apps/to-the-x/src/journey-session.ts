export const JOURNEY_TOKEN_KEY = 'to-the-x:journey'

export const savedJourneyToken = (): string | null => {
  try {
    return localStorage.getItem(JOURNEY_TOKEN_KEY)
  } catch {
    return null
  }
}

export const journeyAuthorization = (): Record<string, string> => {
  const token = savedJourneyToken()
  return token ? {Authorization: `Bearer ${token}`} : {}
}
