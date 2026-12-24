import test from 'node:test'
import assert from 'node:assert/strict'
import { readTrays } from './capture-trays.mjs'

const board = { x: 640, y: 124, dx: 40, dy: 35 }
const templates = [
  { kind: 'room', name: 'Commander', id: 'commander' },
  { kind: 'medal', name: 'MBonusRoom', id: 'add' },
  { kind: 'medal', name: 'MLevelUpRoom', id: 'upgrade' },
]

function inventory(width, height, columns, rows) {
  const image = { w: width, h: height, g: new Float32Array(width * height).fill(8) }
  for (const x of columns) {
    for (const y of rows) {
      for (let j = -29; j <= 43; j++) {
        for (let i = -37; i < 37; i++) {
          if (x + i >= width || y + j >= height) continue
          const offset = (y + j) * width + x + i
          if (j === -29 || i === -37 || i === 36) image.g[offset] = 50
          if (Math.abs(i) < 10 && Math.abs(j) < 10) image.g[offset] = y === rows[0] ? 60 : 120
        }
      }
    }
  }
  return readTrays(image, board, templates, (_, types, x, y) => {
    if (types[0].kind === 'room') return ['Commander', 0.82]
    const level = image.g[Math.round(y - 7) * width + x]
    return [level > 90 ? 'MLevelUpRoom' : 'MBonusRoom', level > 40 ? 0.8 : 0]
  }).inventory
}

test('the medallion panel can sit inside a window or at a clipped edge', () => {
  for (const width of [1560, 1248]) {
    const bag = inventory(width, 890, [1061, 1144, 1227], [467, 550])
    assert.deepEqual(bag.items, [
      'add:commander',
      'add:commander',
      'add:commander',
      'upgrade',
      'upgrade',
      'upgrade',
    ])
    assert.equal(bag.partial, false)
  }
})

test('a clipped frame needs a recognizable symbol to complete the bag', () => {
  const full = inventory(1256, 616, [1151, 1234], [426, 509, 592])
  assert.deepEqual(full.items, ['add:commander', 'add:commander', 'upgrade', 'upgrade', 'upgrade', 'upgrade'])
  assert.equal(full.partial, false)
  const cropped = inventory(1256, 616, [1151], [426, 509, 592])
  assert.deepEqual(cropped.items, ['add:commander', 'upgrade', 'upgrade'])
  assert.equal(cropped.partial, true)
})
