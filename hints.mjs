export function hint(label, detail) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'instructionHint'
  button.textContent = label
  button.setAttribute('aria-description', detail)
  return button.outerHTML
}

const bubble = document.createElement('span')
bubble.id = 'instructionDetail'
bubble.setAttribute('role', 'tooltip')

const triggers = '.instructionHint, .strategy button'
let anchor

function closeHint() {
  anchor?.removeAttribute('aria-describedby')
  anchor = null
  bubble.remove()
}

function positionHint() {
  if (!bubble.isConnected) return
  const rect = anchor.getBoundingClientRect()
  if (rect.bottom < 0 || rect.top > innerHeight) return closeHint()
  const centered = rect.left + (rect.width - bubble.offsetWidth) / 2
  const right = document.documentElement.clientWidth - bubble.offsetWidth - 12
  const above = rect.top - bubble.offsetHeight
  bubble.style.left = Math.max(12, Math.min(centered, right)) + 'px'
  bubble.style.top = (above >= 8 ? Math.ceil(above) : Math.floor(rect.bottom)) + 'px'
}

function openHint(button) {
  closeHint()
  anchor = button
  bubble.textContent = button.getAttribute('aria-description')
  if (button.matches('.strategy button')) document.body.append(bubble)
  else button.after(bubble)
  button.setAttribute('aria-describedby', bubble.id)
  positionHint()
}

export function refreshHint() {
  if (!anchor || anchor.isConnected) return
  const replacement = [...document.querySelectorAll('.strategy button')].find(
    (button) => button.dataset.act === anchor.dataset.act,
  )
  if (replacement) openHint(replacement)
  else closeHint()
}

document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return
  const button = e.target.closest(triggers)
  if (button && button !== anchor) openHint(button)
})
document.addEventListener('pointerout', (e) => {
  if (!anchor || e.pointerType !== 'mouse' || anchor.matches(':focus-visible')) return
  if (!anchor.contains(e.relatedTarget) && e.relatedTarget !== bubble) closeHint()
})
document.addEventListener('focusin', (e) => {
  if (e.target.matches(triggers) && e.target.matches(':focus-visible')) openHint(e.target)
})
document.addEventListener('focusout', (e) => {
  if (e.target !== anchor) return
  queueMicrotask(() => {
    if (e.target === anchor && document.activeElement !== anchor) closeHint()
  })
})
document.addEventListener('click', (e) => {
  if (e.target === bubble) return
  const button = e.target.closest(triggers)
  if (!button) return closeHint()
  if (button === anchor && e.pointerType === 'touch') closeHint()
  else openHint(button)
})
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !bubble.isConnected) return
    e.preventDefault()
    e.stopImmediatePropagation()
    closeHint()
  },
  true,
)
document.addEventListener('scroll', positionHint, true)
window.addEventListener('resize', positionHint)
