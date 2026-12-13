// Only move fields near an edge. A fully visible field should stay under the finger.
export function focusDelta(box, top, bottom) {
  const space = bottom - top
  if (space <= 0) return 0
  const margin = Math.min(32, Math.max(0, (space - box.height) / 2))
  if (box.height > space) return box.top - top
  if (box.top >= top + margin && box.bottom <= bottom - margin) return 0
  return Math.round((box.top + box.bottom - top - bottom) / 2)
}

function editable() {
  const field = document.activeElement
  if (!field || field.readOnly || field.disabled) return null
  if (field.isContentEditable || field.tagName === 'TEXTAREA') return field
  return field.tagName === 'INPUT' && /^(text|search|email|tel|url|number|password)$/.test(field.type) ? field : null
}

function editingBox(field) {
  if (field.isContentEditable) {
    const selection = window.getSelection()
    if (selection?.isCollapsed && selection.rangeCount && field.contains(selection.focusNode)) {
      const caret = selection.getRangeAt(0).getBoundingClientRect()
      if (caret.height) return caret
      // Empty paragraphs can have a zero-sized range.
      const line = selection.focusNode.parentElement?.closest('p,li,h2')
      if (line && field.contains(line)) return line.getBoundingClientRect()
    }
  }
  return field.getBoundingClientRect()
}

function reveal(field, top, height) {
  const box = editingBox(field)
  let bottom = top + height
  for (let parent = field.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent)
    if (/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) {
      const bounds = parent.getBoundingClientRect()
      top = Math.max(top, bounds.top)
      bottom = Math.min(bottom, bounds.bottom)
      if (/^(auto|scroll)$/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight) {
        const dy = focusDelta(box, top, bottom)
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
        if (dy) parent.scrollBy({top: dy, behavior: reduce ? 'instant' : 'smooth'})
        return
      }
    }
    // Never scroll the page behind a modal or a full-screen editor.
    if (style.position === 'fixed') return
  }
}

export function bindMobileViewport(telegram) {
  const root = document.documentElement
  const viewport = window.visualViewport
  const mobile = matchMedia('(max-width: 767px), (pointer: coarse)')
  let frame, timer, blurTimer, baseline = 0, width = 0
  let visibleTop = 0, visibleHeight = 0
  const clear = () => {
    delete root.dataset.mobileViewport
    delete root.dataset.keyboard
    root.style.removeProperty('--pos-top')
    root.style.removeProperty('--pos-height')
  }
  const cancel = () => clearTimeout(timer)
  const queueReveal = () => {
    cancel()
    const field = editable()
    if (!field || !mobile.matches || viewport?.scale > 1.01) return
    timer = setTimeout(() => {
      if (field === editable()) reveal(field, visibleTop, visibleHeight)
    }, 75)
  }
  function measure() {
    frame = null
    if (!mobile.matches) { clear(); return }
    if (viewport?.scale > 1.01) return // Respect manual pinch zoom.
    const field = editable()
    const height = Math.round(Math.min(window.innerHeight, viewport?.height || Infinity,
      telegram?.viewportHeight || Infinity))
    if (height <= 0) return
    const top = Math.round(Math.max(0, viewport?.offsetTop || 0))
    if (width !== window.innerWidth) {
      width = window.innerWidth
      baseline = height
    }
    // Some WebViews resize innerHeight itself. Remember the pre-keyboard size.
    const keyboard = !!(field || blurTimer) && baseline - height > 90
    if (!keyboard && !field) baseline = height
    if (field && height > baseline) baseline = height
    const changed = height !== visibleHeight || top !== visibleTop
    visibleHeight = height
    visibleTop = top
    root.dataset.mobileViewport = 'true'
    if (keyboard) root.dataset.keyboard = 'true'
    else delete root.dataset.keyboard
    root.style.setProperty('--pos-height', height + 'px')
    root.style.setProperty('--pos-top', top + 'px')
    if (changed) queueReveal()
  }
  const resize = () => { if (!frame) frame = requestAnimationFrame(measure) }
  const focus = () => {
    clearTimeout(blurTimer)
    blurTimer = null
    // Let a tap finish before bringing back navigation. Some WebViews settle
    // at a different height after closing the keyboard or changing orientation.
    if (!editable() && root.dataset.keyboard) {
      blurTimer = setTimeout(() => { blurTimer = null; resize() }, 200)
    }
    resize()
    queueReveal()
  }
  const typing = () => { if (document.activeElement?.isContentEditable) queueReveal() }
  const listeners = [
    [window, 'resize', resize], [viewport, 'resize', resize], [viewport, 'scroll', resize],
    [document, 'focusin', focus], [document, 'focusout', focus],
    [document, 'input', typing], [document, 'touchmove', cancel], [document, 'wheel', cancel],
  ]
  measure()
  for (const [target, event, fn] of listeners) target?.addEventListener(event, fn, {passive:true})
  telegram?.onEvent('viewportChanged', resize)
  return () => {
    cancel()
    clearTimeout(blurTimer)
    cancelAnimationFrame(frame)
    for (const [target, event, fn] of listeners) target?.removeEventListener(event, fn)
    telegram?.offEvent('viewportChanged', resize)
    clear()
  }
}
