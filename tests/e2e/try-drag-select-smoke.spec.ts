import { expect, test } from '@playwright/test'

async function dragBetween(
  page: import('@playwright/test').Page,
  from: import('@playwright/test').Locator,
  to: import('@playwright/test').Locator,
) {
  const fromBox = await from.boundingBox()
  const toBox = await to.boundingBox()
  if (!fromBox || !toBox) throw new Error('无法获取拖拽目标坐标')

  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 8 })
  await page.mouse.up()
}

/** 发布 / 夜间全量 @full；交互坐标依赖环境，不纳入 PR critical */
test.describe('try drag-select smoke', { tag: ['@full'] }, () => {
  test('从 IPA 行起拖可生成待定高亮区间', async ({ page }) => {
    await page.goto('/smoke/drag-select')

    const ipaRow = page.getByText('həˈloʊ')
    const friendWord = page.getByText('friend')
    await dragBetween(page, ipaRow, friendWord)

    await expect(page.getByTestId('pending-range')).toHaveText('0-2')
  })

  test('从词间空白起拖可生成待定高亮区间', async ({ page }) => {
    await page.goto('/smoke/drag-select')

    const gapAfterWorld = page.locator('[data-transcript-gap-after="1"]')
    const testWord = page.locator('span[data-transcript-word-index="3"].inline-block')
    await dragBetween(page, gapAfterWorld, testWord)

    await expect(page.getByTestId('pending-range')).toHaveText('2-3')
  })
})
