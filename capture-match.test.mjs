import test from 'node:test'
import assert from 'node:assert/strict'
import { imageData, loadTemplates, bestMatch, readLayout } from './capture-match.mjs'

function pattern(vertical, light = (v) => v) {
  const size = 64
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const l = light(((vertical ? x : y) >> 3) % 2 ? 180 : 32)
      data.set([l, l, l, 255], 4 * (x + size * y))
    }
  return imageData({ width: size, height: size, data })
}

test('Currency Vault and Hayoxi load distinct artwork even though both use the reward key', async () => {
  const templates = await loadTemplates(async (path) => pattern(path.endsWith('/IconRewardCurrency.webp')))
  const types = templates.filter((t) => t.id === 'reward')
  assert.deepEqual(
    types.map((t) => t.kind),
    ['room', 'medal'],
  )
  const [name, score] = bestMatch(
    pattern(true, (v) => v * 0.65 + 20),
    types,
    32,
    32,
    [64],
    0,
  )
  assert.equal(name, 'RewardCurrency')
  assert.ok(score > 0.95)
  assert.equal(bestMatch(pattern(false), types, 32, 32, [64], 0)[0], 'MRerollRewardRoom')
})

test('a crop never adds empty tiles outside its visible bounds or trusts tied room scores', async () => {
  const image = pattern(true)
  const templates = await loadTemplates(async () => image)
  const geometry = { x: 32, y: 32, dx: 38, dy: 33 }
  const draft = readLayout(
    image,
    geometry,
    templates,
    () => undefined,
    () => 1,
  )
  assert.deepEqual(draft.uncertain, [0])
  assert.equal(Object.hasOwn(draft.board, 1), false)
  const empty = readLayout(
    image,
    geometry,
    templates,
    () => null,
    () => 1,
  )
  assert.deepEqual(empty.board, { 0: null })
  assert.equal(readLayout(image, null, templates).board, null)
})

test('a clipped icon needs enough visible detail to tell it from its closest match', async () => {
  const image = pattern(true)
  const templates = await loadTemplates(async (path) => pattern(path.endsWith('/IconRewardCurrency.webp')))
  const types = templates.filter((t) => t.id === 'reward')
  const crop = (rows) => ({ ...image, h: image.h - rows, g: image.g.subarray(rows * image.w) })
  const [name, score] = bestMatch(crop(20), types, 32, 12, [64], 0)
  assert.equal(name, 'RewardCurrency')
  assert.ok(score > 0.9)
  assert.equal(bestMatch(crop(32), types, 32, 0, [64], 0)[1], -1)
})

test('a tooltip leaves the covered cells alone without hiding the rest of the row', () => {
  const w = 400,
    h = 210
  const g = new Float32Array(w * h).fill(12)
  const layout = () =>
    readLayout(
      { w, h, g },
      { x: 200, y: 20, dx: 20, dy: 17 },
      [],
      (_, x) => (x === 240 ? { id: 'path', mask: 15 } : null),
      () => 1,
    )
  for (let row = 120; row < 174; row++) g.fill(0, row * w + 80, row * w + 235)
  assert.equal(layout().board[40], null)
  g.fill(75, 120 * w + 80, 120 * w + 235)
  const result = layout()
  assert.ok(result.hidden.includes(40))
  assert.ok(result.hidden.includes(32))
  assert.equal(Object.hasOwn(result.board, 40), false)
  assert.equal(result.board[24], null)
  assert.equal(result.board[0], null)
})
