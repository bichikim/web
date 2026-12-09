import {execFile} from 'node:child_process'
import {chmod, mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {chromium, webkit} from 'playwright'
import {expect as browserExpect} from 'playwright/test'
import {expect, it} from 'vitest'
import {type ViewerFixture, withViewer} from './with-viewer'

const engines = [
  {engine: chromium, name: 'Chromium'},
  {engine: webkit, name: 'WebKit'},
]
const openFile = async (viewer: ViewerFixture, path: string): Promise<void> => {
  await viewer.app
    .getByRole('combobox', {name: '파일 경로 또는 검색어'})
    .fill(join(viewer.workspace, path))
  await viewer.app.getByRole('button', {exact: true, name: '파일 열기'}).click()
}
const selectFileView = async (app: ViewerFixture['app'], name: string): Promise<void> => {
  await app.getByRole('combobox', {name: '파일 보기'}).click()
  await app.getByRole('option', {exact: true, name}).click()
}
const initializeGit = async (workspace: string) => {
  const execute = promisify(execFile)
  const git = (...arguments_: string[]) =>
    execute('git', [
      '-C',
      workspace,
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'commit.gpgsign=false',
      ...arguments_,
    ])
  await git('init', '-q')
  await git('add', '.')
  await git('commit', '-qm', 'Initial files')
  return git
}

it.each([
  {name: 'a response before the delay', slow: false},
  {name: 'a response after the delay', slow: true},
])('should expand a folder and delay its skeleton for $name', async ({slow}) => {
  await withViewer({files: {'src/child.txt': 'child file'}}, async ({app, page, url}) => {
    await page.goto(url)
    const tree = app.getByRole('tree', {name: '프로젝트 파일'})
    const folder = tree.getByRole('treeitem', {name: 'src'})
    await browserExpect(folder).toBeVisible()
    const release = Promise.withResolvers<void>()
    await page.route('**/tool', async (route) => {
      const request = route.request().postDataJSON()
      if (request.name === 'code.tree' && request.arguments.directories?.includes('src')) {
        await release.promise
      }
      await route.continue()
    })
    const loading = tree.getByRole('status').filter({hasText: '불러오는 중…'})
    try {
      await folder.click()
      await browserExpect(folder).toHaveAttribute('aria-expanded', 'true')
      const label = loading.getByText('불러오는 중…', {exact: true})
      await browserExpect(label).toHaveCSS('width', '1px')
      await browserExpect(label).toHaveCSS('overflow', 'hidden')
      const skeleton = loading.locator('[aria-hidden="true"]')
      const reveal = await skeleton.evaluate((element, play) => {
        const [animation] = element.getAnimations()
        if (animation === undefined) {
          return null
        }
        animation.pause()
        const visibility = [0, 250, 499, 500].map((time) => {
          animation.currentTime = time
          return getComputedStyle(element).visibility
        })
        animation.currentTime = play ? 0 : 499
        if (play) {
          animation.play()
        }
        return {duration: animation.effect?.getComputedTiming().duration, visibility}
      }, slow)
      expect(reveal).toEqual({
        duration: 500,
        visibility: ['hidden', 'hidden', 'hidden', 'visible'],
      })
      if (slow) {
        await browserExpect(skeleton).toBeVisible()
        await browserExpect(skeleton.locator('span').last()).not.toHaveCSS(
          'background-color',
          'rgba(0, 0, 0, 0)',
        )
      } else {
        await browserExpect(skeleton).toBeHidden()
      }
      await browserExpect(tree.getByRole('treeitem', {name: 'child.txt'})).toHaveCount(0)
    } finally {
      release.resolve()
      await page.unrouteAll({behavior: 'wait'})
    }
    await browserExpect(tree.getByRole('treeitem', {name: 'child.txt'})).toBeVisible()
    await browserExpect(loading).toHaveCount(0)
  })
})

it('should avoid claiming a folder is empty after an incomplete legacy listing', async () => {
  await withViewer({files: {'src/child.txt': 'child file'}}, async ({app, page, url}) => {
    await page.route('**/tool', async (route) => {
      const request = route.request().postDataJSON()
      if (request.name !== 'code.tree') {
        await route.continue()
        return
      }
      await route.fulfill({
        json: {
          content: [],
          structuredContent: {
            directories: ['src'],
            files: [],
            truncated: request.arguments.directories?.includes('src') === true,
          },
        },
      })
    })
    await page.goto(url)
    const folder = app.getByRole('treeitem', {name: 'src'})
    await folder.click()
    await browserExpect(folder).toHaveAttribute('aria-expanded', 'true')
    await browserExpect(
      app.getByText('일부 폴더를 읽지 못했습니다. 새로고침하여 다시 탐색해 주세요.'),
    ).toBeVisible()
    await browserExpect(app.getByText('빈 폴더', {exact: true})).toHaveCount(0)
  })
})

it('should keep one Git status read active while reopening the file tree', async () => {
  await withViewer({files: {'main.txt': 'main document'}}, async ({app, page, url}) => {
    const initial = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    let calls = 0
    await page.route('**/tool', async (route) => {
      const request = route.request().postDataJSON()
      if (request.name !== 'code.changes' || request.arguments.path !== undefined) {
        await route.continue()
        return
      }
      calls += 1
      const first = calls === 1
      if (first) {
        initial.resolve()
        await release.promise
      }
      await route.fulfill({
        json: {
          content: [],
          structuredContent: {
            available: true,
            base: 'HEAD',
            files: first ? [] : [{kind: 'modified', openable: true, path: 'main.txt'}],
          },
        },
      })
    })
    try {
      await page.goto(url)
      await initial.promise
      const toggle = app.getByRole('button', {exact: true, name: '파일 트리'})
      const toggleTree = async (expanded: 'false' | 'true'): Promise<void> => {
        await toggle.click()
        await browserExpect(toggle).toHaveAttribute('aria-expanded', expanded)
      }
      await toggleTree('false')
      await toggleTree('true')
      await toggleTree('false')
      await toggleTree('true')
      expect(calls).toBe(1)
      release.resolve()
      await selectFileView(app, 'Git 변경 파일만 보기')
      await browserExpect(app.getByRole('treeitem', {name: 'main.txt'})).toHaveAttribute(
        'aria-description',
        '수정된 파일',
      )
      expect(calls).toBe(2)
    } finally {
      release.resolve()
      await page.unrouteAll({behavior: 'wait'})
    }
  })
})

it('should retain the newest folder scope when an earlier listing starts late', async () => {
  await withViewer(
    {files: {'docs/readme.txt': 'docs', 'src/module.txt': 'src'}},
    async ({app, page, url, workspace}) => {
      await page.goto(url)
      const tree = app.getByRole('tree', {name: '프로젝트 파일'})
      const source = tree.getByRole('treeitem', {name: 'src'})
      const docs = tree.getByRole('treeitem', {name: 'docs'})
      await browserExpect(source).toBeVisible()
      await browserExpect(tree).toHaveAttribute('aria-busy', 'false')
      const blocked = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const scopes: string[][] = []
      await page.route('**/tool', async (route) => {
        const {name, arguments: input} = route.request().postDataJSON()
        if (name === 'code.tree' && input.directories?.includes('src')) {
          if (!input.directories.includes('docs')) {
            blocked.resolve()
            await release.promise
          }
          scopes.push(input.directories)
        }
        await route.continue()
      })
      try {
        await source.click()
        await blocked.promise
        await docs.click()
        await browserExpect(docs).toHaveAttribute('aria-expanded', 'true')
        await browserExpect(tree).toHaveAttribute('aria-busy', 'true')
        release.resolve()
        await browserExpect(tree).toHaveAttribute('aria-busy', 'false')
        expect(scopes).toEqual([
          ['', 'src'],
          ['', 'docs', 'src'],
        ])
        await browserExpect(tree.getByRole('treeitem', {name: 'module.txt'})).toBeVisible()
        await browserExpect(tree.getByRole('treeitem', {name: 'readme.txt'})).toBeVisible()

        await writeFile(join(workspace, 'docs/after.txt'), 'new file in docs')
        await browserExpect(tree.getByRole('treeitem', {name: 'after.txt'})).toBeVisible()
      } finally {
        release.resolve()
        await page.unrouteAll({behavior: 'wait'})
      }
    },
  )
})

it('should keep watching files after leaving the change-only view with a delayed stop', async () => {
  await withViewer({files: {'before.txt': 'before'}}, async ({app, page, url, workspace}) => {
    await initializeGit(workspace)
    const stopped = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const operations: string[] = []
    let restoring = false
    await page.route('**/tool', async (route) => {
      const {name, arguments: input} = route.request().postDataJSON()
      if (name === 'code.tree' && input.directories?.length === 0) {
        stopped.resolve()
        await release.promise
        operations.push('stop')
      } else if (name === 'code.tree' && restoring) {
        operations.push('resume')
      }
      await route.continue()
    })
    try {
      await page.goto(url)
      const tree = app.getByRole('tree', {name: '프로젝트 파일'})
      await browserExpect(tree.getByRole('treeitem', {name: 'before.txt'})).toBeVisible()
      await browserExpect(tree).toHaveAttribute('aria-busy', 'false')
      await selectFileView(app, 'Git 변경 파일만 보기')
      await stopped.promise

      restoring = true
      await selectFileView(app, '모두 보기')
      await browserExpect(tree).toHaveAttribute('aria-busy', 'true')
      release.resolve()
      await browserExpect(tree).toHaveAttribute('aria-busy', 'false')
      expect(operations).toEqual(['stop', 'resume'])
      await browserExpect(
        app.getByText('일부 폴더를 읽지 못했습니다.', {exact: false}),
      ).toHaveCount(0)

      await writeFile(join(workspace, 'after.txt'), 'after')
      await browserExpect(tree.getByRole('treeitem', {name: 'after.txt'})).toBeVisible()
    } finally {
      release.resolve()
      await page.unrouteAll({behavior: 'wait'})
    }
  })
})

it.each([
  {scanDisk: true, view: '모든 파일 + 변경 사항'},
  {scanDisk: false, view: 'Git 변경 파일만 보기'},
])('should refresh the visible Git statuses in $view', async ({scanDisk, view}) => {
  await withViewer(
    {files: {'after.txt': 'after', 'before.txt': 'before'}},
    async ({app, page, url}) => {
      let changedPath = 'before.txt'
      let diskScans = 0
      await page.route('**/tool', async (route) => {
        const {name, arguments: input} = route.request().postDataJSON()
        if (name === 'code.changes' && input.path === undefined) {
          await route.fulfill({
            json: {
              content: [],
              structuredContent: {
                available: true,
                base: 'HEAD',
                files: [{kind: 'modified', openable: true, path: changedPath}],
              },
            },
          })
          return
        }
        if (name === 'code.tree' && input.directories?.length !== 0) {
          diskScans += 1
        }
        await route.continue()
      })
      await page.goto(url)
      await selectFileView(app, view)
      const tree = app.getByRole('tree', {name: '프로젝트 파일'})
      const before = tree.getByRole('treeitem', {name: 'before.txt'})
      const after = tree.getByRole('treeitem', {name: 'after.txt'})
      const refresh = app.getByRole('button', {name: '파일 트리 새로고침'})
      await browserExpect(before).toHaveAttribute('aria-description', '수정된 파일')
      await browserExpect(tree).toHaveAttribute('aria-busy', 'false')

      diskScans = 0
      changedPath = 'after.txt'
      await refresh.click()
      await browserExpect(after).toHaveAttribute('aria-description', '수정된 파일')
      await browserExpect(refresh).toBeEnabled()
      expect(diskScans > 0).toBe(scanDisk)
    },
  )
})

it('should update Git and tree indicators without reading an unrelated open document', async () => {
  await withViewer(
    {files: {'other.txt': 'other document', 'src/main.txt': 'open document'}},
    async (viewer) => {
      const {app, page, url, workspace} = viewer
      const git = await initializeGit(workspace)
      await page.goto(url)
      await openFile(viewer, 'src/main.txt')
      await browserExpect(app.getByText('open document', {exact: true})).toBeVisible()
      await browserExpect(app.getByRole('treeitem', {name: 'main.txt'})).toBeVisible()
      const other = app.getByRole('treeitem', {name: 'other.txt'})
      await browserExpect(other).toBeVisible()
      await selectFileView(app, 'Git 변경 파일만 보기')
      await browserExpect(other).toHaveCount(0)
      const input = app.getByRole('combobox', {name: '파일 경로 또는 검색어'})
      await input.fill('main')
      const result = app.getByRole('option', {name: 'src/main.txt'})
      await browserExpect(result).toBeVisible()
      await input.press('ArrowDown')
      const search = app.getByRole('button', {exact: true, name: '검색'})
      await browserExpect(search).toBeEnabled()
      const activation = await search.evaluateHandle((button) => {
        let toggled = false
        const observer = new MutationObserver(() => {
          toggled = true
        })
        observer.observe(button, {attributeFilter: ['disabled']})
        return (): boolean => {
          const stable = button.isConnected && !toggled && observer.takeRecords().length === 0
          observer.disconnect()
          return stable
        }
      })
      const requests: string[] = []
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url() === `${url}tool`) {
          const {name, arguments: input} = request.postDataJSON()
          requests.push(name === 'code.changes' && input.path === undefined ? 'status' : name)
        }
      })
      await writeFile(join(workspace, 'other.txt'), 'other changed')
      await browserExpect(other).toHaveAttribute('aria-description', '수정된 파일')
      await browserExpect(search).toBeEnabled()
      expect(await activation.evaluate((finish) => finish())).toBe(true)
      await activation.dispose()
      await input.click()
      await browserExpect(input).toBeFocused()
      await browserExpect(result).toHaveAttribute('aria-selected', 'true')
      expect(requests).toContain('status')
      expect(requests).not.toContain('code.tree')
      expect(requests).not.toContain('code.changes')
      expect(requests).not.toContain('code.read')

      await git('add', 'other.txt')
      await git('commit', '-qm', 'Update other file')
      await browserExpect(other).toHaveCount(0)
      expect(requests).not.toContain('code.tree')
      expect(requests).not.toContain('code.read')

      await input.press('Escape')
      await browserExpect(result).toHaveCount(0)
      await selectFileView(app, '모두 보기')
      await browserExpect(other).toBeVisible()
      await browserExpect(app.getByRole('tree', {name: '프로젝트 파일'})).toHaveAttribute(
        'aria-busy',
        'false',
      )
      requests.length = 0
      await writeFile(join(workspace, 'new.txt'), 'new entry')
      await browserExpect(app.getByRole('treeitem', {name: 'new.txt'})).toBeVisible()
      expect(requests).toContain('code.tree')
      expect(requests).not.toContain('code.read')

      await writeFile(join(workspace, 'src/main.txt'), 'open document updated')
      await browserExpect(app.getByText('open document updated', {exact: true})).toBeVisible()
      expect(requests).toContain('code.read')

      await rename(join(workspace, 'src'), join(workspace, 'moved'))
      await browserExpect(app.getByRole('status', {name: '파일 삭제 상태'})).toBeVisible()
    },
  )
})

it('should offer clean, annotated and changed-only file views', async () => {
  await withViewer(
    {files: {'clean.txt': 'clean', 'old/gone.txt': 'removed baseline', 'src/modified.txt': 'old'}},
    async ({app, page, url, workspace}) => {
      await initializeGit(workspace)
      await writeFile(join(workspace, 'added.txt'), 'added')
      await writeFile(join(workspace, 'src/modified.txt'), 'modified')
      await rm(join(workspace, 'old'), {recursive: true})
      await page.setViewportSize({height: 700, width: 760})
      await page.emulateMedia({reducedMotion: 'reduce'})
      const scannedDirectories = new Set<string>()
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url() === `${url}tool`) {
          const {name, arguments: input} = request.postDataJSON()
          if (name === 'code.tree') {
            for (const directory of input.directories ?? []) {
              scannedDirectories.add(directory)
            }
          }
        }
      })
      await page.goto(url)
      const view = app.getByRole('combobox', {name: '파일 보기'})
      const tree = app.getByRole('tree', {name: '프로젝트 파일'})
      const source = tree.getByRole('treeitem', {name: 'src'})
      const history = tree.getByRole('treeitem', {name: 'old'})
      const deleted = tree.getByRole('treeitem', {name: 'gone.txt'})
      const clean = tree.getByRole('treeitem', {name: 'clean.txt'})
      const added = tree.getByText('added.txt', {exact: true})
      const modified = tree.getByText('modified.txt', {exact: true})
      const transparent = 'rgba(0, 0, 0, 0)'
      await browserExpect(view).toBeEnabled()
      await browserExpect(view).toHaveCSS('background-color', transparent)
      await view.hover()
      await browserExpect(app.getByRole('tooltip')).toHaveText('모두 보기')
      await browserExpect(clean).toBeVisible()
      await browserExpect(deleted).toHaveCount(0)

      await view.press('ArrowDown')
      await browserExpect(
        app.getByRole('option', {name: '모두 보기', selected: true}),
      ).toBeVisible()
      await view.press('Escape')
      await browserExpect(view).toHaveAttribute('aria-expanded', 'false')
      await browserExpect(view).toBeFocused()

      await view.press('ArrowDown')
      await browserExpect(app.getByRole('tooltip')).toHaveCount(0)
      await view.press('ArrowDown')
      await view.press('Enter')
      await browserExpect(view).toBeFocused()
      await page.mouse.move(0, 0)
      await browserExpect(view).not.toHaveCSS('background-color', transparent)
      await history.click()
      await source.click()
      await browserExpect(deleted).toBeVisible()
      await browserExpect(tree).toHaveAttribute('aria-busy', 'false')
      await browserExpect(
        app.getByText('일부 폴더를 읽지 못했습니다.', {exact: false}),
      ).toHaveCount(0)
      expect(scannedDirectories.has('old')).toBe(false)
      await browserExpect(clean).toBeVisible()
      await browserExpect(added).toHaveCSS('text-decoration-line', 'underline')
      await browserExpect(modified).toHaveCSS('text-decoration-line', 'underline')
      await source.click()
      await browserExpect(modified).toHaveCount(0)
      await added.hover()
      await view.hover()
      await browserExpect(app.getByRole('tooltip')).toHaveText('모든 파일 + 변경 사항 · HEAD')

      await selectFileView(app, 'Git 변경 파일만 보기')
      await page.mouse.move(0, 0)
      await browserExpect(view).not.toHaveCSS('background-color', transparent)
      await browserExpect(deleted).toBeVisible()
      await browserExpect(clean).toHaveCount(0)
      await browserExpect(modified).toBeVisible()
      await deleted.click({modifiers: ['Meta']})
      await app.getByRole('button', {name: '삭제된 내용 펼치기'}).click()
      await browserExpect(app.getByRole('table', {name: '변경 내용 비교'})).toContainText(
        'removed baseline',
      )
      await browserExpect(deleted).toHaveAttribute('aria-selected', 'true')
      await app.getByRole('button', {exact: true, name: '닫기'}).click()
      await browserExpect(deleted).toHaveAttribute('aria-selected', 'false')

      await selectFileView(app, '모두 보기')
      await browserExpect(view).toBeFocused()
      await page.mouse.move(0, 0)
      await browserExpect(view).toHaveCSS('background-color', transparent)
      await browserExpect(clean).toBeVisible()
      await browserExpect(history).toHaveCount(0)
      await browserExpect(deleted).toHaveCount(0)
      await browserExpect(added).toHaveCSS('text-decoration-line', 'none')
      await browserExpect(source).toHaveAttribute('aria-expanded', 'false')
      await browserExpect(modified).toHaveCount(0)
      await source.click()
      await browserExpect(modified).toHaveCSS('text-decoration-line', 'none')

      await selectFileView(app, '모든 파일 + 변경 사항')
      await browserExpect(history).toHaveAttribute('aria-expanded', 'true')
      await mkdir(join(workspace, 'old'))
      await writeFile(join(workspace, 'old/current.txt'), 'restored folder')
      await browserExpect(tree.getByRole('treeitem', {name: 'current.txt'})).toBeVisible()
      expect(scannedDirectories.has('old')).toBe(true)
    },
  )
})

it.each(['clean.txt', 'nested/clean.txt'])(
  'should reveal an unchanged open file from the change-only view (%s)',
  async (cleanPath) => {
    await withViewer(
      {
        files: {
          [cleanPath]: 'clean document',
          'dist/hidden.txt': 'hidden document',
          'modified.txt': 'modified document',
        },
      },
      async (viewer) => {
        const {app, page, url} = viewer
        await page.route('**/tool', async (route) => {
          const request = route.request().postDataJSON()
          if (request.name !== 'code.changes' || request.arguments.path !== undefined) {
            await route.continue()
            return
          }
          await route.fulfill({
            json: {
              content: [],
              structuredContent: {
                available: true,
                base: 'HEAD',
                files: [{kind: 'modified', openable: true, path: 'modified.txt'}],
              },
            },
          })
        })
        await page.goto(url)
        const tree = app.getByRole('tree', {name: '프로젝트 파일'})
        const clean = tree.getByRole('treeitem', {name: 'clean.txt'})
        const reveal = app.getByRole('button', {name: '현재 파일 위치로 이동'})
        await browserExpect(
          tree.getByRole('treeitem', {name: cleanPath.split('/')[0]}),
        ).toBeVisible()
        await selectFileView(app, 'Git 변경 파일만 보기')
        await openFile(viewer, cleanPath)
        await browserExpect(app.getByText('clean document', {exact: true})).toBeVisible()
        await browserExpect(clean).toHaveCount(0)
        await browserExpect(reveal).toBeEnabled()
        await reveal.click()
        await browserExpect(clean).toBeVisible()
        await browserExpect(clean).toHaveAttribute('aria-selected', 'true')
        await browserExpect(tree.getByText('modified.txt', {exact: true})).toHaveCSS(
          'text-decoration-line',
          'underline',
        )

        await openFile(viewer, 'modified.txt')
        await browserExpect(app.getByText('modified document', {exact: true})).toBeVisible()
        await selectFileView(app, 'Git 변경 파일만 보기')
        await reveal.click()
        await browserExpect(clean).toHaveCount(0)
        await browserExpect(tree.getByRole('treeitem', {name: 'modified.txt'})).toHaveAttribute(
          'aria-selected',
          'true',
        )

        await openFile(viewer, 'dist/hidden.txt')
        await browserExpect(app.getByText('hidden document', {exact: true})).toBeVisible()
        await browserExpect(reveal).toBeDisabled()
      },
    )
  },
)

it('should refresh an opened file when the typed path differs in case', async ({skip}) => {
  let acceptsAlias = true
  await withViewer({files: {'Main.txt': 'original document'}}, async (viewer) => {
    const {app, page, url, workspace} = viewer
    const alias = join(workspace, 'main.txt')
    acceptsAlias = await readFile(alias).then(
      () => true,
      () => false,
    )
    if (!acceptsAlias) {
      return
    }
    await page.goto(url)
    await openFile(viewer, 'main.txt')
    await browserExpect(app.getByText('original document', {exact: true})).toBeVisible()
    await writeFile(join(workspace, 'Main.txt'), 'updated by another editor')
    await browserExpect(app.getByText('updated by another editor', {exact: true})).toBeVisible()
  })
  if (!acceptsAlias) {
    skip('Requires a case-insensitive workspace filesystem')
  }
})

it('should keep the workspace root visible when opening a file after the tree loads', async () => {
  await withViewer(
    {files: {'main.txt': 'main document', 'neighbor.txt': 'neighbor document'}},
    async (viewer) => {
      const {app, page, url} = viewer
      await page.goto(url)
      const tree = app.getByRole('tree', {name: '프로젝트 파일'})
      const main = tree.getByRole('treeitem', {name: 'main.txt'})
      const neighbor = tree.getByRole('treeitem', {name: 'neighbor.txt'})
      await browserExpect(neighbor).toBeVisible()
      await browserExpect(tree).toHaveAttribute('aria-busy', 'false')

      await openFile(viewer, 'main.txt')
      await browserExpect(app.getByText('main document', {exact: true})).toBeVisible()
      await browserExpect(main).toHaveAttribute('aria-selected', 'true')
      await browserExpect(neighbor).toBeVisible()
    },
  )
})

it.each(engines)(
  'should keep results open when clicking back into the search input in $name',
  async ({engine}) => {
    await withViewer(
      {engine, files: {'main.txt': 'main file', 'second.txt': 'second file'}},
      async (viewer) => {
        const {app, page, url} = viewer
        await page.goto(url)
        const input = app.getByRole('combobox', {name: '파일 경로 또는 검색어'})
        const list = app.getByRole('listbox', {name: '파일 검색 결과'})
        const result = list.getByRole('option', {name: 'second.txt'})
        await browserExpect(app.getByRole('button', {exact: true, name: '검색'})).toBeEnabled()
        await input.fill('second')
        await browserExpect(result).toBeVisible()
        await input.press('ArrowDown')
        await browserExpect(result).toHaveAttribute('aria-selected', 'true')
        await input.click()
        await browserExpect(result).toHaveAttribute('aria-selected', 'true')
        await browserExpect(input).toBeFocused()
        await app.getByRole('button', {exact: true, name: '파일 트리'}).click()
        await browserExpect(list).toHaveCount(0)
        await input.click()
        await browserExpect(result).toBeVisible()
        const search = app.getByRole('button', {exact: true, name: '검색'})
        await search.focus()
        await browserExpect(list).toBeVisible()
        await search.press('Escape')
        await browserExpect(list).toHaveCount(0)
        await browserExpect(search).toBeFocused()
        await input.click()
        await browserExpect(result).toBeVisible()
        await result.click()
        await browserExpect(app.getByText('second file', {exact: true})).toBeVisible()
        await browserExpect(list).toHaveCount(0)
      },
    )
  },
)

it('should keep the latest search results when an earlier query starts late', async () => {
  await withViewer(
    {files: {'first.txt': 'first file', 'second.txt': 'second file'}},
    async (viewer) => {
      const {app, page, url} = viewer
      await page.goto(url)
      const input = app.getByRole('combobox', {name: '파일 경로 또는 검색어'})
      const search = app.getByRole('button', {exact: true, name: '검색'})
      const list = app.getByRole('listbox', {name: '파일 검색 결과'})
      const blocked = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const queries: string[] = []
      await page.route('**/tool', async (route) => {
        const {name, arguments: request} = route.request().postDataJSON()
        if (name === 'code.list' && (request.query === 'first' || request.query === 'second')) {
          if (request.query === 'first') {
            blocked.resolve()
            await release.promise
          }
          queries.push(request.query)
        }
        await route.continue()
      })
      try {
        await browserExpect(search).toBeEnabled()
        await input.fill('first')
        await blocked.promise
        await input.fill('second')
        await browserExpect(app.getByText('파일을 찾는 중…', {exact: true})).toBeVisible()
        release.resolve()
        await browserExpect(list.getByRole('option', {name: 'second.txt'})).toBeVisible()
        expect(queries).toEqual(['first', 'second'])
        await browserExpect(list.getByRole('option', {name: 'first.txt'})).toHaveCount(0)
        await browserExpect(search).toBeEnabled()
        await browserExpect(input).toBeFocused()
      } finally {
        release.resolve()
        await page.unrouteAll({behavior: 'wait'})
      }
    },
  )
})

it('should let a search result open while the current file is refreshing', async () => {
  await withViewer(
    {files: {'main.txt': 'main file', 'second.txt': 'second file'}},
    async (viewer) => {
      const {app, page, url, workspace} = viewer
      await page.goto(url)
      await openFile(viewer, 'main.txt')
      await browserExpect(app.getByText('main file', {exact: true})).toBeVisible()
      const release = Promise.withResolvers<void>()
      let held = false
      await page.route('**/tool', async (route) => {
        const input = route.request().postDataJSON()
        if (input.name === 'code.read' && input.arguments.path === 'main.txt') {
          held = true
          await release.promise
        }
        await route.continue()
      })
      try {
        await writeFile(join(workspace, 'main.txt'), 'updated main file')
        await browserExpect.poll(() => held).toBe(true)
        await app.getByRole('combobox', {name: '파일 경로 또는 검색어'}).fill('second')
        await browserExpect(app.getByRole('button', {exact: true, name: '검색'})).toBeEnabled()
        await app.getByRole('option', {name: 'second.txt'}).click()
        await browserExpect(app.getByText('second file', {exact: true})).toBeVisible()
      } finally {
        release.resolve()
        await page.unrouteAll({behavior: 'wait'})
      }
    },
  )
})

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'should keep readable search matches when another folder cannot be read',
  async () => {
    await withViewer(
      {files: {'blocked/hidden.txt': 'unreadable', 'src/main.txt': 'readable document'}},
      async ({app, page, url, workspace}) => {
        const blocked = join(workspace, 'blocked')
        await chmod(blocked, 0o000)
        try {
          await page.goto(url)
          const search = app.getByRole('combobox', {name: '파일 경로 또는 검색어'})
          await browserExpect(app.getByRole('button', {exact: true, name: '검색'})).toBeEnabled()
          await search.fill('main')
          const result = app.getByRole('option', {name: 'src/main.txt'})
          await browserExpect(result).toBeVisible()
          await browserExpect(
            app.getByText('일부 폴더를 읽지 못해 검색 결과가 불완전합니다.'),
          ).toBeVisible()
          await result.click()
          await browserExpect(app.getByText('readable document', {exact: true})).toBeVisible()
        } finally {
          await chmod(blocked, 0o700)
        }
      },
    )
  },
)

it.each(engines)(
  'should preserve unsaved text on a save conflict and save against a refreshed revision in $name',
  async ({engine}) => {
    await withViewer(
      {engine, files: {'main.txt': 'original\n', 'other.txt': 'other\n'}},
      async (viewer) => {
        const {app, page, url, workspace} = viewer
        await page.goto(url)
        await openFile(viewer, 'main.txt')
        await app.getByRole('button', {exact: true, name: '편집'}).click()
        const editor = app.getByRole('textbox', {name: '코드 편집기'})
        await editor.fill('user draft\n')
        await writeFile(join(workspace, 'main.txt'), 'external change\n')
        await app.getByRole('button', {exact: true, name: '저장'}).click()
        await browserExpect(app.getByRole('status').filter({hasText: '변경'})).toBeVisible()
        await browserExpect(editor).toHaveText('user draft')
        expect(await readFile(join(workspace, 'main.txt'), 'utf8')).toBe('external change\n')
        await app.getByRole('button', {name: '편집 더 보기'}).click()
        await app.getByRole('menuitem', {name: '변경 버리기'}).click()
        await browserExpect(editor).toHaveText('external change')
        await editor.fill('saved draft\n')
        await app.getByRole('button', {exact: true, name: '저장'}).click()
        await browserExpect
          .poll(() => readFile(join(workspace, 'main.txt'), 'utf8'))
          .toBe('saved draft\n')
        await openFile(viewer, 'other.txt')
        await browserExpect(app.getByText('other', {exact: true})).toBeVisible()
        await openFile(viewer, 'main.txt')
        await browserExpect(editor).toHaveText('saved draft')
        expect(viewer.errors).toEqual([])
      },
    )
  },
)

it.each(engines)(
  'should cancel an unfinished navigation stream and open another file in $name',
  async ({engine}) => {
    await withViewer(
      {engine, files: {'helper.ts': 'export const greet = () => 1\n', 'second.txt': 'second file'}},
      async (viewer) => {
        const {page, app, url} = viewer
        await page.goto(url)
        await openFile(viewer, 'helper.ts')
        const entered = Promise.withResolvers<void>()
        const release = Promise.withResolvers<void>()
        const stopped = Promise.withResolvers<void>()
        await page.route('**/stream/**', async (route) => {
          entered.resolve()
          await release.promise
          await route.abort('aborted')
          stopped.resolve()
        })
        await app.getByRole('link', {exact: true, name: '정의·사용처 찾기: greet'}).click()
        try {
          await entered.promise
          const menu = app.getByRole('menu')
          await browserExpect(menu).toBeVisible()
          await page.keyboard.press('Escape')
          await browserExpect(menu).toHaveCount(0)
        } finally {
          release.resolve()
        }
        await stopped.promise
        await openFile(viewer, 'second.txt')
        await browserExpect(app.getByText('second file', {exact: true})).toBeVisible()
        await browserExpect(app.getByRole('menu')).toHaveCount(0)
      },
    )
  },
)

it.each(engines)(
  'should follow a definition and replay references after returning to the declaration in $name',
  async ({engine}) => {
    await withViewer(
      {
        engine,
        files: {
          'helper.ts': 'export const greet = () => 1\n',
          'main.ts': "import {greet} from './helper'\nexport const result = greet()\n",
        },
      },
      async (viewer) => {
        const {app, page, url} = viewer
        await page.goto(url)
        await openFile(viewer, 'main.ts')
        await app.getByRole('link', {exact: true, name: '정의·사용처 찾기: greet'}).last().click()
        await browserExpect(
          app.getByRole('link', {exact: true, name: '정의·사용처 찾기: greet'}),
        ).toHaveCount(1)
        await app.getByRole('link', {exact: true, name: '정의·사용처 찾기: greet'}).click()
        const choices = app.getByRole('menu', {exact: true, name: '사용처'})
        await browserExpect(choices).toContainText('main.ts')
        await page.keyboard.press('Escape')
        await app.getByRole('link', {exact: true, name: '정의·사용처 찾기: greet'}).click()
        await browserExpect(choices).toContainText('main.ts')
        expect(viewer.errors).toEqual([])
      },
    )
  },
)
