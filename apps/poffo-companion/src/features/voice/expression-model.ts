import {createSemanticModel} from '../../../../wallpaper/src/features/semantics/model'
import manifest from '../../../../wallpaper/semantic-model.json'
import examples from './ash-expression-examples.json'

const source = {
  compactAssets: manifest.files.filter((file) => !file.path.startsWith('onnx/model.onnx')),
  modelPath: `https://huggingface.co/${manifest.model}/resolve/${manifest.revision}/`,
}

const loadExamples = async (): Promise<ReadonlyMap<string, readonly number[]>> => {
  if (examples.revision !== manifest.revision) {
    return new Map()
  }
  const response = await fetch(new URL('./ash-expression-examples.bin', import.meta.url))
  if (!response.ok) {
    throw new Error('Could not read the bundled Ash expression examples.')
  }
  const bytes = await response.arrayBuffer()
  const {dimensions, prompts} = examples
  if (bytes.byteLength !== prompts.length * dimensions * Float32Array.BYTES_PER_ELEMENT) {
    throw new Error('Invalid size for the bundled Ash expression examples.')
  }
  const vectors = new Float32Array(bytes)
  return new Map(
    prompts.map((prompt, index) => [
      prompt,
      Array.from(vectors.subarray(index * dimensions, (index + 1) * dimensions)),
    ]),
  )
}

export const createExpressionModel = () => {
  const model = createSemanticModel(source)
  let cached: ReturnType<typeof loadExamples> | undefined
  return {
    dispose: model.dispose,
    embed: async (texts: readonly string[]): Promise<readonly (readonly number[])[]> => {
      cached ??= loadExamples().catch((cause: unknown) => {
        console.warn('Companion could not read the Ash expression examples', cause)
        return new Map<string, readonly number[]>()
      })
      const anchors = await cached
      const missing = texts.filter((text) => !anchors.has(text))
      const embeddings = missing.length === 0 ? [] : await model.embed(missing)
      const resolved = new Map(missing.map((text, index) => [text, embeddings[index]!]))
      return texts.map((text) => anchors.get(text) ?? resolved.get(text)!)
    },
  }
}
