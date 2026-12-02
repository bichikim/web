import {expect, it} from 'vitest'
import {classifyGitChange} from '../classify-git-change'

const targets = ['refs/heads/topic/current', 'refs/remotes/origin/stable']

it.each([
  ['', 'read-targets'],
  ['HEAD', 'read-targets'],
  ['config', 'comparison'],
  ['config.worktree', 'comparison'],
  ['config.worktree.lock', 'ignore'],
  ['packed-refs', 'comparison'],
  ['refs', 'read-targets'],
  ['refs/remotes', 'read-targets'],
  ['refs/remotes/origin', 'read-targets'],
  ['refs/remotes/origin/HEAD', 'read-targets'],
  ['index', 'status'],
  ['refs/replace', 'comparison'],
  ['refs/replace/object', 'comparison'],
  ['refs/heads/topic', 'read-targets'],
  ['refs/heads/topic/current', 'read-targets'],
  ['refs/remotes/origin/stable', 'read-targets'],
  ['refs/heads/topic-old', 'ignore'],
  ['refs/heads/topic/current.lock', 'ignore'],
  ['refs/remotes/origin/HEAD.lock', 'ignore'],
  ['refs/remotes/origin/other', 'ignore'],
  ['logs/HEAD', 'ignore'],
])('should classify %j as %s', (path, expected) => {
  expect(classifyGitChange(path, targets)).toBe(expected)
})

it('should ignore an ordinary ref when neither HEAD has a symbolic target', () => {
  expect(classifyGitChange('refs/heads/main', [])).toBe('ignore')
})
