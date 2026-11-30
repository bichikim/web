// @ts-check

/** @param {unknown} value A connection URL published by an isolated Poffo host. */
export const getLoopbackPort = (value) => {
  const HTTP_PORT_MAX = 65_535
  const match =
    typeof value === 'string' ? /^http:\/\/127\.0\.0\.1:(?<port>\d{1,5})$/u.exec(value) : null
  const port = Number(match?.groups?.port)
  if (!Number.isInteger(port) || port < 1 || port > HTTP_PORT_MAX) {
    throw new Error('Diagnostic upstream must reference a loopback Poffo host')
  }
  return port
}

/** @param {string | undefined} value The incoming origin-form HTTP request target. */
export const getOriginPath = (value) =>
  value !== undefined &&
  /^\/(?!\/)[!-~]*$/u.test(value) &&
  !value.includes('\\') &&
  !value.includes('#')
    ? value
    : undefined
