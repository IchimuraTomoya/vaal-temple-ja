import { minimum, paths, recordedRoom, tile } from './engine.mjs'
import { rooms, offered, medallionRooms } from './rooms.mjs'
import { medallions, runLayout } from './state.mjs'

const singleRooms = new Set(['architect', 'access', 'sacrifice'])
const inventoryItems = new Set([
  ...Object.keys(medallions).filter((key) => key !== 'add'),
  ...medallionRooms.map((id) => 'add:' + id),
])

function readTile(card, previous) {
  if (card === null) return null
  const id = card?.id
  if (typeof id !== 'string' || !Object.hasOwn(rooms, id) || id === 'sacrificial') return
  const same = previous?.id === id ? previous : null
  const t = card.t ?? same?.t ?? minimum(id)
  const mask = id === 'path' ? (card.mask ?? same?.mask) : 15
  if (!paths.includes(mask) || !Number.isInteger(t) || t < minimum(id) || t > rooms[id].max) return
  if (same) return recordedRoom({ ...same, t, mask })
  if (id === 'path' && previous) return { ...tile(id, t, mask), converted: true }
  return recordedRoom(tile(id, t, mask))
}

function readBoard(state, cells) {
  const board = state.run ? Object.assign(state.board.slice(), state.run.edits) : state.board
  const edits = {}
  const seen = new Set()
  for (const [key, card] of Object.entries(cells ?? {})) {
    const i = Number(key)
    if (!Number.isInteger(i) || i < 0 || i >= board.length || key !== String(i)) return
    const old = state.board[i]
    const previous = board[i]?.id !== card?.id && old?.id === card?.id ? old : board[i]
    const next = readTile(card, previous)
    if (i === 76 && !(next?.id === 'path' && next.mask & 4)) continue
    if (next === undefined) return
    if (singleRooms.has(next?.id)) {
      if (seen.has(next.id)) return
      seen.add(next.id)
    }
    edits[i] = next
  }
  board.forEach((card, i) => {
    if (seen.has(card?.id) && !Object.hasOwn(edits, i)) edits[i] = null
  })
  return edits
}

function updateRun(state, edits) {
  const run = { ...state.run, edits: { ...state.run.edits } }
  const retain = []
  for (const [i, card] of Object.entries(edits)) {
    const old = state.board[i]
    if (
      card?.id === old?.id &&
      card?.mask === old?.mask &&
      card?.t === old?.t &&
      card?.converted === old?.converted &&
      card?.upgraded === old?.upgraded
    ) {
      delete run.edits[i]
      if (card) retain.push(i)
    } else run.edits[i] = card
  }
  const projected = runLayout({ ...state, run }).board
  for (const i of retain) {
    const card = edits[i]
    if (projected[i]?.id !== card.id || projected[i].t !== card.t) run.edits[i] = card
  }
  return run
}

export function applyCapture(state, capture) {
  if (state.encounter || (state.run && state.run.step !== 'update')) return state
  const { board, hand, inventory } = capture
  const edits = readBoard(state, board)
  if (!edits) return state
  const hasBoard = Object.keys(edits).length > 0
  if (!hasBoard && !hand && !inventory) return state
  const next = { ...state, skipReroll: false, tryOne: false }
  if (inventory != null) {
    if (!Array.isArray(inventory) || inventory.length > 6) return state
    next.inventory = [...inventory]
    if (!next.inventory.every((k) => inventoryItems.has(k))) return state
  }
  if (state.run) next.run = updateRun(state, edits)
  else {
    next.board = Object.assign(state.board.slice(), edits)
    const ready = next.board[76]?.id === 'path' && next.board[76].mask & 4
    const missing = state.rush && !next.board.some((c) => c?.id === 'architect' || c?.id === 'access')
    next.phase = ready && !missing && (state.phase !== 'setup' || hasBoard) ? 'plan' : 'setup'
  }
  if (hand != null) {
    if (!Array.isArray(hand) || hand.length > 12) return state
    const cards = Array.from(hand, (card) => readTile(card))
    if (!cards.every((card) => offered.includes(card?.id))) return state
    const sacrifices = cards.filter((card) => card.id === 'sacrifice').length
    if (
      sacrifices > 1 ||
      (sacrifices && (next.run ? runLayout(next).board : next.board).some((c) => c?.id === 'sacrifice'))
    )
      return state
    next.hand = cards
    next.redraw = 0
  }
  return next
}
