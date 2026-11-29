import {configDefaults, mergeConfig} from 'vitest/config'
import {createPoffoTestProject, poffoTestSources} from './apps/poffo/vitest.config'
import baseConfig from './vitest.base.config.mts'

const visualRegressionProjects =
  process.platform === 'darwin' ? ['./apps/pomo/vitest.visual-regression.config.mts'] : []

export default mergeConfig(baseConfig, {
  test: {
    projects: [
      {
        extends: true,
        test: {
          environment: 'node',
          // 브라우저 전용 테스트는 각 브라우저 프로젝트에서 실행한다.
          exclude: [
            ...configDefaults.exclude,
            '**/.cache/**',
            '**/visual/**',
            ...poffoTestSources.map((directory) => `${directory}/**`),
            'apps/wallpaper-web/src/**/*.integration.tsx',
          ],
          fileParallelism: false,
          include: ['**/*.integration.?(c|m)[jt]s?(x)'],
          maxWorkers: 1,
          name: 'integration',
          testTimeout: 20_000,
        },
      },
      createPoffoTestProject('integration'),
      './vitest.storybook.config.mts',
      './apps/coong/vitest.storybook.config.mts',
      './apps/pomo/vitest.storybook.config.mts',
      './apps/pomo/vitest.browser.config.mts',
      './apps/pomo/vitest.album-editor.config.mts',
      './apps/wallpaper/vitest.browser.config.ts',
      './apps/wallpaper-web/vitest.browser.config.ts',
      ...visualRegressionProjects,
      './packages/puppet/vitest.storybook.config.mts',
      './packages/puppet/vitest.browser.config.ts',
      './apps/poffo/vitest.backend.config.ts',
    ],
  },
})
