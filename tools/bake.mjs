import { writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { Ray, Vector3, DoubleSide } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { sculpt } from '../src/sculpt.js'

// Pre-integrate static visibility for the live renderer. No lighting is painted
// into the albedo, so the path tracer can evaluate all bounces independently.
const size = 384, samples = 128, count = Math.min(6, availableParallelism())
if (isMainThread) {
  const body = new SharedArrayBuffer(sculpt().attributes.position.count)
  const floor = new SharedArrayBuffer(size * size * 2)
  console.time('visibility')
  await Promise.all(Array.from({length:count}, (_, id) => new Promise((resolve, reject) => {
    new Worker(new URL(import.meta.url), {workerData:{id, body, floor}})
      .on('error', reject).on('message', resolve)
  })))
  writeFileSync('public/body.bin', new Uint8Array(body))
  writeFileSync('public/floor.bin', new Uint8Array(floor))
  console.timeEnd('visibility')
} else {
  const { id } = workerData
  const body = new Uint8Array(workerData.body), floor = new Uint8Array(workerData.floor)
  const geo = sculpt()
  const bvh = new MeshBVH(sculpt(380, 64))
  const ray = new Ray(), d = ray.direction, o = ray.origin
  const n = new Vector3(), u = new Vector3(), v = new Vector3()
  const dirs = Array.from({length:samples}, (_, i) => {
    const y = (i + .5) / samples, r = Math.sqrt(y), a = i * 2.39996323
    return new Vector3(r * Math.cos(a), Math.sqrt(1-y), r * Math.sin(a))
  })
  for (let i = id; i < body.length; i += count) {
    n.fromBufferAttribute(geo.attributes.normal, i)
    o.fromBufferAttribute(geo.attributes.position, i).addScaledVector(n,.013)
    if (o.y < 0) continue
    u.set(.3,.7,.2).cross(n).normalize()
    v.copy(n).cross(u)
    let sum = 0
    for (const q of dirs) {
      d.copy(u).multiplyScalar(q.x).addScaledVector(v,q.z).addScaledVector(n,q.y)
      const hit = bvh.raycastFirst(ray,DoubleSide,0,1.5)
      let a = hit ? Math.min(1, hit.distance * .72) : 1
      if (d.y < 0) a *= .25 + .75 * Math.min(1, -o.y/d.y / .56)
      sum += a
    }
    body[i] = Math.round(255*sum/samples)
  }
  for (let i = id; i < size * size; i += count) {
    const x = ((i % size + .5) / size - .5) * 8
    const z = ((Math.floor(i/size) + .5) / size - .5) * 8
    o.set(x,.002,z)
    let ao = 0, light = 0
    for (const q of dirs) {
      d.copy(q)
      const hit = bvh.raycastFirst(ray,DoubleSide,0,4)
      if (hit) ao += 1 / (1 + .25*hit.distance**2)
      if (x*x+z*z < 7) {
        d.set(-x - .22 + q.x*1.32, 6, -z - .34 + q.z*1.32).normalize()
        if (bvh.raycastFirst(ray,DoubleSide)) light++
      }
    }
    floor[2*i] = Math.round(255*ao/samples)
    floor[2*i+1] = Math.round(255*light/samples)
  }
  parentPort.postMessage('done')
}
