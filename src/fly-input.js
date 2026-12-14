const bindings = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyQ',
  'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyF', 'KeyR', 'Escape',
])

export function createFlyInput(canvas, stick, actions) {
  const knob = stick.querySelector('b')
  const up = document.querySelector('#fly-up')
  const down = document.querySelector('#fly-down')
  const keys = new Set()
  const contacts = new Map()
  let controller
  let stickX = 0, stickY = 0, lookX = 0, lookY = 0

  function moveStick(x, y) {
    const box = stick.getBoundingClientRect()
    const radius = Math.max(1, (box.width - knob.offsetWidth) / 2)
    const dx = x - box.left - box.width / 2
    const dy = y - box.top - box.height / 2
    const length = Math.hypot(dx, dy)
    const gain = length < .06 * radius ? 0 : 1 / Math.max(radius, length)
    stickX = dx * gain
    stickY = dy * gain
    knob.style.transform = `translate(${stickX * radius}px,${stickY * radius}px)`
  }

  function release(element) {
    const contact = contacts.get(element)
    if (!contact) return
    contacts.delete(element)
    if (element.hasPointerCapture(contact.id)) element.releasePointerCapture(contact.id)
    if (element === stick) {
      stickX = stickY = 0
      knob.style.transform = 'translate(0px,0px)'
    }
  }

  function clear() {
    keys.clear()
    for (const element of contacts.keys()) release(element)
    lookX = lookY = 0
  }

  function onKey(e) {
    const code = e.code
    if (e.type === 'keyup') {
      keys.delete(code)
      return
    }
    if (!bindings.has(code) || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    if (e.target.isContentEditable || e.target.matches?.('input,select,textarea')) return
    e.preventDefault()
    if (e.repeat || keys.has(code)) return
    keys.add(code)
    if (code === 'KeyF') actions.land()
    if (code === 'KeyR') actions.reset()
    if (code === 'Escape') {
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      else actions.exit()
    }
  }

  // A short mouse click opts into free look. Dragging works even in an
  // embedded browser that disallows pointer lock.
  async function lockMouse() {
    try {
      await canvas.requestPointerLock?.()
      if (!controller && document.pointerLockElement === canvas) document.exitPointerLock()
    } catch {
      // The browser may reject re-locking immediately after Escape.
    }
  }

  function onPointer(e) {
    const element = e.currentTarget
    const contact = contacts.get(element)
    if (e.type === 'pointerdown') {
      if (contact || e.button !== 0 || document.pointerLockElement === canvas) return
      e.preventDefault()
      element.setPointerCapture(e.pointerId)
      contacts.set(element, {id:e.pointerId, x:e.clientX, y:e.clientY, travel:0})
      if (element === stick) moveStick(e.clientX,e.clientY)
      return
    }
    if (contact?.id !== e.pointerId) return
    if (e.type === 'pointermove') {
      if (element === stick) moveStick(e.clientX,e.clientY)
      if (element === canvas) {
        const dx = e.clientX - contact.x, dy = e.clientY - contact.y
        const gain = e.pointerType === 'touch' ? .0055 : .0035
        lookX += dx * gain
        lookY += dy * gain
        contact.x = e.clientX
        contact.y = e.clientY
        contact.travel += Math.hypot(dx,dy)
      }
      return
    }
    release(element)
    if (element === canvas && e.type === 'pointerup' && e.pointerType === 'mouse' && contact.travel < 4) {
      lockMouse()
    }
  }

  function enable() {
    if (controller) return
    controller = new AbortController()
    const opts = { signal:controller.signal }
    for (const element of [canvas,stick,up,down]) {
      for (const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']) {
        element.addEventListener(type,onPointer,opts)
      }
    }
    document.addEventListener('mousemove',e => {
      if (document.pointerLockElement !== canvas) return
      lookX += e.movementX * .0025
      lookY += e.movementY * .0025
    },opts)
    document.addEventListener('visibilitychange',clear,opts)
    window.addEventListener('blur',clear,opts)
    window.addEventListener('keydown',onKey,opts)
    window.addEventListener('keyup',onKey,opts)
  }

  function disable() {
    controller?.abort()
    controller = null
    clear()
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }

  function read() {
    const forward = keys.has('KeyW') - keys.has('KeyS') - stickY
    const side = keys.has('KeyD') - keys.has('KeyA') + stickX
    const scale = Math.max(1,Math.hypot(forward,side))
    const climb = keys.has('Space') || contacts.has(up)
    const descend = keys.has('KeyQ') || contacts.has(down)
    const result = {
      forward:forward / scale, side:side / scale, lift:climb - descend,
      boost:keys.has('ShiftLeft') || keys.has('ShiftRight'),
      turnX:keys.has('ArrowRight') - keys.has('ArrowLeft'),
      turnY:keys.has('ArrowDown') - keys.has('ArrowUp'),
      lookX, lookY,
    }
    lookX = lookY = 0
    return result
  }

  return {enable, disable, clear, read}
}
