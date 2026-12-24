import assert from 'node:assert/strict'
import test from 'node:test'
import { tile, coord } from './engine.mjs'
import { calculatePlan } from './rush.mjs'
import { initial, demo, beginRun, runLayout, completeRun, restore } from './state.mjs'
import { applyCapture } from './capture-state.mjs'

const reload = (state) => restore(JSON.stringify(state))
const update = (state) => ({
  ...state,
  phase: 'plan',
  run: { ...beginRun(state.board, state), step: 'update' },
})

test('a complete capture bypasses setup and preserves the tiers shown in game', () => {
  const state = initial()
  const hand = [tile('path', 1, 5), tile('path', 1, 10), tile('armoury'), tile('armoury')]
  const inventory = ['upgrade', 'upgrade', 'add:commander']
  const board = { 67: tile('garrison'), 58: tile('armoury', 4), 76: tile('path', 1, 5) }
  const imported = applyCapture(state, { board, hand, inventory })
  assert.equal(imported.phase, 'plan')
  assert.equal(imported.board[67].t, 1)
  assert.equal(imported.board[58].upgraded, true)
  assert.deepEqual(imported.board[76], tile('path', 1, 5))
  assert.deepEqual(imported.hand, hand)
  assert.deepEqual(imported.inventory, inventory)
  assert.deepEqual(state, initial())
  const stored = reload(imported)
  assert.equal(stored.board[58].upgraded, true)
  assert.deepEqual(
    stored.hand.map((c) => c.mask),
    [5, 10, 15, 15],
  )
  assert.deepEqual(stored.inventory, inventory)
  const before = structuredClone(stored)
  assert.ok(calculatePlan(stored).moves.length)
  assert.deepEqual(stored, before)
})

test('partial board reads keep unobserved tiles and hidden trays, and clear only visible empty slots', () => {
  const state = { ...demo(), phase: 'review', skipReroll: true, tryOne: true }
  const next = applyCapture(state, { board: { 67: null, 68: tile('alchemy', 2), 76: null } })
  assert.equal(next.phase, 'plan')
  assert.equal(next.skipReroll, false)
  assert.equal(next.tryOne, false)
  assert.equal(next.board[67], null)
  assert.equal(next.board[68].t, 2)
  assert.deepEqual(next.board[76], tile('path'))
  assert.equal(next.board[58].id, 'path')
  assert.equal(state.board[67].id, 'path')
  assert.equal(state.board[68], null)
  assert.deepEqual(next.hand, state.hand)
  assert.deepEqual(next.inventory, state.inventory)
})

test('reading only cards or medallions leaves the layout and setup step intact', () => {
  const state = demo()
  const next = applyCapture(state, { hand: [tile('smithy')], board: null, inventory: null })
  assert.equal(next.phase, 'setup')
  assert.deepEqual(next.board, state.board)
  assert.deepEqual(next.hand, [tile('smithy')])
  assert.deepEqual(next.inventory, state.inventory)
  const empty = applyCapture(next, { inventory: [], hand: [] })
  assert.deepEqual(empty.hand, [])
  assert.deepEqual(empty.inventory, [])
  assert.deepEqual(empty.board, state.board)
})

test('a partial Rush capture without a boss stays in setup until a boss is found', () => {
  const state = { ...initial(), rush: true, recovering: true, atlasReady: true, smithies: true }
  const partial = applyCapture(state, { board: { 67: tile('path') } })
  assert.equal(partial.phase, 'setup')
  for (const id of ['architect', 'access']) {
    const next = applyCapture(partial, { board: { 58: tile(id) } })
    assert.equal(next.phase, 'plan')
    assert.equal(next.rush && next.recovering && next.smithies && next.atlasReady, true)
    assert.equal(next.board[67].id, 'path')
  }
})

test('captures retain tile history only on the same room and infer new conversions', () => {
  const state = demo()
  state.board[67] = { ...tile('path', 1, 5), converted: true }
  state.board[58] = { ...tile('armoury', 3), upgraded: true }
  state.board[49] = { ...tile('uniques'), wanted: true }
  state.board[40] = { ...tile('smithy', 3), locked: true }
  state.board[31] = { ...tile('armoury', 4), upgraded: true }
  const next = applyCapture(state, {
    board: {
      67: tile('path', 1, 7),
      58: tile('armoury', 2),
      49: tile('uniques'),
      40: tile('commander'),
      31: tile('armoury', 1),
      48: tile('path', 1, 10),
    },
  })
  assert.equal(next.board[67].converted, true)
  assert.equal(next.board[67].mask, 7)
  assert.equal(next.board[58].upgraded, true)
  assert.equal(next.board[49].wanted, true)
  assert.deepEqual(next.board[40], tile('commander'))
  assert.deepEqual(next.board[31], tile('armoury'))
  assert.deepEqual(next.board[48], { ...tile('path', 1, 10), converted: true })
})

test('replacements can be read without charging another reroll or advancing the turn', () => {
  const state = { ...demo(), phase: 'plan', turnStart: 5, redraw: 3, turn: 7 }
  state.inventory = ['reroll', 'lock']
  const medallions = applyCapture(state, { inventory: ['reroll', 'waystone'] })
  assert.equal(medallions.redraw, 3)
  const next = applyCapture(medallions, { hand: [tile('alchemy')] })
  assert.equal(next.redraw, 0)
  assert.equal(next.turnStart, 5)
  assert.equal(next.turn, 7)
  assert.deepEqual(next.inventory, ['reroll', 'waystone'])
  assert.deepEqual(next.hand, [tile('alchemy')])
  assert.equal(next.run, null)
})

test('boss decisions and active encounters block a capture', () => {
  for (const extra of [
    { run: { step: 'atziri' } },
    { run: { step: 'architect' } },
    { encounter: { kind: 'console' } },
  ]) {
    const state = { ...demo(), phase: 'plan', ...extra }
    assert.equal(applyCapture(state, { hand: [tile('armoury')] }), state)
  }
})

test('invalid input cannot overwrite a valid board or leave behind an unloadable save', () => {
  const state = demo()
  for (const bad of [
    {},
    { board: { 81: null } },
    { board: { 22: tile('path', 1, 0) } },
    { board: { 22: tile('unknown') } },
    { board: { 22: tile('sacrificial') } },
    { board: { 22: tile('garrison', 5) } },
    { board: { 22: tile('access'), 23: tile('access') } },
    { hand: [tile('sacrifice'), tile('sacrifice')] },
    { hand: [tile('sacrifice')], board: { 67: tile('sacrifice') } },
    { hand: [tile('architect')] },
    { hand: [null] },
    { hand: Array(2) },
    { hand: Array(13).fill(tile('alchemy')) },
    { inventory: ['add:sacrifice'] },
    { inventory: ['add:path'] },
    { inventory: Array(2) },
    { inventory: Array(7).fill('reroll') },
  ])
    assert.equal(applyCapture(state, bad), state)
})

test('after-run imports stage real losses, leave predicted rewards that survived, and record next cards', () => {
  const state = update(initial())
  state.board[67] = tile('reward')
  state.board[75] = tile('armoury', 2)
  state.board[74] = tile('garrison')
  state.pending = { before: 1, sent: 2 }
  const original = structuredClone(state)
  assert.equal(runLayout(state).board[67], null)
  const next = applyCapture(state, {
    board: { 67: tile('reward'), 75: tile('armoury', 2), 74: null },
    inventory: ['upgrade'],
    hand: [tile('garrison')],
  })
  assert.deepEqual(state, original)
  assert.deepEqual(next.board, state.board)
  assert.deepEqual(next.pending, state.pending)
  const stored = reload(next)
  const result = runLayout(stored)
  assert.equal(result.board[67].id, 'reward')
  assert.equal(result.board[75].t, 2)
  assert.equal(result.board[74], null)
  const done = { ...stored, ...completeRun(stored, result.board) }
  assert.equal(done.run, null)
  assert.equal(done.pending, null)
  assert.equal(done.farm.history.length, 1)
  assert.equal(done.hand[0].id, 'garrison')
  assert.deepEqual(done.inventory, ['upgrade'])
})

test('a second crop can correct a moved Architect without duplicating it', () => {
  const state = update(demo())
  state.consoleUsed = true
  state.run.architectDefeated = true
  const first = applyCapture(state, { board: { 13: tile('architect') } })
  const next = applyCapture(first, { board: { 12: tile('architect') } })
  for (const check of [next, reload(next)]) {
    const result = runLayout(check)
    assert.deepEqual(
      result.board.flatMap((c, i) => (c?.id === 'architect' ? [coord(i)] : [])),
      ['D2'],
    )
    assert.equal(result.needsArchitect, false)
  }
})

test('a new crop can restore a surviving room without losing its upgrade history', () => {
  const state = update(initial())
  state.board[67] = { ...tile('garrison', 3), upgraded: true }
  const removed = applyCapture(state, { board: { 67: null } })
  assert.equal(runLayout(removed).board[67], null)
  const corrected = applyCapture(removed, { board: { 67: tile('garrison', 3) } })
  assert.deepEqual(runLayout(corrected).board[67], state.board[67])
  assert.equal(runLayout(reload(corrected)).board[67].upgraded, true)
})
