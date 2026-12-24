import { bossRoute, calculatePlan } from './rush.mjs'
import { architect, chamber, canMark, newEncounter, pool, encounterPlan } from './encounters.mjs'
import { rooms, restricted, offered, biomes, medallionRooms } from './rooms.mjs'
import { hint, refreshHint } from './hints.mjs'
import { icon, glyph, medal } from './icons.mjs'
import {
  initial,
  beginRun,
  skipFight,
  medallionUse,
  roomMedallions,
  recordRoomMedallion,
  spareMedallion,
  waystoneSettings,
  recordPlan,
  canRecordExposedRun,
  recordExposedRun,
  runLayout,
  amendRun,
  restoreRunTile,
  completeRun,
  endsTurnAtConsole,
  applyEncounter,
  finishRun,
  restore,
  editTile,
  minimum,
  medallions,
  demo,
} from './state.mjs'
import {
  afterRun,
  atlasRules,
  device,
  coord,
  adj,
  tile,
  paths,
  pathName,
  direction,
  linked,
  reachable,
  disconnected,
  exposedRewards,
  royalAtRisk,
  atziriDoor,
  displayedTotals,
  forecast,
  recoveryPlan,
  snakeGuide,
  pace,
  validFarm,
  labels,
} from './engine.mjs'

const $ = (s) => document.querySelector(s)
const app = $('#app'),
  modal = $('#modal')
const storageKey = 'temple-solver-v1'
const undo = [],
  redo = []
const mobile = () => matchMedia('(max-width:800px)').matches
function reveal(selector) {
  if (mobile()) $(selector).scrollIntoView({ block: 'start' })
}
const roman = ['', 'I', 'II', 'III', 'IV']
const upgradeTiers = (room) => roman[room.t - 1] + ' → ' + roman[room.t]
let state = initial(),
  brush = null,
  view = 'plan',
  plan = null,
  goal = null,
  projection = null,
  adjustment = null,
  runTool = null,
  timer,
  editing = null,
  temp = null
let enlarged = false
let running = null
let worker = null
let previewTimer
function cancelCalculation() {
  if (!running) return
  worker?.terminate()
  worker = running = null
}
function calculate(kind) {
  if (running?.snapshot === state && running.kind === kind) return
  cancelCalculation()
  const job = { snapshot: state, kind }
  running = job
  const data =
    kind === 'plan'
      ? state
      : {
          ...state,
          board: plan.board,
          inventory: medallionUse(state, plan).inventory,
          hand: null,
          used: projection.used,
          architectDefeated: projection.architectDefeated,
        }
  function finish(result) {
    if (running !== job) return
    if (worker) worker.onmessage = worker.onerror = null
    running = null
    if (state !== job.snapshot) return
    if (kind === 'plan') {
      plan = result
      projection = predict()
    } else goal = result
    render()
    if (modal.open && modal.querySelector('#modifierList')) updateModifiers()
  }
  function local() {
    if (running !== job || state !== job.snapshot) return
    worker?.terminate()
    worker = null
    finish(calculatePlan(data))
  }
  try {
    worker ??= new Worker(new URL('./route.mjs', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => finish(data)
    worker.onerror = local
    worker.postMessage(data)
  } catch {
    setTimeout(local, 0)
  }
}
let storageError = false
try {
  const stored = localStorage.getItem(storageKey)
  if (stored) state = restore(stored)
} catch {
  storageError = true
}
function notify(s) {
  clearTimeout(timer)
  $('#notice').textContent = s
  timer = setTimeout(() => ($('#notice').textContent = ''), 3400)
}
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
    storageError = false
  } catch {
    storageError = true
  }
}
function change(patch, nextPlan = null, pendingPlan = null) {
  if (!patch.run || patch.run.step !== state.run?.step) runTool = null
  undo.push(state)
  if (undo.length > 80) undo.shift()
  redo.length = 0
  state = { ...state, ...patch }
  if (pendingPlan) pendingPlan.snapshot = state
  if (state.phase !== 'review') {
    state.skipReroll = false
    state.tryOne = false
  }
  view = 'plan'
  plan = nextPlan
  goal = null
  projection = plan ? predict() : null
  save()
  render()
}
function historyStep(from, to) {
  if (!from.length) return
  to.push(state)
  state = { ...from.pop(), snake: state.snake, bannerDismissed: state.bannerDismissed }
  brush = plan = goal = projection = runTool = null
  view = 'plan'
  save()
  render()
  checkArchitect()
}
const button = (action, text, cls = '', attr = '') =>
  `<button type="button" data-act="${action}" class="${cls}" ${attr}>${text}</button>`
const tool = (a, k, label, disabled = false) =>
  button(a, icon(k), 'tool', `title="${label}" aria-label="${label}" ${disabled ? 'disabled' : ''}`)
const name = (c) =>
  rooms[c.id].name +
  (c.id === 'path'
    ? (c.converted ? ' · 元は部屋 · ' : ' · ') + pathName(c.mask)
    : rooms[c.id].max > 1
      ? ' ' + roman[c.t]
      : '')
const titleOf = (k) =>
  medallions[k.split(':')[0]][0] + (k.startsWith('add:') ? ' · ' + rooms[k.slice(4)].name : '')
const percent = (n) => (n > 0 ? '+' : '') + Number(n.toFixed(1)) + '%'
const count = (b) => b.filter(Boolean).length
const locked = () => state.phase !== 'setup' && !adjustment
function predict(used = []) {
  const architectDefeated =
    beginRun(plan.board, state).step === 'architect' && !skipFight(plan.board, state, 'architect')
  return {
    ...afterRun(plan.board, { ...atlasRules(state), architectDefeated, used }),
    used,
    architectDefeated,
  }
}
function preview() {
  if (adjustment) return adjustment.board
  if (state.encounter?.review && plan) return plan.board
  if (!plan || state.phase !== 'review' || view === 'current') return state.board
  if (view === 'after') return projection.board
  return view === 'goal' && goal ? goal.board : plan.board
}
function upgradePending(i) {
  return (
    state.phase === 'review' &&
    view === 'plan' &&
    plan?.spend.some((s) => s.i === i && state.inventory[s.n] === 'upgrade')
  )
}
function rushPreview() {
  return state.phase === 'plan' && state.rush && !state.encounter && !state.run && plan?.moves.length
    ? plan
    : null
}
let previousCells = []
let previousBoard, previousMarks, previousSelection, previousRoute
const noMoves = []
const markup = new WeakMap()
function update(element, html) {
  if (markup.get(element) === html) return
  element.innerHTML = html
  markup.set(element, html)
}
function activeTool() {
  return runTool ?? (adjustment.needsArchitect ? 'move' : 'remove')
}
function mapTools() {
  const tools = [
    ['remove', icon('erase'), '削除'],
    ['path', glyph('path'), '通路'],
    ['change', icon('edit'), '編集'],
  ]
  if (state.run.architectDefeated) tools.unshift(['move', glyph('architect'), '移動'])
  return `<div class="switch runTools">${tools
    .map(([id, image, label]) =>
      button(
        'runTool:' + id,
        image + label,
        activeTool() === id ? 'active' : '',
        `aria-pressed="${activeTool() === id}"`,
      ),
    )
    .join('')}</div>`
}
function boardHeading(selection) {
  if (state.encounter) return state.encounter.review ? 'プレビュー' : selection ? 'タイルを指定' : '報酬'
  if (adjustment) return activeTool() === 'move' ? 'アーキテクトを配置' : '周回後'
  if (state.phase === 'review')
    return {
      plan: '今回のターン',
      current: '現在の配置',
      after: '周回後',
      goal: state.rush ? 'ボスルート' : '今後のルート',
    }[view]
  return 'あなたの神殿'
}
function boardAction() {
  if (state.encounter)
    return button('toCards', icon('down') + (state.encounter.review ? ' 確認' : ' カード'), 'small')
  if (adjustment) return button('toCards', icon('down') + ' 確認', 'small mobile')
  if (state.run) return ''
  return locked() ? button('edit', icon('edit') + ' 編集', 'small') : tool('reset', 'reset', '最初から')
}
function renderBoard() {
  const b = preview(),
    active = reachable(b)
  const gaps = disconnected(b, active)
  const route =
    state.rush && !state.encounter && !adjustment && state.phase !== 'setup' && view !== 'after'
      ? state.phase === 'review' && view !== 'current'
        ? plan?.route
        : (rushPreview()?.route ?? bossRoute(b))
      : null
  const outline = route?.tiles.join(',') ?? ''
  const selection = state.encounter
  const marks = state.encounter?.review
    ? plan.moves
    : plan && state.phase === 'review' && view !== 'current' && view !== 'after'
      ? view === 'goal'
        ? goal?.steps || noMoves
        : plan.moves
      : noMoves
  const cells =
    b === previousBoard &&
    marks === previousMarks &&
    selection === previousSelection &&
    previousRoute === outline
      ? previousCells
      : b.map((c, i) => {
          const order = marks.findIndex((m) => m.i === i)
          const upgrade = upgradePending(i)
          const marked = selection?.tiles.includes(i) && !state.encounter.review
          const onRoute = route?.tiles.includes(i)
          const changed = adjustment?.changes.includes(i)
          const lost = (view === 'after' && projection?.changes.includes(i)) || (changed && !c)
          const classes = [
            changed && c ? 'amended' : '',
            onRoute ? 'bossRoute' : '',
            lost ? 'lost' : '',
            marked ? 'marked' : '',
            'cell',
            c ? 'filled' : '',
            c?.id === 'path' ? 'road' : '',
            order >= 0 ? 'proposed' : '',
            upgrade ? 'upgrade' : '',
            gaps.includes(i) ? 'isolated' : '',
            c?.locked ? 'protected' : '',
          ].join(' ')
          const title =
            (order >= 0 ? '手順' + (order + 1) + ' · ' : '') +
            (upgrade ? 'アップグレード ' + upgradeTiers(c) + ' · ' : '') +
            (onRoute ? 'ボスルート · ' : '') +
            (changed
              ? lost
                ? name(adjustment.original[i]) + 'を削除 · '
                : '更新済み · '
              : lost
                ? '変化の見込み · '
                : '') +
            (marked ? '選択中 · ' : '') +
            coord(i) +
            ' · ' +
            (c ? name(c) : '空き') +
            (c?.locked ? ' · 保護中' : '') +
            (gaps.includes(i) ? ' · 未接続' : '') +
            (restricted.includes(c?.id) && !active.has(i) ? ' · 後で使うために温存' : '')
          const neighbors = c ? linked(b, i) : []
          const exits = c?.id === 'path' ? neighbors.reduce((mask, j) => mask | direction(i, j), c.mask) : 0
          const connectors = c
            ? neighbors
                .filter((j) => j > i)
                .map((j) => `<i class="link ${j === i + 1 ? 'east' : 'south'}"></i>`)
                .join('')
            : ''
          const inner = c
            ? glyph(c.id, exits) +
              (rooms[c.id].max > 1 ? `<small aria-hidden="true">${roman[c.t]}</small>` : '') +
              (c.locked ? icon('lock') : '')
            : ''
          return button(
            'cell:' + i,
            connectors +
              inner +
              (changed && !c ? icon('close') : '') +
              (marked ? '<b aria-hidden="true">✓</b>' : '') +
              (order >= 0 ? `<b data-order="${order + 1}" aria-hidden="true"></b>` : ''),
            classes,
            `aria-label="${title}" title="${title}" tabindex="${i === 76 ? 0 : -1}"`,
          )
        })
  update(
    $('.maphead'),
    `<div class="maptop"><h2>${locked() ? icon('lock') : ''}${boardHeading(selection)}</h2><div class="tools">${tool('undo', 'undo', '元に戻す', !undo.length)}${tool('redo', 'redo', 'やり直す', !redo.length)}${boardAction()}</div></div>
    ${adjustment ? mapTools() : ''}
    ${selection && !selection.review ? `<div class="markBar">${glyph(selection.kind === 'console' ? 'architect' : 'sacrificial')}<span>${selection.kind === 'console' ? 'ハイライトされたタイル' : '生贄の対象'} · ${selection.tiles.length}</span></div>` : ''}
    ${
      state.phase === 'review'
        ? `<div class="switch">${[
            ['current', '現在'],
            ['plan', '今回のターン'],
            ['after', '周回後'],
            ['goal', state.rush ? 'ボスルート' : '今後のルート'],
          ]
            .map(([v, label]) =>
              button('view:' + v, label, view === v ? 'active' : '', `aria-pressed="${view === v}"`),
            )
            .join('')}</div>`
        : ''
    }`,
  )
  update(
    $('.mapfoot'),
    `${button('zoom', icon(enlarged ? 'minus' : 'plus') + (enlarged ? '全体表示' : '拡大'), 'small', `aria-pressed="${enlarged}"`)}${gaps.length ? button('gaps', icon('info') + '未接続 ' + gaps.length, 'warning small') : `<span>${count(b)} / 81 タイル</span>`}${button('stats', icon('stats') + ' モディファイア', 'small')}`,
  )
  renderSummary(b, active)
  if (cells === previousCells) return
  if (!previousCells.length) {
    $('.grid').insertAdjacentHTML('beforeend', cells.join(''))
  } else {
    const buttons = $('.grid').getElementsByClassName('cell')
    const tabStop = $('.grid .cell[tabindex="0"]')?.dataset.act ?? 'cell:76'
    cells.forEach((html, i) => {
      if (previousCells[i] === html) return
      buttons[i].outerHTML = html
      buttons[i].tabIndex = buttons[i].dataset.act === tabStop ? 0 : -1
    })
  }
  previousCells = cells
  previousBoard = b
  previousMarks = marks
  previousSelection = selection
  previousRoute = outline
}
const steps = () =>
  `<ol class="steps">${['準備', '計画', '確認']
    .map((s, i) => {
      const diff = ['setup', 'plan', 'review'].indexOf(state.phase) - i
      return `<li ${!diff ? 'aria-current="step"' : ''} class="${diff >= 0 ? 'on' : ''}"><span>${diff > 0 ? icon('check') : i + 1}</span>${s}</li>`
    })
    .join('')}</ol>`
function picker(ids, action, current) {
  return `<div class="picker">${ids
    .map((id) => {
      const choices = action === 'special' ? state.encounter.cards : []
      const qty = choices.filter((c) => c.id === id).length
      return button(
        action + ':' + id,
        glyph(id) + (qty ? `<b>${qty}</b>` : '') + '<span>' + rooms[id].name + '</span>',
        current === id || (action === 'special' && qty) ? 'active' : '',
        `title="${rooms[id].description}${qty ? ' 右クリックで1枚削除。' : ''}" ${action === 'brush' ? 'aria-pressed="' + (current === id) + '"' : ''}`,
      )
    })
    .join('')}</div>`
}
function tierRow(c, action) {
  const min = minimum(c.id),
    max = rooms[c.id].max
  if (max === 1) return ''
  return `<div class="tier"><span>ティア</span>${Array.from({ length: max - min + 1 }, (_, i) => button(action + ':' + (min + i), roman[min + i], c.t === min + i ? 'active' : '', `aria-pressed="${c.t === min + i}"`)).join('')}</div>`
}
const ids = [
  'path',
  'garrison',
  'armoury',
  'commander',
  'spymaster',
  'smithy',
  'alchemy',
  'generator',
  'synth',
  'surgeon',
  'golem',
  'thaumaturge',
  'corruption',
  'sacrifice',
  'legion',
  'transcendent',
  'architect',
  'vault',
  ...restricted,
]
const priorities = ['rarity', 'packs', 'rare', 'chestRarity', 'rareChests', 'rareEffect', 'rareMods', 'magic']
function estimateText({ runs, maps, rebuild }, farm = state.farm) {
  if (rebuild) return '再構築が必要'
  if (runs === 0) return '部屋数の目標達成'
  if (runs === null)
    return farm.history.length < 3 ? 'マップ見積もり · ' + farm.history.length + '/3周回' : '成長が停滞'
  return `≈ ${maps}マップ · ${runs}周回`
}
function strategy() {
  return state.rush ? 'rush' : state.smithies ? 'smithies' : 'farm'
}

function modeSwitch() {
  const selected = strategy()
  const modes = [
    [
      'farm',
      'フル神殿',
      'vault',
      state.snake
        ? 'モンスタードロップ、宝箱、注入器のために長いチェーンを1本構築します。接続できたらアーキテクトは生かしておいてください。'
        : '固定ルートに従わず、戦利品とボーナスで部屋を選びます。長いチェーンを作るには設定でスネークをオンにしてください。',
    ],
    [
      'smithies',
      '鍛冶場',
      'smithy',
      'ティアIII・IVの鍛冶場でヴァール注入器を入手して売ります。ティアIVのボスは追加ドロップがあります。クラフトは不要です。',
    ],
    [
      'rush',
      'アッツィリ・ラッシュ',
      'atziri',
      state.recovering
        ? 'ボスを倒すとタイルが空くことがあります。空きができたら、またはアッツィリを倒したら周回に戻ります。'
        : 'ゼルフィの悪名とアッツィリの交わりを狙って、素早くアッツィリへ到達します。道中の戦利品も回収してください。',
    ],
  ]
  const setting = selected === 'farm'
    ? button('settings', 'スネーク ' + (state.snake ? 'オン' : 'オフ') + icon('edit'), 'small snakeStatus')
    : ''
  return `<div class="row strategyHeading"><span id="strategyLabel">戦略を選択:</span>${setting}</div>
    <div class="switch strategy" role="group" aria-labelledby="strategyLabel">${modes
      .map(([id, label, room, detail]) =>
        button(
          id,
          glyph(room) + '<span>' + label + '</span>',
          id === selected ? 'active' : '',
          `aria-pressed="${id === selected}" aria-description="${detail}"`,
        ),
      )
      .join('')}</div>`
}

function recoveryHint() {
  const advice = recoveryPlan(state.board, state.farm, atlasRules(state))
  if (!advice) return ''
  if (advice.action === 'goal') return button('forecast', '部屋数の目標を下げる ' + icon('edit'), 'small')
  const reason = advice.short
    ? `目標まであと${advice.short}タイル`
    : advice.blocked
      ? '拡張する空きがありません'
      : 'ボーナス部屋が少なめです'
  if (advice.action === 'repair')
    return `<div class="rushNote"><strong>構築を続ける</strong><span>${reason}。通常周回の後に喪失を確認してください。</span></div>`
  const route = bossRoute(state.board)
  if (route.stage !== 'missing' && !route.tiles.length)
    return `<div class="rushNote"><strong>ボスルートが塞がれています</strong><span>配置を確認するか、周回して空きを作ってください。</span></div>`
  return `<div class="rushNote recovery"><strong>通路${advice.paths} · ${reason}</strong>
    <span>ボスを倒すと通路が消えることがあります。大切な部屋を失う可能性もあります。</span>
    ${button('recover', glyph('atziri') + ' 空きを作るためラッシュ', 'small')}</div>`
}
function chainHint(board, inventory = state.inventory) {
  if (state.rush || state.smithies) return ''
  const step = snakeGuide(board, { ...state, inventory })
  return step ? `<div class="rushNote"><strong>${hint(step.label, step.detail)}</strong></div>` : ''
}
function planningHint() {
  if (state.rush) return '<div id="rushPreview"></div>'
  if (royalAtRisk(state.board) || beginRun(state.board, state).step === 'atziri') return rushNote(state.board)
  return recoveryHint() || chainHint(state.board)
}
function routeStatus(route) {
  if (route.stage === 'missing') return 'アーキテクトか王家の連絡通路を指定してください'
  if (!route.tiles.length) return 'ルートが塞がれています · 配置を確認してください'
  const target = route.stage === 'atziri' ? 'アッツィリ' : 'アーキテクト'
  if (route.detour) return target + ' · 迂回が必要です'
  return (
    target +
    ' · ' +
    (route.ready ? 'ルート開通' : '隙間' + route.gaps.length + 'か所')
  )
}
function keepAccess(label) {
  return hint(
    label,
    '王家の連絡通路は1周回で消えることがあります。先にE1のアッツィリの扉へ接続するか、今ターンで両方に到達してください。',
  )
}
function rushAction(route, board) {
  if (route.stage === 'missing') return '神殿コンソールからアーキテクトを指定してください。'
  if (!route.tiles.length) return 'ルートが塞がれています。「編集」をタップしてゲーム内の配置と見比べてください。'
  if (route.detour) return 'カード1枚ではこの隙間を埋められません。周囲から構築してください。'
  const at = coord(route.target)
  if (route.stage === 'architect')
    return route.ready
      ? at + 'のアーキテクトを倒してください。コンソールを開いて王家の連絡通路を選んでください。'
      : 'レベル75以上の神殿で、' + at + 'のアーキテクトへ接続してください。'
  if (!route.ready) {
    const active = reachable(board)
    if (active.has(atziriDoor)) return 'E1へ接続済みです。次は' + at + 'の王家の連絡通路です。'
    if (route.target === atziriDoor) return 'E1で王家の連絡通路へ接続してください。'
    return keepAccess('E1へ到達できるまで、' + at + 'の王家の連絡通路へは接続しないでください。')
  }
  return (
    at +
    'で儀式を完了してください。' +
    (route.target === atziriDoor ? 'アッツィリを倒してください。' : 'E1から入ってアッツィリを倒してください。') +
    (route.tiles.some((i) => board[i]?.id === 'architect') ? ' このルートはアーキテクトを通ります。' : '')
  )
}
function rushNote(board) {
  if (royalAtRisk(board)) {
    const risk = atlasRules(state).retention
      ? 'アッツィリの扉が切り離されています。王家の特権があっても、王家の連絡通路が残る確率は15%だけです。'
      : 'アッツィリの扉が切り離されています。戦えないまま王家の連絡通路を失う可能性があります。'
    const record = canRecordExposedRun(state) ? button('exposedRun', 'もう周回しましたか？', 'small') : ''
    return `<div class="rushNote danger" role="alert"><strong>まだ神殿を開かないでください。</strong> ${hint('先にE1のアッツィリの扉へ接続してください。', risk)} ${record}</div>`
  }
  const route = bossRoute(board)
  if (route.stage === 'atziri' && route.ready && skipFight(board, state, 'atziri')) return skipAtziri()
  const text = rushAction(route, board)
  if (rushPreview()?.route.ready && !route.ready) {
    const target = route.stage === 'atziri' ? 'アッツィリ' : 'アーキテクト'
    return `<div class="rushNote ready"><strong>${text}</strong><strong>今ターンで${target}へ到達できます。</strong></div>`
  }
  const vault = route.stage === 'atziri' && route.ready
  return `<div class="rushNote"><strong>${text}</strong>${vault ? '<span>アッツィリのメダリオンで宝物庫を開けてください。</span>' : ''}</div>`
}
function bossView() {
  const { route, board } = plan
  return `<h2>${routeStatus(route)}</h2>${rushNote(board)}
    <p>青緑色がルートです。${route.gaps.length ? '破線のタイルには今後のカードが必要です。' : ''}</p>
    ${button('view:plan', '今回のターンに戻る', 'primary')}`
}

function renderSummary(board, active) {
  const mods = displayedTotals(board, active, atlasRules(state))
  const smithies = strategy() === 'smithies'
  const order = smithies ? ['chestRarity', 'golemEffect', 'rareChests', ...priorities] : priorities
  const keys = [...new Set([...order, ...Object.keys(mods)])]
  const visible = keys.filter((k) => mods[k]).slice(0, 6)
  const stats = visible.length || state.rush ? visible : keys.slice(0, 6)
  const estimate = forecast(board, state.farm, active)
  const forges = smithies ? [...active].map((i) => board[i]).filter((c) => c.id === 'smithy') : []
  const progress = smithies
    ? `鍛冶場${forges.length} · ティアIV ${forges.filter((c) => c.t === 4).length}`
    : `${{ Farming: '周回中', Developing: '発展中', Building: '構築中' }[estimate.stage]} · ${estimate.count}/${state.farm.target}`
  const cells = stats
    .map((k) => `<div><dt>${labels[k]}</dt><dd>${mods[k] ? percent(mods[k]) : '0%'}</dd></div>`)
    .join('')
  const projected = state.phase === 'review' && view !== 'current' && plan
  const heading =
    state.encounter?.review || adjustment
      ? '変更後'
      : projected
        ? view === 'after'
          ? 'ボーナスの見積もり'
          : view === 'goal' && goal
            ? '今後のルート'
            : '今回のターン後'
        : '現在のボーナス'
  const more = Object.keys(mods).filter((k) => mods[k]).length - visible.length
  const route = state.rush && !state.run ? bossRoute(board) : null
  const finish = rushPreview()
  const status =
    finish?.route.ready && !route.ready
      ? (route.stage === 'atziri' ? 'アッツィリ' : 'アーキテクト') +
        ' · ' +
        finish.moves.length +
        '配置'
      : route && routeStatus(route)
  const bonuses = `<div class="row"><h3>${heading}</h3>${more > 0 ? button('stats', '他' + more + '件', 'small') : ''}</div>
    <dl class="bonuses">${cells}</dl>`
  update(
    $('.summary'),
    (stats.length ? bonuses : '') +
      (state.rush && state.run
        ? ''
        : view === 'after'
          ? '<p class="estimateNote">見積もりです · ランダムな喪失により変わることがあります。</p>'
          : route
            ? `<div class="rushSummary">${glyph(route.stage === 'atziri' ? 'atziri' : 'architect')}<strong>${status}</strong></div>`
            : button(
                'forecast',
                `<span>${progress}</span><strong>${smithies ? '部屋数の見積もり' : estimateText(estimate)}</strong>${icon('edit')}`,
                'forecast',
                'title="周回目標とマップ見積もりを編集"',
              )),
  )
}

function showForecast() {
  const { target, crystals, mapMinutes, runMinutes, history } = state.farm
  const { n, gain, lost } = pace(state.farm)
  const field = (key, title, num, max, step = 0.1) =>
    `<label>${title}<input name="${key}" type="number" inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${step}" max="${max}" step="${step}" required value="${num}"></label>`
  dialog(
    '周回ペース',
    `
    <form id="farm">
      ${field('target', '目標部屋数', target, 80, 1)}
      ${field('crystals', 'マップあたりのクリスタル', crystals, 60)}
      ${field('mapMinutes', 'マップあたりの分数', mapMinutes, 120)}
      ${field('runMinutes', '神殿あたりの分数', runMinutes, 120)}
      <output aria-live="polite"></output>
      <p id="pace"></p>
      ${n ? `<div class="row"><strong>直近${n}周回</strong><span>1周回あたり +${gain.toFixed(1)}獲得 · −${lost.toFixed(1)}喪失</span></div>` : ''}
      <p>部屋数の目標までの時間を推定します。鍛冶場のティアは入手するカードとメダリオン次第です。</p>
      <button class="primary" type="submit">設定を保存</button>
    </form>${n ? button('clearPace', '周回履歴をリセット', 'small finish') : ''}`,
  )
  const form = $('#farm')
  const read = () => ({
    ...Object.fromEntries(Array.from(form.querySelectorAll('input'), (el) => [el.name, el.valueAsNumber])),
    history,
  })
  function previewCost() {
    const farm = read()
    const out = form.querySelector('output')
    const hint = $('#pace')
    hint.textContent = ''
    if (!validFarm(farm)) {
      out.textContent = '上の値を確認してください。'
      return
    }
    const f = forecast(preview(), farm)
    const tenMaps = Math.ceil(600 / (farm.crystals * 10))
    out.textContent = estimateText(f, farm)
    if (f.runs)
      out.textContent += ' · ' + Math.ceil(f.maps * farm.mapMinutes + f.runs * farm.runMinutes) + ' 分'
    const advice = f.rebuild
      ? '通常周回でタイルが空くことがあります。ボスを倒すとより多くの部屋が危険にさらされます。'
      : f.runs === 0
        ? '失った部屋を補ってボーナスを維持してください。'
        : n < 3
          ? '各周回の後にボードを更新するか、「変化なし」を選んでください。'
          : f.runs === null
            ? 'このペースでは目標の前に喪失が追いつきます。脇の枝を再構築するか、目標を下げてください。'
            : 'この合計は残りの周回とマップ分です。'
    hint.textContent =
      advice + ' 10周回でクリスタル60個、約' + tenMaps + 'マップ分です。'
  }
  previewCost()
  form.oninput = previewCost
  form.onsubmit = (event) => {
    event.preventDefault()
    const farm = read()
    if (!validFarm(farm)) return
    modal.close()
    change({ farm })
  }
}
function setup() {
  const afterRun = state.turn > 1
  const moving = brush?.id === 'architect'
  let hint = state.rush
    ? 'レベル75以上の神殿に合わせてください。アーキテクトを指定し、王家の連絡通路は既にある場合のみ追加してください。'
    : 'タイルをタップして部屋とティアを設定してください。ブラシを選ぶと同じ部屋を複数配置できます。<span class="desktop">右クリックでタイルを削除できます。</span>'
  if (afterRun) hint = '失ったタイルを消してください。部屋をタップするとティア変更、置換、通路化ができます。'
  if (moving) hint = 'アーキテクト用に空きタイルをタップしてください。古い広間は自動で消えます。'
  const label = architect(state.board) >= 0 ? 'アーキテクトを移動' : 'アーキテクトを配置'
  const action = button(
    'brush:architect',
    glyph('architect') + (moving ? ' 移動をキャンセル' : ' ' + label),
    'small example',
    `aria-pressed="${moving}"`,
  )
  return `<h2>${afterRun ? '神殿を更新' : '神殿に合わせる'}</h2>
  <p>${hint}</p>
  ${!state.atlasReady && !afterRun ? button('guide', icon('guide') + ' 神殿アトラスの進行度を設定', 'atlas-tip') : ''}
  <div class="row setupTools">${action}${afterRun ? '' : button('demo', icon('example') + ' サンプルを試す', 'small example')}</div>
  <div class="bar"><strong class="desktop">${brush ? (brush.id === 'erase' ? '消しゴム' : rooms[brush.id].name) : '部屋ブラシ'}</strong>
    ${button('palette', brush && brush.id !== 'erase' ? glyph(brush.id, brush.mask) + rooms[brush.id].name : icon('plus') + ' ブラシを選ぶ', 'mobile small')}
    ${brush && brush.id !== 'erase' ? tierRow(brush, 'tier') : ''}
    ${button('erase', icon('erase') + ' 消す', 'small ' + (brush?.id === 'erase' ? 'active' : ''))}</div>
  <div class="desktop">${picker(
    ids.filter((id) => id !== 'architect'),
    'brush',
    brush?.id,
  )}</div>
  <div class="cta">${button('lock', icon('lock') + ' 配置を固定', 'primary')}</div>`
}
function chips(items, action, keyOf, picture, label, description = label) {
  const groups = new Map()
  items.forEach((item, i) => {
    const key = keyOf(item)
    groups.set(key, { item, i, count: (groups.get(key)?.count ?? 0) + 1 })
  })
  return [...groups.values()]
    .map(({ item, i, count }) => {
      const qty = count > 1 ? ' ×' + count : ''
      const title = description(item)
      return button(
        action + ':' + i,
        picture(item) +
          '<span class="chipName">' +
          label(item) +
          '</span>' +
          (qty ? `<b>${qty}</b>` : '') +
          icon('close'),
        'chip',
        `aria-label="${title}を削除${count > 1 ? '（' + count + '個のうち1個）' : ''}" title="${title}${qty}"`,
      )
    })
    .join('')
}
function inventory() {
  const active = state.waystones.active
  const track =
    active || state.inventory.includes('waystone')
      ? button(
          'waystones',
          medal('waystone') + ' ウェイストーンモッド · ' + active + '/8 ' + icon('edit'),
          'small tracker',
        )
      : ''
  return `<div class="row"><strong>メダリオン <small>${state.inventory.length} / 6</small></strong>${button('medals', icon('medal') + ' メダリオンを追加...', 'small')}</div>
    <div class="chips">${chips(state.inventory, 'removeMed', (k) => k, medal, titleOf) || '<span>ゲーム内で持っているメダリオンだけを追加してください。</span>'}</div>${track}`
}
function canUseConsole() {
  return (
    !state.redraw &&
    !state.consoleUsed &&
    (!!state.run || !state.rush || !state.board.some((c) => c?.id === 'access'))
  )
}
function encounterButtons() {
  const boss = canUseConsole() ? architect(state.board) : -1
  const active = reachable(state.board)
  const altar = chamber(state.board, active)
  if (!active.has(boss) && altar < 0) return ''
  return `<div class="triggers">${active.has(boss) ? button('trigger:console', glyph('architect') + ' アーキテクト撃破 · ' + coord(boss), 'small') : ''}${altar >= 0 ? button('trigger:altar', glyph('sacrificial') + ' 生贄の部屋カード', 'small') : ''}</div>`
}

function currentRewards() {
  return encounterPlan(
    state.board,
    state.encounter,
    state.atlasReady,
    state.rush,
    atlasRules(state),
    state.farm,
  )
}

function rewardLabel(card, index) {
  const { cards } = state.encounter
  const matches = cards.filter((c) => c.id === card.id)
  const copy = matches.length > 1 ? ' #' + (matches.indexOf(cards[index]) + 1) : ''
  return rooms[card.id].name + copy
}

function rewardRow(m, n) {
  if (!m.optional) return placement(m, n, m.card)
  return button(
    'toggleReward:' + m.index,
    `<span class="srOnly">削除 </span><b>${n + 1}</b>${glyph(m.card.id)}<span>${rewardLabel(m.card, m.index)}</span><strong>${coord(m.i)}</strong>${icon('close')}`,
    'move chosen',
  )
}

function optionalReward({ card, index, i, replaces }) {
  const label = rewardLabel(card, index)
  const detail = [
    card.id === 'uniques' && '貴重なユニークの場合のみ',
    card.id === 'access' && 'アッツィリと戦う場合のみ',
    replaces && rooms[replaces].name + 'と置換',
  ]
    .filter(Boolean)
    .join(' · ')
  return button(
    'toggleReward:' + index,
    `<span class="srOnly">追加 </span>${icon('plus')}${glyph(card.id)}<span>${label}${detail ? '<small>' + detail + '</small>' : ''}</span><strong>${coord(i)}</strong>`,
    'move optionalReward',
  )
}

function rewardInstructions() {
  const { moves, board, optional } = plan
  const access = moves.some((m) => m.card.id === 'access')
  const remaining = state.encounter.tiles.length - moves.length
  const slots = remaining ? '空きスロット' + remaining : '入れ替え'
  const placed = moves.length
    ? '<h3 class="order">この順番で配置</h3>' + moves.map(rewardRow).join('')
    : '<p>このスロットは空けておいてください。</p>'
  const warning = plan.noSafeSlot
    ? '<p class="warning">王家の連絡通路は見送ってください。安全なタイルがありません。</p>'
    : access && !reachable(board).has(atziriDoor)
      ? '<p>' + keepAccess('E1へ到達できるまで王家の連絡通路へ接続しないでください。') + '</p>'
      : ''
  const choices = optional.length
    ? `<h3 class="order">${hint('任意', '欲しい場合のみ報酬を追加してください。選ぶたびにタイルの提案が更新されます。')} · ${slots}</h3>` +
      optional.map(optionalReward).join('')
    : ''
  return placed + warning + choices
}

function specialPanel() {
  const e = state.encounter
  const altar = e.kind === 'altar'
  const exit = button('exitEvent', 'キャンセル', 'small')
  const title = altar ? '生贄の部屋' : 'シポカドのコンソール'
  const header = `<div class="row"><h2>${title}</h2>${exit}</div>`
  if (e.review) {
    const { moves, board } = plan
    const instructions = !altar
      ? rewardInstructions()
      : moves.length
        ? `<div class="use">${glyph('sacrificial')}<span>${name(state.board[moves[0].i])}を生贄にする · ${coord(moves[0].i)}<br>${coord(chamber(state.board))}を${roman[board[chamber(state.board)].t]}へアップグレード</span></div>`
        : '<p>このカードは見送ってください。部屋を維持できます。</p>'
    const finish = endsTurnAtConsole(state)
    const confirm = finish ? 'ターンを終了' : moves.length ? 'ゲーム内で完了' : altar ? '完了' : '報酬を見送る'
    const warning =
      finish && (state.hand.length || state.redraw)
        ? '<p class="warning">ターンを終了すると現在の手札が消えます。</p>'
        : ''
    return (
      header +
      instructions +
      warning +
      `<div class="cta pair">${button('reviseEvent', 'タイルを編集', 'secondary')}${button('applyEvent', confirm, 'primary')}</div>`
    )
  }
  const cards = e.cards
    .map((c, n) =>
      button(
        'dropEvent:' + n,
        glyph(c.id) + rooms[c.id].name + icon('close'),
        'chip',
        `aria-label="${rooms[c.id].name}を削除"`,
      ),
    )
    .join('')
  const slots = e.tiles
    .map((i) => button('cell:' + i, coord(i) + icon('close'), 'chip', `aria-label="${coord(i)}の指定を解除"`))
    .join('')
  const areas = { Present: 'ドリヤニ以前', 'Below 75': 'レベル75未満', '75+': 'レベル75以上' }
  const settings = `<div class="switch">${Object.entries(areas)
    .map(([area, label]) =>
      button('area:' + area, label, area === e.area ? 'active' : '', `aria-pressed="${area === e.area}"`),
    )
    .join('')}</div>
    ${e.area !== 'Present' ? button('biomes', (e.secrets ? '✓ ' : '+ ') + '古代人の秘密', 'small', `aria-pressed="${e.secrets}"`) : ''}`
  const area = state.run
    ? `<details class="areaOptions"><summary>${areas[e.area]}${e.secrets && e.area !== 'Present' ? ' · Secrets of the Ancients' : ''}</summary>${settings}</details>`
    : settings
  const choices = altar
    ? ''
    : `${area}
    <div class="row"><strong>提示されたカード <small>${e.cards.length}</small></strong></div>
    ${picker(pool(state.board, e), 'special')}
    <div class="chips">${cards || '見送るものも含め、コンソールが提示するカードをすべて入力してください。'}</div>`
  const marked = altar
    ? '<p>ゲーム内で生贄にできる部屋をすべてタップしてください。</p>'
    : `<div class="row"><strong>${hint('ハイライトされたタイル', 'コンソールがハイライトするタイルをすべて指定してください。どのカードでも同じタイルです。')} <small>${e.tiles.length}</small></strong>${button('markSlots', icon('edit') + ' タイルを指定', 'small')}</div>`
  return (
    header +
    choices +
    marked +
    `<div class="chips">${slots || (altar ? '' : 'ハイライトされたタイルを1回ずつ指定してください。')}</div>` +
    `<div class="cta">${button('solveEvent', icon('spark') + (altar ? ' 生贄を確認' : ' 報酬を計算'), 'primary', e.cards.length && e.tiles.length ? '' : 'disabled')}</div>` +
    (state.run && !altar ? button('skipRewards', '報酬を見送る', 'small finish') : '')
  )
}

function updateEncounter(patch) {
  change({ encounter: { ...state.encounter, ...patch } })
}
function markTile(i) {
  const { kind, tiles } = state.encounter
  if (!canMark(state.board, kind, i))
    return notify(kind === 'console' ? 'ハイライトされた空きタイルを選んでください。' : '対象の部屋を選んでください。')
  updateEncounter({ tiles: tiles.includes(i) ? tiles.filter((j) => j !== i) : [...tiles, i] })
}

function eventAction(a, x, i) {
  const e = state.encounter
  const { cards } = e
  switch (a) {
    case 'area':
    case 'biomes': {
      const settings = a === 'area' ? { area: x } : { secrets: !e.secrets }
      const ids = pool(state.board, { ...e, ...settings })
      return updateEncounter({ ...settings, cards: cards.filter((c) => ids.includes(c.id)) })
    }
    case 'special':
      if (x === 'access' && cards.some((c) => c.id === x))
        return notify('王家の連絡通路は1つだけ配置できます。')
      if (cards.length >= 12) return notify('追加する前にカードを1枚削除してください。')
      if (pool(state.board, e).includes(x)) updateEncounter({ cards: [...cards, { id: x }] })
      return
    case 'dropEvent':
      return updateEncounter({ cards: cards.filter((_, n) => n !== i) })
    case 'markSlots':
      return $('.map').scrollIntoView({ block: 'start' })
    case 'toggleReward': {
      const chosen = plan.moves.filter((m) => m.optional).map((m) => m.index)
      if (chosen.includes(i)) return updateEncounter({ picks: chosen.filter((n) => n !== i) })
      if (plan.optional.some((m) => m.index === i)) return updateEncounter({ picks: [...chosen, i] })
      return
    }
    case 'solveEvent':
    case 'reviseEvent':
      modal.close()
      updateEncounter({ review: a === 'solveEvent', picks: [] })
      return reveal(a === 'solveEvent' ? '.map' : '.controls')
    case 'applyEvent':
    case 'skipRewards':
      change(applyEncounter(state, a === 'skipRewards' ? state.board : plan.board))
      return reveal('.map')
    case 'exitEvent':
      return change({ encounter: null })
  }
}

function sacrificeCard() {
  const altar = chamber(state.board)
  if (state.run.sacrificed || altar < 0) return ''
  return button('trigger:altar', glyph('sacrificial') + ' 生贄の部屋カード · ' + coord(altar), 'small')
}
function skipAtziri() {
  return `<div class="rushNote"><strong>${hint('アッツィリを見送る', 'アッツィリを倒すと追加の部屋を失うことがあります。戦いを見送っても王家の連絡通路は通常消えます。')}</strong></div>`
}
function architectAdvice(board) {
  if (state.rush || beginRun(board, state).step !== 'architect') return ''
  const skip = skipFight(board, state, 'architect')
  const detail = skip
    ? '戦うと追加の部屋が危険にさらされます。広間を通らずに到達できる戦利品を回収してください。'
    : '倒すと新しい報酬カードが得られます。神殿が閉じるときに追加の部屋喪失を見込んでください。'
  const label = skip ? 'アーキテクトを見送る' : 'アーキテクトと戦う'
  return `<div class="rushNote"><strong>${hint(label, detail)} · ${coord(architect(board))}</strong></div>`
}
function bossPanel() {
  const atziri = state.run.step === 'atziri'
  const boss = atziri ? 'アッツィリ' : 'アーキテクト'
  const skip = skipFight(state.board, state, state.run.step)
  const defeated = atziri ? 'defeated' : 'trigger:console'
  const room = atziri ? state.board.findIndex((c) => c?.id === 'access') : architect(state.board)
  return `<div class="runBoss">${glyph(state.run.step)}<div><h2>${atziri ? 'アッツィリ' : 'アーキテクト'}</h2>
    <span>${atziri ? '儀式 · ' + coord(room) + ' → アッツィリ · E1' : '広間 · ' + coord(room)}</span></div></div>
    ${sacrificeCard()}
    ${visitRooms(state.board)}
    ${state.rush ? '' : preserve(state.board)}
    ${atziri && skip ? skipAtziri() : architectAdvice(state.board)}
    <div class="cta">${button(skip ? 'skipBoss' : defeated, icon('check') + (skip ? ' 戦いを見送った' : ' ' + boss + '撃破'), 'primary')}</div>
    ${button(skip ? defeated : 'skipBoss', skip ? boss + '撃破' : '戦いを見送った', 'small finish')}`
}
function tierChange(i, before, after) {
  return `<div class="lossRow">${glyph(after.id)}<span>${rooms[after.id].name} · ${coord(i)}</span><strong>${roman[before.t]} → ${roman[after.t]}</strong></div>`
}
function changeRow(i) {
  const before = adjustment.original[i]
  const after = adjustment.board[i]
  const c = before ?? after
  if (c.id === 'architect' && state.run.architectDefeated) return ''
  if (before?.id === after?.id && before.t !== after.t && !Object.hasOwn(state.run.edits, i))
    return tierChange(i, before, after)
  const status = !after
    ? '削除'
    : !before
      ? '追加'
      : after.id === 'path'
        ? after.converted
          ? '変換'
          : '通路'
        : name(after)
  return button(
    'restoreTile:' + i,
    `${glyph(c.id, c.mask)}<span>${rooms[c.id].name} · ${coord(i)}</span><strong>${status}</strong>${icon('undo')}<span class="srOnly">変更を取り消す</span>`,
    'lossRow correction',
    `title="${coord(i)}の変更を取り消す"`,
  )
}
function updatePanel() {
  const { changes, needsArchitect, spies, board } = adjustment
  const rows = changes.map(changeRow).join('')
  const edited = Object.keys(state.run.edits).length > 0
  const survivingSpies = spies.length
    ? [...reachable(state.board)].filter((i) => board[i]?.id === 'spymaster')
    : []
  const boss = architect(state.board)
  const moved = architect(board)
  const prompt = {
    move: 'アーキテクトの現在のタイルをタップしてください（移動していなくても）。',
    remove: '失った部屋をタップしてください。残った部屋は赤い×をタップすると復元できます。',
    path: 'タイルをタップして出口を合わせてください。',
    change: 'タイルをタップして部屋やティアを変更してください。',
  }
  const alternateBoss =
    !state.consoleUsed && reachable(state.board).has(boss) && state.board.some((c) => c?.id === 'access')
  return `<h2>${state.run.atziri ? 'アッツィリ戦後' : '神殿を更新'}</h2>
    <p>${state.run.atziri && activeTool() === 'remove' ? '戦闘後の神殿に合わせてください。失った部屋と新しい通路を確認してください。' : prompt[activeTool()]}</p>
    ${state.run.architectDefeated && !needsArchitect ? button('runTool:move', glyph('architect') + '<span>アーキテクト</span><strong>' + (moved === boss ? coord(boss) + 'のまま' : coord(boss) + ' → ' + coord(moved)) + '</strong>', 'use') : ''}
    ${rows ? `<h3 class="order">${edited ? '変更を確認' : '起こりそうな変更'}</h3>${rows}` : ''}
    ${survivingSpies.length ? `<h3 class="order">スパイマスターのティアを確認</h3><div class="chips">${survivingSpies.map((i) => button('editSpy:' + i, glyph('spymaster') + coord(i) + ' · ' + roman[board[i].t] + icon('edit'), 'chip')).join('')}</div>` : ''}
    ${alternateBoss ? button('trigger:console', glyph('architect') + ' アーキテクト撃破 · ' + coord(boss), 'small') : ''}
    ${sacrificeCard()}
    <div class="cta">${needsArchitect && activeTool() !== 'move' ? button('runTool:move', glyph('architect') + ' アーキテクトを配置', 'primary') : button(changes.length ? 'saveRun' : 'unchanged', icon('check') + (changes.length ? ' 神殿と一致' : ' 変化なし'), 'primary', needsArchitect ? 'disabled' : '')}</div>
    ${!state.run.architectDefeated && changes.length && !edited ? button('unchanged', '変化なし', 'small finish') : ''}`
}
function renderHand(hand) {
  const redrawing = state.redraw > state.hand.length
  const label = redrawing
    ? hint(
        '部屋カード',
        '引いた枚数が少なければ「今すぐ計算」を選んでください。多ければ「カード」で残りを追加してください。',
      )
    : '部屋カード'
  const cards = chips(
    state.hand,
    'remove',
    name,
    (c) => glyph(c.id, c.mask),
    (c) => rooms[c.id].name,
    name,
  )
  update(
    hand,
    `<div class="row"><strong>${label} <small>${state.hand.length}${redrawing ? ' / ' + state.redraw : ''}</small></strong>${state.hand.length ? button('clear', 'カードをクリア', 'small') : ''}</div>
    <div class="chips">${cards || (redrawing ? '<span>あと' + state.redraw + '枚で計算します。</span>' : '<span>引いた枚数分、カードをタップしてください。</span>')}</div>`,
  )
  for (const choice of document.querySelectorAll('.picker [data-act^="offer:"]')) {
    const id = choice.dataset.act.split(':')[1]
    const count = state.hand.filter((c) => c.id === id).length
    const badge = choice.querySelector('b')
    if (count === Number(badge?.textContent ?? 0)) continue
    if (count) {
      const amount = badge || document.createElement('b')
      amount.textContent = count
      if (!badge) choice.prepend(amount)
    } else badge.remove()
    choice.title = rooms[id].description + (count ? ' 右クリックで1枚削除。' : '')
  }
  const solve = $('.controls [data-act="solve"]')
  if (solve)
    solve.disabled =
      !state.redraw &&
      !state.hand.length &&
      !state.inventory.length &&
      !(state.rush && bossRoute(state.board).ready)
}
function planning() {
  if (state.encounter || state.run) {
    const panel = state.encounter ? specialPanel() : adjustment ? updatePanel() : bossPanel()
    return (
      panel +
      button('medals', icon('medal') + ' メダリオン · ' + state.inventory.length + '/6', 'small tracker')
    )
  }
  const route = state.rush ? bossRoute(state.board) : null
  const redrawing = state.redraw > state.hand.length
  const label = redrawing ? ' 今すぐ計算' : state.rush ? ' ラッシュを計算' : ' ターンを計算'
  const solveButton =
    state.rush && !route.tiles.length
      ? button('edit', icon('edit') + ' 配置を編集', 'primary')
      : button('solve', icon('spark') + label, 'primary')
  return `<h2>${redrawing ? '代わりのカードを入力' : 'ターン' + state.turn + 'の計画'}</h2>
    ${redrawing ? '' : planningHint()}
    ${encounterButtons()}
    <div id="hand"></div>
    ${redrawing ? '' : inventory()}
    ${picker(
      ids.filter(
        (id) => offered.includes(id) && (id !== 'sacrifice' || !state.board.some((c) => c?.id === id)),
      ),
      'offer',
    )}
    <div class="cta pair">${redrawing ? button('medals', icon('medal') + ' メダリオン', 'secondary') : ''}${solveButton}</div>`
}
function delta(before, after) {
  const rules = atlasRules(state)
  const old = displayedTotals(before, undefined, rules),
    now = displayedTotals(after, undefined, rules)
  return Object.keys(labels)
    .filter((k) => Math.abs((now[k] || 0) - (old[k] || 0)) > 0.049)
    .map(
      (k) =>
        `<div class="row"><span>${labels[k]}</span><b class="${(now[k] || 0) < (old[k] || 0) ? 'warning' : ''}">${percent((now[k] || 0) - (old[k] || 0))}</b></div>`,
    )
    .join('')
}
function placement(m, n, card) {
  const exits = ['北東', '南東', '南西', '北西'].filter((_, bit) => card.mask & (1 << bit))
  const hint = card.source ? '先にウロモティを使う' : card.id === 'path' ? exits.join(' · ') : ''
  return button(
    'inspect:' + m.i,
    `<b>${n + 1}</b>${glyph(card.id, card.mask)}<span>${rooms[card.id].name}${hint ? '<small>' + hint + '</small>' : ''}</span><strong>${coord(m.i)}</strong>`,
    'move',
  )
}

function savedMedallions(items, waystone) {
  const reasons = {
    waystone: waystone.reason,
    upgrade: plan.reroll
      ? '新しいカードを待つ'
      : plan.route
        ? '周回用に温存'
        : 'これ以上のボーナスアップグレードなし',
    lock: plan.reroll
      ? '新しいカードを待つ'
      : plan.route
        ? '周回用に温存'
        : '貴重な部屋用に温存',
    reroll: state.skipReroll
      ? '今回のドローでは見送り'
      : plan.reroll
        ? '次のドローを確認'
        : !plan.skipped.length
          ? 'カードが残っていません'
          : plan.route?.ready
            ? 'ボスルート開通'
            : 'より良いリロールを待つ',
    add: plan.route ? 'これ以上短いルートなし' : '修理用に保持',
    extra: 'アーキテクト戦用に温存',
    reward: '制限付き部屋用に温存',
  }
  return [...new Set(items)].map((k) => {
    const copies = items.filter((item) => item === k).length
    return `<strong>${titleOf(k)}${copies > 1 ? ' ×' + copies : ''}</strong> · ${reasons[k.split(':')[0]]}`
  })
}

function waystoneRow({ use, suggest }) {
  if (!state.inventory.includes('waystone') || !(use || suggest)) return ''
  const active = state.waystones.active
  if (suggest)
    return `<div class="use trial">${medal('waystone')}<span>ザンティピ<small>ランダムなウェイストーンモッド</small></span>${button('tryOne', '1個試す', 'small')}${tool('waystones', 'edit', 'ウェイストーンの上限を設定')}</div>`
  const action = 'ザンティピを使う' + (use > 1 ? ' ×' + use : '')
  const result = `${active} → ${active + use}`
  return button(
    'waystones',
    medal('waystone') + `<span>${action}</span><strong>${result} ${icon('edit')}</strong>`,
    'use waystone',
  )
}

function roomActions(actions) {
  return actions
    .map(({ item, i }) => {
      const extra = item === 'extra'
      const action = extra ? 'エスタズンティ · アーキテクト' : 'ハヨキ · ' + rooms[plan.board[i].id].name
      const hint = extra ? '神殿を開く前に使う' : '神殿を開く前にリロール'
      return button(
        'applyRoom:' + i + ':' + item,
        medal(item) + `<span>${action}<small>${hint}</small></span><strong>${coord(i)}</strong>`,
        extra ? 'use roomAction' : 'use roomAction reroll',
      )
    })
    .join('')
}

function slotAdvice(spare) {
  if (!spare) return ''
  const { item, reason, n } = spare
  return button(
    'spare:' + n,
    medal(item) + `<span>${titleOf(item)}を外す<small>6/6 · ${reason}</small></span>` + icon('close'),
    'use spare',
  )
}

function turnDetails(saved) {
  const changes = delta(state.board, plan.board)
  const before = forecast(state.board, state.farm)
  const after = forecast(plan.board, state.farm)
  const progress =
    !state.rush && before.maps !== null && after.maps !== null && before.maps !== after.maps
      ? `<div class="row"><span>部屋が残った場合、目標までのマップ数</span><b>${before.maps} → ${after.maps}</b></div>`
      : ''
  const conversions = plan.board.flatMap((c, i) => {
    if (!c) return []
    const original = state.board[i] ?? plan.cards[plan.moves.find((m) => m.i === i).index]
    return c.id !== original.id || c.t !== original.t
      ? [`<div class="row"><span>${coord(i)}</span><b>${name(c)}</b></div>`]
      : []
  })
  const reason = plan.noPlacement
    ? '配置が見つかりません。通路の出口を確認してください。'
    : {
        reconnect: '孤立したタイルを再接続します。',
        bonus: 'ループを作らずにボーナスを追加します。',
        space: 'この通路で別の部屋の空きができます。',
      }[plan.extension]
  const unused = plan.skipped.map((i) => name(state.hand[i]))
  const rows = [
    [plan.reroll ? 'リロールするカード' : '未使用のカード', unused],
    ['温存するメダリオン', saved],
  ]
    .filter(([, items]) => items.length)
    .map(
      ([title, items]) =>
        `<h4>${title}</h4><ul>${items.map((item) => '<li>' + item + '</li>').join('')}</ul>`,
    )
    .join('')
  if (!reason && !rows && !changes && !progress && !conversions.length) return ''
  return `<details class="turn-details"><summary>ターンの詳細</summary>
    ${reason ? '<p>' + reason + '</p>' : ''}
    ${changes || progress ? '<h4>変化の見積もり</h4>' + changes + progress : ''}
    ${conversions.length ? '<h4>部屋の変化</h4>' + conversions.join('') : ''}
    ${rows}</details>`
}

function visitRooms(board) {
  const active = reachable(board)
  const rewards = exposedRewards(board, active).filter(
    (i) => board[i].id !== 'access' && !biomes.includes(board[i].id),
  )
  const labels = {
    reward: 'キシャラの宝物庫',
    gems: '崇敬の宝物庫',
    smithy: '注入器＋ボス',
  }
  if (!state.rush) {
    for (const i of active) {
      const { id, t } = board[i]
      if (id === 'smithy' && t >= 3) rewards.push(i)
    }
  }
  if (!rewards.length) return ''
  const boss = architect(board)
  const beforeBoss = active.has(boss) ? reachable(board.map((c, i) => (i === boss ? null : c))) : active
  const loot = rewards.filter((i) => beforeBoss.has(i))
  const beyond = rewards.filter((i) => !beforeBoss.has(i))
  function group(indices, title, detail) {
    if (!indices.length) return ''
    const chips = indices
      .map((i) => {
        const id = board[i].id
        const label = id === 'smithy' && board[i].t === 3 ? '注入器' : (labels[id] ?? rooms[id].name)
        return button('inspect:' + i, glyph(id) + label + ' · ' + coord(i), 'chip')
      })
      .join('')
    return `<h3 class="order">${hint(title, detail)}</h3><div class="chips">${chips}</div>`
  }
  const detail = loot.some((i) => board[i].id === 'smithy')
    ? '鍛冶場でヴァール注入器を入手して売ってください。ティアIVの鍛冶場ボスを倒すと追加分が得られます。神殿のボスの前に宝物庫を回収してください。'
    : 'ボスの前にこれらを回収してください。接続された報酬部屋は、開けていなくても退出時に通常消えます。'
  return (
    group(loot, '今回回収する', detail) +
    group(
      beyond,
      'アーキテクトの先',
      '出口が閉じたままなら、これらの部屋へ行くためにアーキテクトを倒す必要があります。追加の喪失リスクがあります。',
    )
  )
}

function preserve(board) {
  const active = reachable(board)
  const groups = new Map()
  for (const i of active) {
    const name = device(board[i])
    if (!name || board[i].locked) continue
    if (!groups.has(board[i].id)) groups.set(board[i].id, { name, coords: [] })
    groups.get(board[i].id).coords.push(coord(i))
  }
  if (!groups.size) return ''
  const rows = [...groups]
    .map(([id, { name, coords }]) => {
      const action =
        id === 'vault'
          ? hint(
              '中央の宝物庫は閉じたままにする',
              '脇の宝箱を回収してください。中央の宝物庫を開けると部屋を失います。ランダムに失う可能性もあります。',
            )
          : hint(
              name + 'を使わない',
              id === 'alchemy'
                ? '守護者との戦いで研究所を失うことがあります。ルートが研究所を通るならティアIIを狙ってください。'
                : '部屋をクリアしても装置には触れないでください。使うと部屋を失います。ランダムな喪失は別途あります。',
            )
      return `<div>${action}<strong>${coords.join(' · ')}</strong></div>`
    })
    .join('')
  return `<section class="preserve"><h3>これらの部屋を守る</h3>${rows}</section>`
}

function afterView() {
  const { board, changes, spies, avoid, used, retention } = projection
  const restrictedLoss = changes.some((i) => restricted.includes(plan.board[i].id))
  const rows = changes
    .map((i) => {
      const c = plan.board[i]
      const effect =
        c.id === 'architect'
          ? '移動'
          : board[i]
            ? '通路になる'
            : spies.includes(i) || (retention && restricted.includes(c.id))
              ? '危険'
              : '喪失'
      return `<div class="lossRow">${glyph(c.id)}<span>${rooms[c.id].name} · ${coord(i)}</span><strong>${effect}</strong></div>`
    })
    .join('')
  const tiers = board
    .map((c, i) => {
      const old = plan.board[i]
      return c && c.id === old?.id && c.t !== old.t ? tierChange(i, old, c) : ''
    })
    .join('')
  const warnings = [
    'どの周回でも他の部屋がランダムに消えることがあります。ボスを倒すと喪失が増えます。',
    spies.length
      ? '別のスパイマスターをアップグレードするために1体失う可能性があります。周回後に確認してください: ' +
        spies.map(coord).join(', ') +
        '.'
      : '',
    restrictedLoss && retention
      ? '王家の特権により、各制限付き部屋が15%の確率で残ります。'
      : '',
  ].filter(Boolean)
  const devices = avoid
    .filter((i) => !plan.board[i].locked)
    .map((i) =>
      button(
        'used:' + i,
        `${glyph(plan.board[i].id)}<span>${plan.board[i].id === 'vault' ? '中央の宝物庫' : device(plan.board[i])} · ${coord(i)}</span><strong>${used.includes(i) ? '使用' : '見送り'}</strong>`,
        'lossRow',
        `aria-pressed="${used.includes(i)}"`,
      ),
    )
    .join('')
  return `<h2>周回後</h2><p>次のターンの前に、ゲーム内で結果を確認してください。</p>
    ${rows || (!spies.length ? '<p>強制的な部屋の喪失はありません。</p>' : '')}${tiers}
    ${warnings.map((line) => '<p>' + line + '</p>').join('')}
    ${devices ? '<h3 class="order">装置使用のプレビュー</h3>' + devices : ''}
    <div class="cta">${button('view:plan', icon('back') + ' 今回のターン', 'primary')}</div>`
}

function rerollRow() {
  const icons = plan.skipped
    .map((i) => {
      const card = state.hand[i]
      return `<span role="img" title="${name(card)}" aria-label="${name(card)}">${glyph(card.id, card.mask)}</span>`
    })
    .join('')
  const count = plan.skipped.length
  return `<div class="use reroll">${medal('reroll')}<span>${hint(count + '枚をリロール', '番号の付いたカードを先に配置し、残り（通路を含む）をプフアテでリロールしてください。')} · プフアテ</span><div class="rerollCards">${icons}</div></div>`
}

function review() {
  if (!plan)
    return `<h2>ターン${state.turn}の計画</h2><p role="status">配置とメダリオンを比較中…</p>${button('back', icon('back') + ' カード', 'secondary')}`
  if (view === 'after') return afterView()
  if (state.rush && !plan.route.tiles.length)
    return rushNote(state.board) + button('edit', '配置を編集', 'primary')
  if (state.rush && view === 'goal') return bossView()
  if (view === 'goal' && !goal) return '<p role="status">今回のターンの配置からルートを探しています…</p>'
  if (view === 'goal')
    return `<h2>今後のルート</h2><p>プレビューのみです。どの部屋が残り、どのカードを引くかで変わります。</p>${button('stats', icon('stats') + ' 予測モディファイア', 'small')}
  ${
    goal.steps
      .slice(0, 6)
      .map((m, i) => placement(m, i, m.card))
      .join('') || '<p>このルートの配置はもうありません。</p>'
  }
  ${
    goal.steps.length > 6
      ? `<details><summary>残り${goal.steps.length - 6}件の配置を表示</summary>${goal.steps
          .slice(6)
          .map((m, i) => placement(m, i + 6, m.card))
          .join('')}</details>`
      : ''
  }${button('view:plan', '今回のターンに戻る', 'primary')}`
  if (view === 'current')
    return `<h2>現在の配置</h2><p>今回のターンの前です。</p>${button('view:plan', '今回のターンを表示', 'primary')}`
  const moves = plan.moves.map((m, i) => placement(m, i, plan.cards[m.index])).join('')
  const spend = plan.spend
    .filter(({ n }) => !state.inventory[n].startsWith('add:'))
    .map(({ n, i }) => {
      const item = state.inventory[n]
      if (item === 'upgrade') {
        const room = plan.board[i]
        const action = rooms[room.id].name + 'をアップグレード'
        return button(
          'inspect:' + i,
          `${medal(item)}<span>${action}</span> <span class="tiers">${upgradeTiers(room)}</span> <strong>${coord(i)}</strong> <span class="srOnly">${titleOf(item)}を使用</span>`,
          'use upgrade',
          `title="${coord(i)}で${titleOf(item)}を使う"`,
        )
      }
      return button(
        'inspect:' + i,
        `${medal(item)}<span>保護 · ${titleOf(item)}</span><strong>${coord(i)}</strong>`,
        'use',
      )
    })
    .join('')
  const { inventory: keep, waystone } = medallionUse(state, plan)
  const unsafe = royalAtRisk(plan.board)
  const reroll = plan.reroll
  if (unsafe && !reroll)
    return (
      rushNote(plan.board) +
      '<div class="cta pair">' +
      button('back', icon('back') + ' カード', 'secondary') +
      button('edit', '配置を編集', 'primary') +
      '</div>'
    )
  const skip = !moves && !reroll && (state.hand.length || state.rush)
  const keepRooms = state.rush || reroll ? '' : preserve(plan.board)
  const visit = reroll ? '' : visitRooms(plan.board)
  const actions = roomMedallions(state, plan)
  const spare = spareMedallion(state, plan)
  const optional = roomActions(actions) + slotAdvice(spare)
  const saved = keep.filter(
    (item, i) => i !== spare?.n && !(actions.some((a) => a.item === item) && keep.indexOf(item) === i),
  )
  const boss = !!plan.route || (plan.board.some((c) => c?.id === 'access') && bossRoute(plan.board).ready)
  const advice =
    unsafe || (boss && !reroll)
      ? rushNote(plan.board)
      : reroll
        ? ''
        : architectAdvice(plan.board) || chainHint(plan.board, keep)
  return `<h2>ターン${state.turn}</h2>
    <div class="actions" aria-live="polite">${moves ? '<h3 class="order">この順番で配置</h3>' + moves : ''}
    ${spend}
    ${waystoneRow(waystone)}
    ${optional}
    ${visit}
    ${keepRooms}
    ${!reroll && projection.spies.length ? button('view:after', icon('info') + ' スパイマスターが危険 · ' + projection.spies.map(coord).join(', '), 'small warning spyNotice') : ''}
    ${advice}
    ${reroll ? rerollRow() : ''}
    ${skip ? '<p class="skip"><strong>この手札を見送る</strong><br>ゲーム内でCtrlを押しながら「神殿を実行」をクリックしてください。コントローラーではプロンプトを承認してください。</p>' : ''}
    ${!moves && !spend && !waystone.use && !waystone.suggest && !reroll && !skip && !keepRooms && !visit && !advice && !optional ? '<p class="skip">変更は不要です。</p>' : ''}
    </div>${turnDetails(savedMedallions(saved, waystone))}
    <div class="cta pair">${button('back', icon('back') + ' カード', 'secondary')}${reroll ? button('reroll', 'ゲーム内でリロール済み', 'primary reroll') : button('confirm', icon('check') + ' ゲーム内で完了', 'primary')}</div>
    ${reroll && !unsafe ? button('skipReroll', 'リロールを見送る', 'small finish') : ''}`
}
$('#nav').innerHTML =
  button(
    'capture',
    icon('camera') + '<span>スクリーンショットを貼り付け</span>',
    'navbtn',
    'aria-label="スクリーンショットを貼り付け" title="スクリーンショットを貼り付け"',
  ) +
  button('guide', icon('guide') + '<span>クイックガイド</span>', 'navbtn', 'aria-label="クイックガイド"') +
  tool('menu', 'menu', '神殿メニュー')
app.innerHTML = `<div class="board-column"><section class="map panel" aria-label="神殿ボード">
    <div class="maphead"></div>
    <div class="viewport"><div class="board">
      <div class="grid">
        <div class="axis cols" aria-hidden="true">${[...'ABCDEFGHI'].map((x) => '<span>' + x + '</span>').join('')}</div>
        <div class="axis rows" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => '<span>' + (i + 1) + '</span>').join('')}</div>
        <div class="chamber" role="img" aria-label="アッツィリの広間" title="アッツィリの広間">${glyph('atziri')}</div>
        <div class="foyer"><span>入口</span></div>
      </div>
    </div></div>
    <div class="mapfoot"></div>
  </section><section class="panel summary" aria-label="神殿の進行状況"></section></div><section class="panel controls"></section>`
function render() {
  $('[data-act="capture"]').hidden = !!state.encounter || !!(state.run && state.run.step !== 'update')
  clearTimeout(previewTimer)
  if (running && running.snapshot !== state) cancelCalculation()
  const focus = document.activeElement
  const scroll = $('.controls .picker')?.scrollTop || 0
  adjustment = state.run?.step === 'update' && !state.encounter ? runLayout(state) : null
  const guided = state.encounter || state.run
  app.classList.toggle('guided', !!guided)
  app.classList.toggle('reviewing', state.phase === 'review')
  if (state.encounter?.review && !plan) plan = currentRewards()
  if (state.phase === 'review' && !plan) calculate('plan')
  if (
    state.phase === 'plan' &&
    state.rush &&
    !guided &&
    !plan &&
    (state.hand.length || state.inventory.some((k) => k.startsWith('add:')))
  ) {
    previewTimer = setTimeout(() => calculate('plan'), 150)
  }
  if (!state.rush && plan && view === 'goal' && !goal) calculate('goal')
  renderBoard()
  const box = $('.viewport')
  if (box.classList.contains('enlarged') !== enlarged) {
    box.classList.toggle('enlarged', enlarged)
    if (enlarged)
      box.scrollTo((box.scrollWidth - box.clientWidth) / 2, (box.scrollHeight - box.clientHeight) / 2)
  }
  update(
    $('.controls'),
    `${guided ? '' : steps()}<div class="content">${guided ? '' : modeSwitch()}${{ setup, plan: planning, review }[state.phase]()}</div>`,
  )
  const hand = $('#hand')
  if (hand) renderHand(hand)
  const note = $('#rushPreview')
  if (note) update(note, rushNote(state.board))
  refreshHint()
  const status = $('#save')
  status.classList.toggle('unsaved', storageError)
  status.textContent = storageError ? '保存できませんでした。このタブを開いたままにしてください。' : 'このデバイスに保存済み'
  if (scroll && $('.controls .picker')) $('.controls .picker').scrollTop = scroll
  if (focus?.dataset.act && !focus.isConnected)
    document.querySelector(`[data-act="${focus.dataset.act}"]`)?.focus({ preventScroll: true })
}
let dialogOpener
modal.addEventListener('close', () => {
  if (modal.open || !dialogOpener) return
  if (document.activeElement !== document.body && !modal.contains(document.activeElement)) return
  document.querySelector(`[data-act="${dialogOpener}"]`)?.focus({ preventScroll: true })
})
function dialog(title, html) {
  const focus = document.activeElement
  if (!modal.open) dialogOpener = focus.dataset.act
  const selector = modal.contains(focus) && focus.dataset.act ? `[data-act="${focus.dataset.act}"]` : null
  const index = selector ? [...modal.querySelectorAll(selector)].indexOf(focus) : -1
  const scroll = modal.scrollTop
  modal.innerHTML = `<div class="row"><h2 id="dialogtitle">${title}</h2>${tool('close', 'close', '閉じる')}</div>${html}<div role="alert" id="error"></div>`
  if (!modal.open) {
    modal.showModal()
    modal.scrollTop = 0
    return
  }
  const match = selector && modal.querySelectorAll(selector)[index]
  const next = match?.disabled ? match.closest('.medrow')?.querySelector('.addmed:enabled') : match
  const target = next || modal.querySelector('button')
  modal.scrollTop = next ? scroll : 0
  target.focus({ preventScroll: true })
}
let captureRequest = 0
async function capture(file) {
  if ($('[data-act="capture"]').hidden || (modal.open && !modal.querySelector('.capture'))) return
  const request = ++captureRequest
  const snapshot = state
  try {
    const { openCapture } = await import('./capture.mjs')
    if (request !== captureRequest || state !== snapshot) return
    if (modal.open && !modal.querySelector('.capture')) return
    openCapture({
      state,
      file,
      modal,
      dialog,
      name,
      titleOf,
      roman,
      apply(next) {
        if (state !== snapshot) return
        brush = null
        enlarged = false
        change(next)
        reveal(next.phase === 'plan' && !next.run ? '.controls' : '.map')
      },
    })
  } catch {
    notify('スクリーンショットツールを開けませんでした。再読み込みしてもう一度お試しください。')
  }
}
document.addEventListener('paste', (event) => {
  if (event.target.closest('input, textarea, [contenteditable]')) return
  const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
  if (file) capture(file)
})
function assign(i, c) {
  const current = preview()
  if (c?.id === 'access' || c?.id === 'sacrifice') {
    const old = current.findIndex((t) => t?.id === c.id)
    if (old !== -1 && old !== i) return notify(rooms[c.id].name + 'は既に' + coord(old) + 'にあります')
  }
  if (i === 76 && !(c?.id === 'path' && c.mask & 4)) return notify('E9には南西出口のある通路が必要です。')
  if (c?.id === 'architect') brush = null
  modal.close()
  if (adjustment) {
    if (c?.id === 'architect') runTool = null
    if (c === adjustment.original[i]) return change({ run: restoreRunTile(state, i) })
    return change({ run: amendRun(state.run, current, i, c) })
  }
  change({ board: editTile(current, i, c, atlasRules(state).cap) })
}
function adjustTile(i) {
  const { board, original, changes } = adjustment
  editing = i
  switch (activeTool()) {
    case 'move':
      if (board[i]) return notify('空きタイルを選んでください。')
      return assign(i, tile('architect'))
    case 'path':
      return choosePath('oriented', board[i]?.id === 'path' ? board[i] : null)
    case 'change':
      return board[i] ? inspect(i) : act('replace')
    case 'remove':
      if (i === 76) return inspect(i)
      if (changes.includes(i) && !board[i]) return assign(i, original[i])
      if (board[i]) return assign(i, null)
      return
  }
}
function editablePath(i) {
  const card = (adjustment?.board ?? state.board)[i]
  return i !== 76 && !state.encounter && card?.id === 'path' ? card : null
}
function pathSource(i) {
  const card = editablePath(i)
  if (!card) return ''
  const converted = !!card.converted
  return `<p>部屋がこの通路になった場合は、下で指定してください。部屋同士はつながりますが、ここから新しい通路は作れません。</p>${button(
    'pathSource:' + i,
    '元は部屋<span></span>',
    'rushSwitch medProgress',
    `role="switch" aria-checked="${converted}"`,
  )}`
}

function choosePath(action, current) {
  const entrance = action === 'oriented' && editing === 76
  const connected = current ? linked(preview(), editing).map(coord).join(', ') : ''
  const options = paths
    .filter((m) => !entrance || m & 4)
    .map((m) => {
      const selected = m === current?.mask
      return button(
        action + ':' + m,
        glyph('path', m),
        selected ? 'active' : '',
        `aria-label="${pathName(m)}" title="${pathName(m)}" aria-pressed="${selected}"`,
      )
    })
    .join('')
  dialog(
    current ? coord(editing) + ' · 通路' : '通路の出口を合わせる',
    `<p>${entrance ? '入口のために南西出口を開けたままにしてください。' : 'カードに表示された斜めの出口に合わせてください。'}</p><div class="pathlist">${options}</div>${connected ? `<p>${connected}に接続中。</p>` : ''}${current ? pathSource(editing) + editControls(current) : ''}`,
  )
}
function inspect(i) {
  const b = preview(),
    c = b[i]
  if (!c) {
    notify(coord(i) + 'は空きタイルです')
    return
  }
  if (!locked() && c.id === 'path') return choosePath('oriented', c)
  if (c.id === 'path' && !state.encounter && !state.run) {
    const step = state.phase === 'review' && view === 'plan' ? plan?.moves.findIndex((m) => m.i === i) : -1
    const anchors =
      step >= 0
        ? adj[i].filter((j) => {
            const source = b[j]
            return (
              source?.id === 'path' &&
              !source.converted &&
              c.mask & direction(i, j) &&
              plan.moves.findIndex((m) => m.i === j) < step
            )
          })
        : []
    const origin = anchors[0]
    const correction =
      anchors.length === 1 && origin !== 76 && state.board[origin]?.id === 'path'
        ? `<p>この通路を配置できませんか？隣の通路が元は部屋だったか確認してください。</p>${button('pathSource:' + origin, coord(origin) + 'は元は部屋', 'secondary')}`
        : ''
    return dialog(
      coord(i) + ' · 通路',
      `<div class="room-info">${glyph(c.id, c.mask)}<p>${pathName(c.mask)}</p></div>${pathSource(i)}${correction}${button('close', '完了', 'primary')}`,
    )
  }
  const r = rooms[c.id]
  const neighbors = linked(b, i).map(coord)
  let status = neighbors.length ? '接続 · ' + neighbors.join(', ') : ''
  if (restricted.includes(c.id)) {
    if (!reachable(b).has(i)) status = '後で使うために温存中。'
    else if (!c.locked)
      status = 'この部屋は接続されています。見送っても、退出時に失うことがあります。'
  }
  const bonus = Object.entries(r.tiers[c.t - 1])
    .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><strong>${percent(v)}</strong></div>`)
    .join('')
  dialog(
    coord(i) + ' · ' + name(c),
    `<div class="room-info">${glyph(c.id, c.mask)}<p>${r.description}</p></div>${bonus}${status ? '<p>' + status + '</p>' : ''}${c.locked ? '<p>次の不安定化から保護されています。</p>' : ''}${upgradePending(i) ? '<p>キポラトルを使う · ' + upgradeTiers(c) + '</p>' : c.upgraded ? '<p>キポラトルでアップグレード済み。</p>' : ''}${device(c) ? '<p class="warning">' + device(c) + 'を使うとこの部屋を失うことがあります。</p>' : ''}${!locked() ? editControls(c) : state.phase === 'plan' && !state.encounter && canUseConsole() && c.id === 'architect' ? button('trigger:console', reachable(state.board).has(i) ? 'アーキテクト撃破' : '先にアーキテクトへ接続', 'primary', reachable(state.board).has(i) ? '' : 'disabled') : ''}`,
  )
}
function editControls(c) {
  if (editing === 76) return ''
  return `${tierRow(c, 'level')}
    ${c.t > minimum(c.id) && !c.locked ? button('markUpgrade', (c.upgraded ? '✓ ' : '') + 'ここでキポラトル使用済み', 'small', `aria-pressed="${!!c.upgraded}"`) : ''}
    ${c.id === 'path' ? '' : button('convert', glyph('path') + ' 通路にする', 'small convert')}
    <div class="pair">${button('delete', '削除', 'secondary')}${button('replace', '置換', 'primary')}</div>`
}
function showWaystones(fromPicker) {
  const options = (key, label, first, last) => {
    const values = Array.from({ length: last - first + 1 }, (_, i) => i + first)
    return `<label>${label}<select name="${key}">${values.map((n) => `<option value="${n}" ${state.waystones[key] === n ? 'selected' : ''}>${key === 'target' && !n ? 'オフ' : n}</option>`).join('')}</select></label>`
  }
  dialog(
    'ザンティピ',
    `<p>1個ごとにランダムなウェイストーンモディファイアが追加されます。余裕でクリアできるなら1個から始めてください。</p>
    <form id="waystones">
      ${options('active', '有効なモディファイア', 0, 8)}
      ${options('target', '上限', 0, 8)}
      ${options('remaining', '1個切れるまでの周回数', 1, 10)}
      <p>モディファイアは開くたびにリロールされます。10周回ごとに1個失います。必要ならゲーム内の数に合わせてください。</p>
      <p>通常周回では上限まで使ってください。ラッシュやボス戦では温存してください。</p>
      <button class="primary" type="submit">保存</button>
    </form>`,
  )
  const form = $('#waystones')
  form.onsubmit = (e) => {
    e.preventDefault()
    const values = Array.from(new FormData(form), ([key, n]) => [key, Number(n)])
    change({ waystones: waystoneSettings(Object.fromEntries(values)), limitSet: true, tryOne: false }, plan)
    if (fromPicker) showMedals()
    else modal.close()
  }
}

function showMedals() {
  const maxTier = roman[atlasRules(state).cap]
  const progress =
    !state.atlasReady && state.inventory.includes('upgrade')
      ? button(
          'medProgress',
          '超越の進歩 · ティアIV<span></span>',
          'rushSwitch medProgress',
          `role="switch" aria-checked="${state.progress}"`,
        )
      : ''
  dialog(
    'メダリオン · ' + state.inventory.length + ' / 6',
    `<p>${state.inventory.length === 6 ? bagAdvice() : 'ゲーム内で持っているメダリオンだけを追加してください。'}</p>${slotAdvice(spareMedallion(state))}${Object.entries(
      medallions,
    )
      .map(([k, [label, help]]) => {
        const n = state.inventory.filter((x) => x.split(':')[0] === k).length
        const description = k === 'upgrade' ? help + ' · 最大' + maxTier : help
        return `<div class="medrow">${button('med:' + k, medal(k) + `<span>${label}<small>${description}</small></span>`, 'addmed', state.inventory.length >= 6 ? 'disabled' : '')}${tool('subtract:' + k, 'minus', label + 'を削除', !n)}<b>${n}</b>${tool('med:' + k, 'plus', label + 'を追加', state.inventory.length >= 6)}</div>${k === 'upgrade' ? progress : ''}`
      })
      .join(
        '',
      )}${button('waystones:picker', 'ウェイストーンモッド · ' + state.waystones.active + '/8 ' + icon('edit'), 'small')}${button('close', '完了', 'primary')}`,
  )
}
function addMed(k) {
  if (state.inventory.length >= 6) return
  change({ inventory: [...state.inventory, k] })
  showMedals()
}
function handAdd(c) {
  modal.close()
  if (c.id === 'sacrifice' && state.hand.some((card) => card.id === c.id))
    return notify('生贄の間は1つだけ配置できます。')
  if (state.hand.length >= 12) return notify('追加する前にカードを1枚削除してください。')
  const hand = [...state.hand, c]
  if (hand.length === state.redraw && (!state.rush || bossRoute(state.board).tiles.length)) {
    enlarged = false
    change({ hand, phase: 'review', redraw: 0 })
    return reveal('.map')
  }
  change({ hand })
}
function updateModifiers() {
  const list = $('#modifierList')
  if (state.phase === 'review' && view !== 'current' && (!plan || (view === 'goal' && !state.rush && !goal)))
    return update(list, '<p>モディファイアを計算中…</p>')
  const sums = displayedTotals(preview(), undefined, atlasRules(state))
  const rows = Object.entries(sums)
    .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><strong>${percent(v)}</strong></div>`)
    .join('')
  update(list, rows || '<p>部屋を接続すると、ここに効果が表示されます。</p>')
}
function showStats() {
  dialog(
    '神殿モディファイア',
    `<p>接続された部屋のみ。同じ部屋は4個目から効果が減ります。</p>${state.atlasReady ? '<p>多様性と4方向に隣接する部屋に対するアトラスボーナスの見積もりを含みます。</p>' : ''}<div id="modifierList" aria-live="polite"></div><p>モンスターのレアリティと宝箱のレアリティは別々の戦利品に適用されます。どちらもアッツィリのジェム確率を予測しません。</p>`,
  )
  updateModifiers()
}
const vaultChoices = [
  ['献上品', 'ヴァールユニーク'],
  ['設計図', 'メダリオン'],
  ['富', '神殿カレンシー'],
  ['家宝', 'アッツィリのユニーク+20%'],
]
function showAtlas(choice = 3) {
  const route = [
    [576, 781],
    [517, 680],
    [517, 587],
    [633, 477],
    [633, 379],
    [722, 378],
    [722, 270],
  ]
  const extra = [
    [518, 179],
    [632, 179],
    [414, 270],
    [518, 270],
    [632, 270],
    [414, 379],
    [518, 379],
    [809, 379],
    [307, 476],
    [405, 477],
    [518, 477],
    [751, 477],
    [841, 477],
    [246, 587],
    [354, 587],
    [688, 587],
    [784, 587],
    [903, 587],
    [195, 680],
    [304, 680],
    [413, 680],
    [635, 680],
    [832, 680],
    [957, 680],
    [137, 781],
    [278, 781],
    [435, 781],
    [717, 781],
    [891, 781],
    [1015, 781],
  ]
  const rings = (points) => points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="31"/>`).join('')
  dialog(
    '神殿アトラス',
    `
   <div class="atlas" role="img" aria-label="開始地点から左上、上、右上、上、右、上へ進むとアッツィリの資産に到達します。選択肢${choice}、${vaultChoices[choice - 1][0]}を選択中。">
    <img src="./assets/atlas.png" width="1138" height="991" alt="">
    <svg viewBox="0 0 1138 991" aria-hidden="true">
     <g fill="none" stroke="#f7c782" stroke-width="4" opacity=".72">${rings(extra)}</g>
     ${route
       .slice(1)
       .map(([x, y], i) => {
         const [a, b] = route[i]
         const distance = Math.hypot(x - a, y - b)
         const dx = (x - a) / distance,
           dy = (y - b) / distance
         const radius = i === route.length - 2 ? 55 : 31
         return `<line x1="${a + dx * 31}" y1="${b + dy * 31}" x2="${x - dx * radius}" y2="${y - dy * radius}" stroke="#86e6ce" stroke-width="9"/>`
       })
       .join('')}
     <g fill="#86e6ce33" stroke="#97ffe0" stroke-width="7">${rings(route.slice(0, -1))}</g>
     <circle cx="722" cy="270" r="55" fill="#13281f" stroke="#98ffe1" stroke-width="9"/>
     <text x="722" y="299" font-size="84" font-weight="bold" fill="#c4ffec" text-anchor="middle">${choice}</text>
    </svg>
    <b>36 / 36</b>
   </div>
   <h3>アッツィリの資産</h3>
   <div class="vault-options">${vaultChoices.map(([label, reward], i) => button('vaultChoice:' + (i + 1), `<b>${i + 1}</b><span>${label}<small>${reward}</small></span>`, choice === i + 1 ? 'active' : '', `aria-pressed="${choice === i + 1}"`)).join('')}</div>
   <p><strong>カレンシー目当てなら3。</strong>構築中にメダリオンが必要なら2を選んでください。この選択はアッツィリの宝物庫にのみ影響します。</p>
   <details><summary>キーストーンまでの6ポイント</summary>
   <ol><li>不安定化の軽減</li><li>訓練と準備</li><li>不安定化の軽減</li><li>血の儀式の祭服</li><li>不安定化の軽減</li><li>アッツィリの資産</li></ol></details>
   <details><summary>ゲーム内の全割り振り</summary><img class="atlas-frame" src="./assets/atlas-full.webp" alt="36/36の神殿アトラス。不安定化の軽減のツールチップが開いている"></details>
   ${button('guide', icon('back') + ' クイックガイド', 'secondary')}`,
  )
}
function bagAdvice() {
  if (state.rush) return 'プフアテとウロモティは隙間用に保持してください。ザンティピは周回用に残してください。'
  if (state.smithies) return '鍛冶場、ゴーレム作業所、発電機を温存してください。キポラトルはティアIV用に保持してください。'
  if (forecast(state.board, state.farm).stage === 'Farming')
    return '修理と保護を保持してください。ザンティピは上限までだけ取ってください。'
  return 'ウロモティ、プフアテ、キポラトルを保持してください。余分なハヨキとザンティピから先に見送ってください。'
}

function medallionGuide() {
  const tips = {
    add: '不足している接続は修理や短いボスルート用に保持してください。',
    reroll: '番号の付いた部屋を先に配置してください。オレンジのカードをすべて（通路を含む）リロールし、新しいドローを入力してください。',
    upgrade: '青いタイルごとに1個使ってください。超越の進歩がある場合はIII → IVを優先してください。',
    lock: '貴重な部屋を1周回保護してください。キポラトルのない部屋を選んでください。',
    extra: '開く前にアーキテクトへ使ってください。戦闘後にハイライトされたスロットをすべて指定してください。',
    reward: '開く前に配置済みの報酬をリロールしてください。王家の連絡通路は保持してください。',
    waystone:
      '余裕のある周回で1個試してください。繰り返し使う上限を設定してください。10回開くごとにモディファイアを1個失います。',
  }
  return `<details class="medGuide"><summary>どのメダリオンを保持すべきですか？</summary>
    <p><strong>バッグがいっぱいですか？</strong> ${bagAdvice()}</p>
    ${Object.entries(tips)
      .map(([key, tip]) => `<div>${medal(key)}<span><strong>${titleOf(key)}</strong> ${tip}</span></div>`)
      .join('')}
    <p>部屋メダリオンは開く前に使ってください。温存分はターンの詳細で確認してください。ゲーム内で余分を捨てたら、ここで<strong>捨てた</strong>を選んでください。</p>
  </details>`
}

function showSettings() {
  const atlas = state.atlasReady
    ? '神殿アトラスの36ポイントすべてがクイックガイドに表示されています。'
    : '構築しながら<strong>神殿アトラスの36ポイントすべて</strong>を目指してください。部屋を多く残すため、不安定化の軽減を先に取ってください。'
  const snake = button(
    'snake',
    glyph('armoury') + ' スネーク戦略<span></span>',
    'rushSwitch snakeSwitch',
    `role="switch" aria-checked="${state.snake}" aria-describedby="snakeDetail"`,
  )
  dialog(
    '設定',
    `<p>${atlas}</p>
    ${snake}
    <p id="snakeDetail">${state.snake
      ? 'フル神殿では長いチェーンを1本構築します。柔軟な配置にするにはスネークをオフにしてください。'
      : 'フル神殿では固定ルートに従わず、戦利品で部屋を選びます。'}</p>
    <div class="pair">${button('guide', 'クイックガイド', 'secondary')}${button('close', '完了', 'primary')}</div>`,
  )
}

function showGuide() {
  dialog(
    'クイックガイド',
    `
 <h3>神殿アトラスの進行度</h3>
 ${button('ready', state.atlasReady ? '✓ 全ポイント取得済み · 取り消す' : '36ポイントすべて持っています', 'secondary', `aria-pressed="${state.atlasReady}"`)}
 ${
   state.atlasReady
     ? ''
     : `<details class="partial"><summary>まだポイントを集めていますか？</summary><p>ゲーム内で持っているパッシブを指定してください。</p>
 ${button('progress', (state.progress ? '✓ ' : '') + '超越の進歩 · ティアIV', 'small', `aria-pressed="${state.progress}"`)}
 ${button('prerogative', (state.prerogative ? '✓ ' : '') + '王家の特権 · 15%で存続', 'small', `aria-pressed="${state.prerogative}"`)}</details>`
 }
 <details class="medGuide"><summary>戦利品はどこから得られますか？</summary>
 <p><strong>フル神殿。</strong>パックとレアを倒してカレンシー、ゴールド、貴重な装備を得てください。装備庫、鍛冶場、接続された宝物庫を確認してください。兵舎はパックを追加し、軍団の兵舎はレアを追加します。司令官はレアを強化し、ドロップを増やします。</p>
 <p><strong>鍛冶場。</strong>ティアIII・IVの鍛冶場でヴァール注入器を入手し、カレンシー取引所で売ってください。ティアIVの鍛冶場ボスを倒すと追加の注入器が得られます。クラフトするアイテムを持ち込まなくても注入器は入手できます。</p>
 <p>ゴーレム作業所を鍛冶場に接続してください。通路を通して発電機で電力を供給してください。キポラトルはティアIV用に温存してください。</p>
 <p><strong>任意のクラフト。</strong>注入器を残して、品質20%の対応装備に傑作の鍛冶場を使うこともできます。品質をさらに上げるか、アイテムが穢れることがあります。</p>
 <p><strong>アッツィリ・ラッシュ。</strong>アッツィリの宝物庫への最速ルートを進んでください。道中の近くの報酬も回収してください。</p>
 <p><strong>レアリティ。</strong>錬金術研究所と宝物庫はモンスターのアイテムレアリティを上げます。鍛冶場は宝箱のレアリティを上げます。生贄の間はレア宝箱を追加します。ティアIVの錬金術ボスはソウルコアを追加ドロップしますが、戦闘で研究所を失うことがあります。</p>
 <p><strong>制限付き宝物庫。</strong>キシャラの宝物庫でカレンシーを、崇敬の宝物庫でランダムなリネージュジェムを回収してください。接続されると、これらの宝物庫は退出時に通常消えます。開けることで他の場所に追加の喪失があることは確認されていません。</p>
 <p><strong>部屋ボーナス。</strong>ゴーレム作業所は軍事系の部屋と鍛冶場を強化します。スパイマスターは両研究所、発電機、肉の外科手術室、超越の兵舎を強化します。ソーマタジーの広間は宝物庫、穢れの間、生贄の間を強化します。</p>
 <p><strong>部屋の喪失。</strong>各周回でランダムな部屋が消えることがあります。ボスを倒すと喪失が増えます。通常の宝物庫は1ティアのみです。レアリティボーナスを残すため、中央の宝物庫は閉じたままにしてください。</p>
 <p><strong>アーキテクト。</strong>倒すと新しい提示が得られるか、部屋を移動できます。チェーンが完成したら、喪失を抑えるために生かしておいてください。</p>
 </details>
 <details class="medGuide"><summary>フル神殿でスネークを構築する</summary>
 <p>スネークはデフォルトでオンです。固定ルートなしで構築するには、設定でオフにしてください。</p>
 <p><strong>新しい神殿。</strong>一時的な通路でB2へ到達してください。B1に装備庫を置き、両端に沿って構築してください。錬金術研究所2つ、ソーマタジーの広間2つ、穢れの間1つ、装備庫1つをウロモティに温存してください。生贄の間で接続が完成します。</p>
 <p><strong>既存のチェーン。</strong>ボードの座標に従ってください。既に発電機のチェーンがある場合は、E8の通路を保持し、端に沿って鍛冶場とゴーレム作業所を構築してください。</p>
 <p><strong>一時的な通路。</strong>ゲーム内で見た喪失だけを指定してください。ソルバーが空いた隙間を埋めます。可能ならチェーン上の錬金術研究所はティアIII未満に保ってください。</p>
 <p><strong>チェーンを守る。</strong>アーキテクトへ到達したら、生かしたままアッツィリを見送ってください。喪失を受け止める予備の枝を追加してください。隙間の修理を優先してください。</p>
 </details>
 ${medallionGuide()}
 <details class="medGuide"><summary>通路が多すぎますか？</summary>
 <p>通路は隙間を埋め、発電機へ電力を供給するために使ってください。メダリオンのドロップ対象にはなりますが、ボーナス部屋の場所を取ります。</p>
 <p>部屋が通路になった場合は、それをタップして<strong>元は部屋</strong>をオンにしてください。部屋同士はつながりますが、新しい通路と発電機には元の通路が必要です。ソルバーは周回後に記録した変換を覚えます。</p>
 <p>強い周回を維持し、通常周回で空きを作ってください。通路が目標を圧迫したら<strong>空きを作るためラッシュ</strong>をタップしてください。アーキテクトは通路をいくつか消せます。アッツィリは通常もっと消せます。どちらも大切な部屋を失う可能性があります。</p>
 <p>各周回の後に喪失を指定してください。空きができたら、またはアッツィリの後に、ソルバーは周回に戻ります。<strong>最初から</strong>はこのプランナーだけをリセットします。</p>
 </details>
 <h3>アッツィリ・ラッシュ</h3>
 <p>レベル75以上でアッツィリを周回し、アッツィリの交わりとゼルフィの悪名を狙ってください。どちらのドロップ率も上げる部屋ボーナスは確認されていません。</p>
 <ol><li>ゲーム内でアーキテクトが現れる場所を指定してください。配置を固定し、カードを入力して番号に従ってください。</li><li><strong>アーキテクト撃破</strong>を選んでください。コンソールが提示するカードをすべて入力してください。ハイライトされたタイルを1回ずつ指定してください。<strong>報酬を計算</strong>を選んでください。神殿が閉じたら、アーキテクトの新しいタイルをタップしてください。</li><li><strong>E1にも到達できるまで、王家の連絡通路は接続しないでください。</strong>早く開けると広間を失うリスクがあります。</li><li>両方が入口へ接続されたら、王家の連絡通路の儀式を完了してください。アッツィリを倒し、宝物庫で彼女のメダリオンを使ってください。</li></ol>
 <p>ボスとは別々の周回で戦ってください。討伐が速い場合は、リネージュのドロップのためにジャドの語られざる歴史を検討してください。ピナクルボスは受けるダメージが35%減ります。宝物庫への効果は未確認です。</p>
 <h3>1. 神殿ポイント36をすべて獲得する</h3>
 <p>アトラス開始地点の北東にあるリラ・ヴァールのマップをクリアしてください。最初の討伐にはアッツィリ・ラッシュを使ってください。アーキテクトを倒してメダリオンを解放し、王家の連絡通路を開けて自分の神殿でアッツィリを倒してください。残りのポイントを集めながら構築するために、フル神殿に戻してください。</p>
 ${button('atlas', 'アッツィリの資産 · 富3 ' + icon('guide'), 'secondary atlas-link')}
 <p>小さな不安定化の軽減ノードを先に取ってください。メダリオンのために盗まれた権威、部屋ボーナスのために電力リレー、神殿カレンシーのために帝国の富を優先してください。</p>
 <p>部屋メダリオンを集める間、失われたアーキテクトは最後に残すことを検討してください。ドロッププールにザンティピが追加されます。</p>
 <h3>2. コンソールに充電する</h3>
 <p>スロットを神殿の石板で埋めてください。<strong>ヴァールのビーコンから追加のクリスタルを得る確率5〜10%</strong>を優先してください。すべてのビーコンをクリアしてください。</p>
 <p>クリスタル6個で1周回開けます。10周回分として最大60個まで貯められます。素早くクリアできるようになったら、より高いティアを周回してください。</p>
 <h3>3. 戦利品のために構築する</h3>
 <p>E9から部屋、ティア、アーキテクト、通路の出口を合わせてください。配置を固定してください。すべてのカードと、持っているメダリオンだけを入力してください。カードを順番に配置し、<strong>ゲーム内で完了</strong>を選んでください。未使用のカードは消えます。</p>
 <h3>4. 大切な部屋を維持する</h3>
 <p>アーキテクト戦の後、提示された報酬をすべて入力してください。ハイライトされたタイルを1回ずつ指定してください。王家の連絡通路にはレベル75以上と、その広間のない神殿が必要です。バイオームカードのために古代人の秘密を有効にしてください。</p>
 <p>予備のタイルは空けておいてください。任意の報酬はタップして追加してください。ユニークの宝物庫は、そのカードのユニークが欲しい場合のみ取ってください。</p>
 <p>生贄の部屋カードでは、対象の部屋だけをタップしてください。</p>
 <p>報酬を温存するにはルートの外に置いてください。入口が制限付き部屋へ到達したら、その周回で訪れてください。報酬を見送っても部屋は守られません。</p>
 <p>入る前に青いタイルごとにキポラトルを1個使ってください。ティアIVを解放済みなら<strong>超越の進歩</strong>をオンにしてください。以前のアップグレードは準備で指定してください。</p>
 <p>起こりそうな喪失は<strong>周回後</strong>で確認してください。表示された装置を使うと部屋を失うことがあります。脆弱なスパイマスターは別のスパイマスターをアップグレードするために死ぬことがあります。</p>
 <p>使い捨ての脇の枝を残してください。部屋メダリオンは修理用に温存してください。ボスを倒すと喪失が増えます。チェーンの途中でも部屋が通路になることがあります。</p>
 <p>失った部屋をタップするか、赤い×をタップして復元してください。ティアとボーナスは自動で更新されます。新しい出口には<strong>通路</strong>、ティアの修正には<strong>編集</strong>を使ってください。</p>
 <p>見積もりをタップして、マップ速度とクリスタル獲得量を入力してください。3周回記録すると、ソルバーが目標を維持できるか推定します。</p>
 ${button('close', '了解', 'primary')}`,
  )
}
function commitTurn(reroll) {
  if (!reroll && royalAtRisk(plan.board)) return notify('神殿を周回する前にE1へ接続してください。')
  const next = recordPlan(state, plan, reroll)
  if (!next) return
  change(next)
  reveal(adjustment ? '.map' : '.controls')
}
function act(action) {
  const [a, x, result] = action.split(':'),
    i = Number(x)
  switch (a) {
    case 'keepArchitect':
      if (state.board[i]?.id !== 'architect') return
      modal.close()
      return change({ board: editTile(state.board, i, state.board[i], atlasRules(state).cap) })
    case 'farm':
    case 'smithies':
    case 'rush':
      if (!state.encounter && !state.run && a !== strategy())
        change({ rush: a === 'rush', smithies: a === 'smithies', recovering: false, skipReroll: false })
      return
    case 'recover': {
      const missing = bossRoute(state.board).stage === 'missing'
      if (missing) brush = tile('architect')
      change({ rush: true, recovering: true, phase: missing ? 'setup' : 'plan' })
      if (missing) notify('アーキテクトの現在のタイルをタップしてください（移動していなくても）。')
      return reveal(missing ? '.map' : '.controls')
    }
    case 'zoom':
      enlarged = !enlarged
      return render()
    case 'undo':
      return historyStep(undo, redo)
    case 'redo':
      return historyStep(redo, undo)
    case 'capture':
      return capture()
    case 'menu':
      return dialog(
        '神殿メニュー',
        `<div class="menulist">${button('guide', icon('guide') + ' クイックガイド')}${button('settings', icon('edit') + ' 設定')}${button('demo', icon('example') + ' サンプルを試す')}${button('reset', icon('reset') + ' 最初から')}</div>`,
      )
    case 'dismissBanner':
      state.bannerDismissed = true
      $('#snakeBanner').hidden = true
      if (!storageError) save()
      return
    case 'bannerSettings':
    case 'settings':
      return showSettings()
    case 'snake':
      state = { ...state, snake: !state.snake }
      if (strategy() === 'farm') {
        state.skipReroll = false
        plan = goal = projection = null
        view = 'plan'
      }
      if (!storageError) save()
      render()
      return showSettings()
    case 'close':
      return modal.close()
    case 'atlas':
      return showAtlas()
    case 'vaultChoice': {
      const scroll = modal.scrollTop
      showAtlas(i)
      modal.scrollTop = scroll
      modal.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
      return
    }
    case 'medProgress': {
      const scroll = modal.scrollTop
      change({ progress: !state.progress })
      showMedals()
      modal.scrollTop = scroll
      modal.querySelector('[data-act="medProgress"]').focus({ preventScroll: true })
      return
    }
    case 'progress':
    case 'prerogative': {
      const scroll = modal.scrollTop
      change({ [a]: !state[a] })
      showGuide()
      modal.querySelector('.partial').open = true
      modal.scrollTop = scroll
      modal.querySelector(`[data-act="${a}"]`).focus({ preventScroll: true })
      return
    }
    case 'ready':
      modal.close()
      return change({ atlasReady: !state.atlasReady })
    case 'clearPace':
      modal.close()
      return change({ farm: { ...state.farm, history: [] } })
    case 'guide':
      return showGuide()
    case 'demo':
    case 'reset':
      return dialog(
        a === 'demo' ? 'サンプルのターンを試しますか？' : '最初からやり直しますか？',
        `<p>${a === 'demo' ? 'カード6枚とメダリオン2個のサンプル配置を読み込みます。固定してソルバーを試してください。' : '配置、カード、メダリオンをクリアします。'} ここに保存されたボードだけが変わります。このタブを閉じるか再読み込みするまでは元に戻せます。</p><div class="pair">${button('close', 'キャンセル', 'secondary')}${button('load:' + a, a === 'demo' ? 'サンプルを読み込む' : '最初から', 'primary')}</div>`,
      )
    case 'load':
      modal.close()
      brush = null
      enlarged = false
      change({
        ...(x === 'demo' ? demo() : initial()),
        snake: state.snake,
        bannerDismissed: state.bannerDismissed,
        atlasReady: state.atlasReady,
        progress: state.progress,
        prerogative: state.prerogative,
        rush: state.rush && !state.recovering,
        smithies: state.smithies,
        farm: { ...state.farm, history: [] },
      })
      return reveal('.map')
    case 'forecast':
      return showForecast()
    case 'stats':
      return showStats()
    case 'gaps':
      return dialog(
        '未接続の部屋',
        '<p>これらの部屋はE9の入口へ接続されていないため、ボーナスがありません。ゲーム内で接続されている場合は、ここで部屋と通路の出口を確認してください。</p><p>' +
          disconnected(preview()).map(coord).join(', ') +
          '</p>',
      )
    case 'defeated':
    case 'skipBoss':
      change({ run: { ...state.run, step: 'update', atziri: a === 'defeated' } })
      return reveal('.map')
    case 'runTool':
      runTool = x
      render()
      return reveal('.map')
    case 'editSpy':
      editing = i
      return dialog(name(preview()[i]) + ' · ' + coord(i), tierRow(preview()[i], 'level'))
    case 'restoreTile':
      return assign(i, adjustment.original[i])
    case 'saveRun':
    case 'unchanged':
      if (adjustment.needsArchitect) return
      const completed = completeRun(state, a === 'unchanged' ? adjustment.original : adjustment.board)
      change(completed)
      if (completed.recovering === false) notify('周回に戻りました。')
      return reveal('.controls')
    case 'edit':
      change({ phase: 'setup', encounter: null })
      return reveal('.map')
    case 'lock':
      if (state.rush && bossRoute(state.board).stage === 'missing') {
        brush = tile('architect')
        render()
        notify('神殿に表示されているアーキテクトを指定してください。')
        return reveal('.map')
      }
      if (state.board[76]?.id !== 'path' || !(state.board[76].mask & 4))
        return notify('まずE9に南西出口のある通路を配置してください。')
      brush = null
      change({ ...finishRun(state), phase: 'plan' })
      return reveal('.controls')
    case 'erase':
      brush = brush?.id === 'erase' ? null : { id: 'erase' }
      return render()
    case 'palette':
      return dialog('ブラシを選ぶ', picker(ids, 'brush', brush?.id))
    case 'brush':
      if (x === 'path') return choosePath('pathBrush')
      modal.close()
      brush = brush?.id === x ? null : tile(x, minimum(x))
      return render()
    case 'pathBrush':
      modal.close()
      brush = tile('path', 1, i)
      return render()
    case 'tier':
      brush = { ...brush, t: i }
      return render()
    case 'toCards':
      return $('.controls').scrollIntoView({ block: 'start' })
    case 'trigger':
      if (x === 'console' && !canUseConsole()) return
      if (x === 'console' && !reachable(state.board).has(architect(state.board)))
        return notify('先にアーキテクトを入口へ接続してください。')
      if (state.phase !== 'plan' || (x === 'console' ? architect(state.board) : chamber(state.board)) < 0)
        return
      modal.close()
      change({ encounter: newEncounter(x, state.atlasReady) })
      return reveal(x === 'altar' ? '.map' : '.controls')
    case 'cell':
      if (state.encounter && !state.encounter.review) return markTile(i)
      if (adjustment) return adjustTile(i)
      editing = i
      if (locked()) return inspect(i)
      if (brush?.id === 'erase') return assign(i, null)
      if (state.board[i]) return inspect(i)
      if (brush) return assign(i, brush)
      return act('replace')
    case 'inspect':
      return inspect(i)
    case 'markUpgrade':
      return assign(editing, { ...preview()[editing], upgraded: !preview()[editing].upgraded })
    case 'pathSource': {
      const c = editablePath(i)
      if (!c) return
      const next = { ...c, converted: !c.converted }
      if (adjustment) return assign(i, next)
      modal.close()
      return change({ board: editTile(state.board, i, next, atlasRules(state).cap) })
    }
    case 'level':
      return assign(editing, { ...preview()[editing], t: i })
    case 'delete':
      return assign(editing, null)
    case 'convert':
      return choosePath('oriented')
    case 'replace':
      return dialog('部屋を選ぶ · ' + coord(editing), picker(ids, 'choose'))
    case 'choose':
      if (x === 'path') return choosePath('oriented')
      temp = tile(x, minimum(x))
      if (rooms[x].max === 1) return assign(editing, temp)
      return dialog(
        rooms[x].name,
        `<p>${rooms[x].description}</p>${tierRow(temp, 'chooseTier')}${button('place', coord(editing) + 'に配置', 'primary')}`,
      )
    case 'chooseTier':
      temp = { ...temp, t: i }
      for (const choice of modal.querySelectorAll('.tier button')) {
        const active = choice.dataset.act === action
        choice.classList.toggle('active', active)
        choice.setAttribute('aria-pressed', active)
      }
      return
    case 'place':
      return assign(editing, temp)
    case 'oriented': {
      if (editing === 76 && !(i & 4)) {
        $('#error').textContent = 'E9には南西出口のある通路を選んでください。'
        return
      }
      const path = editablePath(editing)
      return assign(editing, path ? { ...path, mask: i } : tile('path', 1, i))
    }
    case 'offer':
      return x === 'path' ? choosePath('pathOffer') : handAdd(tile(x))
    case 'pathOffer':
      return handAdd(tile('path', 1, i))
    case 'remove':
      return change({ hand: state.hand.filter((_, n) => n !== i) })
    case 'clear':
      return change({ hand: [] })
    case 'medals':
      return showMedals()
    case 'spare':
      return dialog(
        'スロットを空ける',
        `<p>より良いドロップのために、ゲーム内で<strong>${titleOf(state.inventory[i])}</strong>を1個捨ててください。</p>
        <div class="pair">${button(state.phase === 'review' ? 'close' : 'medals', '保持する', 'secondary')}${button('discard:' + i, '捨てた', 'primary')}</div>`,
      )
    case 'discard': {
      const current = state.phase === 'review' ? plan : null
      if (spareMedallion(state, current)?.n !== i) return
      change({ inventory: state.inventory.filter((_, n) => n !== i) }, current)
      if (current) return modal.close()
      return showMedals()
    }
    case 'applyRoom':
      if (result === 'extra')
        return dialog(
          '追加の報酬スロット',
          `<p>神殿を開く前に、${coord(i)}のアーキテクトへエスタズンティを使ってください。</p>
          <div class="pair">${button('close', 'まだ', 'secondary')}${button('recordExtra:' + i, '使った', 'primary')}</div>`,
        )
      return dialog(
        coord(i) + 'でどの報酬になりましたか？',
        picker(
          restricted.filter((id) => id !== 'access'),
          'rewardResult:' + i,
        ),
      )
    case 'recordExtra':
    case 'rewardResult': {
      const changeSet = recordRoomMedallion(state, plan, a === 'recordExtra' ? 'extra' : 'reward', i, result)
      if (!changeSet) return
      modal.close()
      return change(changeSet.patch, changeSet.plan)
    }
    case 'waystones':
      return showWaystones(x === 'picker')
    case 'tryOne':
      return change({ tryOne: true }, plan)
    case 'med':
      if (x === 'add') return dialog('ウロモティにはどの部屋が記されていますか？', picker(medallionRooms, 'added'))
      return addMed(x)
    case 'added':
      return addMed('add:' + x)
    case 'removeMed':
      return change({ inventory: state.inventory.filter((_, n) => n !== i) })
    case 'subtract': {
      if (x === 'add' && new Set(state.inventory.filter((k) => k.startsWith('add:'))).size > 1)
        return dialog(
          'ウロモティを削除',
          state.inventory
            .map((k, n) =>
              k.startsWith('add:')
                ? button('dropRoom:' + n, glyph(k.slice(4)) + rooms[k.slice(4)].name, 'use')
                : '',
            )
            .join(''),
        )
      const n = state.inventory.findLastIndex((k) => k.split(':')[0] === x)
      act('removeMed:' + n)
      return showMedals()
    }
    case 'dropRoom':
      act('removeMed:' + i)
      return showMedals()
    case 'solve':
      enlarged = false
      change({ phase: 'review', redraw: 0 }, plan, running)
      return reveal('.map')
    case 'used': {
      const { used } = projection
      cancelCalculation()
      goal = null
      projection = predict(used.includes(i) ? used.filter((j) => j !== i) : [...used, i])
      return render()
    }
    case 'view':
      view = x
      render()
      return reveal('.map')
    case 'back':
      change({ phase: 'plan', redraw: 0 })
      return reveal('.controls')
    case 'skipReroll':
      if (!plan?.reroll) return
      return change({ skipReroll: true })
    case 'exposedRun':
      return dialog(
        'この神殿はもう周回しましたか？',
        `<p>未確認のカードが消え、メダリオンは保持されます。次に、ボードで変わった場所を指定してください。</p>
        <div class="pair">${button('close', 'キャンセル', 'secondary')}${button('recordExposed', 'はい、周回しました', 'primary')}</div>`,
      )
    case 'recordExposed': {
      const next = recordExposedRun(state)
      if (!next) return
      modal.close()
      change(next)
      return reveal(adjustment ? '.map' : '.controls')
    }
    case 'confirm':
    case 'reroll':
      return commitTurn(a === 'reroll')
    default:
      if (state.encounter) return eventAction(a, x, i)
  }
}
$('.grid').addEventListener('contextmenu', (e) => {
  const cell = e.target.closest('.cell')
  if (!cell || e.pointerType === 'touch' || locked() || modal.open) return
  const i = Number(cell.dataset.act.split(':')[1])
  const room = preview()[i]
  if (!room || i === 76) return
  e.preventDefault()
  editing = i
  dialog(
    'このタイルを削除しますか？',
    `<div class="room-info">${glyph(room.id, room.mask)}<p>${rooms[room.id].name} · ${coord(i)}</p></div>
    <div class="pair">${button('close', 'キャンセル', 'secondary')}${button('delete', '削除', 'primary')}</div>`,
  )
})
$('.controls').addEventListener('contextmenu', (e) => {
  if (state.phase !== 'plan' || e.pointerType === 'touch') return
  if (state.encounter) {
    const option = e.target.closest('[data-act^="special:"]')
    if (!option) return
    e.preventDefault()
    const i = state.encounter.cards.findLastIndex((c) => c.id === option.dataset.act.split(':')[1])
    if (i >= 0) act('dropEvent:' + i)
    return
  }
  if (state.run) return
  const card = e.target.closest('[data-act^="offer:"], [data-act^="remove:"]')
  if (!card) return
  e.preventDefault()
  const [action, value] = card.dataset.act.split(':')
  const i = action === 'remove' ? Number(value) : state.hand.findLastIndex((c) => c.id === value)
  if (i >= 0) act('remove:' + i)
})
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el && !el.disabled) act(el.dataset.act)
  if (e.target === modal) {
    const r = modal.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close()
  }
})
document.addEventListener('keydown', (e) => {
  if (modal.open) return
  if (e.key === 'Escape') {
    brush = null
    render()
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    act(e.shiftKey ? 'redo' : 'undo')
  }
  const focused = e.target.closest('.cell')
  if (!focused || !e.key.startsWith('Arrow')) return
  const i = Number(focused.dataset.act.split(':')[1])
  if ((e.key === 'ArrowLeft' && i % 9 === 0) || (e.key === 'ArrowRight' && i % 9 === 8)) return
  const next = i + ({ ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0)
  e.preventDefault()
  const destination = document.querySelector(`[data-act="cell:${next}"]`)
  if (destination) {
    focused.tabIndex = -1
    destination.tabIndex = 0
    destination.focus()
  }
})
function checkArchitect() {
  const chambers = state.board.flatMap((c, i) => (c?.id === 'architect' ? [i] : []))
  if (chambers.length < 2) return
  dialog(
    'アーキテクトはどこですか？',
    '<p>セーブデータに余分な広間があります。ゲーム内で表示されているものを保持してください。</p>' +
      chambers
        .map((i) => button('keepArchitect:' + i, glyph('architect') + ' ' + coord(i) + 'を保持', 'use'))
        .join(''),
  )
}
$('#snakeBanner').hidden = state.bannerDismissed
render()
checkArchitect()
