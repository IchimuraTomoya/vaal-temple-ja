import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, start, tile, royalAtRisk } from './engine.mjs'
import { encounterPlan, newEncounter } from './encounters.mjs'
import { bossRoute, calculatePlan } from './rush.mjs'
import {
  initial,
  editTile,
  applyEncounter,
  endsTurnAtConsole,
  restore,
  amendRun,
  restoreRunTile,
  runLayout,
  roomMedallions,
  recordRoomMedallion,
  recordPlan,
  completeRun,
  beginRun,
} from './state.mjs'

function temple(paths = []) {
  const board = start()
  board[75] = tile('architect')
  for (const i of paths) board[i] = tile('path')
  return board
}

function offer(ids, tiles) {
  return { ...newEncounter('console', true), cards: ids.map((id) => ({ id })), tiles, review: true }
}

function projected(board, plan) {
  const next = afterRun(board, { architectDefeated: true }).board
  for (const m of plan.moves) next[m.i] = m.card
  return next
}

test('finishing at the console clears a hand even when the player skips every reward', () => {
  const state = { ...initial(), board: temple(), phase: 'plan', hand: [tile('path')], redraw: 2 }
  for (const area of ['Present', 'Below 75', '75+']) {
    const open = { ...state, encounter: { ...offer(['uniques'], [0]), area } }
    assert.equal(endsTurnAtConsole(open), true)
    const next = applyEncounter(open, open.board)
    assert.equal(next.turn, 2)
    assert.deepEqual(next.hand, [])
    assert.equal(next.redraw, 0)
    assert.equal(next.run.step, 'update')
  }
})

test('a sacrifice or an Architect reward during a run does not end another turn', () => {
  const state = { ...initial(), board: temple(), phase: 'plan', hand: [tile('garrison')] }
  const encounter = offer(['reward'], [0])
  for (const step of [
    { encounter: newEncounter('altar') },
    { encounter, run: beginRun(state.board) },
    { encounter, pending: { before: 1, sent: 1 } },
  ]) {
    const current = { ...state, ...step }
    assert.equal(endsTurnAtConsole(current), false)
    const next = { ...current, ...applyEncounter(current, state.board) }
    assert.equal(next.turn, 1)
    assert.deepEqual(next.hand, state.hand)
  }
})

function architectRun(defeated) {
  const state = { ...initial(), phase: 'plan', consoleUsed: defeated }
  state.board[67] = tile('path')
  state.board[58] = tile('architect')
  state.run = { ...beginRun(state.board), step: 'update', architectDefeated: defeated }
  return state
}

function architectTiles(board) {
  return board.flatMap((c, i) => (c?.id === 'architect' ? [i] : []))
}

test('restoring the original Architect undoes every move whether the fight was skipped or won', () => {
  for (const defeated of [false, true]) {
    let state = architectRun(defeated)
    for (const i of [49, 59, 40]) {
      state.run = amendRun(state.run, runLayout(state).board, i, tile('architect'))
      state = restore(JSON.stringify(state))
      assert.deepEqual(architectTiles(runLayout(state).board), [i])
    }
    state.run = restoreRunTile(state, 58)
    assert.deepEqual(architectTiles(runLayout(state).board), [58])
    const resumed = restore(JSON.stringify(state))
    const layout = runLayout(resumed)
    assert.equal(layout.needsArchitect, false)
    assert.deepEqual(layout.changes, [])
    assert.deepEqual(architectTiles(completeRun(resumed, layout.board).board), [58])
  }
})

test('reloading an undone Architect move keeps the restored chamber and unrelated edits', () => {
  const state = architectRun(false)
  state.run.edits = { 49: tile('architect'), 66: tile('smithy') }
  const resumed = restore(JSON.stringify(state))
  const layout = runLayout(resumed)
  assert.deepEqual(architectTiles(layout.board), [58])
  assert.equal(layout.board[66].id, 'smithy')
  assert.deepEqual(layout.changes, [66])
})

test('a saved temple with two Architects can keep either chamber without losing the hand', () => {
  const state = { ...initial(), phase: 'plan', hand: [tile('armoury')] }
  state.board[58] = tile('architect')
  state.board[49] = { ...tile('architect'), extra: true }
  state.board[67] = tile('path')
  for (const i of [49, 58]) {
    const saved = restore(JSON.stringify(state))
    const board = editTile(saved.board, i, saved.board[i])
    const corrected = restore(JSON.stringify({ ...saved, board }))
    assert.deepEqual(architectTiles(corrected.board), [i])
    assert.equal(corrected.board[i].extra, state.board[i].extra)
    assert.equal(corrected.board[67].id, 'path')
    assert.equal(corrected.hand[0].id, 'armoury')
  }
})

test('the Architect spends Estazunti on defeat even if his chamber stays on the same tile', () => {
  const state = { ...initial(), board: temple(), phase: 'review', rush: true, inventory: ['extra'] }
  const { patch, plan } = recordRoomMedallion(state, calculatePlan(state), 'extra', 75)
  const marked = { ...state, ...patch }
  const playing = { ...marked, ...recordPlan(marked, plan), encounter: newEncounter('console') }
  assert.equal(runLayout(playing).original[75].extra, true)
  const defeated = { ...playing, ...applyEncounter(playing, playing.board) }
  const layout = runLayout(defeated)
  for (const run of [
    amendRun(defeated.run, layout.board, 75, tile('architect')),
    restoreRunTile(defeated, 75),
    amendRun(defeated.run, layout.board, 75, playing.board[75]),
  ]) {
    const saved = restore(JSON.stringify({ ...defeated, run }))
    const adjusted = runLayout(saved)
    assert.equal(adjusted.needsArchitect, false)
    assert.deepEqual(adjusted.changes, [])
    assert.ok(!adjusted.board[75].extra)
    const next = { ...saved, ...completeRun(saved, adjusted.original), inventory: ['extra'] }
    assert.deepEqual(roomMedallions(next, calculatePlan(next)), [{ item: 'extra', i: 75 }])
  }
  assert.equal(playing.board[75].extra, true)
})

test('correcting a converted Path and its exits survives a reload before the next turn', () => {
  const board = start()
  board[67] = { ...tile('path', 1, 5), converted: true }
  const state = { ...initial(), board, phase: 'plan', run: beginRun(board) }
  const run = amendRun(state.run, board, 67, { ...board[67], converted: false, mask: 15 })
  const saved = restore(JSON.stringify({ ...state, run }))
  const adjusted = runLayout(saved)
  assert.deepEqual(adjusted.changes, [67])
  const next = completeRun(saved, adjusted.board)
  assert.equal(next.board[67].converted, false)
  assert.equal(next.board[67].mask, 15)
  assert.equal(board[67].converted, true)
})

test('a late sacrifice preserves recorded losses on rooms that gained tiers', () => {
  const board = start()
  board[67] = tile('sacrifice')
  board[58] = tile('thaumaturge')
  board[75] = tile('path')
  const encounter = { ...newEncounter('altar'), tiles: [75], review: true }
  const run = { ...beginRun(board), edits: { 67: null, 58: null } }
  const state = { ...initial(), phase: 'plan', board, run, encounter }
  const plan = encounterPlan(board, encounter, false)
  assert.equal(plan.board[75], null)
  assert.equal(plan.board[67].t, 2)
  assert.equal(plan.board[58].t, 2)
  const saved = restore(JSON.stringify({ ...state, ...applyEncounter(state, plan.board) }))
  const result = runLayout(saved).board
  assert.equal(result[67], null)
  assert.equal(result[58], null)
  assert.equal(result[75], null)
})

test('reselecting the current tier does not undo a later sacrifice upgrade', () => {
  const board = start()
  board[67] = tile('sacrifice')
  board[75] = tile('path')
  const encounter = { ...newEncounter('altar'), tiles: [75], review: true }
  const plan = encounterPlan(board, encounter, false)
  assert.equal(plan.board[67].t, 2)
  for (const [edit, expected] of [
    [{ ...board[67] }, 2],
    [tile('sacrifice', 3), 3],
    [tile('path', 1, 5), 1],
  ]) {
    const run = amendRun(beginRun(board), board, 67, edit)
    const state = { ...initial(), phase: 'plan', board, run, encounter }
    const saved = restore(JSON.stringify({ ...state, ...applyEncounter(state, plan.board) }))
    const result = runLayout(saved).board[67]
    assert.equal(result.t, expected)
    assert.equal(result.id, edit.id)
  }
})

test('a new console reward replaces an earlier edit on that tile', () => {
  const board = temple()
  const run = { ...beginRun(board), edits: { 0: null, 75: tile('architect') } }
  const state = { ...initial(), phase: 'plan', board, run, encounter: offer(['reward'], [0]) }
  const next = board.slice()
  next[0] = tile('reward')
  const result = runLayout({ ...state, ...applyEncounter(state, next) })
  assert.equal(result.board[0].id, 'reward')
  assert.equal(result.board[75].id, 'architect')
})

function finishRecovery(board, smithies, target = 50) {
  const state = {
    ...initial(),
    board,
    run: beginRun(board),
    smithies,
    rush: true,
    recovering: true,
    atlasReady: true,
  }
  state.farm = { ...state.farm, target }
  return { ...state, ...completeRun(state, board) }
}

test('recovery returns to Smithies when a tier III forge is worth keeping', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 22, 66, 65, 64, 55, 46, 37, 28, 19, 10, 68]) board[i] = tile('path')
  board[75] = tile('smithy', 3)
  const done = finishRecovery(board, true)
  assert.equal(done.smithies, true)
  assert.equal(done.rush, false)
  assert.equal(done.recovering, false)
  assert.equal(finishRecovery(board, false).recovering, true)
})

test('temporary Paths for Full Temple do not end Smithies recovery', () => {
  const board = start()
  for (const i of [67, 66, 65, 64, 55, 46, 37, 28, 19, 10]) board[i] = tile('path')
  const done = finishRecovery(board, true, 60)
  assert.equal(done.smithies, true)
  assert.equal(done.rush, true)
  assert.equal(done.recovering, true)
  assert.equal(finishRecovery(board, false, 60).recovering, false)
})

test('a unique is opt-in even when it could complete a Rush', () => {
  const board = temple([67, 58, 49, 40, 31, 22])
  const event = offer(['uniques', 'access'], [23, 4, 13])
  for (const rush of [true, false]) {
    const plan = encounterPlan(board, event, false, rush)
    assert.deepEqual(
      plan.moves.map((m) => m.card.id),
      ['access'],
    )
    assert.equal(plan.board[4].id, 'access')
    assert.equal(plan.board[13], null)
    assert.deepEqual(
      plan.optional.map((m) => [m.index, m.i]),
      [[0, 13]],
    )
    const withVault = encounterPlan(board, { ...event, picks: [0] }, false, rush)
    assert.equal(withVault.board[13].id, 'uniques')
    assert.ok(bossRoute(projected(board, withVault)).ready)
  }
})

test('Rush uses a nonunique bridge and leaves unnecessary slots empty', () => {
  const board = temple([67, 58, 49, 40, 31, 22])
  const event = offer(['access', 'uniques', 'augments', 'extraction'], [4, 13, 23])
  const result = encounterPlan(board, event, true, true)
  assert.deepEqual(
    result.moves.map((m) => m.card.id),
    ['access', 'augments'],
  )
  assert.ok(bossRoute(projected(board, result)).ready)
  assert.equal(result.board[23], null)
  const early = encounterPlan(board, { ...event, area: 'Below 75' }, true, true)
  assert.deepEqual(early.moves, [])
  assert.deepEqual(
    early.optional.map((m) => m.index),
    [1, 2, 3],
  )
})

test('farm takes nearby loot and leaves distant and situational rewards to the player', () => {
  const board = temple()
  const event = offer(
    ['uniques', 'augments', 'reward', 'gems', 'Forest', 'extraction', 'tablets'],
    [67, 1, 2, 3],
  )
  const result = encounterPlan(board, event, true)
  assert.deepEqual(
    result.moves.map((m) => [m.i, m.card.id]),
    [[67, 'reward']],
  )
  assert.deepEqual(result.optional.map((m) => m.index).sort(), [0, 1, 3, 4, 5, 6])
  assert.equal(result.board[1], null)
  assert.equal(result.board[2], null)
  assert.equal(result.board[3], null)
})

test('an unchecked Royal Access offer leaves the connected slot for Kishara', () => {
  const board = temple([67, 58, 49, 40, 31, 22, 13])
  const event = offer(['reward', 'access'], [4, 20])
  const control = encounterPlan(board, offer(['reward'], event.tiles), true)
  assert.equal(control.board[4].id, 'reward')
  for (const smithies of [false, true]) {
    const plan = (picks) => encounterPlan(board, { ...event, picks }, true, false, { smithies, cap: 4 })
    const initial = plan()
    assert.deepEqual(initial.moves, control.moves)
    assert.equal(initial.board[20], null)
    assert.equal(initial.optional[0].i, 4)
    assert.equal(initial.optional[0].replaces, undefined)
    const selected = plan([1])
    assert.equal(selected.board[4].id, 'access')
    assert.equal(selected.board[4].wanted, true)
    assert.equal(selected.board[20].id, 'reward')
    assert.equal(bossRoute(projected(board, selected)).ready, true)
    assert.deepEqual(plan([]), initial)
  }
  for (const [atlas, rush] of [
    [true, true],
    [false, false],
  ]) {
    const result = encounterPlan(board, event, atlas, rush)
    assert.equal(result.board[4].id, 'access')
    assert.equal(result.moves.find((m) => m.i === 4).optional, undefined)
  }
})

test('choosing Royal Access protects other picks and warns before displacing a vault', () => {
  const board = temple([67, 58, 49, 40, 31, 22, 13])
  const event = offer(['reward', 'access', 'uniques'], [4, 20])
  const vault = encounterPlan(board, { ...event, picks: [2] }, true)
  assert.equal(vault.board[20].id, 'uniques')
  assert.equal(vault.optional.find((m) => m.index === 1).replaces, 'reward')
  const both = encounterPlan(board, { ...event, picks: [2, 1] }, true)
  assert.equal(both.board[20].id, 'uniques')
  assert.equal(both.board[4].id, 'access')
  assert.deepEqual(
    both.moves.filter((m) => m.optional).map((m) => m.index),
    [2, 1],
  )
  const blocked = encounterPlan(board, { ...event, tiles: [77], picks: [1] }, true)
  assert.equal(blocked.board[77].id, 'reward')
  assert.equal(
    blocked.optional.some((m) => m.index === 1),
    false,
  )
})

test('a high-value unique can replace a reward but never Royal Access', () => {
  const board = temple()
  const e = offer(['uniques', 'reward'], [67])
  const base = encounterPlan(board, e, true)
  assert.equal(base.board[67].id, 'reward')
  assert.equal(base.optional[0].replaces, 'reward')
  const selected = encounterPlan(board, { ...e, picks: [0] }, true)
  assert.deepEqual(
    selected.moves.map((m) => [m.index, m.i]),
    [[0, 67]],
  )
  assert.equal(selected.board[67].id, 'uniques')
  assert.equal(board[67], null)
  const key = offer(['uniques', 'access'], [4])
  for (const rush of [true, false]) {
    const plan = encounterPlan(board, { ...key, picks: [0] }, false, rush)
    assert.deepEqual(plan.optional, [])
    assert.equal(plan.board[4].id, 'access')
  }
})

test('opt-in choices survive reload, use distinct slots and protect the selected items from Hayoxi', () => {
  const state = { ...initial(), board: temple(), inventory: ['reward'], phase: 'plan' }
  state.encounter = {
    ...offer(['uniques', 'uniques', 'augments'], [67, 77]),
    picks: [1, 1, -1, 12, null, '0', 2],
  }
  const loaded = restore(JSON.stringify(state))
  assert.deepEqual(loaded.encounter.picks, [1, 2])
  const plan = encounterPlan(loaded.board, loaded.encounter, false)
  assert.deepEqual(
    plan.moves.map((m) => [m.index, m.i]),
    [
      [1, 67],
      [2, 77],
    ],
  )
  assert.equal(plan.optional.length, 0)
  const applied = restore(JSON.stringify({ ...loaded, ...applyEncounter(loaded, plan.board) }))
  assert.deepEqual(applied.run.rewards, [67, 77])
  const next = runLayout(applied).board
  assert.equal(next[67].id, 'uniques')
  assert.equal(next[77].id, 'augments')
  const done = { ...applied, ...completeRun(applied, next) }
  assert.deepEqual(roomMedallions(done, { board: next }), [])
  next[67] = tile('uniques')
  assert.deepEqual(roomMedallions(done, { board: next }), [{ item: 'reward', i: 67 }])
})

test('an optional reward cannot close the only remaining place to grow', () => {
  const board = temple()
  board[75] = board[77] = tile('vault')
  board[66] = tile('architect')
  const event = offer(['uniques', 'reward'], [67, 0])
  const plan = encounterPlan(board, event, false)
  assert.deepEqual(plan.moves, [])
  assert.deepEqual(
    plan.optional.map((m) => m.i),
    [0, 0],
  )
  const blocked = encounterPlan(board, { ...event, tiles: [67], picks: [0] }, false)
  assert.deepEqual(blocked.optional, [])
  assert.equal(blocked.board[67], null)
})

test('a skipped unique cannot strand Royal Access on either side of the Architect fight', () => {
  const board = temple([67, 58, 49, 40, 31, 4])
  const event = offer(['access', 'uniques', 'augments'], [13, 22, 21])
  for (const rush of [false, true]) {
    for (const picks of [[], [1], [2], [1, 2], [2, 1]]) {
      const result = encounterPlan(board, { ...event, picks }, false, rush)
      assert.ok(result.moves.some((m) => m.card.id === 'access'))
      assert.equal(
        result.moves.some((m) => m.card.id === 'uniques'),
        picks.includes(1),
      )
      assert.equal(royalAtRisk(result.board), false)
      assert.equal(royalAtRisk(projected(board, result)), false)
      assert.equal(new Set(result.moves.map((m) => m.i)).size, result.moves.length)
    }
  }
})
