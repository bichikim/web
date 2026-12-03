import {closeSync, constants, fstatSync, lstatSync, openSync, readlinkSync, readSync} from 'node:fs'
import {join} from 'node:path'
import {canonicalPath, isWithin} from '../file-access'
import {affectsGitRef, ORIGIN_HEAD_REF} from './classify-git-change'

interface GitDirectories {
  readonly git: string
  readonly common: string
}

const MAX_SYMBOLIC_REFS = 16
const MAX_REF_BYTES = 4096
const WORKTREE_REF_PREFIXES = ['refs/bisect/', 'refs/rewritten/', 'refs/worktree/']

const validTarget = (target: string | undefined): string | undefined =>
  target !== undefined &&
  /^refs\/[^\\:\r\n]+$/u.test(target) &&
  target.split('/').every((part) => part.length > 0 && !part.startsWith('.'))
    ? target
    : undefined

const readSymbolicTarget = (directory: string, ref: string): string | undefined => {
  try {
    const path = join(directory, ref)
    if (ref === 'HEAD' && lstatSync(path, {throwIfNoEntry: false})?.isSymbolicLink() === true) {
      return validTarget(readlinkSync(path))
    }
    const location = canonicalPath(path)
    if (!isWithin(directory, location)) {
      return undefined
    }
    const descriptor = openSync(
      location,
      constants.O_RDONLY + (constants.O_NONBLOCK ?? 0) + (constants.O_NOFOLLOW ?? 0),
    )
    try {
      if (!fstatSync(descriptor).isFile()) {
        return undefined
      }
      const bytes = Buffer.alloc(MAX_REF_BYTES)
      const size = readSync(descriptor, bytes, 0, bytes.length, 0)
      if (size === bytes.length) {
        return undefined
      }
      const target = /^ref: (?<target>.+)$/u.exec(bytes.toString('utf8', 0, size).trimEnd())?.groups
        ?.target
      return validTarget(target)
    } finally {
      closeSync(descriptor)
    }
  } catch {
    return undefined
  }
}

/** Tracks each loose ref that the local or remote HEAD depends on, including the final ref. */
export const readComparisonRefs = (
  directories: GitDirectories,
  previous: ReadonlyMap<string, string | undefined>,
  changed: string,
): ReadonlyMap<string, string | undefined> => {
  const refs = new Map<string, string | undefined>()
  for (const head of ['HEAD', ORIGIN_HEAD_REF]) {
    let ref: string | undefined = head
    for (
      let depth = 0;
      ref !== undefined && !refs.has(ref) && depth < MAX_SYMBOLIC_REFS;
      depth += 1
    ) {
      const name: string = ref
      const worktree =
        name === 'HEAD' || WORKTREE_REF_PREFIXES.some((prefix) => name.startsWith(prefix))
      const target: string | undefined =
        previous.has(name) && !affectsGitRef(changed, name)
          ? previous.get(name)
          : readSymbolicTarget(worktree ? directories.git : directories.common, name)
      refs.set(name, target)
      ref = target
    }
  }
  return refs
}
