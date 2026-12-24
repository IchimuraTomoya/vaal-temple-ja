import test from 'node:test'
import assert from 'node:assert/strict'
import { eligible, options, place, reachable, royalAtRisk, start, tile } from './engine.mjs'
import { bossRoute, calculatePlan, rushPlan } from './rush.mjs'

function approach() {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  board[4] = tile('access')
  return board
}

function checkMoves(board, plan) {
  const seen = new Set()
  for (const { i, index } of plan.moves) {
    assert.ok(!seen.has(index))
    seen.add(index)
    const card = plan.cards[index]
    const near = options(board, reachable(board)).get(i)
    assert.ok(near && eligible(board, i, card, near))
    board = place(board, i, card)
    assert.equal(royalAtRisk(board), false)
  }
  assert.deepEqual(plan.board, board)
  assert.deepEqual(plan.route, bossRoute(board))
}

test('an equally short Architect route collects Kishara’s Vault or a Lineage gem', () => {
  for (const id of ['reward', 'gems']) {
    const board = start()
    board[66] = tile('architect')
    board[58] = tile(id)
    const plan = rushPlan(board, [tile('smithy')], [])
    assert.deepEqual(plan.moves, [{ index: 0, i: 67 }])
    assert.equal(plan.route.ready, true)
    assert.ok(reachable(plan.board).has(58))
    checkMoves(board, plan)
  }
})

test('the same Atziri route favors chest rarity over XP regardless of hand order', () => {
  for (const hand of [
    [tile('synth'), tile('smithy')],
    [tile('smithy'), tile('synth')],
  ]) {
    const board = approach()
    const plan = calculatePlan({ board, hand, rush: true, inventory: [], atlasReady: true })
    assert.equal(plan.route.ready, true)
    assert.equal(plan.board[13].id, 'smithy')
    assert.equal(plan.moves.length, 1)
    checkMoves(board, plan)
  }
})

test('a single Path picks up currency on either side of an equally short Atziri route', () => {
  for (const [vault, gap] of [
    [58, 67],
    [78, 77],
  ]) {
    const board = start()
    for (const i of [75, 74, 73, 64, 55, 46, 37, 28, 19, 10, 1, 2, 3, 4]) board[i] = tile('path')
    board[68] = tile('access')
    board[vault] = tile('reward')
    const plan = rushPlan(board, [tile('path')], [])
    assert.deepEqual(plan.moves, [{ index: 0, i: gap }])
    assert.ok(reachable(plan.board).has(vault))
    assert.ok(plan.route.ready)
    checkMoves(board, plan)
  }
})

test('a spare card can bring a nearby currency chest into the same Atziri run', () => {
  const board = approach()
  board[74] = tile('reward')
  const direct = rushPlan(board, [tile('smithy')], [])
  const hand = [tile('synth'), tile('smithy'), tile('garrison')]
  const plan = rushPlan(board, hand, ['reroll', 'add:smithy'])
  assert.equal(plan.moves.length, 2)
  assert.equal(plan.moves[0].i, 13)
  assert.equal(plan.moves[1].i, 75)
  assert.equal(plan.route.ready, true)
  assert.equal(plan.route.cost, direct.route.cost)
  assert.deepEqual(plan.spend, [])
  assert.equal(plan.reroll, false)
  assert.ok(reachable(plan.board).has(74))
  checkMoves(board, plan)
})

test('a ready Rush can collect a chosen reward with one card but skips an unwanted vault or distant detour', () => {
  const board = approach()
  board[13] = tile('path')
  board[74] = tile('uniques')
  board[73] = tile('path')
  board[72] = tile('reward')
  const hand = [tile('armoury'), tile('garrison')]
  assert.deepEqual(rushPlan(board, hand, []).moves, [])
  board[74] = { ...tile('uniques'), wanted: true }
  const wanted = rushPlan(board, hand, [])
  assert.equal(wanted.moves.length, 1)
  assert.equal(wanted.moves[0].i, 75)
  assert.equal(wanted.route.ready, true)
  checkMoves(board, wanted)
})

test('a ready Rush can buff accessible chests without spending a stored card or filling unrelated slots', () => {
  const board = approach()
  board[13] = tile('path')
  const hand = [tile('synth'), tile('smithy'), tile('sacrifice')]
  assert.deepEqual(rushPlan(board, hand, []).moves, [])
  board[75] = tile('reward')
  const staged = rushPlan(board, [tile('synth')], ['add:smithy'])
  assert.deepEqual(staged.moves, [])
  assert.deepEqual(staged.spend, [])
  const buff = rushPlan(board, hand, [])
  assert.equal(buff.moves.length, 1)
  assert.ok(['smithy', 'sacrifice'].includes(hand[buff.moves[0].index].id))
  assert.equal(buff.route.ready, true)
  checkMoves(board, buff)
})

test('Rush takes only one nearby reward and prefers a currency vault over a random gem', () => {
  const board = approach()
  board[13] = tile('path')
  board[74] = tile('reward')
  board[78] = tile('gems')
  const plan = rushPlan(board, [tile('garrison'), tile('vault')], [])
  assert.equal(plan.moves.length, 1)
  assert.equal(plan.moves[0].i, 75)
  assert.ok(reachable(plan.board).has(74))
  assert.ok(!reachable(plan.board).has(78))
  checkMoves(board, plan)
})

test('the only card that can advance the boss route stays available for the boss', () => {
  const board = approach()
  board[74] = tile('reward')
  const plan = rushPlan(board, [tile('smithy')], ['add:garrison'])
  assert.deepEqual(plan.moves, [{ index: 0, i: 13 }])
  assert.deepEqual(plan.spend, [])
  assert.equal(reachable(plan.board).has(74), false)
  checkMoves(board, plan)
})

test('a side reward never takes a redraw or exposes Royal Access before E1', () => {
  const board = start()
  board[67] = tile('armoury')
  board[49] = tile('architect')
  board[74] = tile('reward')
  const hand = [tile('path', 1, 10)]
  const redraw = rushPlan(board, hand, ['reroll'])
  assert.equal(redraw.reroll, true)
  assert.deepEqual(redraw.skipped, [0])
  assert.deepEqual(redraw.moves, [])
  const spare = rushPlan(board, hand, [])
  assert.deepEqual(spare.moves, [{ index: 0, i: 75 }])
  assert.equal(spare.route.gaps.length, 1)
  checkMoves(board, spare)
  board[73] = tile('access')
  const unsafe = rushPlan(board, hand, [])
  assert.ok(!reachable(unsafe.board).has(73))
  assert.ok(!reachable(unsafe.board).has(74))
  checkMoves(board, unsafe)
})
