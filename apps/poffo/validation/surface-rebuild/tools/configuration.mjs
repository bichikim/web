import {parseArgs} from 'node:util'
import {dirname, isAbsolute, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const contains = (parent, child) => {
  const path = relative(parent, child)
  return path === '' || (!path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path))
}

/** Every operation uses explicit output evidence; source/baseline directories remain read-only. */
export function configureRun(args) {
  const {values, positionals} = parseArgs({
    allowPositionals: true,
    args,
    options: {
      baseline: {type: 'string'},
      cases: {type: 'string'},
      output: {type: 'string'},
      page: {default: 'p1', type: 'string'},
      recording: {type: 'string'},
      reference: {type: 'string'},
      space: {type: 'string'},
    },
  })
  const [action] = positionals
  if (
    positionals.length !== 1 ||
    !['measure', 'capture', 'playback', 'gpu', 'compare', 'verify'].includes(action)
  ) {
    throw Error('Unknown validation action')
  }
  if (values.output === undefined) {
    throw Error('--output is required')
  }
  const output = resolve(values.output)
  const baseline = resolve(values.baseline ?? `${root}/performance/review/after/gui`)
  if (contains(baseline, output) || contains(output, baseline)) {
    throw Error('Output and baseline must not overlap')
  }
  for (const protectedPath of ['input', 'output']) {
    const model = resolve(root, protectedPath)
    if (contains(model, output) || contains(output, model)) {
      throw Error('Output must not overlap model inputs')
    }
  }
  const space = Number(values.space)
  if (!['compare', 'verify'].includes(action) && (!Number.isInteger(space) || space <= 0)) {
    throw Error('--space must identify an existing claimed TaskSpace')
  }
  return {
    action,
    baseline,
    cases: resolve(values.cases ?? `${root}/captures.json`),
    output,
    page: values.page,
    recording: resolve(values.recording ?? `${root}/performance/recording.json`),
    reference: resolve(values.reference ?? `${root}/performance/review/after/final.json`),
    root,
    space: ['compare', 'verify'].includes(action) ? undefined : space,
  }
}
