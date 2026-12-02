export const ORIGIN_HEAD_REF = 'refs/remotes/origin/HEAD'

type GitChange = 'comparison' | 'ignore' | 'read-targets' | 'status'

const affectsRef = (path: string, ref: string): boolean =>
  ref === path || ref.startsWith(`${path}/`)

/** Classifies a normalized Git metadata path against the current symbolic targets. */
export const classifyGitChange = (
  path: string,
  targets: readonly (string | undefined)[],
): GitChange => {
  if (path === 'index') {
    return 'status'
  }
  if (path === '' || path === 'HEAD' || affectsRef(path, ORIGIN_HEAD_REF)) {
    return 'read-targets'
  }
  if (path === 'config' || path === 'packed-refs') {
    return 'comparison'
  }
  if (!path.startsWith('refs/') || path.endsWith('.lock')) {
    return 'ignore'
  }
  if (
    path === 'refs/replace' ||
    path.startsWith('refs/replace/') ||
    targets.some((target) => target !== undefined && affectsRef(path, target))
  ) {
    return 'comparison'
  }
  return 'ignore'
}
