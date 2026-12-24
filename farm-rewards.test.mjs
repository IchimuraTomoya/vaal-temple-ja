import test from 'node:test'
import assert from 'node:assert/strict'
import {
  afterRun,
  atlasRules,
  defaultFarm,
  growthTiles,
  eligible,
  options,
  place,
  lootValue,
  reachable,
  recoveryPlan,
  solve,
  start,
  tile,
} from './engine.mjs'
import { calculatePlan } from './rush.mjs'
import {
  beginRun,
  initial,
  restore,
  roomMedallions,
  skipFight,
  spareMedallion,
  waystonePlan,
} from './state.mjs'
import { encounterPlan, newEncounter } from './encounters.mjs'

function established() {
  const board = start()
  board[75] = tile('architect')
  for (let i = 67; i >= 22; i -= 9) {
    board[i] = tile('path')
    board[i - 1] = tile('legion', 3)
    board[i + 1] = tile('garrison', 3)
  }
  return board
}

test('more packs improve a rare farm and more rare chests improve a Smithy farm', () => {
  const synergy = (a, b) => lootValue({ ...a, ...b }) - lootValue(a) - lootValue(b)
  assert.ok(synergy({ packs: 40 }, { rare: 50, rarity: 25 }) > 0)
  assert.ok(synergy({ rare: 35 }, { rareEffect: 60 }) > 0)
  assert.ok(synergy({ rareChests: 60 }, { chestRarity: 45 }) > 0)
  assert.equal(synergy({ chestRarity: 45 }, { rareEffect: 60 }), 0)
})

test('a nearby treasury or gem vault pays out before it expires', () => {
  for (const id of ['reward', 'gems']) {
    const board = start()
    board[58] = tile(id)
    assert.equal(afterRun(board).board[58].id, id)
    const plan = solve(board, [tile('smithy')], [])
    assert.deepEqual(plan.moves, [{ index: 0, i: 67 }])
    assert.ok(reachable(plan.board).has(58))
    assert.equal(afterRun(plan.board).board[58], null)
    assert.equal(afterRun(plan.board).board[67].id, 'smithy')
  }
})

test('the normal vault can survive closed or disappear in the actual loss report', () => {
  const board = start()
  board[67] = tile('vault')
  assert.equal(afterRun(board).board[67].id, 'vault')
  assert.equal(afterRun(board, { used: [67] }).board[67], null)
  assert.equal(afterRun(board, { edits: { 67: null } }).board[67], null)
})

test('leave a way out when a third Treasure Vault would seal the entrance', () => {
  const board = start()
  board[75] = board[77] = tile('vault')
  const sealed = board.slice()
  sealed[67] = tile('vault')
  assert.equal(growthTiles(sealed, reachable(sealed)).size, 0)
  const plan = solve(board, [tile('vault'), tile('garrison')], ['reroll'])
  assert.equal(plan.board[67].id, 'garrison')
  assert.ok(growthTiles(plan.board, reachable(plan.board)).size)
})

test('reroll a losing conversion and play a valuable one', () => {
  const board = start()
  board[67] = tile('garrison')
  const reroll = solve(board, [tile('synth')], ['reroll'])
  assert.equal(reroll.reroll, true)
  assert.deepEqual(reroll.moves, [])
  const keep = solve(board, [tile('spymaster')], ['reroll'])
  assert.equal(keep.reroll, false)
  assert.equal(keep.board[67].id, 'legion')
})

test('use the console early and preserve a productive farm well before the room target', () => {
  const state = { ...initial(), snake: false, inventory: ['extra', 'waystone'], waystones: { active: 0, target: 1 } }
  const board = start()
  board[58] = tile('architect')
  assert.equal(beginRun(board).step, 'update')
  const plan = solve(board, [tile('smithy')], state.inventory)
  assert.equal(beginRun(plan.board).step, 'architect')
  assert.equal(skipFight(plan.board, state, 'architect'), false)
  assert.deepEqual(roomMedallions(state, plan), [{ item: 'extra', i: 58 }])
  assert.equal(waystonePlan(state, plan).use, 0)
  const mature = { board: established() }
  assert.equal(beginRun(mature.board).step, 'architect')
  assert.equal(skipFight(mature.board, state, 'architect'), true)
  assert.deepEqual(roomMedallions(state, mature), [])
  assert.equal(waystonePlan(state, mature).use, 1)
  assert.equal(skipFight(mature.board, { ...state, rush: true }, 'architect'), false)
  assert.equal(afterRun(mature.board).board[75].id, 'architect')
  assert.equal(afterRun(mature.board, { architectDefeated: true }).board[75], null)
})

test('an established farm can collect an accessible vault without the extra fight', () => {
  const board = established()
  board[77] = tile('reward')
  assert.ok(reachable(board).has(77))
  assert.equal(skipFight(board, initial(), beginRun(board).step), true)
  const next = afterRun(board).board
  assert.equal(next[77], null)
  assert.equal(next[75].id, 'architect')
})

test('offer Royal Access on request after Atlas completion and respect a deliberate boss choice', () => {
  const board = established()
  board[13] = tile('path')
  const event = { ...newEncounter('console', true), tiles: [4], cards: [{ id: 'access' }] }
  const plan = encounterPlan(board, event, true)
  assert.equal(plan.board[4], null)
  assert.equal(plan.optional[0].i, 4)
  const state = { ...initial(), atlasReady: true }
  const picked = encounterPlan(board, { ...event, picks: [0] }, true)
  assert.equal(beginRun(picked.board).step, 'atziri')
  assert.equal(skipFight(picked.board, state, 'atziri'), false)
  board[4] = tile('access')
  assert.equal(skipFight(board, state, 'atziri'), true)
  assert.equal(skipFight(board, { ...state, rush: true }, 'atziri'), false)
  assert.equal(skipFight(board, initial(), 'atziri'), false)
})

test('a crowded temple with productive rooms gets a repair recommendation instead of a boss clear', () => {
  const board = start()
  for (let i = 0; i < 81; i++) if (i % 9 >= 1 && i % 9 <= 4) board[i] = tile('path')
  const rules = atlasRules({ atlasReady: true })
  assert.equal(recoveryPlan(board, defaultFarm, rules).action, 'rush')
  for (let i = 67; i >= 22; i -= 9) board[i + 1] = tile('legion', 3)
  assert.equal(recoveryPlan(board, defaultFarm, rules).action, 'repair')
})

function forgePlan(ids, inventory = []) {
  return { ...initial(), smithies: true, atlasReady: true, hand: ids.map((id) => tile(id)), inventory }
}

test('the same hand builds a tier IV forge or stacks monster bonuses', () => {
  const state = forgePlan(['smithy', 'golem', 'generator', 'garrison'], ['upgrade'])
  const farm = calculatePlan({ ...state, smithies: false })
  const plan = calculatePlan(state)
  assert.ok(farm.board.some((c) => c?.id === 'garrison'))
  assert.ok(!plan.board.some((c) => c?.id === 'garrison'))
  const forge = plan.board.findIndex((c) => c?.id === 'smithy')
  assert.ok(reachable(plan.board).has(forge))
  assert.equal(plan.board[forge].t, 4)
  assert.deepEqual(plan.spend, [{ i: forge, n: 0 }])
  for (const id of ['generator', 'golem']) {
    const support = plan.board.findIndex((c) => c?.id === id)
    assert.ok(support >= 0)
    assert.equal(afterRun(plan.board, { cap: 4, edits: { [support]: null } }).board[forge].t, 3)
  }
  assert.deepEqual(state.board, start())
})

test('forge upgrades wait for tier III, spare cards reroll and room medallions can complete a forge', () => {
  const lone = calculatePlan(forgePlan(['smithy'], ['upgrade']))
  assert.deepEqual(lone.spend, [])
  const redraw = calculatePlan(forgePlan(['smithy', 'golem', 'generator', 'garrison'], ['reroll', 'upgrade']))
  assert.equal(redraw.reroll, true)
  assert.deepEqual(redraw.skipped, [3])
  assert.deepEqual(redraw.spend, [])
  const plan = calculatePlan(forgePlan(['smithy'], ['add:golem', 'add:generator', 'upgrade']))
  assert.equal(plan.board.find((c) => c?.id === 'smithy').t, 4)
  assert.deepEqual(plan.spend.map((s) => s.n).sort(), [0, 1, 2])
})

test('protect the Generator that powers two upgraded Smithies', () => {
  const s = forgePlan([], ['lock'])
  s.board[67] = tile('path')
  s.board[58] = tile('generator')
  for (const i of [66, 68]) s.board[i] = { ...tile('smithy', 4), upgraded: true }
  for (const i of [65, 69]) s.board[i] = tile('golem')
  const losses = afterRun(s.board, { cap: 4, edits: { 58: null } })
  assert.deepEqual([losses.board[66].t, losses.board[68].t], [3, 3])
  const plan = calculatePlan(s)
  assert.deepEqual(plan.spend, [{ i: 58, n: 0 }])
})

test('Smithies saves core medallions and avoids a fight for unwanted offers', () => {
  const state = forgePlan([], ['extra', 'add:smithy', 'add:smithy', 'add:golem', 'add:generator', 'upgrade'])
  state.board[67] = tile('architect')
  assert.equal(skipFight(state.board, state, 'architect'), true)
  assert.deepEqual(roomMedallions(state, { board: state.board }), [])
  assert.equal(spareMedallion(state).item, 'extra')
  state.inventory[0] = 'add:golem'
  assert.equal(spareMedallion(state), null)
  assert.equal(skipFight(state.board, { ...state, smithies: false }, 'architect'), false)
})

test('reloading a forge plan keeps the strategy and older saves default to Loot', () => {
  const s = forgePlan(['smithy', 'golem'])
  assert.equal(restore(JSON.stringify(s)).smithies, true)
  delete s.smithies
  assert.equal(restore(JSON.stringify(s)).smithies, false)
  assert.equal(restore(JSON.stringify({ ...s, smithies: 'false' })).smithies, false)
})

function replayForges(state) {
  const plan = calculatePlan(state)
  let board = state.board
  const played = new Set()
  for (const { index, i } of plan.moves) {
    assert.ok(!played.has(index))
    played.add(index)
    const card = state.hand[index]
    const near = options(board, reachable(board)).get(i)
    assert.ok(near && eligible(board, i, card, near))
    board = place(board, i, card, 4)
  }
  for (const { i, n } of plan.spend) {
    assert.equal(state.inventory[n], 'upgrade')
    assert.equal(board[i].id, 'smithy')
    assert.equal(board[i].t, 3)
    assert.equal(plan.board[i].t, 4)
  }
  const exits = [...options(board, reachable(board))].filter(([i, near]) =>
    eligible(board, i, tile('path'), near),
  )
  return { plan, exits }
}

test('a shared Golem and Generator support two tier IV Smithies regardless of draw order', () => {
  for (const generator of [0, 1, 2, 3]) {
    for (const golem of [0, 1, 2, 3]) {
      if (generator === golem) continue
      const ids = Array(4).fill('smithy')
      ids[generator] = 'generator'
      ids[golem] = 'golem'
      const state = forgePlan(ids, ['upgrade', 'upgrade'])
      const { plan } = replayForges(state)
      assert.equal(plan.board.filter((c) => c?.id === 'smithy' && c.t === 4).length, 2)
      assert.equal(new Set(plan.spend.map(({ i }) => i)).size, 2)
      assert.deepEqual(
        plan.spend.map(({ n }) => n),
        [0, 1],
      )
    }
  }
})

test('a spare Path leaves power connections open after both upgrades', () => {
  for (let index = 0; index < 5; index++) {
    const ids = ['smithy', 'smithy', 'golem', 'generator']
    ids.splice(index, 0, 'path')
    const { plan, exits } = replayForges(forgePlan(ids, ['upgrade', 'upgrade']))
    assert.equal(plan.spend.length, 2)
    assert.ok(exits.length >= 2)
    assert.deepEqual(plan.skipped, [])
  }
})

test('Smithies can keep extending the same power network across four hands', () => {
  const state = forgePlan(['smithy', 'golem', 'generator', 'path'], ['upgrade'])
  for (let n = 1; n <= 4; n++) {
    const { plan, exits } = replayForges(state)
    assert.equal(plan.board.filter((c) => c?.id === 'smithy' && c.t === 4).length, n)
    assert.ok(exits.length)
    state.board = plan.board
  }
})

test('a fourth alternating forge room needs another placement connection', () => {
  const board = start()
  board[67] = tile('golem')
  board[58] = tile('smithy')
  board[49] = tile('golem')
  const smithy = tile('smithy')
  assert.equal(eligible(board, 40, smithy, [49]), false)
  for (const i of [77, 68, 59, 50, 41]) board[i] = tile('path')
  assert.equal(eligible(board, 40, smithy, options(board, reachable(board)).get(40)), true)
})
