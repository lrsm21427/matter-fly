import * as T from 'three'
import { FlyPilot } from './pilot.js'
import { createFlyInput } from './fly-input.js'
import { createFlyBody } from './fly-body.js'
import { surfaceTree } from './displacement.js'
import './pilot.css'

export function createCockpit(canvas, world, exit, save) {
  const $ = s => document.querySelector(s)
  const hud = $('#hud')
  const height = $('#altitude'), speed = $('#speed'), status = $('#fly-state')
  const bearing = $('#bearing'), arrow = $('#bearing svg')
  const label = $('#fly-land span')
  const camera = new T.PerspectiveCamera(76, 1, .008, 45)
  camera.layers.enable(1)
  const sample = new T.Vector3(0,1,0)
  const offset = new T.Vector3()
  let pilot, limbs
  const actions = {
    land() { pilot.toggleLanding() },
    reset() { input.clear(); pilot.reset() },
    exit,
  }
  const input = createFlyInput(canvas, $('#fly-stick'), actions)
  $('#fly-land').onclick = actions.land
  $('#fly-reset').onclick = actions.reset
  $('#fly-exit').onclick = exit
  $('#fly-save').onclick = save
  document.addEventListener('pointerlockchange', () => {
    $('#turn-guide').textContent = document.pointerLockElement === canvas ?
      '鼠标转向 · Esc 释放鼠标' : '拖动转向 · 单击锁定鼠标'
  })

  function instruments() {
    const mode = pilot.grounded ? 'grounded' : pilot.landing ? 'landing' : 'flying'
    const text = pilot.grounded ? '爬行 · ' + pilot.surface : pilot.landing ? '着陆中' : '飞行中'
    if (status.textContent !== text) {
      status.textContent = text
      label.textContent = pilot.grounded ? '起飞' : pilot.landing ? '取消着陆' : '着陆'
      hud.className = 'pilot-only ' + mode
    }
    // Scale is set by the ~6 mm body length of the player fly.
    height.textContent = (pilot.position.y * 5).toFixed(1)
    speed.textContent = (pilot.speed * 5).toFixed(1)
    // Give the player a way back if facing away in the white cyclorama.
    camera.updateMatrixWorld()
    offset.copy(sample).applyMatrix4(camera.matrixWorldInverse)
    const halfHeight = -offset.z * Math.tan(camera.fov*Math.PI/360)
    bearing.hidden = pilot.surface==='模型' || (Math.abs(offset.x)<halfHeight*camera.aspect && Math.abs(offset.y)<halfHeight)
    if (!bearing.hidden) {
      const angle = offset.z > 0 ? (offset.x>=0 ? 1 : -1)*Math.PI/2 : Math.atan2(offset.x,offset.y)
      arrow.style.transform = 'rotate(' + angle + 'rad)'
    }
  }

  return {
    camera,
    resize(aspect) {
      camera.aspect = aspect
      camera.fov = T.MathUtils.clamp(76 + (1-aspect)*40, 76, 104)
      camera.updateProjectionMatrix()
    },
    enter() {
      pilot ??= new FlyPilot(surfaceTree(world.body))
      limbs ??= createFlyBody()
      pilot.reset()
      world.flies.setPilot(pilot)
      world.flies.group.children.at(-1).visible = true
      document.body.classList.add('piloting')
      $('#drive').setAttribute('aria-pressed','true')
      input.enable()
      pilot.apply(camera)
      instruments()
    },
    leave() {
      input.disable()
      world.flies.setPilot(null)
      document.body.classList.remove('piloting')
      $('#drive').setAttribute('aria-pressed','false')
    },
    update(dt) {
      pilot.update(dt,input.read())
      pilot.apply(camera)
      instruments()
    },
    render(renderer, target, dt) {
      limbs.render(renderer,target,dt,pilot)
    }
  }
}
