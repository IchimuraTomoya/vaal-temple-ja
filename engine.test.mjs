import { rushPlan, calculatePlan, bossRoute } from './rush.mjs'
import { newEncounter, pool, encounterPlan, canMark } from './encounters.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glyph, medal } from './icons.mjs'
import { rooms, offered, restricted, biomes } from './rooms.mjs'
import {
  afterRun,
  atlasRules,
  device,
  defaultFarm,
  forecast,
  recoveryPlan,
  direction,
  pathName,
  tile,
  start,
  coord,
  adj,
  linked,
  totals,
  displayedTotals,
  reachable,
  disconnected,
  exposedRewards,
  royalAtRisk,
  eligible,
  options,
  place,
  solve,
  future,
} from './engine.mjs'
import {
  demo,
  initial,
  beginRun,
  submitHand,
  medallionUse,
  roomMedallions,
  recordPlan,
  runLayout,
  amendRun,
  restoreRunTile,
  completeRun,
  finishRun,
  applyEncounter,
  trackTurn,
  restore,
  medallions,
  editTile,
} from './state.mjs'

test('the board never wraps across a row boundary', () => {
  assert.equal(coord(76), 'E9')
  assert.deepEqual(adj[8], [17, 7])
  assert.deepEqual(adj[9], [0, 10, 18])
})
test('a fixed exit must point at a Path to be placed', () => {
  const b = start()
  const { moves } = solve(b, [tile('path', 1, 5)], [])
  assert.equal(moves.length, 1)
  assert.equal(moves[0].i, 67)
  const sideways = solve(b, [tile('path', 1, 10)], [])
  assert.ok([75, 77].includes(sideways.moves[0].i))
})
test('the solver can skip all cards without using a medallion', () => {
  const b = start()
  b[76].mask = 5
  b[67] = tile('architect')
  const p = solve(b, [tile('generator')], ['upgrade', 'lock'])
  assert.deepEqual(p.skipped, [0])
  assert.deepEqual(p.spend, [])
  assert.deepEqual(p.board, b)
})
test('a path can unlock the only legal Generator spot in the same turn', () => {
  const b = start()
  b[76].mask = 6
  b[77] = tile('path', 1, 12)
  const p = solve(b, [tile('generator'), tile('path', 1, 10)], [])
  assert.deepEqual(
    p.moves.map((m) => m.index),
    [1, 0],
  )
  assert.equal(Math.abs(p.moves[0].i - p.moves[1].i), 1)
})
test('Spymaster and Armoury convert a Garrison to Legion III', () => {
  const b = start()
  b[67] = tile('garrison')
  b[66] = tile('armoury')
  const next = place(b, 68, tile('spymaster'))
  assert.equal(next[67].id, 'legion')
  assert.equal(next[67].t, 3)
  assert.equal(b[67].id, 'garrison')
  assert.equal(totals(next).rare, 35)
  next[75] = tile('golem')
  assert.ok(Math.abs(totals(next).rare - 37.8) < 1e-8)
})
test('a fourth equal bonus contributes 90 percent and isolated rooms do not contribute', () => {
  const b = start()
  for (const i of [67, 58, 49, 40]) {
    b[i] = tile('path')
    b[i - 1] = tile('garrison')
  }
  b[0] = tile('garrison', 4)
  assert.equal(totals(b).packs, 31.2)
  assert.equal(reachable(b).size, 9)
})
test('medallions respect the tier cap and protect individual rooms', () => {
  const b = start()
  b[67] = tile('legion', 3)
  b[75] = tile('commander', 2)
  const p = solve(b, [], ['upgrade', 'lock', 'lock', 'lock'])
  assert.equal(p.board[75].t, 3)
  assert.equal(p.board[67].t, 3)
  assert.deepEqual(p.spend, [
    { n: 0, i: 75 },
    { n: 1, i: 67 },
  ])
  assert.equal(p.board[75].upgraded, true)
  assert.equal(p.board[67].locked, true)
  assert.equal(b[75].t, 2)
})
test('Uromoti adds only its named card', () => {
  const p = solve(start(), [], ['add:vault'])
  assert.equal(p.moves.length, 1)
  assert.equal(p.board[p.moves[0].i].id, 'vault')
  assert.equal(p.spend[0].n, 0)
})
test('a turn spends every card at most once and never overwrites a tile', () => {
  const { board, hand, inventory } = demo()
  const { moves, skipped, board: result } = solve(board, hand, inventory)
  assert.deepEqual([...moves.map((m) => m.index), ...skipped].sort(), [0, 1, 2, 3, 4, 5])
  assert.equal(new Set(moves.map((m) => m.i)).size, moves.length)
  assert.ok(moves.length && skipped.length)
  for (const { i } of moves) {
    assert.equal(board[i], null)
    assert.ok(reachable(result).has(i))
  }
})
test('future route is connected and does not change the committed board', () => {
  const b = start()
  const f = future(b)
  assert.ok(f.steps.length >= 40)
  assert.equal(reachable(f.board).size, f.steps.length + 1)
  assert.deepEqual(b, start())
})
test('local save rejects invalid room IDs, tiers and inventory', () => {
  const s = initial()
  const load = () => restore(JSON.stringify(s))
  assert.equal(load().board[76].id, 'path')
  s.board[0] = tile('__proto__')
  assert.throws(load)
  s.board[0] = tile('armoury', 9)
  assert.throws(load)
  s.board[0] = null
  s.inventory = ['add:<script>']
  assert.throws(load)
})
test('reopening a turn keeps Path exits, room tiers and unspent medallions', () => {
  const board = Array(81).fill(null)
  board[76] = { id: 'path', mask: 5, t: 1 }
  board[67] = { id: 'legion', mask: 15, t: 3, locked: true }
  const hand = [{ id: 'path', mask: 12, t: 1 }]
  const inventory = ['upgrade', 'add:armoury']
  const turn = restore(JSON.stringify({ board, hand, inventory, turn: 4, phase: 'plan' }))
  assert.equal(turn.turn, 4)
  assert.equal(turn.phase, 'plan')
  assert.equal(turn.board[76].mask, 5)
  assert.deepEqual(turn.board[67], board[67])
  assert.equal(turn.hand[0].mask, 12)
  assert.deepEqual(turn.inventory, inventory)
})

test('a chain can pass through an Architect or Royal Access Chamber', () => {
  for (const id of ['architect', 'access']) {
    const b = start()
    b[67] = tile(id)
    b[58] = tile('garrison')
    assert.equal(totals(b).packs, 8)
    b[67] = tile('vault')
    assert.equal(reachable(b).has(58), false)
  }
})

function surgeonTurn() {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 22, 13]) board[i] = tile('path')
  for (const i of [39, 41, 32]) board[i] = tile('golem', 2)
  board[68] = tile('commander')
  board[69] = tile('garrison', 2)
  board[21] = tile('generator', 2)
  board[14] = tile('armoury', 2)
  board[15] = tile('smithy')
  board[11] = tile('alchemy', 3)
  board[12] = board[2] = tile('thaumaturge')
  board[1] = board[19] = tile('reward')
  board[28] = tile('architect')
  board[35] = tile('gems')
  return board
}

test('the eight visible bonuses match the full Atlas console with three Workshops', () => {
  const board = surgeonTurn()
  const result = displayedTotals(board, reachable(board), atlasRules({ atlasReady: true }))
  assert.deepEqual(result, {
    packs: 19,
    gold: 59,
    rareEffect: 16,
    humanoidEffect: 41,
    rarity: 41,
    constructEffect: 29,
    chestRarity: 24,
    normalEffect: 16,
    golemEffect: 45,
    thaumEffect: 16,
  })
})

test('Flesh Surgeon matches the ten lit console tiles with a Currency Vault at B1', () => {
  const board = surgeonTurn()
  const active = reachable(board)
  assert.ok(active.has(1))
  const lit = [...options(board, active)]
    .filter(([i, near]) => eligible(board, i, tile('surgeon'), near))
    .map(([i]) => coord(i))
    .sort()
  assert.deepEqual(lit, ['D4', 'D6', 'D7', 'D8', 'D9', 'E1', 'F3', 'F6', 'F7', 'F9'])
  board[10] = tile('path')
  board[9] = tile('synth')
  assert.equal(eligible(board, 0, tile('surgeon'), options(board, reachable(board)).get(0)), true)
})

test('the full hand cannot extend C1 through B1 to A1', () => {
  const board = surgeonTurn()
  for (const i of [11, 2, 15]) board[i] = null
  board[13] = tile('alchemy', 2)
  const hand = ['alchemy', 'thaumaturge', 'smithy', 'surgeon', 'synth'].map((id) => tile(id))
  const plan = solve(board, hand, ['upgrade', 'upgrade'])
  assert.ok(plan.moves.length)
  assert.equal(plan.board[0], null)
  assert.equal(plan.board[9], null)
  let current = afterRun(board).board
  for (const { i, card } of future(board).steps) {
    const near = options(current, reachable(current)).get(i)
    assert.ok(near.some((j) => current[j].id !== 'architect' && !restricted.includes(current[j].id)))
    current = place(current, i, card)
  }
})

test('each special tile needs a separate Path or matching neighbor to place a normal card', () => {
  for (const id of ['architect', 'vault', ...restricted]) {
    const b = start()
    b[67] = tile(id)
    const near = options(b, reachable(b)).get(58)
    for (const room of offered) assert.equal(eligible(b, 58, tile(room), near), false, id + ' / ' + room)
    b[66] = tile('path')
    b[75] = tile('path')
    b[57] = tile('path')
    const withPath = options(b, reachable(b)).get(58)
    for (const room of offered) assert.equal(eligible(b, 58, tile(room), withPath), true, id + ' / ' + room)
    b[57] = tile('synth')
    assert.equal(eligible(b, 58, tile('surgeon'), options(b, reachable(b)).get(58)), true)
    assert.equal(eligible(b, 58, tile('smithy'), options(b, reachable(b)).get(58)), false)
  }
})

test('every console reward stays on a marked tile in both modes', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 22, 13, 4]) board[i] = tile('path')
  board[75] = tile('architect')
  board[5] = tile('smithy')
  board[6] = tile('golem')
  const event = newEncounter('console', true)
  for (const id of restricted) {
    for (const rush of [true, false]) {
      board[16] = id === 'access' ? null : tile('access')
      event.cards = [{ id }]
      event.tiles = [75, 76, -1, 81]
      assert.deepEqual(encounterPlan(board, event, true, rush).moves, [], id)
      event.tiles.push(7)
      const suggested = encounterPlan(board, event, true, rush)
      const plan = suggested.moves.length
        ? suggested
        : encounterPlan(board, { ...event, picks: [0] }, true, rush)
      assert.equal(plan.board[7]?.id, id)
      assert.equal(plan.board[75].id, 'architect')
      assert.ok(bossRoute(plan.board).ready)
    }
  }
})

test('stored cards and Rush cannot start a new branch from a connected vault', () => {
  const board = start()
  board[67] = tile('reward')
  board[49] = tile('architect')
  assert.ok(bossRoute(board).gaps.length > 1)
  for (const rush of [true, false]) {
    const plan = calculatePlan({ board, hand: [], inventory: ['add:surgeon'], rush })
    assert.equal(plan.board[58], null)
    assert.equal(reachable(plan.board).has(49), false)
  }
})

test('a Legion Barracks can link a Spymaster but does not enable another one', () => {
  const b = start()
  b[67] = tile('legion', 2)
  assert.equal(eligible(b, 58, tile('spymaster'), [67]), false)
  b[67] = tile('garrison')
  assert.equal(eligible(b, 58, tile('spymaster'), [67]), true)
  const next = place(b, 58, tile('spymaster'))
  assert.equal(next[67].id, 'legion')
  assert.ok(reachable(next).has(58))
})

test('Path masks line up with the four diagonal neighbors of E8', () => {
  assert.equal(direction(67, 58), 1)
  assert.equal(direction(67, 68), 2)
  assert.equal(direction(67, 76), 4)
  assert.equal(direction(67, 66), 8)
  assert.equal(pathName(5), '北東、南西')
  assert.equal(pathName(10), '南東、北西')
  assert.equal(pathName(12), '南西、北西')
})

test('every room, boss and medallion image resolves to a distinct local WebP', () => {
  const roomIcons = [...Object.keys(rooms), 'atziri'].filter((k) => k !== 'path').map((k) => glyph(k))
  const icons = [...roomIcons, ...Object.keys(medallions).map(medal)]
  assert.equal(new Set(icons).size, icons.length)
  for (const icon of icons) {
    const src = icon.match(/src="(\.\/assets\/\w+\.webp)"/)[1]
    const file = readFileSync(new URL(src, import.meta.url))
    assert.equal(file.toString('ascii', 0, 4), 'RIFF')
    assert.equal(file.toString('ascii', 8, 12), 'WEBP')
    assert.equal(file.readUInt32LE(4) + 8, file.length)
  }
  assert.match(glyph('garrison'), /IconGarrison\.webp/)
  assert.match(glyph('spymaster'), /IconViperSpymaster\.webp/)
  assert.match(medal('add:armoury'), /MedallionBonusRoom\.webp/)
})

test('an all-Path hand opens space with a single card on a new board', () => {
  const board = start()
  const hand = [5, 10, 3, 6, 12, 9].map((mask) => tile('path', 1, mask))
  const result = solve(board, hand, [])
  assert.equal(result.extension, 'space')
  assert.equal(result.moves.length, 1)
  const { i, index } = result.moves[0]
  assert.ok([67, 75, 77].includes(i))
  assert.ok(hand[index].mask & direction(i, 76))
  assert.equal(result.skipped.length, 5)
  assert.deepEqual(board, start())
})

test('a small bonus can break a sequence of skipped hands without spending a stored room', () => {
  const board = start()
  board[67] = tile('vault')
  for (const id of ['smithy', 'surgeon']) {
    const hand = [tile(id)]
    const result = solve(board, hand, [])
    if (id === 'surgeon') assert.equal(result.extension, 'bonus')
    assert.deepEqual(
      result.moves.map((m) => m.index),
      [0],
    )
    assert.ok([75, 77].includes(result.moves[0].i))
  }
  assert.deepEqual(solve(board, [tile('golem')], []).moves, [])
  const saved = solve(board, [tile('reward')], ['add:smithy'])
  assert.deepEqual(saved.moves, [])
  assert.deepEqual(saved.spend, [])
})

test('the solver will not close a loop to fill the last gap or overwrite a full grid', () => {
  const board = Array.from({ length: 81 }, () => tile('path'))
  for (const gap of [67, null]) {
    const b = board.slice()
    if (gap !== null) b[gap] = null
    const result = solve(b, [tile('path'), tile('smithy')], [])
    assert.deepEqual(result.moves, [])
    assert.deepEqual(result.board, b)
  }
})

test('the solver respects blocked exits and uses a valuable card', () => {
  const b = start()
  b[76].mask = 5
  b[67] = tile('architect')

  assert.deepEqual(solve(b, [tile('generator')], []).moves, [])
  const result = solve(b, [tile('garrison')], [])
  assert.equal(result.moves.length, 1)
  assert.equal(result.extension, undefined)
  assert.equal(totals(result.board).packs, 8)
})

test('after a run the Architect can move, rooms can disappear and new Paths can reconnect the chain', () => {
  const board = start()
  board[67] = tile('architect')
  board[58] = tile('garrison', 3)
  const moved = editTile(board, 8, tile('architect'))
  assert.equal(moved[67], null)
  assert.equal(moved[8].id, 'architect')
  assert.equal(board[67].id, 'architect')
  assert.equal(reachable(moved).has(58), false)
  const connected = editTile(moved, 67, tile('path', 1, 5))
  assert.equal(totals(connected).packs, 16)
  const changed = editTile(connected, 58, tile('path', 1, 12))
  assert.equal(totals(changed).packs, undefined)
  const lost = editTile(changed, 58, null)
  assert.equal(lost.length, 81)
  assert.deepEqual([...reachable(lost)], [76, 67])
  assert.equal(lost[8].id, 'architect')
})

test('legacy saves keep their board and target without the old switch or pace', () => {
  const old = { ...demo(), strategy: 'optimal', farm: { target: 40, crystals: 5, pace: 1 }, phase: 'review' }
  const loaded = restore(JSON.stringify(old))
  assert.equal(loaded.phase, 'review')
  assert.equal(loaded.board[67].id, 'path')
  assert.equal(loaded.hand.length, 6)
  assert.equal('strategy' in loaded, false)
  assert.deepEqual(loaded.farm, { ...defaultFarm, target: 40, crystals: 5 })
})

test('a hand can bridge a missing Path after a run', () => {
  const board = start()
  board[67] = tile('vault')
  board[74] = tile('smithy')
  const result = solve(board, [tile('path', 1, 10)], [])
  assert.equal(result.extension, 'reconnect')
  assert.deepEqual(result.moves, [{ index: 0, i: 75 }])
  assert.equal(reachable(result.board).has(74), true)
})

test('a blocked hand is different from a deliberate skip', () => {
  const board = start()
  board[67] = tile('vault')
  board[76].mask = 5
  assert.equal(solve(board, [tile('generator')], []).noPlacement, true)
  assert.equal(solve(board, [tile('smithy')], []).noPlacement, false)
})

test('a bridge may connect separate groups but cannot loop through an isolated group', () => {
  const b = start()
  for (const i of [66, 57, 58]) b[i] = tile('path')
  b[77] = tile('architect')
  const hand = [tile('path', 1, 5)]
  assert.deepEqual(solve(b, hand, []).moves, [])
  b[57] = null
  const result = solve(b, hand, [])
  assert.deepEqual(result.moves, [{ index: 0, i: 67 }])
  assert.equal(result.extension, 'reconnect')
  assert.equal(reachable(result.board).size, 5)
})

test('only connected bonus rooms advance the target and whole runs cost six crystals', () => {
  const board = start()
  board[67] = tile('garrison')
  board[58] = tile('architect')
  board[0] = tile('vault')
  const farm = {
    ...defaultFarm,
    target: 6,
    crystals: 5,
    history: [
      { before: 0, sent: 2, kept: 2 },
      { before: 2, sent: 4, kept: 4 },
      { before: 4, sent: 6, kept: 6 },
    ],
  }
  assert.deepEqual(forecast(board, farm), { count: 1, runs: 3, maps: 4, rebuild: 0, stage: 'Building' })
  assert.equal(forecast(board, { ...farm, target: 1 }).runs, 0)
  assert.equal(forecast(board, { ...farm, target: 80 }).rebuild, 1)
})

test('a projected gain that meets the target exactly takes one run', () => {
  const history = Array(3).fill({ before: 0, sent: 3, kept: 2 })
  const farm = { ...defaultFarm, target: 2, history }
  assert.equal(forecast(start(), farm).runs, 1)
})

test('growth slows with losses and an unreachable goal has no countdown', () => {
  const b = start()
  const history = Array(3).fill({ before: 7, sent: 10, kept: 9 })
  const farm = { ...defaultFarm, target: 12, history }
  assert.equal(forecast(b, { ...farm, history: history.slice(0, 2) }).runs, null)
  assert.equal(forecast(b, farm).runs, 6)
  assert.equal(forecast(b, { ...farm, target: 27 }).runs, null)
  assert.equal(forecast(b, { ...farm, history: Array(3).fill({ before: 7, sent: 10, kept: 7 }) }).maps, null)
})

test('rerolls count once, and only confirmed outcomes enter the most recent six runs', () => {
  const s = initial()
  const b = start()
  b[67] = tile('garrison')
  Object.assign(s, trackTurn(s, b, true), { board: b })
  assert.equal(s.pending, null)
  const end = b.slice()
  end[75] = tile('vault')
  Object.assign(s, trackTurn(s, end, false))
  assert.deepEqual(s.pending, { before: 0, sent: 2 })
  const loaded = restore(JSON.stringify(s))
  Object.assign(loaded, finishRun(loaded))
  assert.deepEqual(loaded.farm.history, [{ before: 0, sent: 2, kept: 1 }])
  assert.deepEqual(finishRun(loaded), {})
  for (let i = 0; i < 7; i++) {
    Object.assign(loaded, trackTurn(loaded, b, false))
    Object.assign(loaded, finishRun(loaded))
  }
  assert.equal(loaded.farm.history.length, 6)
  assert.ok(loaded.farm.history.every((h) => h.sent === 1))
})

test('future routes stop at the room target and never spend stored cards', () => {
  const { board } = demo()
  assert.equal(future(board, { ...defaultFarm, target: 8 }).steps.length, 0)
  assert.equal(forecast(future(board, { ...defaultFarm, target: 10 }).board).count, 10)
})

test('a hand can spend some room medallions and save others', () => {
  const { board, hand } = demo()
  const inventory = ['add:alchemy', 'add:thaumaturge', 'add:corruption', 'add:armoury']
  const plan = solve(board, hand, inventory)
  assert.ok(plan.spend.length > 0 && plan.spend.length < inventory.length)
  for (const { n, i } of plan.spend) {
    const move = plan.moves.find((m) => m.i === i)
    assert.equal(plan.cards[move.index].id, inventory[n].slice(4))
  }
})

test('settings survive reload and older or invalid settings preserve the temple', () => {
  const state = demo()
  const read = (farm) => restore(JSON.stringify({ ...state, farm }))
  const custom = { ...defaultFarm, target: 37, mapMinutes: 0.5, crystals: 4.2 }
  assert.deepEqual(read(custom).farm, custom)
  for (const farm of [
    undefined,
    null,
    { ...custom, target: 81 },
    { ...custom, mapMinutes: 0 },
    { ...custom, crystals: '4' },
    { ...custom, mapMinutes: 0.51 },
  ]) {
    const saved = read(farm)
    assert.deepEqual(saved.farm, defaultFarm)
    assert.deepEqual(
      saved.hand,
      state.hand.map((c) => ({ ...c, locked: false })),
    )
    assert.deepEqual(
      saved.board.map((c) => c?.id),
      state.board.map((c) => c?.id),
    )
  }
})

test('the same hand opens a path early and leaves the farming layout alone at the goal', () => {
  const { board } = demo()
  const hand = [tile('path')]
  const farm = { ...defaultFarm, target: 8 }
  assert.equal(solve(board, hand, []).extension, 'space')
  assert.deepEqual(solve(board, hand, [], farm).moves, [])
  assert.equal(forecast(board, { ...farm, target: 18 }).stage, 'Developing')
})

test('slow maps can justify an extra room instead of waiting for the next hand', () => {
  const { board } = demo()
  const run = (mapMinutes) => solve(board, [tile('golem'), tile('golem')], [], { ...defaultFarm, mapMinutes })
  assert.equal(run(1).moves.length, 1)
  assert.equal(run(10).moves.length, 2)
})

test('corrupt run history does not override valid board and farming settings', () => {
  const s = demo()
  s.farm = { ...defaultFarm, target: 33, history: [{ before: 8, sent: 10, kept: '10' }] }
  s.pending = { before: 1, sent: -1 }
  const loaded = restore(JSON.stringify(s))
  assert.deepEqual(loaded.farm, { ...defaultFarm, target: 33 })
  assert.equal(loaded.pending, null)
  assert.equal(loaded.board[67].id, 'path')
})

test('the hand and Uromoti exclude encounters and conversions but allow a Treasure Vault', () => {
  const special = [...restricted, 'architect', 'sacrificial', 'legion', 'transcendent']
  for (const id of special) assert.equal(offered.includes(id), false)
  assert.ok(offered.includes('vault'))
  const result = solve(
    start(),
    special.map((id) => tile(id)),
    special.map((id) => 'add:' + id),
  )
  assert.deepEqual(result.moves, [])
  assert.deepEqual(result.spend, [])
  assert.deepEqual(result.skipped, [])
  assert.deepEqual(
    solve(start(), [tile('access'), tile('vault')], []).moves.map((m) => m.index),
    [1],
  )
})

test('migrating restricted cards keeps the temple, valid inventory and ordinary draws', () => {
  const before = demo()
  before.board[5] = tile('access')
  before.hand.push(tile('access'), tile('reward'))
  before.inventory.push('add:reward', 'add:access', 'add:vault')
  const restored = restore(JSON.stringify({ ...before, phase: 'review' }))
  assert.deepEqual(
    restored.hand,
    demo().hand.map((c) => ({ ...c, locked: false })),
  )
  assert.deepEqual(restored.inventory, ['lock', 'upgrade', 'add:vault'])
  assert.equal(restored.phase, 'plan')
  assert.equal(restored.board[5].id, 'access')
})

test('the Architect console depends on connection, progression, Royal Access and Secrets of the Ancients', () => {
  const board = start()
  const e = newEncounter('console', false)
  assert.deepEqual(pool(board, e), [])
  board[58] = tile('architect')
  assert.deepEqual(pool(board, e), [])
  board[67] = tile('path')
  assert.deepEqual(pool(board, { ...e, area: 'Present', secrets: true }), ['reward', 'augments', 'uniques'])
  assert.equal(pool(board, { ...e, area: 'Below 75' }).includes('access'), false)
  assert.ok(pool(board, e).includes('access'))
  assert.equal(pool(board, e).includes('Forest'), false)
  assert.equal(biomes.length, 6)
  assert.deepEqual(pool(board, { ...e, secrets: true }), restricted)
  board[0] = tile('access')
  assert.equal(pool(board, e).includes('access'), false)
})

test('console draws share marked tiles and use each empty slot only once', () => {
  const { board } = demo()
  const event = newEncounter('console', false)
  event.cards = ['access', 'reward', 'gems', 'augments', 'vault'].map((id) => ({ id }))
  event.tiles = [4, 5, 4, 14, 76, -1, 81]
  const plan = encounterPlan(board, event, false)
  assert.deepEqual(
    plan.moves.map((m) => [m.index, m.i]),
    [
      [0, 4],
      [1, 5],
    ],
  )
  assert.equal(plan.board[14].id, 'architect')
  assert.equal(plan.board[4].id, 'access')
  assert.equal(plan.board[5].id, 'reward')
  assert.equal(board[5], null)
  assert.equal(forecast(plan.board).count, forecast(board).count)
  for (const i of [14, 76, 81, -1, 1.5, '5']) assert.equal(canMark(board, 'console', i), false)
})

test('Royal Access prefers E1 and priority switches to currency after Atlas completion', () => {
  const { board } = demo()
  const event = newEncounter('console', false)
  event.cards = [{ id: 'reward' }, { id: 'access' }]
  event.tiles = [4]
  assert.equal(encounterPlan(board, event, false).board[4].id, 'access')
  assert.equal(encounterPlan(board, event, true).board[4].id, 'reward')
  event.cards = [{ id: 'access' }]
  event.tiles = [77, 4]
  const farm = encounterPlan(board, event, true)
  assert.deepEqual(farm.moves, [])
  assert.equal(farm.optional[0].i, 4)
  assert.equal(encounterPlan(board, { ...event, picks: [0] }, true).board[4].id, 'access')
})

test('a saved console keeps duplicate draws and drops invalid tile selections', () => {
  const state = { ...demo(), phase: 'plan', encounter: newEncounter('console', true) }
  state.encounter.cards = [{ id: 'gems' }, { id: 'gems' }]
  state.encounter.tiles = [0, 1]
  const load = () => restore(JSON.stringify(state))
  assert.deepEqual(load().encounter, state.encounter)
  assert.equal(encounterPlan(state.board, load().encounter, true).moves.length, 0)
  state.encounter.review = true
  state.encounter.picks = [0, 1]
  assert.deepEqual(
    encounterPlan(state.board, load().encounter, true).moves.map((m) => m.i),
    [0, 1],
  )
  state.encounter.tiles = [76]
  assert.equal(load().encounter, null)
  assert.deepEqual(
    load().hand,
    state.hand.map((c) => ({ ...c, locked: false })),
  )
})

test('sacrifice upgrades the chamber only for an offered target that preserves the chain', () => {
  const board = start()
  board[67] = tile('sacrifice')
  board[75] = tile('synth')
  board[74] = tile('surgeon')
  board[77] = tile('synth')
  const e = newEncounter('altar', false)
  e.tiles = [75, 67]
  assert.deepEqual(encounterPlan(board, e, false).moves, [])
  e.tiles.push(77)
  const plan = encounterPlan(board, e, false)
  assert.equal(plan.board[67].t, 2)
  assert.equal(plan.board[77], null)
  assert.equal(plan.board[75].id, 'synth')
  assert.equal(board[67].t, 1)
  assert.equal(solve(board, [tile('sacrifice')], ['add:sacrifice']).moves.length, 0)
  board[67] = tile('sacrifice', 3)
  assert.deepEqual(encounterPlan(board, e, false).moves, [])
})

function altarTurn() {
  const state = initial()
  state.board[67] = { ...tile('sacrifice'), locked: true }
  state.board[77] = tile('synth')
  state.pending = { before: 1, sent: 2 }
  state.encounter = newEncounter('altar', false)
  state.encounter.tiles = [77]
  const plan = encounterPlan(state.board, state.encounter, false)
  return { ...state, ...applyEncounter(state, plan.board) }
}
test('upgrading a protected chamber preserves its protection', () => {
  assert.deepEqual(altarTurn().board[67], { ...tile('sacrifice', 2), locked: true })
})
test('a deliberate sacrifice does not raise the observed loss rate', () => {
  const state = altarTurn()
  assert.deepEqual(finishRun(state).farm.history, [{ before: 1, sent: 1, kept: 1 }])
  state.board[67] = null
  assert.deepEqual(finishRun(state).farm.history, [{ before: 1, sent: 1, kept: 0 }])
})

test('Rush needs a real target and never invents an Architect or Royal Access card', () => {
  const b = start()
  const empty = rushPlan(b, [tile('path')], [])
  assert.equal(empty.route.stage, 'missing')
  assert.deepEqual(empty.moves, [])
  b[58] = tile('architect')
  const restricted = rushPlan(b, [tile('access'), tile('architect')], ['add:access'])
  assert.deepEqual(restricted.moves, [])
  assert.equal(restricted.route.ready, false)
})

test('Rush prefers a Path to a high-value bonus and saves unrelated medallions', () => {
  const b = start()
  b[58] = tile('architect')
  const hand = [tile('vault'), tile('path', 1, 5), tile('garrison')]
  const plan = rushPlan(b, hand, ['upgrade', 'lock', 'add:smithy'])
  assert.deepEqual(plan.moves, [{ index: 1, i: 67 }])
  assert.deepEqual(plan.spend, [])
  assert.deepEqual(plan.skipped, [0, 2])
  assert.equal(plan.route.ready, true)
  assert.equal(b[67], null)
})

test('Rush respects Path directions and uses a named room to finish a missing link', () => {
  const b = start()
  b[58] = tile('architect')
  const hand = [tile('path', 1, 10)]
  const blocked = rushPlan(b, hand, [])
  assert.equal(blocked.route.ready, false)
  const plan = rushPlan(b, hand, ['lock', 'add:armoury'])
  assert.deepEqual(plan.moves, [{ index: 1, i: 67 }])
  assert.deepEqual(plan.spend, [{ n: 1, i: 67 }])
  assert.equal(plan.board[67].id, 'armoury')
  assert.equal(plan.route.ready, true)
})

test('spare Paths approach the door without filling E1 before Royal Access', () => {
  const board = start()
  board[75] = tile('architect')
  const hand = Array.from({ length: 8 }, () => tile('path', 1, 5))
  const plan = rushPlan(board, hand, [])
  assert.deepEqual(
    plan.moves.map((m) => m.i),
    [67, 58, 49, 40, 31, 22, 13],
  )
  assert.equal(plan.board[4], null)
  assert.equal(plan.route.stage, 'architect')
})

test('Atziri requires both Royal Access and E1, even if the Architect is reachable', () => {
  const board = start()
  board[75] = tile('architect')
  board[77] = tile('access')
  assert.equal(bossRoute(board).ready, false)
  for (const i of [67, 58, 49, 40, 31, 22, 13]) board[i] = tile('path')
  const plan = rushPlan(board, [tile('path', 1, 5), tile('armoury')], [])
  assert.deepEqual(plan.moves, [{ index: 0, i: 4 }])
  assert.equal(plan.route.stage, 'atziri')
  assert.equal(plan.route.ready, true)
  assert.ok(!plan.route.tiles.includes(75))
  const ready = rushPlan(plan.board, [tile('vault')], ['lock', 'upgrade'])
  assert.deepEqual(ready.moves, [])
  assert.deepEqual(ready.spend, [])
  board[77] = null
  board[6] = tile('access')
  board[4] = tile('path')
  assert.deepEqual(bossRoute(board).gaps, [5])
  assert.equal(bossRoute(board).ready, false)
})

test('Royal Access at E1 counts each missing tile once and needs no extra door card', () => {
  const board = start()
  board[4] = tile('access')
  const route = bossRoute(board)
  assert.equal(route.gaps.length, 7)
  const plan = rushPlan(
    board,
    Array.from({ length: 7 }, () => tile('path', 1, 5)),
    [],
  )
  assert.equal(plan.route.ready, true)
  assert.equal(plan.board[4].id, 'access')
  assert.equal(new Set(plan.moves.map((m) => m.index)).size, 7)
})

test('Rush only picks a marked Royal Access slot, even on a completed Atlas', () => {
  const { board } = demo()
  const event = newEncounter('console', true)
  event.cards = [{ id: 'reward' }, { id: 'access' }]
  event.tiles = [0, 4, 14]
  const plan = encounterPlan(board, event, true, true)
  assert.equal(plan.moves.length, 1)
  assert.equal(plan.board[4].id, 'access')
  event.tiles = [0]
  assert.equal(encounterPlan(board, event, true, true).board[0].id, 'access')
  event.tiles = []
  assert.equal(encounterPlan(board, event, true, true).moves.length, 0)
})

test('Rush survives reload and never counts a boss run as farming progress', () => {
  const state = demo()
  delete state.rush
  assert.equal(restore(JSON.stringify(state)).rush, false)
  assert.deepEqual(
    calculatePlan(state),
    solve(state.board, state.hand, state.inventory, state.farm, atlasRules(state)),
  )
  state.rush = true
  const plan = calculatePlan(state)
  assert.equal(plan.route.stage, 'architect')
  Object.assign(state, trackTurn(state, plan.board, false), { board: plan.board })
  const saved = restore(JSON.stringify(state))
  assert.equal(saved.rush, true)
  saved.rush = false
  assert.deepEqual(finishRun(saved), { pending: null })
})

test('Rush skips dead ends but can finish a connection with a vault', () => {
  const board = start()
  board[4] = tile('access')
  assert.deepEqual(rushPlan(board, [tile('vault')], []).moves, [])
  board[67] = tile('vault')
  const paths = Array.from({ length: 6 }, () => tile('path'))
  const reroute = rushPlan(board, paths, [])
  assert.equal(reroute.board[67].id, 'vault')
  assert.ok(reroute.moves.length > 0)
  assert.ok(reroute.route.gaps.length < bossRoute(board).gaps.length)
  const near = start()
  near[58] = tile('architect')
  assert.equal(rushPlan(near, [tile('vault')], []).route.ready, true)
})

test('a Path hand can detour around a non-Path when the direct route cannot extend', () => {
  const b = start()
  b[67] = tile('garrison')
  b[4] = tile('access')
  const plan = rushPlan(
    b,
    Array.from({ length: 6 }, () => tile('path')),
    [],
  )
  assert.ok([75, 77].includes(plan.moves[0].i))
  assert.ok(plan.route.gaps.length < bossRoute(b).gaps.length)
})

test('a Rush console opened mid-run never adds a farming sample', () => {
  for (const pending of [null, { before: 4, sent: 6 }]) {
    const state = { ...demo(), rush: true, pending, encounter: newEncounter('console', true) }
    const next = { ...state, ...applyEncounter(state, state.board) }
    assert.equal(finishRun(next).farm, undefined)
  }
})

test('a fresh Rush goes through the Architect console before routing to Atziri', () => {
  const board = editTile(start(), 58, tile('architect'))
  const console = newEncounter('console', false)
  console.cards = [{ id: 'access' }]
  console.tiles = [4]
  assert.deepEqual(encounterPlan(board, console, false, true).moves, [])
  const first = rushPlan(board, [tile('path')], [])
  assert.equal(first.route.stage, 'architect')
  assert.equal(first.route.ready, true)
  assert.equal(first.board[4], null)

  const placement = encounterPlan(first.board, console, false, true)
  assert.equal(placement.board[4].id, 'access')
  const afterRun = editTile(placement.board, 0, tile('architect'))
  const next = rushPlan(
    afterRun,
    Array.from({ length: 6 }, () => tile('path')),
    [],
  )
  assert.equal(next.route.stage, 'atziri')
  assert.equal(next.route.ready, true)
  assert.ok(reachable(next.board).has(4))
  assert.equal(reachable(next.board).has(0), false)
})

test('Royal Access at H2 stays isolated when the last card would leave E1 empty', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31]) board[i] = tile('path')
  board[57] = tile('garrison')
  board[39] = tile('garrison', 2)
  board[30] = tile('armoury', 2)
  board[29] = tile('commander', 2)
  board[20] = tile('thaumaturge')
  board[16] = tile('access')
  board[42] = tile('golem')
  board[23] = tile('synth')
  const hand = ['commander', 'garrison', 'commander', 'garrison'].map((id) => tile(id))
  const partial = rushPlan(board, hand, ['reroll'])
  assert.equal(reachable(partial.board).has(16), false)
  assert.ok(reachable(partial.board).has(4))
  assert.equal(partial.route.ready, false)

  const full = rushPlan(board, [...hand, tile('commander')], [])
  assert.ok(full.route.ready)
  let current = board
  for (const { index, i } of full.moves) {
    current = place(current, i, full.cards[index])
    const active = reachable(current)
    if (active.has(16)) assert.ok(active.has(4))
  }
  assert.ok(reachable(current).has(16))
})

test('Royal Access cannot start a placement at E1 but a second approach can finish the hand', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31]) board[i] = tile('path')
  board[13] = tile('access')
  const hand = [tile('path')]
  for (const plan of [
    rushPlan(board, hand, ['reroll']),
    rushPlan(board, [...hand, tile('path')], []),
    solve(board, hand, []),
  ]) {
    assert.equal(reachable(plan.board).has(13), false)
  }
  assert.equal(bossRoute(board).gaps.length, 5)
  for (const rush of [false, true]) {
    const blocked = calculatePlan({ board, hand, inventory: ['add:garrison'], rush })
    assert.equal(reachable(blocked.board).has(13), false)
    assert.equal(blocked.board[4], null)
  }
  board[12] = board[3] = tile('path')
  assert.equal(bossRoute(board).gaps.length, 2)
  const complete = rushPlan(board, hand, ['add:garrison'])
  assert.deepEqual(
    complete.moves.map((m) => coord(m.i)),
    ['E3', 'E1'],
  )
  assert.ok(complete.route.ready)
  assert.deepEqual(complete.spend, [{ n: 0, i: 4 }])
})

test('an occupied but isolated E1 does not make a Royal Access slot safe', () => {
  const board = editTile(start(), 67, tile('architect'))
  board[4] = tile('path')
  const event = newEncounter('console', true)
  for (const rush of [false, true]) {
    event.cards = [{ id: 'access' }]
    event.tiles = [58]
    assert.deepEqual(encounterPlan(board, event, true, rush).moves, [])
    event.tiles.push(72)
    assert.equal(encounterPlan(board, { ...event, picks: [0] }, true, rush).board[72].id, 'access')
  }
  for (const i of [58, 49, 40, 31, 22, 13]) board[i] = tile('path')
  event.tiles = [77]
  assert.equal(encounterPlan(board, event, true, true).noSafeSlot, true)
  board[67] = tile('path')
  board[75] = tile('architect')
  assert.equal(encounterPlan(board, event, true, true).board[77].id, 'access')
})

test('a reward cannot bridge an isolated chamber before E1', () => {
  const board = editTile(start(), 67, tile('architect'))
  board[49] = tile('access')
  const event = newEncounter('console', true)
  event.cards = [{ id: 'reward' }]
  event.tiles = [58, 0]
  const plan = encounterPlan(board, event, true)
  assert.deepEqual(plan.moves, [])
  assert.equal(plan.optional[0].i, 0)
  assert.equal(encounterPlan(board, { ...event, picks: [0] }, true).board[0].id, 'reward')
  assert.equal(plan.board[58], null)
})

test('a vault and Royal Access can share the two gaps to finish the next Rush', () => {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  board[75] = tile('architect')
  const encounter = newEncounter('console', false)
  encounter.cards = [{ id: 'access' }, { id: 'reward' }, { id: 'gems' }]
  encounter.tiles = [4, 13, 0, 8]
  const plan = encounterPlan(board, encounter, false, true)
  assert.deepEqual(
    plan.moves.map((m) => [m.index, m.i]),
    [
      [0, 4],
      [1, 13],
    ],
  )
  const state = { ...initial(), board, rush: true, encounter, run: beginRun(board, { rush: true }) }
  assert.equal(state.run.step, 'architect')
  const update = { ...state, ...applyEncounter(state, plan.board) }
  const next = runLayout(update)
  assert.deepEqual(next.changes, [75])
  assert.equal(next.needsArchitect, true)
  assert.equal(beginRun(next.board, state).step, 'atziri')
  encounter.tiles = [4, 0]
  assert.deepEqual(
    encounterPlan(board, encounter, false, true).moves.map((m) => m.i),
    [4],
  )
})

test('a console bridge cannot expose the key without a reachable door in either mode', () => {
  const board = start()
  for (let i = 67; i >= 13; i -= 9) board[i] = tile('path')
  board[75] = tile('architect')
  const encounter = newEncounter('console', false)
  encounter.cards = [{ id: 'access' }, { id: 'reward' }]
  encounter.tiles = [15, 14]
  for (const rush of [true, false]) {
    const next = encounterPlan(board, encounter, false, rush)
    assert.deepEqual(
      next.moves.map((m) => m.i),
      [15],
    )
    assert.equal(royalAtRisk(next.board), false)
    assert.equal(reachable(next.board).has(15), false)
  }
  encounter.cards.push({ id: 'gems' })
  encounter.tiles.push(4)
  for (const rush of [true, false]) {
    const result = encounterPlan(board, encounter, false, rush)
    assert.equal(result.moves.length, rush ? 2 : 3)
    if (rush) assert.equal(result.board[14].id, 'reward')
    assert.equal(beginRun(result.board, { rush }).step, 'atziri')
  }
  encounter.tiles.push(0, 18, 36, 54, 8, 26, 44, 62, 80)
  const crowded = encounterPlan(board, encounter, false, true)
  assert.deepEqual(
    crowded.moves.map((m) => m.i),
    [4, 14],
  )
  assert.equal(beginRun(crowded.board, { rush: true }).step, 'atziri')
})

test('an already exposed chamber needs a complete rescue in either mode', () => {
  const board = start()
  board[77] = tile('access')
  for (const i of [67, 58, 49, 40, 31, 22]) board[i] = tile('path')
  for (const rush of [true, false]) {
    const state = { board, rush, hand: [tile('path')], inventory: ['reroll'] }
    const stalled = calculatePlan(state)
    assert.deepEqual(stalled.moves, [])
    assert.deepEqual(stalled.spend, [])
    const rescue = calculatePlan({ ...state, hand: [tile('path'), tile('path')] })
    assert.ok(reachable(rescue.board).has(4))
    assert.ok(rescue.route.ready)
  }
})

test('short Path hands can detour around Royal Access without opening it early', () => {
  let board = start()
  board[58] = tile('access')
  const hand = Array.from({ length: 3 }, () => tile('path'))
  for (let turn = 0; turn < 5; turn++) {
    const plan = rushPlan(board, hand, [])
    assert.ok(plan.moves.length)
    board = plan.board
    if (reachable(board).has(58)) break
  }
  const active = reachable(board)
  assert.ok(active.has(4))
  assert.ok(active.has(58))
})

test('console rewards can swap slots to keep Royal Access disconnected', () => {
  const board = editTile(start(), 67, tile('architect'))
  const event = newEncounter('console', false)
  event.cards = [{ id: 'access' }, { id: 'reward' }]
  event.tiles = [58, 72]
  const plan = encounterPlan(board, event, false)
  assert.equal(plan.board[72].id, 'access')
  assert.equal(plan.board[58].id, 'reward')
  assert.equal(reachable(plan.board).has(72), false)
})

test('Royal Access placement accounts for the Architect moving off the only route to E1', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 22, 4]) board[i] = tile('path')
  board[13] = tile('architect')
  const event = newEncounter('console', false)
  event.cards = [{ id: 'access' }]
  event.tiles = [68, 0]
  for (const rush of [true, false]) {
    const plan = encounterPlan(board, event, false, rush)
    assert.equal(plan.board[0].id, 'access')
    assert.equal(plan.board[68], null)
    assert.equal(plan.board[13].id, 'architect')
  }
  assert.equal(afterRun(board).board[13].id, 'architect')
  const next = afterRun(board, { architectDefeated: true })
  assert.equal(next.board[13], null)
  assert.equal(reachable(next.board).has(4), false)
})

test('a saved reward or Architect is not a broken route, even in a detached group', () => {
  const board = start()
  board[0] = tile('architect')
  restricted.forEach((id, i) => (board[i + 1] = tile(id)))
  assert.deepEqual(disconnected(board), [])
  assert.deepEqual(exposedRewards(board), [])
  assert.deepEqual(afterRun(board).changes, [])
  assert.deepEqual(totals(board), totals(start()))
  board[18] = tile('vault')
  board[19] = tile('path')
  board[20] = tile('garrison')
  assert.deepEqual(disconnected(board), [18, 19, 20])
})

test('each restricted room connects ordinary rooms and only expires once reachable', () => {
  for (const id of restricted) {
    const board = start()
    board[58] = tile(id)
    board[49] = tile('armoury')
    assert.deepEqual(exposedRewards(board), [], id)
    assert.deepEqual(afterRun(board).changes, [], id)
    const connected = place(board, 67, tile('golem'))
    assert.ok(reachable(connected).has(49), id)
    assert.deepEqual(exposedRewards(connected), [58], id)
    assert.deepEqual(afterRun(connected).board[58], { ...tile('path', 1, 5), converted: true }, id)
    connected[58].locked = true
    assert.deepEqual(exposedRewards(connected), [], id)
    assert.deepEqual(afterRun(connected).board[58], { ...tile(id), locked: false }, id)
  }
})

function vaultRoute() {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 22]) board[i] = tile('path', 1, 5)
  for (const i of [1, 19, 7]) board[i] = tile('reward')
  board[28] = tile('architect')
  board[16] = tile('access')
  board[35] = tile('gems')
  board[13] = tile('alchemy')
  board[32] = tile('synth')
  board[48] = tile('alchemy')
  const hand = ['vault', 'golem', 'armoury', 'alchemy', 'smithy', 'commander'].map((id) => tile(id))
  return { board, hand, inventory: [], rush: true }
}

test('Golem Works finishes the route from E1 through the H1 Currency Vault to Royal Access at H2', () => {
  const state = vaultRoute()
  assert.deepEqual(disconnected(state.board), [])
  const plan = calculatePlan(state)
  assert.deepEqual(
    plan.moves.map(({ i, index }) => [coord(i), plan.cards[index].id]),
    [
      ['E1', 'armoury'],
      ['F1', 'smithy'],
      ['G1', 'golem'],
    ],
  )
  assert.ok(plan.route.ready)
  assert.ok([4, 5, 6, 7, 16].every((i) => plan.route.tiles.includes(i)))
  assert.equal(beginRun(plan.board, state).step, 'atziri')
  assert.deepEqual(exposedRewards(plan.board), [7, 16])
  const { board } = runLayout({ ...state, board: plan.board, run: beginRun(plan.board, state) })
  assert.equal(board[7], null)
  assert.equal(board[16], null)
  for (const i of [1, 19, 35]) assert.deepEqual(board[i], state.board[i])
})

test('the H1 bridge stays safe without Golem Works and a room medallion can finish it', () => {
  const state = vaultRoute()
  state.hand = state.hand.filter((c) => c.id !== 'golem')
  for (const rush of [true, false]) {
    const plan = calculatePlan({ ...state, rush })
    assert.equal(royalAtRisk(plan.board), false)
    assert.equal(reachable(plan.board).has(16), false)
    assert.equal(beginRun(plan.board, { rush }).step, 'update')
  }
  const result = calculatePlan({ ...state, inventory: ['add:golem'] })
  assert.ok(result.route.ready)
  assert.deepEqual(result.spend, [{ n: 0, i: 6 }])
})

test('Rush can detour around a Synthflesh Lab using three fixed Path exits', () => {
  let board = start()
  for (let i = 67; i >= 13; i -= 9) board[i] = tile('path')
  board[5] = tile('synth')
  board[7] = tile('architect')
  board[24] = tile('Swamp')
  const hand = [9, 11, 7].map((mask) => tile('path', 1, mask))
  const plan = rushPlan(board, hand, [])
  assert.deepEqual(
    plan.moves.map((m) => coord(m.i)),
    ['F2', 'G2', 'G1'],
  )
  for (const { i, index } of plan.moves) {
    const near = options(board, reachable(board)).get(i)
    assert.ok(eligible(board, i, hand[index], near))
    board = place(board, i, hand[index])
  }
  assert.equal(beginRun(board, { rush: true }).step, 'architect')
})

test('a six-card detour around a Generator also exposes the adjacent biome', () => {
  const board = start()
  for (let i = 67; i >= 13; i -= 9) board[i] = tile('path')
  board[6] = tile('generator')
  board[7] = tile('access')
  board[24] = tile('Swamp')
  board[28] = tile('architect')
  const hand = [
    tile('armoury'),
    tile('alchemy'),
    tile('path', 1, 5),
    tile('corruption'),
    tile('garrison'),
    tile('garrison'),
  ]
  const plan = rushPlan(board, hand, [])
  assert.ok(plan.route.ready)
  assert.ok(reachable(plan.board).has(24))
  assert.equal(beginRun(plan.board, { rush: true }).step, 'atziri')
  assert.deepEqual(afterRun(plan.board).changes, [7, 24])
})

test('Rush saves Uromoti when the hand has an equally short detour', () => {
  const board = start()
  for (let i = 67; i >= 13; i -= 9) board[i] = tile('path')
  board[6] = tile('generator')
  board[7] = tile('access')
  board[28] = tile('architect')
  const hand = [tile('armoury'), tile('path', 1, 5), tile('corruption'), tile('garrison'), tile('garrison')]
  const plan = rushPlan(board, hand, ['add:commander'])
  assert.ok(plan.route.ready)
  assert.equal(plan.moves.length, 4)
  assert.deepEqual(plan.spend, [])
})

test('only accessible restricted rooms expire and a through connection becomes a Path', () => {
  const board = start()
  board[67] = tile('reward')
  board[58] = tile('path')
  board[75] = tile('gems')
  board[0] = tile('access')
  const next = afterRun(board, atlasRules({ prerogative: true }))
  assert.equal(next.retention, 0.15)
  assert.deepEqual(next.board[67], { ...tile('path', 1, 5), converted: true })
  assert.ok(reachable(next.board).has(58))
  assert.equal(next.board[0].id, 'access')
  assert.equal(next.board[75], null)
  assert.equal(board[75].id, 'gems')
  assert.equal(future(board, { ...defaultFarm, target: 1 }).board[67].id, 'path')
})

test('a restricted room on a loop vanishes unless the other way around is lost', () => {
  for (const id of restricted) {
    const board = start()
    board[67] = tile(id)
    board[75] = board[66] = tile('path')
    const state = { ...initial(), board, run: { ...beginRun(board), step: 'update' } }
    const loop = runLayout(state)
    assert.equal(loop.board[67], null, id)
    assert.ok(reachable(loop.board).has(66))
    state.run = amendRun(state.run, loop.board, 75, null)
    const bridge = runLayout(state)
    assert.deepEqual(bridge.board[67], { ...tile('path', 1, 12), converted: true }, id)
    state.run = amendRun(state.run, bridge.board, 66, null)
    assert.equal(runLayout(state).board[67], null, id)
    state.run = restoreRunTile(state, 66)
    assert.deepEqual(runLayout(state).board[67], { ...tile('path', 1, 12), converted: true }, id)
    state.run = restoreRunTile(state, 67)
    assert.equal(runLayout(state).board[67].id, id)
  }
})

test('consecutive expiring rewards only leave the Paths needed by surviving rooms', () => {
  const board = start()
  board[67] = tile('reward')
  board[58] = tile('gems')
  board[57] = tile('extraction')
  const lost = afterRun(board)
  assert.deepEqual(lost.changes, [57, 58, 67])
  assert.equal(reachable(lost.board).size, 1)
  board[49] = tile('smithy')
  const kept = afterRun(board)
  assert.deepEqual(kept.board[67], { ...tile('path', 1, 5), converted: true })
  assert.deepEqual(kept.board[58], { ...tile('path', 1, 5), converted: true })
  assert.equal(kept.board[57], null)
  assert.ok(reachable(kept.board).has(49))
  const manual = afterRun(board, { edits: { 58: tile('path', 1, 6), 67: null } })
  assert.equal(manual.board[67], null)
  assert.equal(manual.board[58].mask, 6)
})

test('device use previews a loss without saving it or removing untouched rooms', () => {
  for (const id of ['vault', 'alchemy', 'thaumaturge', 'corruption', 'sacrifice']) {
    const board = start()
    if (id !== 'vault') assert.equal(device(tile(id, 2)), undefined)
    for (const tier of id === 'vault' ? [1] : [3, 4]) {
      board[67] = tile(id, tier)
      const before = structuredClone(board)
      const saved = afterRun(board)
      assert.deepEqual(saved.avoid, [67])
      assert.deepEqual(saved.board, before)
      assert.equal(afterRun(board, { used: [67] }).board[67], null)
      assert.deepEqual(board, before)
    }
  }
  assert.equal(device(tile('smithy', 3)), undefined)
  assert.equal(device(tile('surgeon', 4)), undefined)
})

test('a reroll keeps placed rooms, consumes one copy, and starts no run until confirmation', () => {
  const state = { ...initial(), phase: 'plan', inventory: ['reroll', 'upgrade', 'reroll', 'waystone'] }
  state.board[76].mask = 5
  state.board[67] = tile('alchemy', 2)
  state.hand = [tile('armoury'), ...Array(5).fill(tile('generator'))]
  const plan = calculatePlan(state)
  assert.equal(plan.reroll, true)
  assert.deepEqual(plan.skipped, [1, 2, 3, 4, 5])
  assert.deepEqual(plan.spend, [])
  const skip = recordPlan(state, plan)
  assert.deepEqual(skip.inventory, state.inventory)
  assert.equal(skip.turn, 2)
  const next = restore(JSON.stringify({ ...state, ...recordPlan(state, plan, true) }))
  assert.deepEqual(next.inventory, ['upgrade', 'reroll', 'waystone'])
  assert.equal(next.turn, 1)
  assert.equal(next.board[67].t, 2)
  assert.equal(next.redraw, 5)
  assert.equal(next.board[58].id, 'armoury')
  assert.deepEqual(next.hand, [])
  assert.equal(next.pending, null)
  assert.equal(next.run, null)
  next.hand = Array(5).fill(tile('generator'))
  Object.assign(next, recordPlan(next, calculatePlan(next), true))
  assert.deepEqual(next.inventory, ['upgrade', 'waystone'])
  assert.equal(next.turnStart, 1)
  next.hand = [tile('garrison'), ...Array(4).fill(tile('generator'))]
  const last = calculatePlan(next)
  assert.equal(last.reroll, false)
  assert.equal(recordPlan(next, last, true), null)
  Object.assign(next, recordPlan(next, last))
  assert.equal(next.turn, 2)
  assert.deepEqual(next.pending, { before: 1, sent: 3 })
  assert.deepEqual(completeRun(next, next.board).farm.history, [{ before: 1, sent: 3, kept: 3 }])
})

test('Puhuarte can improve a farm at its room target but waits on a full board or stored cards', () => {
  const state = { ...demo(), hand: Array(4).fill(tile('path')), inventory: ['reroll'] }
  const farm = { ...defaultFarm, target: 8 }
  assert.equal(calculatePlan({ ...state, farm }).reroll, true)
  assert.equal(calculatePlan(state).reroll, true)
  state.board = Array.from({ length: 81 }, () => tile('path'))
  assert.equal(calculatePlan(state).reroll, false)
  state.hand = []
  state.inventory.push('add:smithy')
  assert.equal(calculatePlan(state).reroll, false)
})

test('Rush rerolls for progress toward the current boss, and saves the medallion once ready', () => {
  const state = { ...initial(), rush: true, hand: [tile('vault')], inventory: ['reroll'] }
  state.board[67] = tile('armoury')
  assert.equal(calculatePlan(state).reroll, false)
  state.board[49] = tile('architect')
  const stuck = calculatePlan(state)
  assert.equal(stuck.reroll, true)
  assert.deepEqual(stuck.skipped, [0])
  state.hand.push(tile('smithy'))
  const ready = calculatePlan(state)
  assert.ok(ready.route.ready)
  assert.deepEqual(ready.skipped, [0])
  assert.equal(ready.reroll, false)
  assert.deepEqual(recordPlan(state, ready).inventory, ['reroll'])
  const royal = vaultRoute()
  royal.inventory = ['reroll']
  assert.equal(calculatePlan(royal).reroll, false)
  royal.hand = royal.hand.filter((c) => c.id !== 'golem')
  assert.equal(calculatePlan(royal).reroll, true)
})

test('a single upgrade persists across rerolls and cannot stack with another room medallion', () => {
  const state = initial()
  state.board[67] = tile('alchemy')
  const plan = solve(state.board, [], ['upgrade', 'upgrade', 'lock'])
  assert.deepEqual(plan.spend, [{ n: 0, i: 67 }])
  assert.equal(plan.board[67].t, 2)
  const saved = restore(
    JSON.stringify({
      ...state,
      board: plan.board,
      inventory: ['upgrade', 'lock'],
      phase: 'plan',
      turnStart: 1,
    }),
  )
  assert.deepEqual(calculatePlan(saved).spend, [])
  const replacement = editTile(saved.board, 67, tile('alchemy'))
  assert.equal(solve(replacement, [], ['upgrade']).board[67].t, 2)
})

test('old saves discard obsolete storage medallions and retain the rest', () => {
  const old = { ...demo(), inventory: ['lock', 'crystals', 'add:garrison'], phase: 'review' }
  const saved = restore(JSON.stringify(old))
  assert.deepEqual(saved.inventory, ['lock', 'add:garrison'])
  assert.equal(saved.phase, 'plan')
  assert.equal(saved.board[14].id, 'architect')
  assert.equal(saved.hand.length, old.hand.length)
  assert.equal(Object.hasOwn(medallions, 'crystals'), false)
})

test('Transcendent Progress unlocks Quipolatl tier IV without raising the two-Thaumaturge limit', () => {
  const b = start()
  b[67] = tile('alchemy', 3)
  b[66] = tile('thaumaturge')
  b[68] = tile('thaumaturge')
  const upgrade = tile('thaumaturge')
  assert.equal(place(b, 58, upgrade)[67].t, 3)
  assert.equal(place(b, 58, upgrade, atlasRules({ progress: true }).cap)[67].t, 3)
  const full = atlasRules({ atlasReady: true })
  assert.deepEqual(full, { cap: 4, retention: 0.15, fullAtlas: true })
  assert.equal(place(b, 58, upgrade, full.cap)[67].t, 3)
  b[67].upgraded = true
  assert.equal(place(b, 58, upgrade, full.cap)[67].t, 4)
  const solo = start()
  solo[67] = tile('alchemy', 3)
  assert.deepEqual(solve(solo, [], ['upgrade']).spend, [])
  for (const rules of [full, atlasRules({ progress: true })]) {
    const plan = solve(solo, [], ['upgrade', 'upgrade'], defaultFarm, rules)
    assert.deepEqual(plan.spend, [{ n: 0, i: 67 }])
    assert.deepEqual(plan.board[67], { ...tile('alchemy', 4), upgraded: true })
    assert.deepEqual(solve(plan.board, [], ['upgrade'], defaultFarm, rules).spend, [])
  }
})

test('each Quipolatl gets a distinct target and tier IV takes priority over an earlier bonus', () => {
  const board = start()
  board[67] = tile('commander', 3)
  board[77] = tile('smithy', 3)
  board[75] = tile('alchemy', 2)
  const inventory = ['reroll', 'upgrade', 'upgrade', 'waystone', 'upgrade', 'upgrade']
  const state = { board, hand: [], inventory }
  assert.deepEqual(calculatePlan(state).spend, [{ n: 1, i: 75 }])
  const plan = calculatePlan({ ...state, progress: true })
  assert.deepEqual(plan.spend, [
    { n: 1, i: 77 },
    { n: 2, i: 67 },
    { n: 4, i: 75 },
  ])
  assert.deepEqual(
    [67, 77, 75].map((i) => plan.board[i].t),
    [4, 4, 3],
  )
  assert.ok([67, 77, 75].every((i) => plan.board[i].upgraded))
  assert.deepEqual(board[75], tile('alchemy', 2))
  assert.deepEqual(calculatePlan({ ...state, board: afterRun(plan.board).board, progress: true }).spend, [])
})

test('lower tier upgrades still count when power or a new neighbour raises the room later', () => {
  const board = start()
  board[67] = tile('smithy')
  const rules = atlasRules({ progress: true })
  const first = solve(board, [], ['upgrade'], defaultFarm, rules)
  assert.equal(first.board[67].t, 2)
  const second = place(first.board, 66, tile('golem'), rules.cap)
  assert.equal(second[67].t, 3)
  assert.deepEqual(solve(second, [], ['upgrade'], defaultFarm, rules).spend, [{ i: 66, n: 0 }])
  assert.equal(place(second, 75, tile('generator'))[67].t, 3)
  const powered = place(second, 75, tile('generator'), rules.cap)
  assert.deepEqual(powered[67], { ...tile('smithy', 4), upgraded: true })
})

test('spare upgrades stay in inventory for protected, spent, isolated and experience-only rooms', () => {
  const board = start()
  board[67] = { ...tile('commander', 3), locked: true }
  board[75] = { ...tile('alchemy', 2), upgraded: true }
  board[77] = tile('synth', 3)
  board[0] = tile('smithy', 3)
  board[68] = tile('architect')
  board[69] = tile('reward')
  const plan = calculatePlan({ board, hand: [], inventory: ['upgrade', 'upgrade'], progress: true })
  assert.deepEqual(plan.spend, [])
  assert.deepEqual(plan.board, board)
})

test('Spymaster risk distinguishes expendable rooms, bridges and protected rooms', () => {
  const b = start()
  b[67] = tile('spymaster')
  assert.deepEqual(afterRun(b).spies, [])
  b[58] = tile('path')
  b[75] = tile('spymaster', 3)
  const result = afterRun(b)
  assert.deepEqual(result.spies, [75])
  assert.equal(result.board[75], null)
  assert.ok(reachable(result.board).has(58))
  const plan = solve(b, [], ['lock'])
  assert.deepEqual(plan.spend, [{ n: 0, i: 75 }])
  assert.deepEqual(afterRun(plan.board).spies, [])
  b[75].t = 1
  b[58] = null
  const uncertain = afterRun(b)
  assert.deepEqual(uncertain.spies.sort(), [67, 75])
  assert.deepEqual(uncertain.board, b)
})

test('a confirmed layout prompts for reachable fights and prioritises Atziri over the Architect', () => {
  const board = start()
  board[58] = tile('architect')
  assert.equal(beginRun(board).step, 'update')
  board[67] = tile('path')
  assert.equal(beginRun(board).step, 'architect')
  assert.equal(beginRun(board, { consoleUsed: true }).step, 'update')
  board[4] = tile('access')
  assert.equal(beginRun(board, { rush: true }).step, 'update')
  for (const i of [49, 40, 31, 22, 13]) board[i] = tile('path')
  assert.equal(beginRun(board).step, 'atziri')
  board[4] = tile('path')
  board[0] = tile('access')
  assert.equal(beginRun(board).step, 'architect')
})

test('Rush resumes a marked console, then moves the Architect without consuming new Royal Access', () => {
  const state = { ...initial(), rush: true, phase: 'plan' }
  for (let i = 67; i >= 13; i -= 9) state.board[i] = tile('path')
  state.board[75] = tile('architect')
  state.run = beginRun(state.board, state)
  Object.assign(state, trackTurn(state, state.board, false))
  state.encounter = newEncounter('console', state.atlasReady)
  assert.deepEqual(state.encounter.cards, [])
  state.encounter.cards = [{ id: 'access' }]
  state.encounter.tiles = [4, 3]
  const loaded = restore(JSON.stringify(state))
  const plan = encounterPlan(loaded.board, loaded.encounter, false, true)
  assert.deepEqual(
    plan.moves.map((m) => m.i),
    [4],
  )
  Object.assign(loaded, applyEncounter(loaded, plan.board))
  const draft = runLayout(loaded)
  assert.ok(draft.needsArchitect)
  assert.equal(draft.board[75], null)
  assert.equal(loaded.board[75].id, 'architect')
  assert.equal(draft.board[4].id, 'access')
  loaded.run = amendRun(loaded.run, draft.board, 1, tile('architect'))
  const resumed = restore(JSON.stringify(loaded))
  const next = runLayout(resumed)
  assert.equal(next.needsArchitect, false)
  assert.equal(next.board[1].id, 'architect')
  assert.equal(next.board[4].id, 'access')
  Object.assign(resumed, completeRun(resumed, next.board))
  assert.equal(resumed.pending, null)
  assert.equal(resumed.run, null)
  assert.equal(resumed.consoleUsed, false)
  assert.deepEqual(resumed.farm.history, [])
  assert.equal(beginRun(resumed.board).step, 'atziri')
})

test('the early console leaves the Architect in place and new rewards cannot expose old rooms retroactively', () => {
  const state = { ...initial(), phase: 'plan' }
  state.board[67] = tile('architect')
  state.board[74] = tile('gems')
  state.board[77] = tile('reward')
  state.run = beginRun(state.board)
  state.encounter = newEncounter('console', state.atlasReady)
  assert.deepEqual(state.encounter.cards, [])
  state.encounter.area = 'Present'
  state.encounter.cards = [{ id: 'reward' }]
  state.encounter.tiles = [75]
  const plan = encounterPlan(state.board, state.encounter, false)
  Object.assign(state, applyEncounter(state, plan.board))
  const draft = runLayout(restore(JSON.stringify(state)))
  assert.equal(draft.board[67].id, 'architect')
  assert.equal(draft.board[75].id, 'reward')
  assert.equal(draft.board[74].id, 'gems')
  assert.deepEqual(draft.changes, [77])
  assert.equal(draft.needsArchitect, false)
})

test('post-run losses and restores update the surviving tiers and totals in either mode', () => {
  for (const rush of [false, true]) {
    const board = start()
    board[67] = tile('armoury', 3)
    board[66] = tile('alchemy')
    board[68] = tile('smithy')
    board[75] = tile('spymaster', 3)
    board[77] = tile('sacrifice', 3)
    const state = { ...initial(), phase: 'plan', board, rush, run: beginRun(board) }
    state.run = amendRun(state.run, board, 68, null)
    const first = runLayout(restore(JSON.stringify(state)))
    assert.equal(first.board[67].t, 2)
    assert.equal(totals(first.board).humanoidEffect, 25)
    assert.equal(totals(first.board).rarity, 12.2)
    assert.deepEqual(first.changes, [67, 68])
    assert.equal(first.board[75].t, 3)
    assert.equal(first.board[77].t, 3)
    state.run = amendRun(state.run, first.board, 67, null)
    state.run = restoreRunTile(state, 67)
    assert.equal(runLayout(state).board[67].t, 2)
    state.run = amendRun(state.run, first.board, 66, tile('path', 1, 10))
    assert.equal(runLayout(state).board[67].t, 1)
    state.run = restoreRunTile(state, 68)
    const corrected = runLayout(state)
    assert.equal(corrected.board[67].t, 2)
    state.run = restoreRunTile(state, 66)
    assert.deepEqual(runLayout(state).changes, [])
    assert.equal(completeRun(state, corrected.board).board[67].t, 2)
    assert.equal(board[67].t, 3)
  }
})

test('putting an Armoury back into an empty tile restores the Garrison tier', () => {
  const board = start()
  board[67] = tile('garrison', 3)
  board[66] = tile('armoury')
  board[68] = tile('commander')
  const missing = editTile(board, 66, null)
  assert.equal(missing[67].t, 2)
  assert.deepEqual(editTile(missing, 66, board[66]), board)
})

test('removing duplicate support keeps a bonus until the last source is gone', () => {
  const board = start()
  board[67] = tile('garrison', 3)
  board[66] = board[68] = tile('armoury')
  board[58] = tile('commander')
  const one = editTile(board, 66, null)
  assert.equal(one[67].t, 3)
  assert.equal(editTile(one, 68, null)[67].t, 2)
  assert.equal(editTile(one, 58, tile('path'))[67].t, 2)
  assert.equal(editTile(board, 67, null)[58].t, 1)
})

test('Quipolatl survives loss of support and a capped room can absorb a loss', () => {
  const board = start()
  board[67] = { ...tile('alchemy', 3), upgraded: true }
  board[66] = board[68] = tile('thaumaturge')
  const one = editTile(board, 68, null)
  assert.equal(one[67].t, 3)
  assert.deepEqual(editTile(one, 66, null)[67], { ...tile('alchemy', 2), upgraded: true })
  board[67].t = 4
  assert.equal(editTile(board, 66, null, 4)[67].t, 3)
})

function poweredBranch() {
  const board = start()
  board[75] = tile('generator', 2)
  board[74] = tile('sacrifice')
  board[67] = board[58] = tile('path')
  board[49] = tile('synth', 3)
  board[48] = tile('surgeon', 3)
  board[59] = tile('transcendent', 3)
  board[57] = tile('golem', 2)
  return board
}

test('a lower Generator tier or a missing Path cuts power and the Flesh Surgeon follows the lab', () => {
  const board = poweredBranch()
  const tiers = (b) => [75, 49, 48, 59, 57].map((i) => b[i]?.t ?? null)
  assert.deepEqual(tiers(editTile(board, 74, null)), [1, 2, 2, 2, 1])
  assert.deepEqual(tiers(editTile(board, 67, null)), [2, 2, 2, 2, 1])
  assert.deepEqual(tiers(editTile(board, 75, null)), [null, 2, 2, 2, 1])
})

test('upgrading a Generator saves medallions on rooms that reach the cap through power', () => {
  const board = editTile(poweredBranch(), 74, null)
  board[77] = tile('garrison', 3)
  const plan = solve(board, [], Array(4).fill('upgrade'))
  assert.deepEqual(plan.spend, [
    { i: 75, n: 0 },
    { i: 57, n: 1 },
  ])
  for (const i of [48, 49, 59]) {
    assert.equal(plan.board[i].t, 3)
    assert.ok(!plan.board[i].upgraded)
  }
  const lost = editTile(plan.board, 75, null)
  assert.equal(lost[48].t, 2)
  assert.equal(lost[57].t, 2)
  assert.ok(lost[57].upgraded)
})

test('a spent device downgrades its neighbors even when a Path replaces it', () => {
  const board = start()
  board[67] = tile('sacrifice', 3)
  board[66] = tile('thaumaturge', 3)
  board[68] = tile('corruption', 2)
  const result = afterRun(board, { used: [67] })
  assert.equal(result.board[67].id, 'path')
  assert.equal(result.board[66].t, 1)
  assert.equal(result.board[68].t, 1)
  assert.equal(board[66].t, 3)
})

test('only confirmed corrections count toward farming history and protected rooms lose only the lock', () => {
  const state = { ...initial(), phase: 'plan' }
  state.board[67] = tile('reward')
  state.board[58] = tile('path')
  state.board[75] = tile('spymaster')
  state.board[77] = { ...tile('garrison'), locked: true }
  Object.assign(state, trackTurn(state, state.board, false))
  const loaded = restore(JSON.stringify(state))
  const draft = runLayout(loaded)
  assert.deepEqual(draft.board[67], { ...tile('path', 1, 5), converted: true })
  assert.equal(draft.board[77].locked, false)
  assert.equal(loaded.board[77].locked, true)
  loaded.run = amendRun(loaded.run, draft.board, 67, draft.original[67])
  loaded.run = amendRun(loaded.run, draft.board, 75, null)
  const resumed = restore(JSON.stringify(loaded))
  const corrected = runLayout(resumed)
  assert.deepEqual(corrected.changes, [75])
  assert.equal(corrected.board[67].id, 'reward')
  assert.deepEqual(resumed.farm.history, [])
  Object.assign(resumed, completeRun(resumed, corrected.board))
  assert.deepEqual(resumed.farm.history, [{ before: 2, sent: 2, kept: 1 }])
  assert.deepEqual(finishRun(resumed), {})
})

test('the Architect can be skipped and a confirmed kill with no reward still prompts for relocation', () => {
  const state = { ...initial(), phase: 'plan', rush: true }
  state.board[67] = tile('architect')
  state.run = { ...beginRun(state.board), step: 'update' }
  assert.equal(runLayout(restore(JSON.stringify(state))).board[67].id, 'architect')
  state.encounter = newEncounter('console', state.atlasReady)
  Object.assign(state, applyEncounter(state, state.board))
  assert.ok(runLayout(state).needsArchitect)
  assert.deepEqual(state.run.rewards, [])
})

test('a console opened in Plan expires the hand once and excludes a new vault from room counts', () => {
  for (const confirmed of [false, true]) {
    const state = { ...initial(), phase: 'plan', turn: 4, turnStart: 0, hand: [tile('vault')] }
    state.board[67] = tile('architect')
    state.board[75] = tile('garrison')
    if (confirmed) Object.assign(state, submitHand(state, state.board))
    state.encounter = newEncounter('console', state.atlasReady)
    state.encounter.cards = [{ id: 'reward' }]
    state.encounter.tiles = [77]
    const plan = encounterPlan(state.board, state.encounter, false)
    assert.equal(state.hand.length, confirmed ? 0 : 1)
    Object.assign(state, applyEncounter(state, plan.board))
    assert.deepEqual(state.hand, [])
    assert.equal(state.turn, 5)
    assert.equal(state.turnStart, null)
    assert.deepEqual(state.pending, { before: 0, sent: 1 })
    const draft = runLayout(state)
    assert.ok(reachable(draft.board).has(77))
    assert.equal(draft.board[77].id, 'reward')
    state.run = amendRun(state.run, draft.board, 0, tile('architect'))
    Object.assign(state, completeRun(state, runLayout(state).board))
    assert.equal(state.turn, 5)
    assert.deepEqual(state.farm.history, [{ before: 0, sent: 1, kept: 1 }])
  }
})

test('Zantipi tops up a farm on the turn it reaches the target and keeps spare copies', () => {
  const state = {
    ...initial(),
    inventory: ['waystone', 'upgrade', 'waystone', 'waystone'],
    hand: [tile('alchemy')],
    farm: { ...defaultFarm, target: 1 },
    waystones: { active: 6, target: 8, remaining: 3 },
  }
  const plan = calculatePlan(state)
  const result = medallionUse(state, plan)
  assert.equal(result.waystone.use, 2)
  assert.deepEqual(result.inventory, ['waystone'])
  const run = recordPlan(state, plan)
  assert.deepEqual(run.inventory, ['waystone'])
  assert.deepEqual(run.waystones, { active: 8, target: 8, remaining: 2 })
  assert.equal(run.board[plan.moves[0].i].upgraded, true)
  assert.equal(state.waystones.active, 6)
  assert.equal(state.inventory.length, 4)
  Object.assign(state, run, completeRun({ ...state, ...run }, run.board))
  assert.equal(medallionUse(state, calculatePlan(state)).waystone.use, 0)
})

test('Zantipi waits for consent and a regular run with bonus rooms', () => {
  const state = { ...initial(), inventory: ['waystone'], farm: { ...defaultFarm, target: 1 } }
  state.board[67] = tile('commander')
  const next = () => recordPlan(state, calculatePlan(state))
  assert.deepEqual(next().inventory, ['waystone'])
  state.waystones.target = 1
  assert.deepEqual(next().inventory, [])
  state.farm = defaultFarm
  assert.deepEqual(next().inventory, [])
  state.farm = { ...defaultFarm, target: 1 }
  state.board[75] = tile('architect')
  assert.deepEqual(next().inventory, ['waystone'])
  state.rush = true
  assert.deepEqual(next().inventory, ['waystone'])
  state.rush = false
  for (let i = 4; i <= 67; i += 9) state.board[i] = tile('path')
  state.board[75] = tile('access')
  state.board[77] = tile('commander')
  assert.equal(next().run.step, 'atziri')
  assert.deepEqual(next().inventory, ['waystone'])
})

test('one modifier expires per ten openings, including Rush and excluding redraws and run edits', () => {
  let state = {
    ...initial(),
    rush: true,
    phase: 'plan',
    inventory: ['waystone', 'reroll'],
    hand: [tile('vault')],
  }
  state.waystones = { active: 4, target: 6, remaining: 10 }
  state.board[0] = tile('architect')
  for (let i = 0; i < 9; i++) {
    Object.assign(state, submitHand(state, state.board))
    Object.assign(state, completeRun(state, state.board))
  }
  assert.deepEqual(state.waystones, { active: 4, target: 6, remaining: 1 })
  state.hand = [tile('vault')]
  Object.assign(state, recordPlan(state, calculatePlan(state), true))
  assert.deepEqual(state.inventory, ['waystone'])
  assert.equal(state.waystones.remaining, 1)
  state = restore(JSON.stringify(state))
  Object.assign(state, recordPlan(state, calculatePlan(state)))
  assert.deepEqual(state.waystones, { active: 3, target: 6, remaining: 10 })
  Object.assign(state, completeRun(state, state.board))
  assert.equal(state.waystones.remaining, 10)
  state.board[0] = null
  state.board[67] = tile('architect')
  state.encounter = newEncounter('console')
  Object.assign(state, applyEncounter(state, state.board))
  assert.equal(state.waystones.remaining, 9)
})

test('old and invalid modifier settings cannot spend inventory or erase a layout', () => {
  const data = demo()
  for (const waystones of [
    undefined,
    null,
    { active: -1, target: '8' },
    { active: 14, target: 8.1, remaining: 11 },
  ]) {
    const loaded = restore(JSON.stringify({ ...data, waystones, recovering: true }))
    assert.deepEqual(loaded.waystones, { active: 0, target: 0, remaining: 10 })
    assert.equal(loaded.recovering, false)
    assert.deepEqual(
      loaded.board,
      data.board.map((room) => room && { locked: false, ...room }),
    )
  }
})

test('the console uses only the marked slots and never spends medallions during a run', () => {
  const board = start()
  board[67] = tile('architect')
  const event = newEncounter('console')
  event.cards = ['access', 'reward', 'augments'].map((id) => ({ id }))
  event.tiles = [0]
  const state = { ...initial(), board, encounter: event, inventory: ['reward', 'extra'] }
  const advice = () => roomMedallions(state, encounterPlan(board, event, false))
  assert.deepEqual(advice(), [])
  assert.equal(encounterPlan(board, event, false).moves.length, 1)
  event.tiles.push(1)
  event.tiles.push(2)
  assert.deepEqual(advice(), [])
  assert.deepEqual(
    encounterPlan(board, event, false).moves.map((m) => m.card.id),
    ['access'],
  )
  assert.equal(encounterPlan(board, { ...event, picks: [1, 2] }, false).moves.length, 3)
  event.cards.pop()
  assert.deepEqual(advice(), [])
  event.area = 'Present'
  assert.deepEqual(advice(), [])
})

function longRoad() {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 22, 13, 75, 74, 73, 72, 77, 78, 79, 80, 63, 54])
    board[i] = tile('path')
  board[39] = tile('architect')
  return board
}

test('recovery weighs Path use against the target and actual growth', () => {
  const board = longRoad()
  assert.equal(recoveryPlan(start()), null)
  assert.equal(recoveryPlan(demo().board), null)
  assert.equal(recoveryPlan(board).action, 'rush')
  assert.equal(recoveryPlan(board, { ...defaultFarm, target: 20 }), null)
  const history = Array(3).fill({ before: 1, sent: 2, kept: 1 })
  assert.equal(recoveryPlan(board, { ...defaultFarm, target: 20, history }).action, 'rush')
  assert.equal(recoveryPlan(board, { ...defaultFarm, target: 80 }).action, 'goal')
  board[4] = tile('commander', 3)
  assert.equal(recoveryPlan(board, { ...defaultFarm, target: 1 }), null)
  board[4] = null
  board[12] = tile('access')
  assert.equal(royalAtRisk(board), true)
  assert.equal(recoveryPlan(board), null)
})

test('crowded farms can grow in place, while Rush still spends a Path to reach the boss', () => {
  const board = longRoad()
  board[39] = null
  board[38] = tile('architect')
  const hand = [tile('path')]
  assert.deepEqual(solve(board, hand, []).moves, [])
  assert.equal(solve(board, [tile('alchemy')], []).moves.length, 1)
  const boss = rushPlan(board, hand, [])
  assert.equal(boss.route.ready, true)
  assert.equal(boss.moves[0].i, 39)
  board[38] = tile('commander', 3)
  assert.equal(solve(board, hand, []).moves[0].i, 39)
})

test('farming stops adding empty stretches when only Path cards arrive', () => {
  let board = start()
  for (let n = 0; n < 6; n++) board = solve(board, [tile('path')], []).board
  assert.equal(board.filter(Boolean).length, 4)
  assert.equal(solve(board, [tile('generator')], []).moves.length, 1)
})

test('a temporary rush resumes farming from survivors, preserving the target, inventory and pace', () => {
  const state = restore(
    JSON.stringify({
      ...initial(),
      board: longRoad(),
      phase: 'plan',
      rush: true,
      recovering: true,
      inventory: ['upgrade'],
      farm: { ...defaultFarm, target: 55 },
    }),
  )
  Object.assign(state, recordPlan(state, calculatePlan(state)))
  assert.equal(state.run.step, 'architect')
  state.run.architectDefeated = true
  const less = state.board.slice()
  less[39] = null
  less[1] = tile('architect')
  const continued = { ...state, ...completeRun(state, less) }
  assert.equal(continued.recovering, true)
  assert.equal(continued.rush, true)
  for (const i of [75, 74, 73, 72, 77, 78, 79, 80, 63, 54]) less[i] = null
  const done = { ...state, ...completeRun(state, less) }
  assert.equal(done.rush, false)
  assert.equal(done.recovering, false)
  assert.equal(done.farm.target, 55)
  assert.deepEqual(done.farm.history, [])
  assert.deepEqual(done.inventory, ['upgrade'])
  assert.equal(done.board[67].id, 'path')
  assert.equal(calculatePlan({ ...done, hand: [tile('alchemy')] }).moves.length, 1)
  const manual = { ...state, recovering: false }
  assert.equal({ ...manual, ...completeRun(manual, less) }.rush, true)
})

function convertedRoads() {
  const board = start()
  for (const [i, mask] of [
    [67, 15],
    [58, 15],
    [49, 7],
    [40, 13],
    [31, 15],
    [22, 15],
  ])
    board[i] = tile('path', 1, mask)
  board[13] = board[11] = tile('alchemy', 3)
  board[2] = board[12] = tile('thaumaturge')
  board[14] = tile('armoury')
  board[28] = tile('architect')
  board[35] = tile('gems')
  board[8] = tile('access')
  board[73] = tile('reward')
  board[66] = tile('commander', 2)
  board[68] = tile('commander')
  board[69] = tile('garrison', 2)
  return afterRun(board, { used: [11, 13] }).board
}

test('four-way Paths match all twelve highlighted tiles after two labs become Paths', () => {
  const board = convertedRoads()
  assert.deepEqual(board[11], { ...tile('path', 1, 3), converted: true })
  assert.deepEqual(board[13], { ...tile('path', 1, 14), converted: true })
  const spots = (mask) =>
    [...options(board, reachable(board))]
      .filter(([i, near]) => eligible(board, i, tile('path', 1, mask), near))
      .map(([i]) => coord(i))
      .sort()
  const left = ['D3', 'D4', 'D5', 'D6', 'D7', 'D9']
  const right = ['F3', 'F4', 'F5', 'F6', 'F7', 'F9']
  for (const mask of [15, 14, 11, 10]) assert.deepEqual(spots(mask), [...left, ...right])
  for (const mask of [3, 6, 7]) assert.deepEqual(spots(mask), left)
  for (const mask of [9, 12, 13]) assert.deepEqual(spots(mask), right)
  assert.deepEqual(spots(5), [])
  assert.equal(eligible(board, 4, tile('surgeon'), [13]), true)
  board[13] = tile('path', 1, 14)
  board[11] = tile('path', 1, 3)
  assert.deepEqual(spots(15), ['B2', 'C3', ...left, 'E1', ...right])
})

test('Rush can finish through E1 with rooms when neither Path card can start there', () => {
  const board = convertedRoads()
  const hand = [
    tile('surgeon'),
    tile('smithy'),
    tile('garrison'),
    tile('synth'),
    tile('path'),
    tile('path', 1, 11),
  ]
  const inventory = ['add:garrison', 'add:surgeon', 'add:synth', 'reroll', 'upgrade', 'add:commander']
  const plan = rushPlan(board, hand, inventory, 4)
  assert.equal(plan.route.ready, true)
  assert.equal(plan.reroll, false)
  assert.deepEqual(
    plan.moves.map(({ i }) => coord(i)),
    ['E1', 'F1', 'G1', 'H1'],
  )
  assert.ok(plan.moves.every(({ index }) => plan.cards[index].id !== 'path'))
  assert.equal(beginRun(plan.board).step, 'atziri')
  for (const result of [solve(board, hand, inventory), future(board)]) {
    const moves = result.moves?.map(({ i, index }) => ({ i, card: result.cards[index] })) ?? result.steps
    assert.ok(!moves.some(({ card, i }) => card.id === 'path' && [4, 10, 20].includes(i)))
  }
})

test('former rooms stay traversable through edits and reloads without supporting new Paths or Generators', () => {
  const state = { ...initial(), phase: 'plan' }
  state.board[67] = tile('armoury')
  state.run = amendRun(beginRun(state.board), state.board, 67, tile('path'))
  Object.assign(state, completeRun(state, runLayout(state).board))
  const saved = restore(JSON.stringify(state))
  const board = editTile(saved.board, 67, tile('path', 1, 5))
  assert.equal(board[67].converted, true)
  assert.ok(reachable(board).has(67))
  assert.equal(eligible(board, 58, tile('path'), [67]), false)
  assert.equal(eligible(board, 58, tile('generator'), [67]), false)
  board[66] = tile('path')
  board[57] = tile('path')
  assert.equal(eligible(board, 58, tile('path', 1, 10), [57, 67]), true)
  assert.equal(eligible(board, 58, tile('path', 1, 5), [57, 67]), false)
  assert.equal(eligible(board, 58, tile('generator'), [57, 67]), true)
})

test('a Path wall blocks Generator power in either direction', () => {
  const board = start()
  board[75] = tile('generator')
  board[67] = tile('path')
  board[57] = tile('smithy')
  const closed = place(board, 66, tile('path', 1, 10))
  assert.equal(linked(closed, 66).includes(75), false)
  assert.equal(linked(closed, 75).includes(66), false)
  assert.equal(closed[57].t, 1)
  const open = place(board, 66, tile('path', 1, 14))
  assert.ok(linked(open, 66).includes(75))
  assert.equal(open[57].t, 2)
})

test('Synthflesh can convert a Legion Barracks without a neighboring Spymaster', () => {
  const board = start()
  board[67] = tile('legion', 2)
  board[49] = tile('architect')
  const lab = tile('synth')
  assert.equal(eligible(board, 58, lab, [67]), true)
  const plan = rushPlan(board, [lab], [])
  assert.equal(plan.route.ready, true)
  assert.equal(plan.board[67].id, 'transcendent')
  board[66] = tile('spymaster')
  assert.equal(eligible(board, 58, lab, [67]), false)
})

test('a single empty tile can still require a detour', () => {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  board[13] = tile('golem')
  board[5] = tile('corruption')
  board[6] = tile('access')
  assert.equal(bossRoute(board).detour, true)
  assert.equal(rushPlan(board, [tile('smithy')], []).route.ready, false)
  board[5] = tile('golem')
  assert.equal(bossRoute(board).detour, false)
  assert.equal(rushPlan(board, [tile('smithy')], []).route.ready, true)
})

test('the console changes the currency slot to keep Royal Access safe without spending Estazunti', () => {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  board[75] = tile('architect')
  const event = {
    ...newEncounter('console', true),
    cards: [{ id: 'access' }, { id: 'reward' }],
    tiles: [23, 21, 14],
  }
  const plan = encounterPlan(board, { ...event, picks: [0] }, true)
  assert.equal(plan.board[21].id, 'reward')
  assert.equal(plan.board[14].id, 'access')
  assert.equal(royalAtRisk(plan.board), false)
  assert.deepEqual(plan.moves.map((m) => m.i).sort(), [14, 21])
  event.cards = [{ id: 'reward' }, { id: 'uniques' }]
  event.tiles = [4]
  assert.equal(encounterPlan(board, event, true).moves[0].card.id, 'reward')
})

test('saved console cards share the union of previously marked tiles and recheck the placement order', () => {
  const state = {
    ...demo(),
    phase: 'plan',
    encounter: {
      kind: 'console',
      area: '75+',
      cards: [
        { id: 'gems', tiles: [0, 1] },
        { id: 'reward', tiles: [1, 2] },
      ],
      review: true,
    },
  }
  const loaded = restore(JSON.stringify(state))
  assert.deepEqual(loaded.encounter.tiles, [0, 1, 2])
  assert.deepEqual(loaded.encounter.cards, [{ id: 'gems' }, { id: 'reward' }])
  assert.equal(loaded.encounter.review, false)
  state.encounter.cards[0].tiles.push(76)
  assert.equal(restore(JSON.stringify(state)).encounter, null)
})
