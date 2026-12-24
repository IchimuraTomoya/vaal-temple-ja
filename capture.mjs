import { rooms, medallionRooms, offered } from './rooms.mjs'
import { medallions, runLayout } from './state.mjs'
import { coord, minimum, paths, pathName, tile } from './engine.mjs'
import { icon, glyph, medal } from './icons.mjs'
import { bossRoute } from './rush.mjs'
import { applyCapture } from './capture-state.mjs'

const action = (value, label, cls = '', attr = '') =>
  `<button type="button" class="${cls}" data-shot="${value}" ${attr}>${label}</button>`
const keys = ['board', 'hand', 'inventory']
const headings = { board: '神殿', hand: '部屋カード', inventory: 'メダリオン' }
const formats = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/bmp']
const accepted = formats.join(',')
let dispose

export function openCapture({ state, file, modal, dialog, name, titleOf, roman, apply }) {
  dispose?.()
  const session = new AbortController()
  const { signal } = session
  const saved = state.run ? runLayout(state).board : state.board
  let worker,
    result,
    source,
    current,
    next,
    check,
    reading = 0
  const selected = new Set()
  dispose = () => {
    session.abort()
    worker?.terminate()
    if (source) URL.revokeObjectURL(source)
    dispose = null
  }
  modal.addEventListener(
    'close',
    () => {
      if (!modal.open) dispose?.()
    },
    { signal },
  )
  function show(title, html) {
    dialog(title, '<div class="capture">' + html + '</div>')
    modal.scrollTop = 0
    modal.querySelector('[data-shot]')?.focus({ preventScroll: true })
  }
  function start(message = '') {
    show(
      'スクリーンショットを貼り付け',
      `
      <div class="capture-drop">
        ${icon('camera')}
        <strong>神殿コンソールのスクリーンショットを貼り付けるかドロップしてください</strong>
        <span>入口かアッツィリが見えるようにしてください。</span>
      </div>
      ${message ? '<p role="alert" class="warning">' + message + '</p>' : ''}
      <div class="capture-actions">
        ${navigator.clipboard?.read ? action('clipboard', icon('clipboard') + ' クリップボードを使う', 'secondary') : ''}
        ${action('upload', icon('upload') + ' スクリーンショットをアップロード', 'primary')}
      </div>
      <input type="file" hidden accept="${accepted}">
      <p class="capture-note">この端末で処理されます。画像は保存されません。</p>`,
    )
  }
  async function clipboard() {
    const attempt = ++reading
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const type = item.types.find((t) => formats.includes(t))
        if (!type) continue
        const blob = await item.getType(type)
        if (!signal.aborted && attempt === reading) read(blob)
        return
      }
      if (!signal.aborted && attempt === reading) start('先にスクリーンショットをコピーするか、ファイルを選んでください。')
    } catch {
      if (!signal.aborted && attempt === reading)
        start('クリップボードを使えません。Ctrl+Vで貼り付けるか、ファイルを選んでください。')
    }
  }
  function read(blob) {
    reading++
    if (!formats.includes(blob.type)) return start('PNG、JPEG、WebPのスクリーンショットを選んでください。')
    if (blob.size > 40 * 1024 * 1024) return start('40 MB未満の画像を選んでください。')
    show(
      'スクリーンショットを読み取り中',
      '<div class="capture-reading" role="status">タイル・カード・メダリオンを探しています…</div>',
    )
    const failed = () => {
      worker?.terminate()
      start('この画像を読み取れませんでした。PNGの全体スクリーンショットで試してください。')
    }
    try {
      worker = new Worker(new URL('./capture-worker.mjs', import.meta.url), { type: 'module' })
      worker.onerror = failed
      worker.onmessage = ({ data }) => {
        worker.terminate()
        if (data.error) return failed()
        if (!data.board && !data.hand && !data.inventory)
          return start('神殿が見つかりませんでした。盤面を広く含めて、もう一度試してください。')
        source = URL.createObjectURL(blob)
        result = data
        for (const key of keys) {
          if (data[key] && !data[key].partial) selected.add(key)
        }
        preview()
      }
      worker.postMessage(blob)
    } catch {
      failed()
    }
  }
  function heading(key, count) {
    const checked = selected.has(key)
    const previous = key === 'board' ? saved.filter(Boolean).length : state[key].length
    const amount = previous && previous !== count ? previous + ' → ' + count : count
    return `<label class="capture-label"><input type="checkbox" data-section="${key}" ${checked ? 'checked' : ''}>${headings[key]} <span>${amount}</span></label>`
  }
  function boardView() {
    if (!result.board) return ''
    const cells = saved.map((prior, i) => {
      const seen = Object.hasOwn(result.board, i)
      const c = seen ? result.board[i] : prior
      const flagged = result.uncertain.includes(i)
      const covered = !seen && result.hidden.includes(i)
      const title =
        coord(i) + ' · ' + (flagged ? 'タイルを確認' : covered ? 'ツールチップで隠れている' : c ? name(c) : '空')
      const tier = c && rooms[c.id].max > 1 ? '<small>' + (roman[c.t] || '?') + '</small>' : ''
      const contents = (c ? glyph(c.id, c.mask) + tier : '') + (flagged ? '<b>?</b>' : '')
      return action(
        'board:' + i,
        contents,
        'cell ' +
          (c ? 'filled ' : '') +
          (c?.id === 'path' ? 'road ' : '') +
          (flagged ? 'check' : seen ? '' : 'unseen'),
        `title="${title}" aria-label="${title}" ${!seen && !flagged && !covered ? 'disabled' : ''}`,
      )
    })
    const count = saved.filter((c, i) => (Object.hasOwn(result.board, i) ? result.board[i] : c)).length
    const unseen = saved.filter(
      (_, i) => !Object.hasOwn(result.board, i) && !result.uncertain.includes(i),
    ).length
    const covered = result.hidden.filter((i) => !Object.hasOwn(result.board, i)).length
    const note = covered
      ? '隠れているタイルは変更されません。ツールチップを閉じて、全体を読み取るためにもう一度貼り付けてください。'
      : unseen === 1
        ? '見えていないタイル1枚は変更されません。'
        : '見えていないタイル' + unseen + '枚は変更されません。'
    return `<section>${heading('board', count)}
      <div class="board"><div class="grid">
       <div class="chamber">${glyph('atziri')}</div>
       <div class="foyer"><span>入口</span></div>${cells.join('')}
      </div></div>
      ${unseen ? '<p class="capture-note">' + note + '</p>' : ''}</section>`
  }
  function tray(key) {
    const group = result[key]
    if (!group) return ''
    const slots = group.items.map((item, i) => {
      const label = !item ? 'スロット' + (i + 1) + 'を確認' : key === 'hand' ? name(item) : titleOf(item)
      const html = !item
        ? '?'
        : key === 'hand'
          ? glyph(item.id, item.mask)
          : item.startsWith('add:')
            ? medal(item) + glyph(item.slice(4))
            : medal(item)
      return action(key + ':' + i, html, item ? '' : 'check', `title="${label}" aria-label="${label}"`)
    })
    return `<section>${heading(key, slots.length)}
      <div class="capture-slots">${slots.join('')}</div>
      ${group.partial ? '<p class="capture-note">一覧が切り取られています。選択すると保存済みの一覧を置き換えます。</p>' : ''}</section>`
  }
  function preview() {
    check = []
    const patch = {}
    for (const key of selected) {
      if (key === 'board') {
        for (const i of result.uncertain) check.push(['board', i])
        patch.board = result.board
      } else {
        patch[key] = result[key].items
        patch[key].forEach((item, i) => {
          if (!item) check.push([key, i])
        })
      }
    }
    next = check.length ? null : applyCapture(state, patch)
    const solve =
      next &&
      next !== state &&
      !next.run &&
      next.phase === 'plan' &&
      next.hand.length &&
      (!next.rush || bossRoute(next.board).tiles.length)
    const missing = keys
      .filter((k) => !result[k])
      .map((k) => headings[k])
      .join(' · ')
    const issue = next === state && selected.size ? '部屋の重複や無効なカードがないか確認してください。' : ''
    const cta = check.length
      ? action('check', check.length + '個のスロットを確認', 'primary')
      : action(
          'apply',
          solve ? '適用して解く' : state.run ? '変更を確認' : 'スクリーンショットを適用',
          'primary',
          next === state ? 'disabled' : solve ? 'data-solve' : '',
        )
    show(
      'スクリーンショットを確認',
      `
      <div class="capture-preview">
        ${boardView()}
        <div class="capture-options">
          ${tray('hand')}${tray('inventory')}
          ${missing ? '<p class="capture-note">' + missing + 'は変更されません</p>' : ''}
          ${issue ? '<p class="warning">' + issue + '</p>' : ''}
          <p class="capture-note">タイルやスロットをタップして修正できます。</p>
        </div>
      </div>
      <div class="capture-actions">
        ${action('restart', '別の画像を試す', 'secondary')}
        ${solve ? action('only', '適用のみ', 'secondary') : ''}
        ${cta}
      </div>`,
    )
    modal.querySelector('.primary:enabled')?.focus({ preventScroll: true })
  }
  function position(key, i) {
    if (key !== 'board') return result[key].positions?.[i]
    const { x, y, dx, dy } = result.geometry
    return {
      x: x + ((i % 9) - Math.floor(i / 9)) * dx,
      y: y + ((i % 9) + Math.floor(i / 9)) * dy,
      size: dx * 2,
    }
  }
  function edit(key, i) {
    const card =
      key === 'board' ? (result.board[i] === undefined ? saved[i] : result.board[i]) : result[key].items[i]
    const label = key === 'board' ? coord(i) : key === 'hand' ? 'カード' + (i + 1) : 'メダリオン' + (i + 1)
    const ids =
      key === 'board'
        ? i === 76
          ? ['path']
          : Object.keys(rooms).filter((k) => k !== 'sacrificial')
        : offered
    const choices =
      key === 'inventory'
        ? [...Object.keys(medallions).filter((k) => k !== 'add'), ...medallionRooms.map((id) => 'add:' + id)]
        : ids
    const id = key === 'inventory' ? card : card?.id
    current = { key, i }
    const option = (id, label) => `<option value="${id}">${label}</option>`
    const options = choices.map((k) => option(k, key === 'inventory' ? titleOf(k) : rooms[k].name))
    show(
      label + 'を確認',
      `
      <div class="capture-edit">
        <canvas width="140" height="140" aria-label="元のスロット"></canvas>
        <label>${headings[key]}<select id="shotType">${option('', '選択…')}${options.join('')}</select></label>
      </div>
      <div id="shotDetail"></div>
      <div class="capture-actions">
        ${action('back', '戻る', 'secondary')}
        ${key === 'board' ? (i === 76 ? '' : action('clear', 'タイルを空にする', 'secondary')) : action('clear', '削除', 'secondary')}
        ${action('save', '完了', 'primary')}
      </div>
      ${key === 'board' ? action('keep', '保存済みタイルを保持', 'small') : ''}`,
    )
    const pos = position(key, i)
    const canvas = modal.querySelector('canvas')
    if (pos) {
      const img = new Image()
      img.onload = () => {
        const scale = img.naturalWidth / result.width
        const size = (pos.size || result.geometry?.dx * 2 || 72) * scale
        canvas
          .getContext('2d')
          .drawImage(img, pos.x * scale - size / 2, pos.y * scale - size / 2, size, size, 0, 0, 140, 140)
      }
      img.src = source
    } else canvas.hidden = true
    modal.querySelector('#shotType').value = id || ''
    details(card)
  }
  function details(card) {
    const { key, i } = current
    const id = modal.querySelector('#shotType').value
    const detail = modal.querySelector('#shotDetail')
    modal.querySelector('[data-shot="save"]').disabled = !id
    if (!id || key === 'inventory') detail.innerHTML = ''
    else if (id === 'path') {
      const masks = paths.filter((m) => key !== 'board' || i !== 76 || m & 4)
      detail.innerHTML =
        '<div class="pathlist">' +
        masks
          .map((m) =>
            action(
              'mask:' + m,
              glyph('path', m),
              card?.mask === m ? 'active' : '',
              `title="${pathName(m)}" aria-label="${pathName(m)}" aria-pressed="${card?.mask === m}"`,
            ),
          )
          .join('') +
        '</div>'
      modal.querySelector('[data-shot="save"]').disabled = !masks.includes(card?.mask)
    } else if (key === 'board' && rooms[id].max > 1) {
      const levels = [1, 2, 3, 4].filter((t) => t >= minimum(id) && t <= rooms[id].max)
      detail.innerHTML =
        '<div class="tier"><span>ティア</span>' +
        levels
          .map((t) =>
            action('tier:' + t, roman[t], card?.t === t ? 'active' : '', `aria-pressed="${card?.t === t}"`),
          )
          .join('') +
        '</div>'
      modal.querySelector('[data-shot="save"]').disabled = !levels.includes(card?.t)
    } else detail.innerHTML = ''
  }
  function finishEdit(mode) {
    const { key, i } = current
    const id = modal.querySelector('#shotType').value
    const value = modal.querySelector('#shotDetail .active')?.dataset.shot.split(':')[1]
    const t = id === 'path' ? 1 : Number(value) || 1
    const item =
      mode === 'clear' ? null : key === 'inventory' ? id : tile(id, t, id === 'path' ? Number(value) : 15)
    if (key === 'board') {
      if (mode === 'keep') delete result.board[i]
      else result.board[i] = item
      result.uncertain = result.uncertain.filter((j) => j !== i)
    } else if (item) result[key].items[i] = item
    else {
      result[key].items.splice(i, 1)
      result[key].positions?.splice(i, 1)
    }
    preview()
  }
  modal.addEventListener(
    'change',
    (event) => {
      const input = event.target
      if (input.type === 'file' && input.files[0]) read(input.files[0])
      else if (input.id === 'shotType') details()
      else if (input.dataset.section) {
        if (input.checked) selected.add(input.dataset.section)
        else selected.delete(input.dataset.section)
        preview()
        modal.querySelector('[data-section="' + input.dataset.section + '"]').focus()
      }
    },
    { signal },
  )
  modal.addEventListener(
    'click',
    (event) => {
      const hit = event.target.closest('[data-shot]')
      if (!hit || hit.disabled) return
      const [cmd, value] = hit.dataset.shot.split(':')
      switch (cmd) {
        case 'upload':
          return modal.querySelector('input[type=file]').click()
        case 'clipboard':
          return clipboard()
        case 'restart':
          return openCapture({ state, modal, dialog, name, titleOf, roman, apply })
        case 'check':
          return edit(...check[0])
        case 'board':
        case 'hand':
        case 'inventory':
          return edit(cmd, Number(value))
        case 'mask':
        case 'tier':
          for (const choice of hit.parentNode.querySelectorAll('button')) {
            choice.classList.toggle('active', choice === hit)
            choice.setAttribute('aria-pressed', String(choice === hit))
          }
          modal.querySelector('[data-shot="save"]').disabled = false
          return
        case 'save':
        case 'keep':
        case 'clear':
          return finishEdit(cmd)
        case 'back':
          return preview()
        case 'only':
        case 'apply':
          if (!next || next === state) return
          modal.close()
          apply(hit.hasAttribute('data-solve') ? { ...next, phase: 'review', redraw: 0 } : next)
      }
    },
    { signal },
  )
  modal.addEventListener('dragover', (event) => event.preventDefault(), { signal })
  modal.addEventListener(
    'drop',
    (event) => {
      event.preventDefault()
      const image = event.dataTransfer.files[0]
      if (image) openCapture({ state, file: image, modal, dialog, name, titleOf, roman, apply })
    },
    { signal },
  )
  if (file) read(file)
  else start()
}
