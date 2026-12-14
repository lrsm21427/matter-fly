import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const V = T.Vector3
const up = new V(0,1,0)
const { sin, cos, PI } = Math
const { clamp, damp } = T.MathUtils

// Each articulated section has its own local origin at the proximal joint.
// Merge its shell, joint rings and individual setae into a single mesh.
function buildSections(shell) {
  const parts = []
  const tint = new T.Color()
  let seed = 5129
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  function paint(geo, color, variation = 0) {
    const p = geo.attributes.position
    const colors = new Float32Array(p.count * 3)
    for (let i=0; i<p.count; i++) {
      tint.setHex(color).multiplyScalar(1+variation*(rand()-.5)).toArray(colors, i*3)
    }
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    parts.push(geo)
    return geo
  }
  function bead(p,x,y,z,color) {
    paint(new T.SphereGeometry(1,16,10),color,.18).scale(x,y,z).translate(...p)
  }
  function bristle(p,d,r,color=0x241911) {
    const stem = new T.CylinderGeometry(.00015,r,d.length(),5,1,true)
    stem.translate(0,d.length()/2,0)
    stem.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.clone().normalize()))
    paint(stem,color).translate(...p)
  }
  function shaft(a,b,r,tip,count,color) {
    const d = b.clone().sub(a)
    const len = d.length()
    const q = new T.Quaternion().setFromUnitVectors(up,d.normalize())
    const profile = [[0,.57],[.03,.88],[.15,1],[.44,.96],[.84,tip],
      [.93,tip*1.09],[.965,tip],[1,tip*.64]]
    const geo = new T.LatheGeometry(profile.map(([h,k]) => new T.Vector2(r*k,len*h)),18)
    paint(geo,color,.34).applyQuaternion(q).translate(...a)
    bead(b,r*tip*.95,r*tip*.91,r*tip*.95,0x654127)
    for (let i=0; i<count; i++) {
      const t = (i+rand())/count
      const theta = i*2.39996 + .3*rand()
      const outward = new V(cos(theta),0,sin(theta)).applyQuaternion(q)
      const root = a.clone().lerp(b,t).addScaledVector(outward,r*(.84+(tip-1)*t))
      const length = r*(.45+rand()*.95)*(i%9===0 ? 1.9 : 1)
      const hair = outward.addScaledVector(d,.8+.9*rand()).multiplyScalar(length)
      bristle(root,hair,r*(i%9===0 ? .087 : .052))
    }
  }
  function section() {
    return new T.Mesh(mergeGeometries(parts.splice(0)),shell)
  }
  const knee = new V(.245,.711,-.135)
  const ankle = new V(-.287,-.29,-.265)
  shaft(new V(),knee,.041,.67,91,0x302922)
  const femur = section()
  shaft(new V(),ankle,.021,.81,70,0x382d24)
  const tibia = section()
  // Five tarsomeres taper to soft paired pads and short recurved claws.
  let p = new V()
  for (let i=0; i<5; ++i) {
    const t = i/4
    const b = p.clone().add(new V(-.081+.045*t, .021-t*.044, -.048+.019*t))
    shaft(p,b,.016-.005*t,.61,12,0x493119)
    p = b
  }
  for (const side of [-1,1]) {
    const pad = p.clone().add(new V(-.011,-.007,side*.012))
    bead(pad,.018,.009,.011,0x9c7148)
    const hook = pad.clone().add(new V(-.016,.004,side*.005))
    bristle(hook,new V(-.011,-.016,.001),.005)
  }
  const foot = section()
  // Maxillary palps at the lower edge of the fly's field of vision.
  shaft(new V(),new V(-.035,.115,-.076),.014,1.19,28,0x33281d)
  const palp = section()
  tibia.position.copy(knee)
  foot.position.copy(ankle)
  tibia.add(foot)
  femur.add(tibia)
  const group = new T.Group()
  group.add(femur,palp)
  return group
}

export function createFlyBody() {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(2*Math.atan(1/3)*180/PI,2,.4,3)
  const shell = new T.MeshStandardMaterial({vertexColors:true,roughness:.4,metalness:.15})
  const right = buildSections(shell)
  const left = right.clone()
  left.scale.x = -1
  const key = new T.DirectionalLight(0xfff5e1,3.1)
  key.position.set(-.7,1,.35)
  const rim = new T.DirectionalLight(0xe6f6ff,5.8)
  rim.position.set(.75,.63,-1.1)
  scene.add(right,left,key,rim,new T.HemisphereLight(0xfffff9,0xc6bab0,1.36))

  // Render both corners in a small depth-tested MSAA atlas, then composite
  // its premultiplied RGBA into the linear scene without clearing its colour.
  const atlas = new T.WebGLRenderTarget(2,1,{samples:4})
  const screen = new T.Scene()
  const material = new T.MeshBasicMaterial({
    map:atlas.texture, depthTest:false, depthWrite:false, transparent:true,
    blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneMinusSrcAlphaFactor,
  })
  const rigs = [left,right]
  const quads = [-1,1].map(side => {
    const tile = new T.PlaneGeometry(1,1)
    const uv = tile.attributes.uv
    for (let i=0; i<uv.count; ++i) uv.setX(i, .5*uv.getX(i)+(side>0 ? .5 : 0))
    const mesh = new T.Mesh(tile,material)
    screen.add(mesh)
    return mesh
  })
  const flat = new T.OrthographicCamera(-1,1,1,-1,0,2)
  flat.position.z = 1
  const prevColor = new T.Color()
  let time = 0, gait = 0, contact = 0, lean = 0, pitch = 0, effort = 0
  function render(renderer,target,dt,state) {
    time += dt
    contact = damp(contact,state.grounded ? 1 : 0,15,dt)
    lean = damp(lean,state.bank,9,dt)
    pitch = damp(pitch,state.pitch,8,dt)
    effort = damp(effort,clamp(state.speed/(state.grounded ? .5 : 3.8),0,1),12,dt)
    if (state.grounded) gait += Math.min(4,state.speed*8) * 2*PI*dt
    const size = Math.min(.425*target.height,.39*target.width)
    const x = size/target.width, y = size/target.height
    for (let i=0; i<2; ++i) {
      const rig = rigs[i]
      const [leg,palp] = rig.children
      const tibia = leg.children[0]
      const side = i*2-1
      const phase = gait + i*PI
      const lift = Math.max(0,sin(phase)) * contact * effort
      const reach = cos(phase)*contact*effort
      const twitch = .006*sin(time*5.1+side) + .003*sin(time*12.3)
      leg.position.set(.545,-.741+.082*contact+twitch+side*lean*.056+pitch*.021,-1.35)
      leg.rotation.set(-.12*reach,.07*lean,.05*reach+.036*side*lean)
      tibia.rotation.set(.15*lift,.1*reach,.16*(1-contact)+.13*reach-.21*lift)
      tibia.children[0].rotation.z = .12+.17*reach-.18*lift
      palp.position.set(.119,-.559+twitch,-1.48)
      palp.rotation.z = .125*sin(time*4.7+side)+lean*.18

      quads[i].scale.set(2*x,2*y,1)
      quads[i].position.set(side*(1-x),y-1,0)
    }
    const resolution = Math.ceil(Math.min(size,720))
    atlas.setSize(resolution*2,resolution)
    const previous = renderer.getRenderTarget()
    const clear = renderer.autoClear
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(prevColor)
    try {
      renderer.autoClear = false
      renderer.setRenderTarget(atlas)
      renderer.setClearColor(0,0)
      renderer.clear()
      renderer.render(scene,camera)
      renderer.setRenderTarget(target)
      renderer.render(screen,flat)
    } finally {
      renderer.setClearColor(prevColor,alpha)
      renderer.autoClear = clear
      renderer.setRenderTarget(previous)
    }
  }
  return {render}
}
