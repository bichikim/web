export const ORIGIN_HEAD_REF = 'refs/remotes/origin/HEAD'

type GitChange = 'comparison' | 'ignore' | 'read-targets' | 'status'

export const affectsGitRef = (path: string, ref: string): boolean =>
  path === '' || ref === path || ref.startsWith(`${path}/`)

/** Classifies a normalized Git metadata path against the current symbolic targets. */
export const classifyGitChange = (path: string, targets: Iterable<string>): GitChange => {
  if (path === 'index') {
    return 'status'
  }
  if (path === 'HEAD' || affectsGitRef(path, ORIGIN_HEAD_REF)) {
    return 'read-targets'
  }
  switch (path) {
    case 'config':
    case 'config.worktree':
    case 'packed-refs':
      return 'comparison'
  }
  if (!path.startsWith('refs/') || path.endsWith('.lock')) {
    return 'ignore'
  }
  if (Iterator.from(targets).some((target) => affectsGitRef(path, target))) {
    return 'read-targets'
  }
  if (path === 'refs/replace' || path.startsWith('refs/replace/')) {
    return 'comparison'
  }
  return 'ignore'
}
