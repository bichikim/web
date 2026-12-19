import {createHash, timingSafeEqual} from 'node:crypto'

const digest = (value: string) => createHash('sha256').update(value).digest()

export const cronAuthorized = (request: Request, secret: string | undefined): boolean => {
  const configured = secret?.trim()
  const authorization = request.headers.get('authorization')
  return (
    Boolean(configured) &&
    authorization !== null &&
    timingSafeEqual(digest(authorization), digest(`Bearer ${configured}`))
  )
}
