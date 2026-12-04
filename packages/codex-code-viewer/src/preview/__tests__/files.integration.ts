import {execFile} from 'node:child_process'
import {chmod, readFile, rename, writeFile} from 'node:fs/promises'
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

it('should expand a folder and show a skeleton while the directory response is pending', async () => {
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
      await browserExpect(skeleton).toBeVisible()
      await browserExpect(skeleton.locator('span').last()).not.toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      )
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

it('should update Git and tree indicators without reading an unrelated open document', async () => {
  await withViewer(
    {files: {'other.txt': 'other document', 'src/main.txt': 'open document'}},
    async (viewer) => {
      const {app, page, url, workspace} = viewer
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
      await page.goto(url)
      await openFile(viewer, 'src/main.txt')
      await browserExpect(app.getByText('open document', {exact: true})).toBeVisible()
      await browserExpect(app.getByRole('treeitem', {name: 'main.txt'})).toBeVisible()
      const other = app.getByRole('treeitem', {name: 'other.txt'})
      await browserExpect(other).toBeVisible()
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
      await browserExpect(other).not.toHaveAttribute('aria-description', '수정된 파일')
      expect(requests).not.toContain('code.tree')
      expect(requests).not.toContain('code.read')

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
