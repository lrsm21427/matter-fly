import * as THREE from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'

export const azimuth = Math.atan2(3.8, 7)
const up = new THREE.Vector3(0, 1, 0)
const { cos, sin, PI } = Math

// A compressed continuous ribbon of material. Each knot specifies either
// [turns, radius, centre height, horizontal and vertical radii] or a tip point.
const turns = [
  [-.83, .04, .28, .23, .33], [-.74, .31, .29, .5, .38],
  [-.62, .65, .285, .54, .39], [-.5, .8, .30, .565, .4],
  [-.375, .858, .3, .557, .415], [-.25, .904, .317, .555, .43],
  [-.125, .91, .337, .54, .42], [0, .935, .36, .525, .447],
  [.125, .932, .386, .538, .45], [.25, .86, .425, .51, .438],
  [.375, .776, .51, .54, .44], [.5, .735, .635, .533, .421],
  [.625, .715, .748, .505, .403], [.75, .725, .86, .488, .416],
  [.875, .69, .923, .482, .406], [1, .666, 1.01, .49, .4],
  [1.125, .637, 1.052, .498, .406], [1.25, .626, 1.112, .48, .41],
  [1.375, .582, 1.185, .471, .412], [1.5, .536, 1.318, .461, .397],
  [1.625, .475, 1.434, .442, .372], [1.75, .426, 1.515, .431, .365],
  [1.875, .371, 1.58, .423, .36], [2, .335, 1.615, .4, .338],
  [2.125, .315, 1.68, .378, .337], [2.23, .278, 1.742, .36, .325],
]

function makeSpine() {
  const points = turns.map(([a, r, y, w, h]) =>
    [r * sin(a * 2 * PI), y, r * cos(a * 2 * PI), w, h])
  points.push(
    [.234, 1.797, -.098, .354, .313], [.129, 1.855, -.168, .339, .31],
    [-.041, 1.937, -.152, .298, .281], [-.187, 2.022, -.101, .242, .226],
    [-.28, 2.13, -.03, .174, .154], [-.315, 2.245, .013, .107, .093],
    [-.29, 2.339, .052, .043, .041], [-.239, 2.388, .071, .001, .001],
  )
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'catmullrom')
  const profile = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[3], p[4], 0)), false, 'catmullrom')
  curve.arcLengthDivisions = 2800
  return { curve, profile }
}

export function sculpt(segments = 800, sides = 128) {
  let seed = 219
  const noise = new SimplexNoise({ random: () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296) })
  const n = (x, y, z) => noise.noise3d(x, y, z)
  const { curve, profile } = makeSpine()
  const length = curve.getLength()
  const size = (sides + 1) * (segments + 1)
  const positions = new Float32Array(size * 3)
  const uv = new Float32Array(size * 2)
  const index = new Uint32Array(sides * segments * 6)
  const p = new THREE.Vector3()
  let f = 0
  for (let i = 0; i <= segments; i++) {
    const fraction = i / segments
    const t = curve.getUtoTmapping(fraction)
    const center = curve.getPoint(t)
    const radius = profile.getPoint(t)
    const tangent = curve.getTangent(t)
    const out = tangent.clone().cross(up).normalize()
    const rise = out.clone().cross(tangent)
    const s = fraction * length
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j
      const a = j === sides ? 0 : j / sides * 2 * PI
      const c = cos(a), v = sin(a)
      p.copy(center).addScaledVector(out, c * radius.x).addScaledVector(rise, v * radius.y)
      const { x, y, z } = p
      // Longitudinal striae, fat soft folds and smaller surface undulations.
      const warp = a + .13 * n(s * .58, c * .8, v * .8) + .075 * sin(s * 2)
      const striae = n(s * .95, 3.7 * cos(warp), 3.7 * sin(warp))
      const shift = .042 * n(x * 1.68, y * 1.68, z * 1.68) +
        .019 * n(x * 4.1, y * 4.1, z * 4.1) + .008 * n(x * 9.5, y * 9.5, z * 9.5) +
        .018 * striae + .009 * n(s * 2.2, c * 8, v * 8) -
        .014 * Math.pow(1 - Math.abs(striae), 6)
      const bump = .83 * shift * Math.min(1, radius.x * 3)
      p.addScaledVector(out, c * bump).addScaledVector(rise, v * bump)
      // Weight spreads the lowest coil into a broad flattened footprint.
      const pressure = 1 - THREE.MathUtils.smoothstep(p.y, .025, .52)
      p.x *= 1 + .066 * pressure
      p.z *= 1 + .066 * pressure
      p.y -= .067 * pressure
      p.applyAxisAngle(up, azimuth)
      p.toArray(positions, k * 3)
      uv[k * 2] = s * .52
      uv[k * 2 + 1] = j / sides
      if (i < segments && j < sides) {
        const b = k + sides + 1
        index.set([k, b, k + 1, k + 1, b, b + 1], f)
        f += 6
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  geometry.computeVertexNormals()
  const norm = geometry.attributes.normal
  for (let i = 0; i <= segments; i++) {
    const k = i * (sides + 1)
    p.fromBufferAttribute(norm, k).add(new THREE.Vector3().fromBufferAttribute(norm, k + sides)).normalize()
    norm.setXYZ(k, p.x, p.y, p.z)
    norm.setXYZ(k + sides, p.x, p.y, p.z)
  }
  geometry.computeTangents()
  const tangents = geometry.attributes.tangent
  for (let i = 0; i <= segments; i++) {
    const k = i * (sides + 1)
    p.fromBufferAttribute(tangents, k).add(new THREE.Vector3().fromBufferAttribute(tangents, k + sides)).normalize()
    tangents.setXYZ(k, p.x, p.y, p.z)
    tangents.setXYZ(k + sides, p.x, p.y, p.z)
  }
  return geometry
}
