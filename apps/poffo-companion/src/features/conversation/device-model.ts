// oxlint-disable eslint-js/camelcase -- Model libraries define these option names.
import type {ConversationMessage} from '@winter-love/character-conversation'
import {AutoTokenizer, env} from '@huggingface/transformers'
import {Wllama} from '@wllama/wllama/esm/index.js'
import wasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url'
import {downloadWeights} from './download-weights'

const REPOSITORY = 'LiquidAI/LFM2.5-1.2B-Instruct-GGUF'
const REVISION = '8ed2880'
const HOST = 'https://huggingface.co/'
const FILE = 'LFM2.5-1.2B-Instruct-QAD-Q4_0.gguf'
const SIZE = 695_755_488
const BASE_URL = `${HOST}${REPOSITORY}/resolve/${REVISION}/`
const ANSWER_TOKENS = 384
const NARRATED_ANSWER_TOKENS = 480
const SUMMARY_TOKENS = 256
const PERCENT_SCALE = 100
const CHAT_TEMPLATE_OPTIONS = {
  add_generation_prompt: true,
  enable_thinking: false,
  tokenize: false,
}

const prepareTokenizer = async () => {
  env.allowLocalModels = false
  env.remoteHost = HOST
  // Tokenizer discovery can request the default revision before loading with explicit options.
  env.remotePathTemplate = `{model}/resolve/${REVISION}/qad/`
  const tokenizer = await AutoTokenizer.from_pretrained(REPOSITORY, {revision: REVISION})
  const url = `${BASE_URL}qad/chat_template.jinja`
  const cache = await caches.open('transformers-cache')
  const cached = await cache.match(url)
  const response = cached ?? (await fetch(url))
  if (!response.ok) {
    throw new Error(`QAD template request failed: HTTP ${response.status}`)
  }
  if (cached === undefined) {
    await cache.put(url, response.clone())
  }
  // Transformers.js does not support the template's assistant-token mask blocks.
  tokenizer.chat_template = (await response.text()).replaceAll(
    /\{%-?\s*(?:end)?generation\s*-?%\}/gu,
    '',
  )
  return tokenizer
}

export interface DeviceMessage {
  readonly content: string
  readonly role: ConversationMessage['role'] | 'system'
}

const generateAnswer = async (model: Wllama, messages: DeviceMessage[], narrated: boolean) => {
  let output = ''
  await model.createChatCompletion({
    chat_template_kwargs: {enable_thinking: false},
    max_tokens: narrated ? NARRATED_ANSWER_TOKENS : ANSWER_TOKENS,
    messages,
    onData: (chunk) => {
      output += chunk.choices[0]?.delta.content ?? ''
    },
    penalty_repeat: 1.1,
    stream: true,
    temperature: 0.65,
    top_k: 40,
    top_p: 0.9,
  })
  // The reasoning boundary can be repeated and split across chunks.
  return output.replace(/^(?:\s*<\/think>)+\s*/u, '').trim()
}

export const prepareModel = async (report: (percentage: number) => void) => {
  const tokenizer = await prepareTokenizer()
  const weights = await downloadWeights(`${BASE_URL}${FILE}`, SIZE, (bytes) => {
    report(Math.floor((bytes / SIZE) * PERCENT_SCALE))
  })
  const model = new Wllama({default: wasmUrl})
  try {
    await model.loadModel([weights], {
      jinja: true,
      n_batch: 256,
      n_ctx: 2048,
      n_gpu_layers: 0,
      n_parallel: 1,
      reasoning: false,
      warmup: false,
    })
  } catch (error) {
    await model.exit().catch(() => undefined)
    throw error
  }
  return {
    countTokens(messages: DeviceMessage[]) {
      const prompt = tokenizer.apply_chat_template(messages, CHAT_TEMPLATE_OPTIONS)
      if (typeof prompt !== 'string') {
        throw new Error('The device model did not produce a text prompt')
      }
      return tokenizer(prompt).input_ids.dims.at(-1) ?? 0
    },
    generate(messages: DeviceMessage[], narrated = false) {
      return generateAnswer(model, messages, narrated)
    },
    async summarize(messages: DeviceMessage[], signal: AbortSignal) {
      let output = ''
      await model.createChatCompletion({
        abortSignal: signal,
        cache_prompt: false,
        chat_template_kwargs: {enable_thinking: false},
        max_tokens: SUMMARY_TOKENS,
        messages,
        onData: (chunk) => {
          output += chunk.choices[0]?.delta.content ?? ''
        },
        response_format: {type: 'json_object'},
        return_progress: true,
        stream: true,
        temperature: 0,
      })
      return output
    },
  }
}

export type DeviceModel = Awaited<ReturnType<typeof prepareModel>>
