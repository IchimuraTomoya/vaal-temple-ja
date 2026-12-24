import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, tile, paths, place } from './engine.mjs'
import { calculatePlan } from './rush.mjs'
import {
  initial,
  editTile,
  demo,
  restore,
  recordPlan,
  medallionUse,
  roomMedallions,
  recordRoomMedallion,
  spareMedallion,
} from './state.mjs'

const hand = (...ids) => ids.map((id) => tile(id))
const reload = (state) => restore(JSON.stringify(state))

test('Rush offers a spare upgrade or lock when six slots stay full', () => {
  const inventory = ['lock', 'lock', 'lock', 'upgrade', 'upgrade', 'upgrade']
  const state = { ...initial(), phase: 'review', rush: true, inventory, hand: hand('alchemy') }
  state.board[67] = tile('architect')
  const plan = calculatePlan(state)
  assert.equal(spareMedallion(state, plan)?.n, 5)
  assert.deepEqual(recordPlan(state, plan).inventory, inventory)
  assert.equal(spareMedallion({ ...state, inventory: Array(6).fill('lock') })?.item, 'lock')
  assert.equal(spareMedallion({ ...state, inventory: inventory.slice(1) }), null)
  assert.equal(spareMedallion({ ...state, rush: false }), null)
})

test('correcting an entered tier IV room to its base tier clears the inferred medallion', () => {
  const state = { ...initial(), atlasReady: true, inventory: ['upgrade', 'lock'] }
  for (const [id, t] of [
    ['garrison', 1],
    ['legion', 2],
    ['transcendent', 2],
  ]) {
    const entered = editTile(state.board, 67, tile(id, 4), 4)
    assert.equal(entered[67].upgraded, true)
    const corrected = { ...entered[67], t }
    const legacy = entered.slice()
    legacy[67] = corrected
    for (const board of [
      editTile(entered, 67, corrected, 4),
      afterRun(entered, { cap: 4, edits: { 67: corrected } }).board,
      reload({ ...state, board: legacy }).board,
    ]) {
      assert.equal(board[67].t, t)
      assert.equal(board[67].upgraded, undefined)
      if (id === 'garrison') {
        assert.equal(place(board, 58, tile('armoury'), 4)[67].t, 2)
        assert.deepEqual(calculatePlan({ ...state, board }).spend, [{ i: 67, n: 0 }])
      }
    }
    assert.equal(entered[67].upgraded, true)
  }
})

test('a real upgrade survives losing a support and converting the Garrison to barracks', () => {
  const state = { ...initial(), atlasReady: true }
  state.board[67] = { ...tile('garrison', 3), upgraded: true }
  state.board[58] = tile('armoury')
  const reduced = afterRun(state.board, { cap: 4, edits: { 58: null } }).board
  assert.equal(reduced[67].t, 2)
  assert.equal(reduced[67].upgraded, true)
  for (const [card, id] of [
    ['spymaster', 'legion'],
    ['synth', 'transcendent'],
  ]) {
    const board = place(reduced, 58, tile(card), 4)
    assert.equal(board[67].id, id)
    assert.equal(board[67].t, 3)
    assert.equal(reload({ ...state, board }).board[67].upgraded, true)
  }
})

test('an entered tier IV Smithy keeps its upgrade after a support disappears', () => {
  const s = { ...initial(), atlasReady: true, smithies: true, inventory: ['upgrade'] }
  s.board[75] = tile('generator')
  s.board[58] = tile('golem')
  const entered = editTile(s.board, 67, tile('smithy', 4), 4)
  const legacy = entered.slice()
  legacy[67] = tile('smithy', 4)
  const restored = reload({ ...s, board: legacy }).board
  assert.equal(entered[67].upgraded, true)
  assert.equal(restored[67].upgraded, true)
  for (const board of [entered, restored, legacy]) {
    const updated = afterRun(board, { cap: 4, edits: { 58: null } }).board
    assert.equal(updated[67].t, 3)
    assert.equal(updated[67].upgraded, true)
    assert.deepEqual(calculatePlan({ ...s, board: updated }).spend, [])
  }
  const override = editTile(entered, 67, { ...entered[67], upgraded: false }, 4)
  assert.equal(reload({ ...s, board: override }).board[67].upgraded, false)
  for (const id of ['surgeon', 'thaumaturge', 'spymaster', 'sacrifice']) {
    assert.equal(editTile(s.board, 67, tile(id, 4), 4)[67].upgraded, undefined)
  }
})

test('one or two spare Paths can be rerolled after a useful placement, across all exits', () => {
  for (const s of [initial(), demo()]) {
    s.snake = false
    for (const mask of paths) {
      for (const count of [1, 2]) {
        s.inventory = ['reroll']
        s.hand = [tile('alchemy'), ...Array(count).fill(tile('path', 1, mask))]
        const plan = calculatePlan(s)
        assert.deepEqual(
          plan.moves.map((m) => m.index),
          [0],
        )
        assert.equal(plan.reroll, true)
        assert.deepEqual(plan.skipped, count === 1 ? [1] : [1, 2])
      }
    }
  }
})

test('a lone Path can buy a redraw or reconnect an isolated bonus room', () => {
  const s = { ...initial(), snake: false, hand: hand('path'), inventory: ['reroll'] }
  const redraw = calculatePlan(s)
  assert.deepEqual(redraw.moves, [])
  assert.ok(redraw.reroll)
  s.board[58] = tile('garrison')
  const bridge = calculatePlan(s)
  assert.equal(bridge.reroll, false)
  assert.equal(bridge.board[67].id, 'path')
  assert.deepEqual(recordPlan(s, bridge).inventory, ['reroll'])
})

test('recording a different replacement count still spends one Puhuarte and one turn', () => {
  const s = { ...initial(), snake: false, phase: 'review', hand: hand('path', 'path'), inventory: ['reroll'] }
  const replacement = recordPlan(s, calculatePlan(s), true)
  assert.equal(replacement.redraw, 2)
  for (const cards of [[], hand('sacrifice'), hand('garrison', 'armoury', 'smithy')]) {
    const next = reload({ ...s, ...replacement, hand: cards })
    assert.equal(next.turn, 1)
    assert.equal(next.hand.length, cards.length)
    const done = recordPlan(next, calculatePlan(next))
    assert.deepEqual(done.inventory, [])
    assert.equal(done.pending.before, 0)
    assert.equal(done.redraw, 0)
    assert.equal(done.turn, 2)
  }
})

test('a redraw defers room and Waystone spending until the new neighbors are known', () => {
  const s = {
    ...initial(),
    snake: false,
    phase: 'plan',
    hand: hand('alchemy', 'path', 'path'),
    inventory: ['reroll', 'upgrade', 'waystone'],
    waystones: { active: 0, target: 1, remaining: 10 },
  }
  const plan = calculatePlan(s)
  assert.deepEqual(plan.spend, [])
  const next = reload({ ...s, ...recordPlan(s, plan, true) })
  assert.deepEqual(next.inventory, ['upgrade', 'waystone'])
  assert.equal(next.redraw, 2)
  assert.equal(next.board[67].t, 1)
  assert.equal(next.waystones.active, 0)
  next.hand = hand('thaumaturge', 'thaumaturge')
  const last = calculatePlan(next)
  assert.equal(last.moves.length, 1)
  assert.equal(last.board[67].t, 2)
  assert.equal(last.board[67].upgraded, undefined)
  const run = recordPlan(next, last)
  assert.deepEqual(run.inventory, ['upgrade'])
  assert.equal(run.waystones.active, 1)
  assert.equal(run.redraw, 0)
  assert.equal(run.turn, 2)
})

test('skipping the reroll keeps placements, then shows the final upgrade and Waystone cost', () => {
  const s = {
    ...initial(),
    snake: false,
    hand: hand('alchemy', 'path'),
    inventory: ['reroll', 'upgrade', 'waystone', 'waystone', 'lock'],
    waystones: { active: 1, target: 2, remaining: 4 },
  }
  const plan = calculatePlan(s)
  assert.equal(plan.reroll, true)
  assert.deepEqual(plan.spend, [])
  const final = calculatePlan({ ...s, skipReroll: true })
  assert.deepEqual(final.moves, plan.moves)
  assert.equal(plan.board[67].t, 1)
  assert.equal(final.board[67].t, 2)
  assert.deepEqual(final.spend, [{ n: 1, i: 67 }])
  const run = recordPlan(s, final)
  assert.deepEqual(run.inventory, ['reroll', 'waystone', 'lock'])
  assert.deepEqual(run.waystones, { active: 2, target: 2, remaining: 3 })
})

test('Uromoti spends only the named copy used and does not reduce the Path redraw', () => {
  const s = {
    ...initial(),
    snake: false,
    hand: hand('path', 'path'),
    inventory: ['reroll', 'reroll', 'add:alchemy', 'lock', 'waystone', 'upgrade'],
  }
  const p = calculatePlan(s)
  assert.deepEqual(p.spend, [{ n: 2, i: 67 }])
  assert.deepEqual(p.skipped, [0, 1])
  const result = recordPlan(s, p, true)
  assert.deepEqual(result.inventory, ['reroll', 'lock', 'waystone', 'upgrade'])
  assert.equal(result.redraw, 2)
  assert.equal(result.board[67].id, 'alchemy')
  assert.equal(spareMedallion(s, p), null)
})

test('Rush can redraw a misaligned Path but saves copies when the route opens', () => {
  const s = {
    ...initial(),
    rush: true,
    hand: [tile('path', 1, 10)],
    inventory: ['reroll', 'extra', 'waystone'],
  }
  s.board[67] = tile('armoury')
  s.board[49] = tile('architect')
  const p = calculatePlan(s)
  assert.equal(p.reroll, true)
  const next = { ...s, ...recordPlan(s, p, true), hand: hand('smithy') }
  const open = calculatePlan(next)
  assert.equal(open.route.ready, true)
  assert.equal(open.reroll, false)
  assert.deepEqual(roomMedallions(next, open), [{ item: 'extra', i: 49 }])
  assert.equal(medallionUse(next, open).waystone.use, 0)
})

test('Estazunti applies before the fight and cannot be reapplied to the same Architect', () => {
  const s = { ...initial(), phase: 'review', rush: true, inventory: ['extra', 'extra', 'reward'] }
  s.board[67] = tile('architect')
  const p = calculatePlan(s)
  const used = recordRoomMedallion(s, p, 'extra', 67)
  const next = reload({ ...s, ...used.patch })
  assert.equal(s.board[67].extra, undefined)
  assert.deepEqual(next.inventory, ['extra', 'reward'])
  assert.equal(next.board[67].extra, true)
  assert.deepEqual(roomMedallions(next, calculatePlan(next)), [])
  assert.equal(recordRoomMedallion(next, used.plan, 'extra', 67), null)
  assert.equal(recordPlan(next, used.plan).run.step, 'architect')
})

test('Hayoxi records one visible result without retargeting a planned upgrade or touching Royal Access', () => {
  const s = {
    ...initial(),
    snake: false,
    hand: hand('garrison'),
    inventory: ['reward', 'upgrade', 'add:alchemy', 'waystone', 'lock'],
  }
  s.board[75] = tile('augments')
  s.board[0] = tile('access')
  const p = calculatePlan(s)
  assert.deepEqual(roomMedallions(s, p), [{ item: 'reward', i: 75 }])
  assert.equal(recordRoomMedallion(s, p, 'reward', 0, 'reward'), null)
  assert.equal(recordRoomMedallion(s, p, 'reward', 75, 'access'), null)
  assert.equal(recordRoomMedallion(s, p, 'reward', 75, 'path'), null)
  const used = recordRoomMedallion(s, p, 'reward', 75, 'gems')
  assert.equal(used.patch.board[75].id, 'gems')
  assert.equal(used.plan.board[75].id, 'gems')
  assert.equal(used.plan.board[67].upgraded, true)
  assert.deepEqual(used.plan.spend, [{ n: 0, i: 67 }])
  assert.deepEqual(recordPlan({ ...s, ...used.patch }, used.plan).inventory, [
    'add:alchemy',
    'waystone',
    'lock',
  ])
  assert.deepEqual(roomMedallions({ ...s, run: {} }, p), [])
})

test('a full bag suggests just one replaceable copy without silently deleting any', () => {
  const inventory = ['reward', 'upgrade', 'reward', 'lock', 'extra', 'lock']
  const s = { ...initial(), inventory }
  const p = calculatePlan(s)
  assert.equal(spareMedallion(s, p).n, 2)
  assert.deepEqual(recordPlan(s, p).inventory, inventory)
  assert.equal(spareMedallion({ ...s, inventory: inventory.slice(1) }), null)
  s.inventory = ['add:smithy', 'add:armoury', 'lock', 'reroll', 'add:armoury', 'upgrade']
  assert.equal(spareMedallion(s).n, 4)
  s.inventory = ['lock', 'lock', 'lock', 'upgrade', 'upgrade', 'upgrade']
  assert.equal(spareMedallion(s, p), null)
})

const bridgeCards = ['alchemy', 'alchemy', 'thaumaturge', 'thaumaturge', 'corruption', 'armoury'].map(
  (id) => 'add:' + id,
)

test('Full Temple saves the six Uromoti for H8 to H2 from the first turn', () => {
  const s = { ...initial(), atlasReady: true, inventory: bridgeCards }
  assert.equal(spareMedallion(s), null)
  assert.equal(spareMedallion(s, calculatePlan(s)), null)
  s.board[70] = tile('architect')
  assert.equal(spareMedallion(s), null)
  s.board[70] = tile('alchemy')
  assert.equal(spareMedallion(s)?.n, 1)
  s.board[70] = null
  s.board[61] = tile('thaumaturge')
  assert.equal(spareMedallion(s)?.n, 3)
})

test('only the Full Temple chain saves both pairs, and a third copy is spare', () => {
  const s = { ...initial(), atlasReady: true, inventory: bridgeCards }
  for (const mode of [{ rush: true }, { smithies: true }, { snake: false }])
    assert.equal(spareMedallion({ ...s, ...mode })?.n, 1)
  for (const item of ['add:alchemy', 'add:thaumaturge']) {
    const inventory = [...bridgeCards.slice(0, 5), item]
    assert.equal(spareMedallion({ ...s, inventory })?.n, 5)
  }
})

test('a fresh limit prompts once, an explicit Off survives reload and Rush can free a slot', () => {
  const s = { ...initial(), inventory: ['waystone', 'lock', 'upgrade', 'extra', 'reward', 'reroll'] }
  s.board[67] = tile('garrison')
  const p = calculatePlan(s)
  assert.ok(medallionUse(s, p).waystone.suggest)
  const next = reload({ ...s, limitSet: true })
  assert.equal(medallionUse(next, p).waystone.suggest, false)
  assert.equal(spareMedallion(next, p), null)
  assert.equal(spareMedallion({ ...s, rush: true }).item, 'waystone')
})

test('Try one lasts a single opening, even after refreshing the review', () => {
  const state = reload({
    ...initial(),
    phase: 'review',
    tryOne: true,
    inventory: ['waystone', 'waystone'],
    hand: hand('garrison'),
  })
  const result = recordPlan(state, calculatePlan(state))
  assert.deepEqual(result.waystones, { active: 1, target: 0, remaining: 9 })
  assert.deepEqual(result.inventory, ['waystone'])
  const next = { ...state, ...result, run: null }
  assert.equal(medallionUse(next, calculatePlan(next)).waystone.use, 0)
  assert.equal(next.tryOne, false)
})

test('a skipped reroll stays skipped after a reload and resets on a new hand', () => {
  const s = reload({
    ...initial(),
    snake: false,
    phase: 'review',
    skipReroll: true,
    inventory: ['reroll', 'upgrade'],
    hand: hand('alchemy', 'path'),
  })
  const p = calculatePlan(s)
  assert.equal(p.reroll, false)
  assert.equal(p.board[67].upgraded, true)
  const result = recordPlan(s, p)
  assert.equal(result.skipReroll, false)
  assert.deepEqual(result.inventory, ['reroll'])
})
