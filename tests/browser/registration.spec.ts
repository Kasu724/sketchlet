import { expect, test } from '@playwright/test'

test('the playground registers an isolated canvas', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('sketchlet-canvas canvas')).toBeVisible()
  expect(await page.evaluate(() => {
    const host = document.querySelector('sketchlet-canvas')!
    return !!host.shadowRoot && !host.querySelector('canvas')
  })).toBe(true)
})

test('two instances keep independent settings and no persistence or outbound drawing traffic', async ({ page }) => {
  const external: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url())
  })
  await page.goto('/')
  await page.locator('sketchlet-canvas canvas').waitFor()
  const before = await page.context().storageState({ indexedDB: true })
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  const state = await page.evaluate(async () => {
    const first = document.querySelector('sketchlet-canvas')!
    const second = document.createElement('sketchlet-canvas')
    second.setAttribute('label', 'Alternate drawing')
    second.disabled = true
    document.body.append(second)
    first.color = '#ABCDEF'
    first.penSize = 18
    first.loadDocument({
      version: 1, width: 1200, height: 900, operations: [
        { type: 'stroke', size: 18, color: first.color, tool: 'pen', samples: [[0, 0, 0.5]] },
      ],
    })
    await first.exportPng()
    return {
      color: first.color, locked: first.disabled,
      second: [second.label, second.disabled, second.penSize, second.color, second.getDocument().operations],
      sameCanvas: first.shadowRoot!.querySelector('canvas') === second.shadowRoot!.querySelector('canvas'),
    }
  })
  expect(state).toEqual({
    color: '#abcdef', locked: false, second: ['Alternate drawing', true, 6, '#202532', []], sameCanvas: false,
  })
  expect(await page.context().storageState({ indexedDB: true })).toEqual(before)
  expect(external).toEqual([])
  expect(requests.filter(url => !url.endsWith('/favicon.ico'))).toEqual([])
})
