const SECONDS_PER_MINUTE = 60
const MILLISECONDS_PER_SECOND = 1000

const retryAfterLabel = (value: string | null | undefined): string | undefined => {
  if (value === null || value === undefined || value === '') {
    return undefined
  }
  const seconds = /^\d+$/u.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / MILLISECONDS_PER_SECOND)
  if (!Number.isSafeInteger(seconds) || seconds < 1) {
    return undefined
  }
  return seconds < SECONDS_PER_MINUTE
    ? `${seconds}초`
    : `${Math.ceil(seconds / SECONDS_PER_MINUTE)}분`
}

export const otpDeliveryNotice = (
  status: 'recent_code' | 'delivery_pending' | 'queued' | 'limit',
  retryAfter: string | null | undefined,
): string => {
  const delay = retryAfterLabel(retryAfter)
  const retry = delay === undefined ? '' : ` ${delay} 후에 다시 요청할 수 있어요.`
  switch (status) {
    case 'recent_code':
      return `받은 인증 코드를 입력해 주세요.${retry}`
    case 'delivery_pending':
      return `인증 코드를 보내는 중이에요. 이메일을 확인해 주세요.${retry}`
    case 'queued': {
      const check = delay === undefined ? '' : ` 약 ${delay} 뒤에 이메일을 확인해 주세요.`
      return `대기열에 등록됐어요. 순서가 되면 코드를 보내드려요.${check}`
    }
    case 'limit':
      return `발송 한도에 도달했어요. 받은 코드가 있으면 입력해 주세요.${retry}`
  }
}

export const otpVerificationNotice = (retryAfter: string | null | undefined): string => {
  const delay = retryAfterLabel(retryAfter)
  return delay === undefined
    ? '인증 시도가 많아요. 잠시 후 다시 시도해 주세요.'
    : `인증 시도가 많아요. ${delay} 후에 다시 시도해 주세요.`
}
