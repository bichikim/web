import {type AutomaticSpeechRecognitionPipeline, pipeline} from '@huggingface/transformers'

let transcriber: AutomaticSpeechRecognitionPipeline | undefined

globalThis.onmessage = async ({data}: MessageEvent<Float32Array>) => {
  try {
    transcriber ??= await pipeline(
      'automatic-speech-recognition',
      'onnx-community/moonshine-tiny-ko-ONNX',
      {device: 'wasm'},
    )
    const result = await transcriber(data)
    const transcript = Array.isArray(result) ? result[0] : result
    globalThis.postMessage({text: transcript?.text.trim() ?? ''})
  } catch (error) {
    console.warn('Companion speech recognition failed', error)
    globalThis.postMessage({text: null})
  }
}
