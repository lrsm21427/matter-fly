import './style.css'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { loadAssets, createScene } from './scene.js'
import { createPipeline } from './reflections.js'
import { createCockpit } from './cockpit.js'
import { createMist } from './mist.js'
import { createTracer } from './tracer.js'

const $ = selector => document.querySelector(selector)
const canvas = $('#scene')
const panel = $('#panel')
const maxSamples = 256
const highRes = new URLSearchParams(location.search).get('quality') === '4k'
const params = { light:1, beam:1, gas:1, bugs:6, wet:1, ssr:1 }
const defaults = {...params}

let toastTimer
function toast(message, ms = 2000) {
  clearTimeout(toastTimer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  toastTimer = setTimeout(() => $('#toast').hidden = true, ms)
}
function failure(error) {
  console.error(error)
  $('#loader').hidden = false
  $('#loader span').textContent = '场景加载失败，请使用启用硬件加速的 Chrome 或 Edge 重新打开'
  $('#loader div').hidden = true
  document.body.dataset.error = '1'
}

async function init() {
  const renderer = new T.WebGLRenderer({ canvas, powerPreference:'high-performance' })
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw Error('Requires WebGL2 float targets')
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const camera = new T.PerspectiveCamera(33.5, 1, .08, 90)
  camera.layers.enable(1)
  const controls = new OrbitControls(camera, canvas)
  const initial = new T.Vector3(3.8,3.1,7)
  controls.minDistance = 2.55
  controls.maxDistance = 14
  controls.minPolarAngle = .035
  controls.maxPolarAngle = Math.PI/2-.015
  controls.enablePan = false
  controls.rotateSpeed = .6
  controls.zoomSpeed = .85
  controls.autoRotateSpeed = .68
  controls.enableDamping = true
  controls.dampingFactor = .13
  const assets = await loadAssets(f => $('#loader b').style.width = (f*93)+'%')
  const world = createScene(assets)
  const {scene, flies, floor, spot} = world
  spot.shadow.camera.layers.enable(1)
  spot.shadow.camera.layers.enable(2)
  const pipe = createPipeline(assets)
  const mist = createMist()
  let dirty = true, playing = true, tracing = false, tracer = null
  let last = 0, time = 0, resumeAt = 0, ready = false

  let driving = false, resumeTrace = false
  const cockpit = createCockpit(canvas,world,()=>drive(false),save)

  function drive(on) {
    if (on === driving) return
    showPanel(false)
    if (on) {
      resumeTrace = tracing
      setTrace(false)
      orbit(false)
      cockpit.enter()
    } else {
      cockpit.leave()
      readParams()
      setTrace(resumeTrace)
    }
    controls.enabled = !on
    driving = on
    last = 0
    invalidate()
  }
  function invalidate() {
    dirty = true
    resumeAt = performance.now() + 200
    if (tracing) {
      $('#spp').textContent = '准备采样…'
      document.body.dataset.spp = '0'
    }
  }
  function orbit(enabled) {
    controls.autoRotate = enabled
    $('#orbit').setAttribute('aria-pressed', enabled)
    invalidate()
  }
  function home() {
    orbit(false)
    controls.enableDamping = false
    controls.update()
    camera.position.copy(initial)
    controls.target.set(0, .90, 0)
    controls.update()
    controls.enableDamping = true
    invalidate()
  }
  function resize() {
    // Preserve the model's width in portrait view and cap HDR target memory.
    const w = innerWidth, h = innerHeight
    const ratio = highRes
      ? Math.min(3840/Math.max(w,h), Math.sqrt(8294400/(w*h)))
      : Math.min(devicePixelRatio, 2, Math.sqrt(2400000/(w*h)))
    const width = Math.max(1,Math.round(w*ratio)), height = Math.max(1,Math.round(h*ratio))
    cockpit.resize(w/h)
    camera.aspect = w/h
    camera.fov = 2*T.MathUtils.RAD2DEG*Math.atan(Math.max(.302,.274/camera.aspect))
    camera.updateProjectionMatrix()
    renderer.setSize(width,height,false)
    pipe.resize(width,height)
    invalidate()
  }
  function setPlaying(on) {
    playing = on
    const button = $('#play')
    button.setAttribute('aria-label', button.dataset.tip = on ? '暂停动画' : '播放动画')
    button.firstElementChild.innerHTML = on ?
      '<rect x="5.8" y="4" width="4.6" height="16" rx="1.1"/><rect x="13.6" y="4" width="4.6" height="16" rx="1.1"/>' :
      '<path d="M6 4a1 1 0 0 1 1.5-.86l13 8a1 1 0 0 1 0 1.72l-13 8A1 1 0 0 1 6 20Z"/>'
    if (!playing) orbit(false)
  }
  function setTrace(enabled) {
    if (enabled === tracing) return
    tracing = enabled
    if (enabled) orbit(false)
    $('#trace').setAttribute('aria-pressed', enabled)
    $('#live').setAttribute('aria-pressed', !enabled)
    $('#spp').hidden = !enabled
    $('#orbit').disabled = $('#play').disabled = enabled
    invalidate()
  }
  function showPanel(show) {
    $('#settings').setAttribute('aria-expanded',show)
    panel.hidden = !show
  }
  function readParams() {
    for (const name of Object.keys(params)) {
      const input = $('#'+name)
      if (input.type === 'range') {
        params[name] = Number(input.value)
        input.nextElementSibling.value = name==='bugs' ? input.value : Math.round(input.value*100)+'%'
      } else params[name] = Number(input.checked)
    }
    $('#ssr').disabled = !params.wet
    flies.group.children.forEach((f,i) => f.visible = i < params.bugs)
    spot.intensity = 93 * params.light
    invalidate()
  }
  function save() {
    pipe.finish(renderer)
    canvas.toBlob(blob => {
      if (!blob) return toast('图片导出失败')
      const link = document.createElement('a')
      link.download = 'MATTER-01-' + (driving ? 'fly' : tracing ? 'path' : 'live') + '.png'
      link.href = URL.createObjectURL(blob)
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href), 20000)
      toast('已导出场景图片')
    })
  }
  $('#play').onclick = () => setPlaying(!playing)
  $('#orbit').onclick = () => orbit(!controls.autoRotate)
  $('#home').onclick = home
  $('#camera').onclick = save
  $('#settings').onclick = () => showPanel(panel.hidden)
  $('#drive').onclick = () => drive(true)
  $('#live').onclick = () => setTrace(false)
  $('#trace').onclick = () => setTrace(true)
  panel.addEventListener('input',readParams)
  $('#reset').onclick = () => {
    for (const [key,value] of Object.entries(defaults)) {
      const el = $('#'+key)
      if (el.type === 'range') el.value = value
      else el.checked = Boolean(value)
    }
    readParams()
  }
  $('#full').hidden = !document.fullscreenEnabled
  $('#full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { toast('当前窗口不支持全屏') }
  }
  document.addEventListener('fullscreenchange',() => {
    const full = Boolean(document.fullscreenElement)
    $('#full').setAttribute('aria-label',$('#full').dataset.tip = full?'退出全屏':'全屏')
    $('#full path').setAttribute('d',full?'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5':'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5')
  })
  document.addEventListener('pointerdown',e => {
    if (!e.target.closest('#settings,#panel')) showPanel(false)
  })
  window.addEventListener('keydown',e => {
    if (driving) return
    if (e.code==='Escape') showPanel(false)
    if (e.target.closest('button,input') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.code==='Space' && !tracing) {e.preventDefault();setPlaying(!playing)}
    if (e.code==='KeyR') home()
  })
  controls.addEventListener('start',()=>orbit(false))
  controls.addEventListener('change',invalidate)
  window.addEventListener('resize',resize)
  canvas.addEventListener('webglcontextlost',e => {
    e.preventDefault()
    toast('显卡暂时不可用，正在等待恢复',6000)
  })
  canvas.addEventListener('webglcontextrestored',()=>location.reload())

  function display(view, dt) {
    mist.render(renderer,view,pipe.raw.depthTexture,pipe.result,time,params.gas,params.beam*params.light)
    if (driving) cockpit.render(renderer,pipe.result,dt)
    pipe.finish(renderer)
  }
  function tick(now) {
    const dt = last ? Math.min(.08,(now-last)*.001) : 0
    last = now
    const view = driving ? cockpit.camera : camera
    if (driving) cockpit.update(dt)
    else controls.update(dt)
    if (driving || (playing && !tracing)) {
      time += dt
      flies.update(dt)
      dirty = true
    }
    if (dirty) {
      pipe.live(renderer,scene,view,params,floor)
      if (tracing) {
        tracer ??= createTracer(renderer,world,assets,pipe,highRes)
        tracer.start(camera,params)
        tracer.reset(camera)
      }
      display(view,dt)
      dirty = false
      if (!ready) {
        ready = true
        document.body.dataset.ready = '1'
        $('#loader').hidden = true
      }
    } else if (tracing && now > resumeAt && tracer.samples < maxSamples) {
      tracer.sample()
      display(view,dt)
      const n = tracer.samples
      $('#spp').textContent = (n===maxSamples?'已完成 · ':'') + n + ' / '+ maxSamples +' SPP'
      document.body.dataset.spp = n
    }
    requestAnimationFrame(tick)
  }
  home()
  resize()
  readParams()
  if (location.hash === '#fly' || document.body.hasAttribute('data-flight')) drive(true)
  requestAnimationFrame(tick)
}
init().catch(failure)
