import test from 'node:test'
import assert from 'node:assert/strict'
import { readTrays } from './capture-trays.mjs'

const board = { x: 640, y: 124, dx: 40, dy: 35 }
const frame = (w = 1280, h = 800) => ({ w, h, g: new Float32Array(w * h).fill(8) })
const templates = [
  { kind: 'room', name: 'Smithy', id: 'smithy' },
  { kind: 'room', name: 'AccessChamber', id: 'access' },
  { kind: 'medal', name: 'MBonusRoom', id: 'add' },
  { kind: 'medal', name: 'MLevelUpRoom', id: 'upgrade' },
]

function card({ g, w, h }, y, scale, exits, cx = Math.round(60 * scale)) {
  const radius = Math.round(46 * scale)
  for (let j = -radius; j <= radius; j++) {
    if (y + j < 0 || y + j >= h) continue
    for (let i = -radius; i <= radius; i++) {
      if (cx + i < 0 || cx + i >= w) continue
      const x = i / scale
      const v = j / (0.84 * scale)
      const d = Math.abs(x) + Math.abs(v)
      const offset = (y + j) * w + cx + i
      if (Math.abs(d - 44) < 1.5) g[offset] = 64
      if (!exits || d > 33) continue
      const a = x - v
      const b = x + v
      const inside = Math.abs(a) <= 16 && Math.abs(b) <= 16
      const road =
        (Math.abs(a) <= 16 && exits.includes(b > 0 ? 'SE' : 'NW')) ||
        (Math.abs(b) <= 16 && exits.includes(a > 0 ? 'NE' : 'SW'))
      const wall =
        ((Math.abs(b) >= 16 || !exits.includes(a > 0 ? 'NE' : 'SW')) && Math.abs(Math.abs(a) - 16) <= 1.5) ||
        ((Math.abs(a) >= 16 || !exits.includes(b > 0 ? 'SE' : 'NW')) && Math.abs(Math.abs(b) - 16) <= 1.5)
      g[offset] = wall ? 75 : road || inside ? 18 : 8
    }
  }
}

function medallion({ g, w }, x, y, light) {
  for (let row = y; row < y + 74; row++) {
    g[row * w + x - 37] = 40
    g[row * w + x + 36] = 40
  }
  for (let i = -34; i <= 34; i++) {
    for (let j = -34; j <= 34; j++) {
      const d = Math.abs(i) / 0.84 + Math.abs(j)
      if (d > 27 && d < 32) g[(y + 30 + i) * w + x + j] = 95
    }
  }
  for (let row = y + 22; row < y + 40; row++) g.fill(light, row * w + x - 10, row * w + x + 10)
  g.fill(55, y * w + x - 37, y * w + x + 37)
}

test('hidden trays do not clear the hand or inventory', () => {
  const result = readTrays(frame(), board, templates, assert.fail)
  assert.deepEqual(result, { hand: null, inventory: null })
})

test('recognizes repeated cards at two scales, and never treats a reward as a normal card', () => {
  for (const scale of [1, 1.5]) {
    const image = frame(1280 * scale, 800 * scale)
    const geometry = Object.fromEntries(Object.entries(board).map(([k, n]) => [k, n * scale]))
    for (const y of [320, 404, 488]) card(image, y * scale, scale)
    const result = readTrays(image, geometry, templates, (_, __, x, y) => [
      y < 440 * scale ? 'Smithy' : 'AccessChamber',
      0.85,
    ])
    assert.deepEqual(
      result.hand.items.map((c) => c?.id ?? null),
      ['smithy', 'smithy', null],
    )
    assert.equal(result.hand.partial, false)
  }
})

test('a cropped hand reads Path exits independently and requires review', () => {
  const image = frame(134, 228)
  card(image, 72, 1, ['NE', 'SE'])
  card(image, 155, 1, ['NE', 'SE', 'SW', 'NW'])
  for (const adjust of [
    (v) => v,
    (v) => v + 10,
    (v) => 255 * (v / 255) ** 0.8,
    (v) => 255 * (v / 255) ** 1.2,
  ]) {
    const result = readTrays({ ...image, g: image.g.map(adjust) }, null, templates, () => ['Smithy', 0.2])
    assert.deepEqual(
      result.hand.items.map((c) => c?.mask),
      [3, 15],
    )
    assert.equal(result.hand.partial, true)
    assert.equal(result.inventory, null)
  }
})

test('a room inside a medallion stays in inventory even when the hand is missing', () => {
  const image = frame(200, 220)
  medallion(image, 153, 25, 60)
  medallion(image, 153, 109, 130)
  for (const gain of [0.7, 1, 1.3]) {
    const result = readTrays({ ...image, g: image.g.map((v) => v * gain) }, null, templates, (_, types) =>
      types[0].kind === 'room' ? ['Smithy', 0.85] : ['MLevelUpRoom', 0.82],
    )
    assert.deepEqual(result.inventory.items, ['add:smithy', 'upgrade'])
    assert.equal(result.inventory.partial, true)
    assert.equal(result.hand, null)
  }
})

test('a faint slot border does not drop an upgrade from an otherwise visible medallion grid', () => {
  const image = frame()
  for (const x of [1151, 1234]) {
    for (const y of [396, 479, 562]) medallion(image, x, y, 130)
  }
  image.g.fill(8, 562 * image.w + 1114, 562 * image.w + 1188)
  const result = readTrays(image, board, templates, (_, types, x, y) => {
    const center = image.g[Math.round(y - 7) * image.w + x]
    return ['MLevelUpRoom', center > 120 ? 0.84 : 0]
  })
  assert.deepEqual(result.inventory.items, Array(6).fill('upgrade'))
})

test('hand alignment follows the card diamonds across window offsets and clipped frames', () => {
  for (const x of [16, 178, 238]) {
    const image = frame(1280, x === 16 ? 800 : 620)
    for (let i = -5; i <= 5; i += 2) card(image, 404 + i * 42, 1, null, x)
    const result = readTrays(image, board, templates, (_, types, cx) => [
      'Smithy',
      Math.abs(cx - x) < 4 ? 0.86 : 0,
    ])
    assert.deepEqual(
      result.hand.items.map((c) => c?.id),
      Array(6).fill('smithy'),
    )
    assert.equal(result.hand.partial, false)
  }
})

test('missing rows in a shifted hand keep the replacement opt-in', () => {
  const image = frame(1280, 570)
  for (const y of [194, 278, 362, 446, 530]) card(image, y, 1, null, 175)
  const result = readTrays(image, board, templates, () => ['Smithy', 0.82])
  assert.equal(result.hand.items.length, 5)
  assert.equal(result.hand.partial, true)
})

test('a crop hiding both ends of a card column does not imply a complete hand', () => {
  const image = frame(1280, 270)
  for (const y of [10, 94, 178, 262]) card(image, y, 1, null, 175)
  const result = readTrays(image, { ...board, y: -144 }, templates, () => ['Smithy', 0.82])
  assert.equal(result.hand.items.length, 4)
  assert.equal(result.hand.partial, true)
})

test('a full twelve-card hand includes both end cards', () => {
  const image = frame(1280, 1100)
  for (let i = -11; i <= 11; i += 2) card(image, 550 + i * 42, 1, null)
  const result = readTrays(image, { ...board, y: 270 }, templates, () => ['Smithy', 0.86])
  assert.equal(result.hand.items.length, 12)
  assert.equal(result.hand.partial, false)
})
