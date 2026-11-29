import {expect, test} from 'playwright/test'
import {createDemoDocument, serializeDocument} from '@winter-love/puppet/player'

test('should move an ungrouped layer into a group by dragging it', async ({page}) => {
  await page.goto('/editor')
  await page.getByRole('button', {name: '메인 메뉴'}).click()
  await page.getByLabel('불러오기', {exact: true}).setInputFiles({
    buffer: Buffer.from(serializeDocument(createDemoDocument())),
    mimeType: 'application/json',
    name: 'layers.json',
  })

  const tree = page.getByRole('tree', {name: '모델 레이어'})
  const groupButton = page.getByRole('button', {exact: true, name: 'Shapes 레이어 선택'})
  const layerName = 'mesh-preview 레이어 선택'
  const layer = tree.getByRole('button', {exact: true, name: layerName})
  const group = tree.getByRole('treeitem').filter({has: groupButton})
  const groupedLayer = group.getByRole('button', {exact: true, name: layerName})
  await expect(layer).toBeVisible()
  await expect(groupedLayer).toHaveCount(0)

  await layer.dragTo(groupButton)

  await expect(groupedLayer).toBeVisible()
})
