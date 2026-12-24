import assert from 'node:assert/strict'
import test from 'node:test'
import { locateBoard, readGround, readTier } from './capture-board.mjs'

function frame(w, h, level = 7) {
  const g = new Float32Array(w * h).fill(level)
  const pixels = new Uint8ClampedArray(w * h * 4)
  function point(x, y, value) {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = Math.round(x) + Math.round(y) * w
    g[i] = value
    pixels[i * 4 + 1] = value
  }
  return { w, h, g, pixels, point }
}

function grid(w, h, x, y, dx, dy) {
  const image = frame(w, h)
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const cx = x + (c - r) * dx
      const cy = y + (c + r) * dy
      for (let i = -dx * 0.9; i <= dx * 0.9; i++) {
        const side = (0.9 - Math.abs(i) / dx) * dy
        image.point(cx + i, cy + side, 45)
        image.point(cx + i, cy - side, 45)
      }
    }
  }
  return image
}

function portrait(image, types, x, y) {
  return ['Atziri', image.g[Math.round(x) + Math.round(y) * image.w] === 150 ? 1 : 0]
}

test('the grid determines the scale and origin even when the crop cuts off A1', () => {
  for (const [w, h, x, y, dx, dy] of [
    [930, 460, 435, 42, 28, 24],
    [664, 525, 320, -36, 42, 36],
  ]) {
    const image = grid(w, h, x, y, dx, dy)
    assert.equal(locateBoard(image, [], portrait), null)
    for (let a = -3; a <= 3; a++) {
      for (let b = -3; b <= 3; b++) image.point(x + 5 * dx + a, y + 3 * dy + b, 150)
    }
    const result = locateBoard(image, [], portrait)
    assert.ok(result)
    assert.ok(Math.abs(result.x - x) < 3 && Math.abs(result.y - y) < 3)
    assert.ok(Math.abs(result.dx - dx) < 0.2 && Math.abs(result.dy - dy) < 0.2)
  }
})

test('the entrance ring can anchor the board when the portrait is outside the crop', () => {
  const image = grid(520, 460, 430, 45, 28, 24)
  const [x, y] = [290, 357]
  for (let i = -18; i <= 18; i++) {
    for (let j = -15; j <= 15; j++) {
      if (Math.abs(i / 28) + Math.abs(j / 24) < 0.84) image.point(x + 28 + i, y - 24 + j, 18)
      if (Math.abs(Math.hypot(i / 28, j / 24) - 0.6) < 0.055) image.point(x + i, y + j, 42)
    }
  }
  assert.equal(locateBoard(image, [], portrait), null)
  for (let i = 0; i < 10; i++) {
    image.point(x + 42, y - 24 + i, 75)
    image.point(x + 14, y - 24 - i, 75)
  }
  const result = locateBoard(image, [], portrait)
  assert.ok(result)
  assert.ok(Math.abs(result.x - 430) < 3 && Math.abs(result.y - 45) < 3)
})

test('a clipped tile, dark overlay or icon cannot silently become a new Path', () => {
  const image = frame(120, 120)
  const read = () => readGround(image, 60, 60, 42, 36)
  assert.equal(read(), undefined)
  image.point(79, 76, 20)
  image.point(41, 44, 20)
  assert.equal(read(), null)
  assert.equal(readGround(image, 6, 60, 42, 36), undefined)
  image.g.fill(19)
  assert.equal(read(), undefined)
  image.point(60, 60, 190)
  assert.equal(read(), undefined)
})

test('a blocked northeast edge at E2 excludes the straight route to E1', () => {
  const image = frame(120, 120, 19)
  const read = () => readGround(image, 60, 60, 42, 36)
  for (let i = 1; i <= 9; i++) {
    image.point(80, 60 + i, 75)
    image.point(40, 60 - i, 75)
  }
  assert.equal(read().mask, 15)
  for (let i = -6; i <= 6; i++) image.point(76 + i, 46 + (i * 6) / 7, 70)
  assert.equal(read().mask, 14)
})

test('tier labels distinguish separate bars from a V and flag incomplete lettering', () => {
  const image = frame(100, 100, 18)
  const read = () => readTier(image, 20, 40, 70, 60)
  const stroke = (x, slope = 0) => {
    for (let j = 0; j <= 10; j++) image.point(x + slope * j, 54 + j, 135)
  }
  assert.equal(read(), 1)
  stroke(40)
  assert.equal(read(), null)
  stroke(48)
  assert.equal(read(), 2)
  stroke(32)
  assert.equal(read(), 3)
  image.pixels.fill(0)
  stroke(32)
  stroke(40, 0.4)
  stroke(50, -0.4)
  assert.equal(read(), 4)
})

test('small IV and III labels stay distinct when the first scanline loses a stroke', () => {
  const image = frame(100, 100)
  const read = () => readTier(image, 20, 40, 40, 34)
  for (const [offset, left, right] of [
    [0, 32, 37],
    [1, 32, 37],
    [2, 33, 36],
    [3, 33, 36],
    [4, 34, 35],
    [5, 34, 34],
  ]) {
    image.point(28, 48 + offset, 150)
    image.point(left, 48 + offset, 150)
    if (offset) image.point(right, 48 + offset, 150)
  }
  assert.equal(read(), 4)
  image.pixels.fill(0)
  for (let y = 48; y <= 53; y++) {
    image.point(28, y, 150)
    image.point(32, y, 150)
    if (y > 48) image.point(37, y, 150)
  }
  assert.equal(read(), 3)
})

test('a small III missing its left stroke stays unconfirmed', () => {
  const image = frame(100, 100)
  const read = () => readTier(image, 20, 40, 24, 20)
  for (let y = 45; y <= 48; y++) {
    image.point(28, y, 150)
    image.point(30, y, 150)
  }
  assert.equal(read(), null)
  for (let y = 45; y <= 48; y++) image.point(26, y, 150)
  assert.equal(read(), 3)
})

test('a moving highlight beside II only counts as a third bar if it peaks on a scanline', () => {
  const image = frame(100, 100)
  const read = () => readTier(image, 20, 40, 30, 26)
  for (let y = 46; y <= 50; y++) {
    image.point(26, y, 125)
    image.point(29, y, 125)
    image.point(33, y, 80)
    image.point(y % 2 ? 32 : 34, y, 100)
  }
  assert.equal(read(), 2)
  for (let y = 46; y <= 50; y++) image.point(33, y, 125)
  assert.equal(read(), 3)
})

test('the same crop reads consistently across exposure, gamma, tint and saturation changes', () => {
  const filters = [
    (v) => v * 0.7,
    (v) => v * 1.3,
    (v) => v + 10,
    (v) => v * 0.84 + 10,
    (v) => 255 * (v / 255) ** 0.8,
    (v) => 255 * (v / 255) ** 1.2,
    (_, channel, gray) => gray,
    (v, channel, gray) => gray + (v - gray) * 1.7,
    (v, channel) => v * [1.18, 0.93, 0.67][channel],
    (v, channel) => v * [1, 0.64, 0.33][channel],
  ]
  for (const filter of filters) {
    const image = grid(664, 525, 320, -36, 42, 36)
    for (let j = -26; j <= 26; j++) {
      for (let i = -30; i <= 30; i++) {
        if (Math.abs(i / 42) + Math.abs(j / 36) < 0.83) image.point(320 + i, 252 + j, 19)
      }
    }
    for (let i = 1; i <= 9; i++) {
      image.point(340, 252 + i, 75)
      image.point(300, 252 - i, 75)
      image.point(329, 332 + i, 80)
      image.point(334, 332 + i, 80)
    }
    for (let i = -6; i <= 6; i++) image.point(336 + i, 238 + (i * 6) / 7, 70)
    const colors = new Map()
    for (let i = 0; i < image.g.length; i++) {
      const val = image.g[i]
      if (!colors.has(val)) {
        const rgb = val === 7 ? [4, 4, 4] : val === 45 ? [98, 85, 53] : [val + 4, val, val - 5]
        const gray = 0.25 * rgb[0] + 0.6 * rgb[1] + 0.15 * rgb[2]
        colors.set(
          val,
          rgb.map((v, c) => Math.round(filter(v, c, gray))),
        )
      }
      const [r, g, b] = colors.get(val)
      image.g[i] = 0.25 * r + 0.6 * g + 0.15 * b
      image.pixels[4 * i + 1] = g
    }
    const result = locateBoard(image, [], (_, types, x, y) => [
      'Atziri',
      Math.hypot(x - 530, y - 72) < 4 ? 1 : 0,
    ])
    assert.ok(result)
    assert.equal(readGround(image, 320, 180, 42, 36), null)
    assert.equal(readGround(image, 320, 252, 42, 36)?.mask, 14)
    assert.equal(readTier(image, 320, 324, 42, 36), 2)
  }
})
