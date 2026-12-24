import test from 'node:test'
import assert from 'node:assert/strict'
import {
  afterRun,
  atlasRules,
  chainFor,
  coord,
  defaultFarm,
  eligible,
  future,
  linked,
  options,
  paths,
  place,
  reachable,
  recoveryPlan,
  royalAtRisk,
  snakeGuide,
  solve,
  start,
  tile,
  turnCards,
} from './engine.mjs'
import { initial, restore, skipFight, spareMedallion } from './state.mjs'
import { calculatePlan } from './rush.mjs'
import { encounterPlan, newEncounter, canMark } from './encounters.mjs'

const state = { ...initial(), atlasReady: true }
const rules = atlasRules(state)
const supply = [
  'add:alchemy',
  'add:alchemy',
  'add:thaumaturge',
  'add:thaumaturge',
  'add:armoury',
  'add:corruption',
]
const road = [67, 66, 65, 64, 55, 46, 37, 28, 19, 10]
const bridge = [70, 61, 52, 43, 34, 25, 16]
const hand = (...ids) => ids.map((id) => tile(id))

test('with Snake off an early Full Temple keeps its bonuses and an opening for the next hand', () => {
  for (const mode of [{}, { atlasReady: true, farm: { ...defaultFarm, target: 30 } }]) {
    const setup = { ...initial(), snake: false, ...mode }
    const cards = hand('path', 'vault', 'corruption', 'corruption')
    const first = calculatePlan({ ...setup, hand: cards })
    assert.equal(first.moves.length, 4)
    assert.equal(first.board[67]?.id, 'path')
    assert.equal(first.board.filter((c) => c?.id === 'corruption').length, 2)
    assert.ok(first.board.some((c) => c?.id === 'vault'))
    const board = afterRun(first.board, atlasRules(setup)).board
    const next = hand('path', 'garrison', 'smithy', 'alchemy', 'golem', 'vault')
    const active = reachable(board)
    const open = [...options(board, active)]
    for (const card of [...next, tile('generator')])
      assert.ok(
        open.some(([i, near]) => eligible(board, i, card, near, active)),
        card.id,
      )
    const second = calculatePlan({ ...setup, board, hand: next })
    assert.equal(second.noPlacement, false)
    assert.ok(second.moves.length)
  }
})

test('Full Temple can use its last Path opening to meet the target', () => {
  const cards = hand('path', 'vault', 'corruption', 'corruption')
  const plan = solve(start(), cards, [], { ...defaultFarm, target: 3 })
  assert.deepEqual(plan.skipped, [0])
  for (const i of [67, 75, 77]) assert.ok(['vault', 'corruption'].includes(plan.board[i]?.id))
})

test('every Path shape can keep a route open around a vault and two Corruption Chambers', () => {
  for (const mask of paths) {
    const cards = [...hand('corruption', 'vault', 'corruption'), tile('path', 1, mask)]
    const { board, moves } = solve(start(), cards, [])
    assert.equal(moves.length, 4)
    const i = moves.find((m) => m.index === 3).i
    assert.ok((i === 67 && mask & 4) || (i === 75 && mask & 2) || (i === 77 && mask & 8))
    assert.ok([67, 75, 77, i - 9, i - 1, i + 1].some((j) => !board[j]))
  }
})

test('a save without a usable entrance returns to setup with the hand intact', () => {
  for (const mode of [{}, { rush: true }, { smithies: true }]) {
    for (const entrance of [null, tile('path', 1, 10), tile('path', 1, 5)]) {
      const board = start()
      board[76] = entrance
      board[32] = tile('architect')
      const saved = { ...state, ...mode, board, phase: 'plan', hand: hand('smithy'), inventory: ['upgrade'] }
      const loaded = restore(JSON.stringify(saved))
      assert.equal(loaded.phase, entrance?.mask === 5 ? 'plan' : 'setup')
      assert.equal(loaded.board[32].id, 'architect')
      assert.equal(loaded.hand[0].id, 'smithy')
      assert.deepEqual(loaded.inventory, saved.inventory)
    }
  }
})

function play(board, cards, inventory = []) {
  const plan = calculatePlan({ ...state, board, hand: cards, inventory })
  const used = new Set()
  let current = board
  for (const { i, index } of plan.moves) {
    const card = plan.cards[index]
    assert.ok(!used.has(index))
    used.add(index)
    const active = reachable(current)
    const near = options(current, active).get(i)
    assert.ok(near && eligible(current, i, card, near), card.id + ' at ' + coord(i))
    current = place(current, i, card, 4)
    const next = reachable(current)
    assert.ok(next.has(i) && [...active].every((j) => next.has(j)))
  }
  assert.ok(!royalAtRisk(current))
  return plan
}
function outerChain() {
  let board = start()
  board[32] = tile('architect')
  for (const ids of [
    Array(5).fill('path'),
    Array(5).fill('path'),
    ['armoury', 'garrison', 'spymaster', 'garrison', 'armoury', 'garrison'],
    ...Array(2).fill(['smithy', 'golem', 'smithy', 'golem', 'smithy', 'golem']),
    ...Array(2).fill(['commander', 'garrison', 'commander', 'garrison', 'commander', 'garrison']),
    ['armoury'],
  ]) {
    const plan = play(board, hand(...ids))
    assert.deepEqual(plan.skipped, [])
    board = afterRun(plan.board, rules).board
  }
  return board
}
function removeRoad(board) {
  for (const i of road.toReversed()) {
    board = afterRun(board, { ...rules, edits: { [i]: null } }).board
    assert.ok(reachable(board).has(69))
  }
  return board
}
const outer = outerChain()
const edge = removeRoad(outer)
const joined = play(edge, hand('sacrifice'), supply)
const turn = play(joined.board, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy'))
const finished = play(
  turn.board,
  hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'),
).board

test('the connection hint counts cards in hand, medallions and rooms already in place', () => {
  const saved = { ...state, inventory: supply, phase: 'plan' }
  assert.equal(snakeGuide(edge, saved).label, '生贄の間を待つ')
  const ready = { ...saved, hand: hand('sacrifice') }
  assert.equal(snakeGuide(edge, ready).label, 'H2までのチェーンを完成させる')
  const short = snakeGuide(edge, { ...ready, inventory: supply.slice(1) })
  assert.match(short.detail, /錬金術研究所/)
  assert.doesNotMatch(short.detail, /Sacrificial Chamber/)
  const partial = edge.slice()
  for (const i of bridge.slice(0, 4)) partial[i] = joined.board[i]
  assert.doesNotMatch(snakeGuide(partial, state).detail, /Sacrificial Chamber/)
})

test('only Snake reserves the road and the room target never disables it', () => {
  const board = start()
  board[67] = tile('architect')
  const offer = { ...newEncounter('console', true), tiles: [75, 77], cards: hand('reward') }
  const pick = (target, mode = {}) =>
    encounterPlan(board, offer, true, false, atlasRules({ ...state, ...mode }), { ...defaultFarm, target })
      .moves[0].i
  assert.equal(pick(50), 77)
  assert.equal(pick(20), 77)
  assert.equal(pick(50, { smithies: true }), 75)
  assert.equal(pick(50, { snake: false }), 75)
})

test('builds both arms, then uses six stored cards for the seven-room connection', () => {
  assert.equal(outer[1].id, 'armoury')
  assert.equal(outer[2].id, 'legion')
  assert.equal(outer[4].id, 'legion')
  assert.ok(road.every((i) => outer[i].id === 'path'))
  assert.equal(edge[69].id, 'armoury')
  assert.equal(spareMedallion({ ...state, board: edge, inventory: supply }), null)
  for (let n = 0; n < supply.length; n++) {
    const short = supply.filter((_, k) => k !== n)
    const waiting = play(edge, hand('sacrifice'), short)
    assert.ok(bridge.every((i) => !waiting.board[i]))
    assert.deepEqual(waiting.spend, [])
    const complete = play(edge, hand('sacrifice', supply[n].slice(4)), short)
    assert.deepEqual(
      complete.moves.map((m) => m.i),
      bridge,
    )
    assert.equal(complete.spend.length, 5)
  }
  assert.deepEqual(
    joined.moves.map((m) => m.i),
    bridge,
  )
  assert.deepEqual(joined.spend.map((m) => m.n).sort(), [0, 1, 2, 3, 4, 5])
  assert.deepEqual(
    [70, 25].map((i) => joined.board[i].t),
    [2, 2],
  )
  assert.equal(finished[31].id, 'alchemy')
  assert.equal(reachable(finished).size, 51)
  assert.ok(skipFight(finished, state, 'architect'))
  assert.ok(!skipFight(finished, { ...state, rush: true }, 'architect'))
  assert.ok(
    [...reachable(finished)].every((i) => linked(finished, i).length === ([32, 76].includes(i) ? 1 : 2)),
  )
})
test('a finished chain keeps its full entrance-to-Architect distance in plans and previews', () => {
  const board = structuredClone(finished)
  const plan = play(board, hand('path', 'path', 'garrison', 'commander', 'alchemy', 'thaumaturge'), [
    'upgrade',
    'upgrade',
  ])
  for (const next of [plan.board, future(board, { ...defaultFarm, target: 60 }, rules).board]) {
    const distance = new Map([[76, 0]])
    for (const [i, n] of distance)
      for (const j of linked(next, i)) if (!distance.has(j)) distance.set(j, n + 1)
    assert.equal(distance.get(32), 50)
  }
  for (const i of [70, 25]) assert.equal(plan.board[i].t, 2)
  assert.deepEqual(board, finished)
})
test('all single breaks in a 49-room chain recover with a replacement and two four-way Paths', () => {
  const cut = finished.flatMap((c, i) => (c && ![32, 76].includes(i) ? [i] : []))
  assert.equal(cut.length, 49)
  for (const i of cut) {
    const broken = afterRun(finished, { ...rules, edits: { [i]: null } }).board
    assert.ok(!reachable(broken).has(32))
    const id = finished[i].id === 'legion' ? 'garrison' : finished[i].id
    const plan = play(broken, hand(id, 'path', 'path'))
    assert.ok(reachable(plan.board).has(32), coord(i))
    assert.ok(
      cut.every((j) => j === i || reachable(plan.board).has(j)),
      coord(i),
    )
  }
})

test('temporary Paths can only be sacrificed when offered and the chain survives', () => {
  const board = play(outer, hand('sacrifice'), supply).board
  const offer = { ...newEncounter('altar', true), tiles: [10, 76, 0] }
  assert.ok(canMark(board, 'altar', 10))
  assert.ok(!canMark(board, 'altar', 76))
  const proposal = encounterPlan(board, offer, true)
  assert.deepEqual(
    proposal.moves.map((m) => m.i),
    [10],
  )
  assert.equal(proposal.board[43].t, 2)
  assert.equal(proposal.board[10], null)
  const broken = board.slice()
  broken[0] = null
  assert.deepEqual(encounterPlan(broken, offer, true).moves, [])
  assert.ok(!canMark({ ...board, 10: { ...board[10], converted: true } }, 'altar', 10))
})

test('an old invalid medallion does not erase a temple or create a Sacrificial Chamber', () => {
  const inventory = ['add:sacrifice', 'add:armoury', 'reroll']
  const restored = restore(JSON.stringify({ ...state, phase: 'review', board: edge, inventory }))
  assert.deepEqual(restored.inventory, ['add:armoury', 'reroll'])
  assert.equal(restored.phase, 'plan')
  assert.equal(restored.board[69].id, 'armoury')
  assert.deepEqual(
    turnCards([], inventory).map((c) => c.id),
    ['armoury'],
  )
})

test('a poor opening can earn loot without occupying the entrance to the chain', () => {
  const board = start()
  board[37] = tile('architect')
  const plan = play(board, hand('vault', 'armoury', 'synth', 'synth'), [
    'lock',
    'upgrade',
    'extra',
    'lock',
    'upgrade',
  ])
  assert.equal(plan.board[77].id, 'vault')
  assert.equal(plan.board[67], null)
  assert.equal(plan.board[75], null)
  assert.equal(play(plan.board, hand('path')).board[67].id, 'path')
  const slow = { ...defaultFarm, history: Array(3).fill({ before: 0, sent: 0, kept: 0 }) }
  const skip = solve(start(), hand('commander', 'armoury'), [], defaultFarm, rules)
  assert.equal(skip.moves.length, 0)
  assert.equal(skip.noPlacement, false)
  assert.ok(!solve(start(), hand('commander', 'armoury'), [], slow, rules).board[77])
  assert.equal(solve(start(), hand('vault'), [], slow, rules).board[77].id, 'vault')
})

test('the same Path count can be temporary access or a reason to clear space', () => {
  const board = start()
  for (const i of road) board[i] = tile('path')
  const farm = { ...defaultFarm, history: Array(3).fill({ before: 0, sent: 0, kept: 0 }) }
  assert.equal(recoveryPlan(board, farm, rules), null)
  const crowded = start()
  for (const i of [67, 58, 49, 40, 31, 22, 13, 4, 75, 77]) crowded[i] = tile('path')
  assert.equal(recoveryPlan(crowded, farm, rules)?.action, 'rush')
  assert.equal(snakeGuide(crowded, { ...state, rush: true }), null)
  assert.equal(snakeGuide(crowded, { ...state, smithies: true }), null)
  assert.equal(snakeGuide(crowded, { ...state, snake: false }), null)
})

test('every Path mask respects the entrance and an established alternative route', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31]) board[i] = tile('path')
  board[30] = tile('garrison')
  board[29] = tile('commander')
  board[28] = tile('garrison')
  board[27] = tile('architect')
  for (const mask of paths) {
    const entry = play(start(), [tile('path', 1, mask)])
    if (mask & 4) assert.equal(entry.board[67]?.mask, mask)
    else assert.equal(entry.board[67], null)
    for (const mode of [{}, { smithies: true }, { rush: true }]) {
      const hand = [tile('path', 1, mask), tile('garrison'), tile('smithy')]
      const plan = calculatePlan({ ...state, board, hand, ...mode })
      const active = reachable(plan.board)
      assert.ok([...reachable(board)].every((i) => active.has(i)))
      for (const { index, i } of plan.moves)
        if (index === 0) {
          assert.ok([i - 9, i + 1, i + 9, i - 1].some((j, n) => board[j]?.id === 'path' && mask & (1 << n)))
        }
    }
  }
})

test('Smithies puts a paying forge ahead of two tier II rooms on an established layout', () => {
  for (const mask of [5, 15]) {
    const board = start()
    board[67] = tile('path', 1, mask)
    board[58] = { ...tile('path', 1, 5), converted: true }
    board[57] = tile('smithy')
    board[68] = tile('commander')
    for (const cards of [hand('smithy', 'golem', 'generator'), hand('generator', 'golem', 'smithy')]) {
      const plan = calculatePlan({ ...state, smithies: true, board, hand: cards })
      assert.equal(plan.board.filter((c) => c?.id === 'smithy' && c.t === 3).length, mask === 5 ? 1 : 2)
      assert.ok(
        [...options(plan.board, reachable(plan.board))].some(([i, near]) =>
          eligible(plan.board, i, tile('path'), near),
        ),
      )
    }
  }
})

test('extra supports cannot replace a tier IV medallion', () => {
  for (const upgraded of [false, true]) {
    const board = start()
    board[40] = { ...tile('commander'), upgraded }
    for (const i of [31, 39, 41]) board[i] = tile('garrison')
    assert.equal(place(board, 49, tile('garrison'), 4)[40].t, upgraded ? 4 : 3)
    const works = start()
    works[67] = tile('path')
    works[58] = { ...tile('golem'), upgraded }
    for (const i of [66, 68]) works[i] = tile('generator')
    assert.equal(place(works, 75, tile('generator'), 4)[58].t, upgraded ? 4 : 3)
  }
})

test('ordinary losses keep both the opening and the finished chain intact', () => {
  const board = start()
  board[32] = tile('architect')
  for (const i of [67, 66, 65, 64]) board[i] = tile('path')
  const cards = hand('alchemy', 'garrison', 'commander', 'path', 'spymaster')
  const history = [5, 6, 7].map((before) => ({ before, sent: before + 3, kept: before + 1 }))
  const farm = { ...defaultFarm, history }
  const growing = solve(board, cards, [], defaultFarm, rules)
  const repairing = solve(board, cards, [], farm, rules)
  assert.equal(growing.board[55].id, 'path')
  assert.equal(repairing.board[55].id, 'path')
  assert.equal(snakeGuide(repairing.board, { ...state, farm }).label, 'B1へ向けて建てる')
  assert.ok(skipFight(finished, { ...state, farm }, 'architect'))
})

function distance(board, boss) {
  const seen = new Map([[76, 0]])
  for (const [i, n] of seen) for (const j of linked(board, i)) if (!seen.has(j)) seen.set(j, n + 1)
  return seen.get(boss)
}

function flip(board) {
  return board.map((_, i) => board[i + 8 - 2 * (i % 9)])
}

test('a D4 Architect keeps the B1 opening while an established mirrored chain can still finish', () => {
  let board = start()
  board[30] = tile('architect')
  assert.equal(snakeGuide(board, state).label, 'B1へ向けて建てる')
  const opening = play(board, Array(5).fill(tile('path')))
  assert.deepEqual(
    opening.moves.map((m) => coord(m.i)),
    ['E8', 'D8', 'C8', 'B8', 'B7'],
  )
  board = flip(edge)
  assert.equal(
    snakeGuide(board, { ...state, hand: hand('sacrifice'), inventory: supply }).label,
    'B2までのチェーンを完成させる',
  )
  const connection = play(board, hand('sacrifice'), supply)
  assert.deepEqual(
    connection.moves.map((m) => coord(m.i)),
    ['B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2'],
  )
  const inner = play(connection.board, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy'))
  const result = play(
    inner.board,
    hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'),
  )
  assert.equal(distance(result.board, 30), 50)
  assert.ok(skipFight(result.board, state, 'architect'))
})

function smithyChain(mirrored) {
  let board = start()
  const boss = mirrored ? 32 : 30
  board[boss] = tile('architect')
  const turn = (...ids) => {
    const plan = play(board, hand(...ids))
    assert.deepEqual(plan.skipped, [], ids.join(' '))
    board = afterRun(plan.board, rules).board
  }
  const lose = (...cells) => {
    const edits = {}
    for (const i of cells) {
      const j = mirrored ? i + 8 - 2 * (i % 9) : i
      assert.equal(board[j].id, 'path', coord(j))
      edits[j] = null
    }
    board = afterRun(board, { ...rules, edits }).board
  }
  board[67] = tile('path')
  board[mirrored ? 66 : 68] = tile('generator')
  board[mirrored ? 65 : 69] = tile('thaumaturge')
  turn('alchemy', 'armoury', 'garrison')
  assert.equal(board[mirrored ? 66 : 68].id, 'generator')
  turn('spymaster', 'garrison', 'armoury', 'smithy', 'golem', 'smithy')
  turn(...Array(6).fill('path'))
  turn(...Array(6).fill('path'))
  assert.ok(skipFight(board, state, 'architect'))
  assert.equal(recoveryPlan(board, defaultFarm, rules), null)
  turn('sacrifice', 'thaumaturge', 'alchemy', 'armoury', 'smithy', 'golem')
  turn('smithy', 'thaumaturge', 'alchemy', 'armoury', 'smithy', 'golem')
  turn('smithy', 'golem', 'smithy')
  turn('golem', 'smithy', 'golem', 'golem', 'smithy', 'golem')
  turn('smithy', 'golem', 'smithy', 'golem', 'smithy')
  assert.equal(snakeGuide(board, state).label, '失った通路は空けておく')
  const altar = encounterPlan(board, { ...newEncounter('altar', true), tiles: [49, 67] }, true)
  assert.deepEqual(
    altar.moves.map((m) => m.i),
    [49],
  )
  board = altar.board
  lose(58)
  turn('corruption')
  lose(16, 15, 14, 10, 11, 12, 13, 22)
  turn('armoury', 'garrison', 'commander', 'garrison', 'commander')
  turn('garrison', 'commander', 'garrison', 'commander', 'garrison')
  lose(31, 40)
  return board
}

test('existing Generator chains can finish in either direction', () => {
  for (const mirrored of [false, true]) {
    const board = smithyChain(mirrored)
    const boss = mirrored ? 32 : 30
    assert.equal(board.filter((c) => c?.id === 'smithy').length, 12)
    assert.equal(board.filter((c) => c?.id === 'golem').length, 10)
    assert.equal(board.filter((c) => c?.id === 'legion').length, 2)
    assert.equal(reachable(board).size, 51)
    assert.equal(distance(board, boss), 50)
    assert.equal(snakeGuide(board, state).label, 'アーキテクトを生かしておく')
    assert.ok(skipFight(board, state, 'architect'))
    assert.equal(distance(future(board, { ...defaultFarm, target: 60 }, rules).board, boss), 50)
    assert.equal(
      distance(play(board, hand('path', 'garrison', 'smithy', 'armoury', 'thaumaturge')).board, boss),
      50,
    )
  }
})

test('Generator cards in hand cannot redirect a new Snake after a reload', () => {
  const board = start()
  board[30] = tile('architect')
  board[67] = tile('path', 1, 6)
  const cards = hand('generator', 'thaumaturge', 'alchemy')
  const saved = restore(JSON.stringify({ ...state, phase: 'plan', board, hand: cards }))
  assert.equal(snakeGuide(saved.board, saved).label, 'B1へ向けて建てる')
  assert.notEqual(calculatePlan(saved).board[68]?.id, 'generator')
  for (const entry of [{ ...tile('path'), converted: true }, tile('path', 1, 5)]) {
    board[67] = entry
    const result = play(board, cards)
    assert.notEqual(result.board[68]?.id, 'generator')
    assert.notEqual(snakeGuide(board, { ...state, hand: cards }).label, 'Build toward F8')
  }
})

test('a legal single-card repair keeps all 50 steps even when spare cards offer shortcuts', () => {
  const smithies = smithyChain(false)
  for (const original of [finished, smithies, flip(finished), flip(smithies)]) {
    const boss = original.findIndex((c) => c?.id === 'architect')
    let legal = 0
    for (const [i, c] of original.entries()) {
      if (!c || i === 76 || i === boss) continue
      const b = afterRun(original, { ...rules, edits: { [i]: null } }).board
      const active = reachable(b)
      const near = options(b, active).get(i)
      const card = tile(c.id === 'legion' ? 'garrison' : c.id)
      const cards = [card, tile('path'), tile('path')]
      if (
        !near ||
        ![...cards, tile('armoury')].some(
          (x) => eligible(b, i, x, near, active) && distance(place(b, i, x, 4), boss) === 50,
        )
      )
        continue
      legal++
      const result = play(b, cards, ['upgrade', 'lock', 'add:armoury'])
      assert.equal(distance(result.board, boss), 50, coord(i) + ' to ' + coord(boss))
    }
    assert.ok(legal >= 40)
  }
})

test('a partial center road keeps the same opening in the preview and with stored cards', () => {
  const board = start()
  board[30] = tile('architect')
  for (const i of [67, 58, 49]) board[i] = tile('path')
  assert.equal(snakeGuide(board, state).label, 'B1へ向けて建てる')
  const preview = future(board, defaultFarm, rules)
  assert.equal(preview.board[1].id, 'armoury')
  const saved = { ...state, board, inventory: supply }
  assert.equal(snakeGuide(board, saved).label, 'B1へ向けて建てる')
  assert.equal(spareMedallion(saved), null)
  const opening = play(board, hand('generator', 'thaumaturge', 'alchemy'))
  assert.equal(snakeGuide(opening.board, saved).label, 'B1へ向けて建てる')
})

test('the Smithy chain reserves pairs while building and releases excess Uromoti', () => {
  const board = start()
  board[30] = tile('architect')
  board[67] = tile('path')
  board[68] = tile('generator')
  board[69] = tile('thaumaturge')
  const inventory = ['add:golem', 'add:golem', 'add:smithy', 'add:smithy', 'upgrade', 'lock']
  const saved = { ...state, board, inventory }
  assert.equal(spareMedallion(saved), null)
  assert.equal(spareMedallion({ ...saved, inventory: inventory.with(5, 'add:smithy') })?.n, 5)
  for (const mode of [{ rush: true }, { smithies: true }, { snake: false }])
    assert.equal(snakeGuide(board, { ...saved, ...mode }), null)
})

test('new and older temples start with Snake on and only the Atlas bonuses they earned', () => {
  const saved = initial()
  assert.ok(saved.snake)
  assert.equal(saved.bannerDismissed, false)
  delete saved.snake
  delete saved.bannerDismissed
  saved.board[31] = tile('architect')
  saved.hand = hand('path', 'path', 'path')
  saved.farm = { ...saved.farm, target: 20 }
  const loaded = restore(JSON.stringify(saved))
  assert.ok(loaded.snake)
  assert.equal(loaded.bannerDismissed, false)
  assert.deepEqual(atlasRules(loaded), { snake: true, fullAtlas: false, cap: 3, retention: 0 })
  const opening = calculatePlan(loaded)
  assert.deepEqual(opening.moves.map((m) => coord(m.i)), ['E8', 'D8', 'C8'])
  assert.equal(chainFor(opening.board, { ...loaded, phase: 'review' }).plan.anchor, 32)
  const flexible = restore(JSON.stringify({ ...loaded, bannerDismissed: true, snake: false, atlasReady: true }))
  assert.ok(flexible.bannerDismissed)
  assert.equal(flexible.snake, false)
  assert.equal(snakeGuide(flexible.board, flexible), null)
  assert.equal(atlasRules(flexible).cap, 4)
  assert.deepEqual(calculatePlan(flexible).moves.map((m) => coord(m.i)), ['E8'])
  assert.deepEqual(flexible.board, loaded.board)
  assert.deepEqual(flexible.hand, loaded.hand)
})

test('all central Architect positions keep the opening through the review, even with Generator cards', () => {
  for (let row = 2; row < 7; row++) {
    for (let col = 2; col < 7; col++) {
      const s = initial()
      s.board[9 * row + col] = tile('architect')
      s.hand = hand('path', 'generator', 'thaumaturge', 'alchemy', 'armoury', 'garrison')
      for (const atlasReady of [false, true]) {
        const current = { ...s, atlasReady, phase: 'plan' }
        assert.equal(snakeGuide(current.board, current).label, 'B1へ向けて建てる')
        const plan = calculatePlan(current)
        assert.equal(plan.board[67]?.id, 'path')
        const review = chainFor(plan.board, { ...current, phase: 'review' })
        assert.equal(review.plan.anchor, 32)
        assert.equal(review.plan.forges, false)
        assert.equal(review.adaptive, false)
      }
    }
  }
})

test('a temporary vault on the perimeter keeps the road open and saves the reroll for a worse hand', () => {
  for (const i of [2, 4, 27, 30, 43, 70]) {
    const s = initial()
    s.board[32] = tile('architect')
    s.board[i] = tile('reward')
    s.hand = hand('path')
    s.inventory = ['reroll']
    const plan = calculatePlan(s)
    assert.equal(plan.board[67]?.id, 'path')
    assert.equal(plan.reroll, false)
    assert.deepEqual(plan.spend, [])
    assert.equal(snakeGuide(plan.board, s).label, 'B1へ向けて建てる')
  }
})

test('keep the Architect on incidental contact and relocate when the outer arm is ready', () => {
  const board = start()
  board[20] = tile('architect')
  for (const i of road) board[i] = tile('path')
  assert.ok(reachable(board).has(20))
  assert.ok(skipFight(board, state, 'architect'))
  const relocate = outer.slice()
  relocate[32] = null
  relocate[20] = tile('architect')
  assert.equal(skipFight(relocate, state, 'architect'), false)
  assert.match(snakeGuide(relocate, state).detail, /F4とその隣接マスを開けておいてください/)
  assert.equal(skipFight(board, { ...state, rush: true }, 'architect'), false)
})

test('spare rooms leave the seven-card link and final approach playable', () => {
  const almost = outer.slice()
  almost[69] = null
  const extra = play(almost, hand('armoury', 'alchemy'))
  assert.equal(extra.board[69]?.id, 'armoury')
  assert.notEqual(extra.board[60]?.id, 'alchemy')
  const linked = play(extra.board, hand('sacrifice'), supply)
  assert.deepEqual(linked.moves.map((m) => m.i), bridge)
  const late = joined.board.slice()
  late[77] = tile('surgeon')
  const enter = play(late, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy', 'corruption'))
  assert.notEqual(enter.board[21]?.id, 'corruption')
  const end = play(enter.board, hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'))
  assert.equal(distance(end.board, 32), 50)
})

test('a missing Golem Works leaves a legal opening for the corner Smithy', () => {
  const board = outer.slice()
  for (const i of [72, 73, 74]) board[i] = null
  const open = play(board, hand('smithy'))
  assert.equal(open.board[74], null)
  const turn = play(open.board, hand('golem', 'smithy', 'smithy'))
  assert.deepEqual(turn.moves.map((m) => coord(m.i)), ['B9', 'A9', 'C9'])
})
