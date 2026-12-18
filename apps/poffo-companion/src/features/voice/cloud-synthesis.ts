import {invoke} from '@tauri-apps/api/core'
import type {VoiceOutput} from '@winter-love/voice-readout/synthesis'
import type {ReplyFrame} from '../../../../poffo/src/companion/reply-stream'

const SAMPLE_RATE = 24_000
const PCM_SCALE = 32_768

export const decodePcm = (pcm: ArrayBuffer) => {
  const samples = new Float32Array(pcm.byteLength / 2)
  const data = new DataView(pcm)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = data.getInt16(index * 2, true) / PCM_SCALE
  }
  return {sampleRate: SAMPLE_RATE, samples}
}

export const synthesisError = (cause: unknown) => {
  switch (cause) {
    case 'login':
    case 'session-expired':
      return '음성을 들으려면 계정에 로그인해 주세요.'
    case 'limit':
      return '음성 생성이 잠시 밀렸어요. 다시 시도해 주세요.'
    case 'po-exhausted':
      return '남은 PO가 부족해 음성을 만들 수 없어요.'
    case 'reply-in-progress':
      return '다른 답변을 처리 중이에요. 잠시 후 다시 눌러 주세요.'
    case 'voice-pending':
      return '이 답변의 음성을 만드는 중이에요. 잠시 후 다시 눌러 주세요.'
    case 'voice-archive-full':
      return '음성 보관함이 가득 찼어요. 대화방을 초기화하면 공간을 확보할 수 있어요.'
    case 'voice-clip-missing':
      return '대화 기록에서 이 답변을 찾지 못했어요.'
    case 'preview-access':
      return '프리뷰 서버의 테스트 권한이 필요해요.'
    case 'connection':
      return '인터넷 연결을 확인해 주세요.'
    default:
      return '음성을 만들지 못했어요.'
  }
}

export const voiceEndError = (
  reason: NonNullable<Extract<ReplyFrame, {type: 'voice-end'}>['reason']>,
) => new Error(synthesisError(reason === 'pending' ? 'voice-pending' : reason.replaceAll('_', '-')))

export const synthesizeCloudVoice = async (
  text: string,
  voiceProfileId: string | undefined,
  signal: AbortSignal,
  observer: VoiceOutput,
) => {
  signal.throwIfAborted()
  const requestId = crypto.randomUUID()
  const cancel = () => {
    invoke('companion_cancel', {requestId}).catch((cause: unknown) => {
      console.warn('Poffo voice cancellation failed', cause)
    })
  }
  signal.addEventListener('abort', cancel, {once: true})
  try {
    observer.status('generating')
    const pcm = await invoke<ArrayBuffer>('companion_cloud_voice', {
      requestId,
      text,
      voiceProfileId,
    })
    signal.throwIfAborted()
    return {...decodePcm(pcm), text}
  } catch (cause) {
    signal.throwIfAborted()
    throw new Error(synthesisError(cause), {cause})
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
