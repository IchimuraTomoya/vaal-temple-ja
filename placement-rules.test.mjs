import test from 'node:test'
import assert from 'node:assert/strict'
import {
  afterRun,
  eligible,
  growthTiles,
  linked,
  options,
  paths,
  place,
  reachable,
  royalAtRisk,
  solve,
  start,
  tile,
  totals,
} from './engine.mjs'
import { calculatePlan, rushPlan } from './rush.mjs'
import { chamber, newEncounter } from './encounters.mjs'
import {
  completeRun,
  initial,
  recordExposedRun,
  recordPlan,
  restore,
  restoreRunTile,
  runLayout,
} from './state.mjs'

const masks = [3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15]
const northeast = [3, 5, 7, 9, 11, 13, 15]
const southeast = [3, 6, 7, 10, 11, 14, 15]
const southwest = [5, 6, 7, 12, 13, 14, 15]
const northwest = [9, 10, 11, 12, 13, 14, 15]

function accepts(board, i, card) {
  const near = options(board, reachable(board)).get(i)
  return !!near && eligible(board, i, card, near)
}

test('only a reachable Sacrificial Chamber below tier III can take a sacrifice', () => {
  const state = { ...initial(), phase: 'plan', encounter: newEncounter('altar') }
  state.board[58] = tile('sacrifice')
  assert.equal(chamber(state.board), -1)
  assert.equal(restore(JSON.stringify(state)).encounter, null)
  state.board[67] = tile('path')
  assert.equal(chamber(state.board), 58)
  assert.equal(restore(JSON.stringify(state)).encounter.kind, 'altar')
  state.board[58] = tile('sacrifice', 3)
  assert.equal(chamber(state.board), -1)
})

test('declining Puhuarte still opens a route or collects nearby loot after reload', () => {
  for (const mode of [{ snake: false }, { smithies: true }, { rush: true }]) {
    const state = { ...initial(), ...mode, phase: 'review', inventory: ['reroll'], hand: [tile('path')] }
    if (state.rush) {
      state.board[67] = tile('armoury')
      state.board[49] = tile('architect')
      state.board[74] = tile('reward')
      state.hand = [tile('path', 1, 10)]
    }
    assert.equal(calculatePlan(state).reroll, true)
    state.skipReroll = true
    for (const play of [state, restore(JSON.stringify(state))]) {
      const plan = calculatePlan(play)
      assert.deepEqual(plan.moves, [{ index: 0, i: state.rush ? 75 : 67 }])
      assert.equal(plan.reroll, false)
      assert.deepEqual(plan.skipped, [])
      assert.deepEqual(recordPlan(play, plan).inventory, ['reroll'])
    }
  }
})

test('an exposed chamber keeps its useful bridge before a rescue reroll', () => {
  const state = { ...initial(), phase: 'review', rush: true, inventory: ['reroll'] }
  for (const i of [67, 58, 49, 40, 31, 22]) state.board[i] = tile('path')
  state.board[21] = tile('access')
  state.hand = [tile('path', 1, 5), tile('path', 1, 10)]
  const plan = calculatePlan(state)
  assert.equal(plan.reroll, true)
  assert.deepEqual(plan.moves, [{ index: 0, i: 13 }])
  assert.deepEqual(plan.skipped, [1])
  assert.equal(recordPlan(state, plan), null)
  const safe = { ...state, board: state.board.slice() }
  safe.board[22] = null
  assert.equal(royalAtRisk(safe.board), false)
  assert.equal(recordPlan(safe, plan, true), null)
  const redraw = recordPlan(state, plan, true)
  assert.equal(redraw.redraw, 1)
  assert.equal(redraw.board[13].mask, 5)
  const next = calculatePlan({ ...state, ...redraw, hand: [tile('path', 1, 5)] })
  assert.equal(next.route.ready, true)
  assert.equal(royalAtRisk(next.board), false)
  for (const patch of [{ skipReroll: true }, { inventory: [] }, { hand: [state.hand[0]] }]) {
    const stuck = calculatePlan({ ...state, ...patch })
    assert.deepEqual(stuck.moves, [])
    assert.equal(stuck.reroll, false)
  }
})

test('converted barracks support a Commander in either placement order, with or without a Generator', () => {
  let board = place(start(), 67, tile('garrison'))
  board = place(board, 58, tile('spymaster'))
  board = afterRun(board, { edits: { 58: null } }).board
  assert.equal(board[67].id, 'legion')
  board = place(board, 75, tile('garrison'))
  board[49] = tile('architect')
  const first = place(board, 66, tile('commander'))
  assert.equal(first[66].t, 1)
  const plan = rushPlan(first, [tile('synth')], [])
  const reversed = place(place(board, 58, tile('synth')), 66, tile('commander'))
  const powered = place(place(first, 77, tile('generator')), 58, tile('synth'))
  for (const result of [plan.board, reversed, powered]) {
    assert.equal(result[67].id, 'transcendent')
    assert.equal(result[66].t, 2)
    assert.equal(totals(result).rareEffect, 25)
  }
  assert.equal(first[66].t, 1)
})

test('an early Royal Access run can be reconciled without accepting any suggested moves', () => {
  for (const mode of [{}, { snake: false }, { smithies: true }, { rush: true }]) {
    const state = { ...initial(), ...mode, phase: 'review', hand: [tile('garrison')], inventory: ['reroll'] }
    state.board[25] = tile('architect')
    state.board[58] = tile('access')
    assert.equal(recordExposedRun(state), null)
    const exposed = { ...state, board: place(state.board, 67, tile('path')) }
    const plan = calculatePlan(exposed)
    assert.ok(royalAtRisk(plan.board))
    assert.equal(recordPlan(exposed, plan), null)
    assert.equal(recordPlan(state, plan), null)
    const played = { ...exposed, ...recordExposedRun(exposed) }
    assert.deepEqual(played.board, exposed.board)
    assert.deepEqual(played.hand, [])
    assert.deepEqual(played.inventory, ['reroll'])
    assert.equal(played.turn, 2)
    const reloaded = restore(JSON.stringify(played))
    assert.equal(reloaded.run.step, 'update')
    assert.equal(recordExposedRun(reloaded), null)
    assert.equal(runLayout(reloaded).board[58], null)
    const retained = { ...reloaded, run: restoreRunTile(reloaded, 58) }
    assert.equal(completeRun(retained, runLayout(retained).board).board[58].id, 'access')
  }
})

test('a hand that reaches E1 rescues existing Royal Access through normal confirmation', () => {
  const state = { ...initial(), phase: 'plan', hand: [tile('path')] }
  for (let i = 67; i > 4; i -= 9) state.board[i] = tile('path')
  state.board[14] = tile('access')
  assert.ok(royalAtRisk(state.board))
  const plan = calculatePlan(state)
  assert.equal(plan.board[4].id, 'path')
  assert.equal(recordPlan(state, plan).run.step, 'atziri')
  assert.equal(recordExposedRun({ ...state, board: plan.board }), null)
})

test('a fourth alternating room needs another anchor even when the chain turns', () => {
  for (const [a, b] of [
    ['garrison', 'armoury'],
    ['armoury', 'garrison'],
    ['smithy', 'golem'],
    ['golem', 'smithy'],
  ]) {
    for (const tier of [1, 2, 3, 4]) {
      const board = start()
      board[67] = tile(a, tier)
      board[58] = tile(b)
      assert.ok(accepts(board, 49, tile(a)))
      board[49] = tile(a, 2)
      for (const i of [40, 48, 50]) assert.equal(accepts(board, i, tile(b)), false, a + ' to ' + b)
      for (const i of [75, 66, 57]) board[i] = tile('path')
      assert.ok(accepts(board, 48, tile(b)))
    }
  }
})

test('the Barracks at E3 cannot support a Depot at E2 beside an isolated vault', () => {
  const board = start()
  for (const i of [77, 79, 44, 35]) board[i] = tile('path')
  for (const i of [78, 26, 8]) board[i] = tile('legion', i === 8 ? 3 : 2)
  for (const i of [80, 34, 24, 22]) board[i] = tile('garrison', i === 80 ? 1 : i === 24 ? 3 : 2)
  for (const i of [71, 7, 23]) board[i] = tile('armoury', i === 71 ? 2 : 1)
  for (const i of [0, 11, 12, 18]) board[i] = tile('reward')
  board[62] = tile('smithy', 2)
  board[53] = tile('golem')
  board[33] = tile('commander', 3)
  board[25] = tile('commander', 2)
  board[17] = tile('spymaster', 3)
  board[2] = tile('access')
  board[29] = tile('architect')
  board[36] = tile('gems')
  board[45] = tile('tablets')
  board[63] = tile('Desert')
  const hand = ['armoury', 'garrison', 'golem', 'vault'].map((id) => tile(id))
  assert.deepEqual(options(board, reachable(board)).get(13), [22])
  assert.equal(accepts(board, 13, hand[0]), false)
  for (const mode of [{}, { rush: true }, { smithies: true }]) {
    const plan = calculatePlan({
      ...initial(),
      ...mode,
      board,
      atlasReady: true,
      hand,
      inventory: ['add:garrison'],
    })
    if (!mode.rush) assert.ok(plan.moves.length)
    assert.notEqual(plan.board[13]?.id, 'armoury')
  }
})

test('each of the eleven Paths faces its anchor, while a Generator needs the existing exit', () => {
  assert.deepEqual(
    [...paths].sort((a, b) => a - b),
    masks,
  )
  for (const [road, toward, back] of [
    [[75, 74, 65, 56, 47, 38, 29, 30, 31], northeast, southwest],
    [[77, 68, 59, 50, 41], southeast, northwest],
    [[67, 58, 49], southwest, northeast],
    [[75, 66, 57, 48, 39], northwest, southeast],
  ]) {
    const board = start()
    for (const i of road) board[i] = tile('path')
    const anchor = road.at(-1)
    for (const mask of masks) {
      board[anchor] = tile('path', 1, mask)
      const near = options(board, reachable(board)).get(40)
      assert.deepEqual(near, [anchor])
      for (const incoming of masks)
        assert.equal(eligible(board, 40, tile('path', 1, incoming), near), toward.includes(incoming))
      assert.equal(eligible(board, 40, tile('generator'), near), back.includes(mask))
    }
  }
})

test('neither strategy can connect the Architect using a backwards Path or a former room', () => {
  const board = start()
  for (const i of [75, 77, 66, 68]) board[i] = tile('vault')
  board[49] = tile('reward')
  board[40] = tile('architect')
  for (const converted of [false, true]) {
    board[67] = { ...tile('path', 1, 5), converted }
    for (const mask of masks) {
      const hand = [tile('path', 1, mask)]
      const ready = !converted && southwest.includes(mask)
      for (const plan of [solve(board, hand, []), rushPlan(board, hand, [])]) {
        assert.deepEqual(
          plan.moves.map((m) => m.i),
          ready ? [58] : [],
        )
        assert.equal(reachable(plan.board).has(40), ready)
      }
    }
  }
})

test('a spent vault preserves the route and enables a room, but a new Path needs a different anchor', () => {
  const board = start()
  board[67] = tile('reward')
  board[58] = tile('armoury')
  assert.equal(accepts(board, 66, tile('surgeon')), false)
  const closed = afterRun(board).board
  assert.equal(reachable(closed).has(58), true)
  assert.equal(accepts(closed, 66, tile('surgeon')), true)
  assert.equal(accepts(closed, 66, tile('path')), false)
  assert.equal(accepts(closed, 66, tile('generator')), false)
  const branch = place(closed, 75, tile('path'))
  assert.equal(accepts(branch, 66, tile('path', 1, 5)), true)
  assert.equal(accepts(branch, 66, tile('path', 1, 10)), false)
  assert.equal(accepts(branch, 66, tile('generator')), true)
})

test('a second Sacrificial Chamber cannot count as the last way out of a crowded temple', () => {
  const board = start()
  board[75] = tile('sacrifice')
  board[77] = tile('vault')
  board[67] = tile('corruption')
  board[66] = tile('thaumaturge')
  board[74] = tile('architect')
  board[65] = tile('gems')
  board[57] = tile('reward')
  assert.equal(accepts(board, 58, tile('sacrifice')), false)
  assert.deepEqual(growthTiles(board, reachable(board)), new Set())
  board[75] = tile('vault')
  assert.equal(accepts(board, 58, tile('sacrifice')), true)
  assert.deepEqual(growthTiles(board, reachable(board)), new Set([58, 68]))
})

test('a conversion that would strand the new barracks cannot count as room to grow', () => {
  const board = start()
  board[67] = tile('armoury')
  board[57] = tile('armoury')
  board[58] = tile('legion', 2)
  board[48] = tile('alchemy')
  board[39] = tile('thaumaturge')
  board[40] = tile('corruption')
  board[41] = tile('sacrifice')
  const lab = tile('synth')
  assert.equal(reachable(board).size, 8)
  assert.equal(reachable(place(board, 49, lab)).size, 2)
  assert.equal(accepts(board, 49, lab), false)
  assert.equal(growthTiles(board, reachable(board)).has(49), false)
  board[67] = tile('path')
  board[66] = tile('path')
  assert.ok(accepts(board, 49, lab))
  assert.ok(growthTiles(board, reachable(board)).has(49))
  assert.equal(reachable(place(board, 49, lab)).size, 10)
})

test('converting a Garrison must leave its entrance link intact in both strategies', () => {
  const board = start()
  board[58] = tile('garrison')
  board[40] = tile('architect')
  for (const anchor of ['armoury', 'path']) {
    board[67] = tile(anchor)
    const hand = [tile('synth')]
    for (const plan of [solve(board, hand, []), rushPlan(board, hand, [])]) {
      const connected = reachable(plan.board)
      assert.equal(connected.has(58), true)
      assert.equal(connected.has(40), anchor === 'path')
      assert.equal(plan.board[58].id, anchor === 'path' ? 'transcendent' : 'garrison')
    }
  }
})

function openCorner() {
  const board = start()
  for (const i of [67, 66, 65, 64, 55, 46, 37, 28, 19, 10]) board[i] = tile('path')
  for (const i of [0, 18, 36, 54, 74]) board[i] = tile('smithy', 2)
  for (const i of [9, 27, 45, 63, 73]) board[i] = tile('golem')
  board[1] = tile('armoury', 2)
  for (const i of [2, 4]) board[i] = tile('legion', 3)
  board[3] = tile('spymaster')
  board[5] = tile('armoury')
  board[6] = tile('garrison', 2)
  board[32] = tile('architect')
  return { ...initial(), phase: 'review', atlasReady: true, board }
}

test('Full Temple leaves D9 open until a later hand can turn the corner at A9', () => {
  const state = { ...openCorner(), hand: [tile('golem')] }
  assert.ok(accepts(state.board, 75, tile('golem')))
  const sealed = place(state.board, 75, tile('golem'), 4)
  assert.equal(accepts(sealed, 72, tile('smithy')), false)
  const first = calculatePlan(state)
  assert.equal(first.board[75], null)
  const run = { ...state, ...recordPlan(state, first) }
  const next = restore(JSON.stringify({ ...run, ...completeRun(run, runLayout(run).board) }))
  assert.equal(next.turn, 2)
  assert.ok(accepts(next.board, 72, tile('smithy')))
  const second = calculatePlan({ ...next, hand: [tile('golem'), tile('smithy')] })
  assert.deepEqual(
    second.moves.map((m) => [m.index, m.i]),
    [
      [1, 72],
      [0, 75],
    ],
  )
})

test('switching strategies on a saved temple changes the objective and preserves the hand', () => {
  const hand = [tile('golem'), tile('smithy'), tile('generator')]
  let state = restore(JSON.stringify({ ...openCorner(), hand, inventory: ['upgrade'] }))
  const original = JSON.stringify(state)
  const switchTo = (mode) => {
    state = restore(JSON.stringify({ ...state, rush: mode === 'rush', smithies: mode === 'smithies' }))
    return calculatePlan(state)
  }
  const full = switchTo('farm')
  assert.equal(full.board[72]?.id, 'smithy')
  assert.equal(full.board[75]?.id, 'golem')
  const forges = switchTo('smithies')
  const workingForges = (plan) => plan.board.filter((c) => c?.id === 'smithy' && c.t >= 3).length
  assert.ok(workingForges(forges) > workingForges(full))
  assert.ok(forges.board.some((c) => c?.id === 'smithy' && c.t === 4))
  assert.deepEqual(
    forges.spend.map(({ n }) => n),
    [0],
  )
  const rush = switchTo('rush')
  assert.equal(rush.route.ready, true)
  assert.equal(rush.route.stage, 'architect')
  assert.deepEqual(rush.spend, [])
  assert.deepEqual(switchTo('farm').moves, full.moves)
  assert.equal(JSON.stringify(state), original)
})

test('the outer rooms and the Sacrificial Chamber bridge can form one chain from E9 to F4', () => {
  let board = start()
  board[32] = tile('architect')
  function extend(positions, ...cards) {
    for (const [n, i] of positions.entries()) {
      const card = tile(cards[n % cards.length])
      assert.ok(accepts(board, i, card), card.id + ' at ' + i)
      board = place(board, i, card, 4)
      assert.ok(reachable(board).has(i))
    }
  }
  const road = [67, 66, 65, 64, 55, 46, 37, 28, 19, 10]
  extend(road, 'path')
  extend([1, 2, 3, 4, 5, 6], 'armoury', 'garrison', 'spymaster', 'garrison', 'armoury', 'garrison')
  assert.deepEqual([board[2].id, board[4].id], ['legion', 'legion'])
  extend([7, 8, 17, 26, 35, 44, 53, 62, 71, 80, 79, 78], 'commander', 'garrison')
  extend([69], 'armoury')
  extend([0, 9, 18, 27, 36, 45, 54, 63], 'smithy', 'golem')
  assert.equal(accepts(board, 72, tile('smithy')), false)
  extend([73, 74], 'golem', 'smithy')
  extend([72, 75], 'smithy', 'golem')
  for (const i of road.reverse()) {
    board = afterRun(board, { edits: { [i]: null }, cap: 4 }).board
    assert.ok(reachable(board).has(69))
  }
  extend([70, 61, 52, 43], 'alchemy', 'thaumaturge', 'corruption', 'sacrifice')
  extend([34, 25, 16], 'thaumaturge', 'alchemy', 'armoury')
  extend([15, 14], 'smithy', 'armoury')
  extend([13, 12, 11, 10, 19, 28, 29, 30, 31], 'alchemy', 'thaumaturge')
  assert.equal(board[52].t, 3)
  assert.deepEqual(
    [70, 25].map((i) => board[i].t),
    [2, 2],
  )
  const active = reachable(board)
  assert.equal(active.size, 51)
  for (const i of active) assert.equal(linked(board, i).length, i === 76 || i === 32 ? 1 : 2)
})
