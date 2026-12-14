import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, atan2, hypot, PI } = Math
const { clamp, lerp } = THREE.MathUtils
const V = THREE.Vector3

// One shared opaque mesh per insect. Local +Z points towards the head.
function buildBody() {
  const parts = []
  const black = 0x18171a
  function paint(geometry, shade) {
    const p = geometry.attributes.position
    const rgba = new Float32Array(4 * p.count)
    const color = new THREE.Color()
    for (let i = 0; i < p.count; i++) {
      const c = typeof shade === 'function' ? shade(p.getX(i), p.getY(i), p.getZ(i)) : shade
      color.setHex(c).toArray(rgba, 4 * i)
      rgba[4 * i + 3] = 1
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(rgba, 4))
    parts.push(geometry)
  }
  function oval(center, radii, shade, segments = 10) {
    const geo = new THREE.SphereGeometry(1, segments, Math.ceil(segments * 0.65))
    paint(geo, shade)
    geo.scale(...radii).translate(...center)
  }
  function rod(start, end, r1, r2 = 0.002, color = black) {
    const a = new V(...start), b = new V(...end)
    const axis = b.clone().sub(a)
    const geo = new THREE.CylinderGeometry(r2, r1, axis.length(), 5, 1, true)
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()))
    geo.translate(...a.lerp(b, 0.5).toArray())
    paint(geo, color)
  }

  // Overlapping abdominal plates, a dusty dorsal stripe and darker thorax grooves.
  for (let i = 0; i < 5; i++) {
    const r = [0.15, 0.18, 0.17, 0.14, 0.093][i]
    oval([0, -0.014 - 0.012 * i, -0.137 - 0.088 * i], [r, r * 0.89, 0.113],
      (x, y, z) => z < -0.42 || Math.abs(x) < 0.18 ? 0x16191b : y > 0.18 ? 0x515953 : 0x252725)
  }
  oval([0, 0.02, 0.078], [0.196, 0.197, 0.25],
    (x, y) => y > 0.38 && cos(16 * x) > 0 ? 0x59645f : 0x202526, 20)
  oval([0, 0, 0.362], [0.168, 0.171, 0.144], 0x302f29)
  rod([0, -0.091, 0.416], [0, -0.18, 0.467], 0.048, 0.028)
  for (const side of [-1, 1]) {
    const point = (x, y, z) => [x * side, y, z]
    oval(point(0.108, 0.017, 0.4), [0.106, 0.147, 0.123],
      (x, y, z) => y > 0.35 ? 0x84322b : z < -0.2 ? 0x421c1c : 0x631916, 14)
    oval(point(0.163, 0.113, 0.105), [0.05, 0.045, 0.068], 0x736650, 6)
    rod(point(0.027, 0.047, 0.492), point(0.071, 0.11, 0.586), 0.014)
    for (let i = 0; i < 5; i++) {
      const z = 0.19 - 0.064 * i
      rod(point(0.094, 0.14, z), point(0.15, 0.243, z - 0.065), 0.007)
    }
    for (let j = -1; j <= 1; j++) {
      const hip = point(0.078, -0.082, 0.071 + 0.129 * j)
      const knee = point(0.224 - 0.025 * j, -0.183, 0.01 + 0.285 * j)
      const joint = point(0.323 - 0.034 * j, -0.32, -0.11 + 0.344 * j)
      rod(hip, knee, 0.026, 0.018)
      rod(knee, joint, 0.014, 0.009)
      rod(joint, point(0.338 - 0.037 * j, -0.35, -0.181 + 0.372 * j), 0.009)
    }
  }
  return mergeGeometries(parts)
}

// Cambered membrane. Two faint, offset shutter samples soften the wing stroke.
// All three surfaces and the veins share one draw call, including in motion.
function buildWing() {
  const xyz = [], rgba = [], indices = []
  const tint = new THREE.Color()
  function vertex(s, t, angle, color, alpha, lift = 0) {
    const chord = 0.047 + 0.31 * Math.pow(sin(PI * s), 0.57)
    const x = s * 0.93
    const y = (0.058 * sin(PI * t) - 0.043 * s) * sin(PI * s) + lift
    xyz.push(x * cos(angle) - y * sin(angle), y * cos(angle) + x * sin(angle),
      (0.39 - t) * chord - 0.09 * s * s)
    rgba.push(...tint.setHex(color).toArray(), alpha)
  }
  function sheet(length, width, add) {
    const base = xyz.length / 3
    for (let i = 0; i <= length; i++) {
      for (let j = 0; j <= width; j++) {
        add(i / length, j / width)
        if (i && j) {
          const d = base + i * (width + 1) + j, a = d - width - 2
          indices.push(a, d - 1, d, a, d, a + 1)
        }
      }
    }
  }
  for (const angle of [-0.22, 0.22, 0]) {
    sheet(16, 5, (s, t) => {
      const rim = t === 0 || t === 1 || s === 1
      vertex(s, t, angle, rim ? 0x637170 : 0xc6d4d4, angle ? 0.076 : rim ? 0.45 : 0.24)
    })
  }
  for (const t0 of [0.024, 0.24, 0.53, 0.83]) {
    sheet(16, 1, (s, side) => {
      const t = t0 + (side - 0.5) * 0.034 + (0.41 - t0) * (1 - s) ** 3
      vertex(s, t, 0, 0x46443e, 0.7, 0.002)
    })
  }
  sheet(5, 1, (t, side) => vertex(0.52 + 0.06 * t + 0.009 * side, 0.24 + t * 0.59, 0, 0x4e4a43, 0.6, 0.002))
  const geo = new THREE.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4))
  geo.computeVertexNormals()
  return geo
}

// A conservative radial envelope, including clearance for the body and wings.
function barrier(y) {
  if (y < 1) return 1.71 - y * 0.31
  if (y < 1.7) return 1.40 - (y - 1) * 0.58
  return Math.max(0.22, 0.994 - (y - 1.7) * 0.8)
}

// Initial camera-relative positions and individual flight altitude ranges.
const starts = [
  [-1.65, 1.31, 0.34, 0.72, 1.87],
  [-0.91, 2.07, -0.43, 1.52, 2.37],
  [0.67, 2.33, 0.42, 1.43, 2.49],
  [1.56, 1.68, 0.51, 0.94, 2.12],
  [1.61, 0.46, -0.76, 0.28, 1.27],
  [-1.25, 0.73, 1.27, 0.39, 1.51],
]

export function createFlies() {
  const group = new THREE.Group()
  group.name = 'Houseflies'
  const body = buildBody(), wing = buildWing()
  const cuticle = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.28, roughness: 0.36 })
  const membrane = new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    roughness: 0.31, forceSinglePass: true,
  })
  let seed = 64418
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
  const flies = starts.map(([x, y, z, low, high], index) => {
    const mesh = new THREE.Mesh(body, cuticle)
    mesh.name = 'Fly ' + (index + 1)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.scale.setScalar(0.107 + 0.023 * random())
    mesh.position.set(x, y, z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, 0.498)
    group.add(mesh)
    const wings = [-1, 1].map(side => {
      const blade = new THREE.Mesh(wing, membrane)
      blade.position.set(side * 0.139, 0.126, 0.12)
      blade.scale.x = side
      mesh.add(blade)
      return blade
    })
    return {
      mesh, wings, low, high, velocity: new V(), target: mesh.position.clone(),
      direction: index % 2 === 0 ? -1 : 1, speed: 1.8 + random() * 1.2,
      yaw: 0.48 - Math.sign(x) * (1.1 + 1.14 * random()), bank: 0, pitch: 0,
      hovering: true, timer: random() * 0.76, phase: random() * 2 * PI, hz: 184 + random() * 38,
    }
  })
  const desired = new V(), delta = new V()
  let time = 0
  const controlled = flies.at(-1)
  const savedPosition = new V()
  let pilot = null

  function setPilot(player) {
    const mesh = controlled.mesh
    if (player) savedPosition.copy(mesh.position)
    else mesh.position.copy(savedPosition)
    pilot = player
    // The player sees their own body in the water but not across their eyes.
    mesh.traverse(part => part.layers.set(player ? 2 : 1))
    update(0)
  }

  function retarget(f) {
    const p = f.mesh.position
    if (random() < 0.33) f.direction *= -1
    const angle = atan2(p.x, p.z) + f.direction * (0.16 + 1.02 * random())
    const y = clamp(lerp(f.low, f.high, random()), p.y - 0.85, p.y + 0.85)
    const radius = Math.min(2.03, barrier(y) + 0.08 + random() * 0.64)
    f.target.set(radius * sin(angle), y, radius * cos(angle))
    f.timer = f.target.distanceTo(p) / f.speed + 0.45
    f.hovering = false
  }

  // Goal-directed sprints, braking and brief hovering with a slight drift.
  function step(dt) {
    time += dt
    for (const f of flies) {
      if (pilot && f === controlled) continue
      const p = f.mesh.position, v = f.velocity
      f.timer -= dt
      if (f.hovering && f.timer <= 0) retarget(f)
      else if (!f.hovering && (f.timer <= 0 || p.distanceToSquared(f.target) < 0.008)) {
        f.target.copy(p)
        f.hovering = true
        f.timer = 0.12 + 0.75 * random() ** 2
      }
      desired.subVectors(f.target, p)
      const phase = time * 7 + f.phase
      desired.x += 0.032 * cos(phase)
      desired.y += 0.027 * sin(phase * 1.37)
      desired.z += 0.018 * sin(phase * 0.83)
      desired.multiplyScalar(9).clampLength(0, f.speed)
      for (const other of flies) {
        if (other === f) continue
        delta.subVectors(p, other.mesh.position)
        const d = delta.length()
        if (d < 0.39) desired.addScaledVector(delta, (0.39 - d) * 10 / Math.max(0.01, d))
      }
      // Anticipate collisions while descending or cutting across a curved surface.
      delta.copy(p).addScaledVector(v, 0.09)
      delta.setY(0)
      const margin = barrier(p.y + v.y * 0.09) + 0.055 - delta.length()
      if (margin > 0) desired.addScaledVector(delta.normalize(), margin * 17)

      const accel = delta.subVectors(desired, v).multiplyScalar(17).clampLength(0, 19)
      v.addScaledVector(accel, dt)
      p.addScaledVector(v, dt)
      const r = hypot(p.x, p.z)
      if (r < barrier(p.y)) {
        p.x *= barrier(p.y) / r
        p.z *= barrier(p.y) / r
      }
      const speed = hypot(v.x, v.z)
      const heading = speed > 0.38 ? atan2(v.x, v.z) : f.yaw + 0.036 * sin(phase)
      const turn = atan2(sin(heading - f.yaw), cos(heading - f.yaw))
      f.yaw += clamp(turn * 17, -13, 13) * dt
      const lateral = accel.x * cos(f.yaw) - accel.z * sin(f.yaw)
      const bank = clamp(-0.033 * lateral, -0.56, 0.56)
      f.bank = lerp(f.bank, bank, dt * 12)
      f.pitch = lerp(f.pitch, clamp(0.066 * speed - 0.21 * v.y - 0.08, -0.52, 0.42), dt * 14)
    }
  }
  function update(dtSeconds = 0) {
    if (pilot) {
      const mesh = controlled.mesh
      mesh.position.copy(pilot.position).addScaledVector(pilot.forward,-.047)
      if (pilot.grounded) mesh.position.addScaledVector(pilot.up,-.035)
      mesh.up.copy(pilot.up)
      mesh.lookAt(delta.copy(mesh.position).add(pilot.forward))
      mesh.rotateZ(pilot.bank)
    }
    let remaining = Math.min(dtSeconds, 0.2)
    while (remaining > 0) {
      const h = Math.min(1 / 100, remaining)
      step(h)
      remaining -= h
    }
    for (const f of flies) {
      const isPlayer = pilot && f === controlled
      if (!isPlayer) f.mesh.rotation.set(f.pitch, f.yaw, f.bank, 'YXZ')
      const beat = 2 * PI * f.hz * time + f.phase
      for (const blade of f.wings) {
        const sign = blade.scale.x
        if (isPlayer && pilot.grounded) {
          blade.rotation.set(.08, sign*1.28, sign*.1, 'YZX')
          continue
        }
        blade.rotation.set(0.28 * cos(beat), sign * (0.58 + 0.19 * cos(beat)),
          sign * (0.31 + 0.48 * sin(beat)), 'YZX')
      }
    }
  }
  update()
  return { group, update, setPilot, count: flies.length }
}
