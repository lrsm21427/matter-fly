import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'

function readHeight(texture, resolution) {
  const el = document.createElement('canvas')
  el.width = el.height = resolution
  const ctx = el.getContext('2d', {willReadFrequently:true})
  ctx.drawImage(texture.image, 0, 0, resolution, resolution)
  const data = ctx.getImageData(0, 0, resolution, resolution).data
  el.width = el.height = 1
  return (x, y) => data[4 * (x + resolution * y)] / 255
}

// The path tracer intersects triangles, so evaluate the vertex displacement
// before constructing its BVH instead of relying on a vertex shader.
function displacedGeometry(body) {
  const geometry = body.geometry.clone()
  const {position, normal, uv} = geometry.attributes
  const mat = body.material
  const sample = readHeight(mat.displacementMap, 4096)
  const p = new T.Vector3(), n = new T.Vector3()
  for (let i = 0; i < uv.count; i++) {
    const x = Math.floor(uv.getX(i)*4096) & 4095
    const y = Math.floor((1-uv.getY(i))*4096) & 4095
    p.fromBufferAttribute(position, i)
    n.fromBufferAttribute(normal, i)
    p.addScaledVector(n, mat.displacementScale * sample(x,y) + mat.displacementBias)
    position.setXYZ(i, p.x, p.y, p.z)
  }
  return geometry
}

// Both picking/collision and light transport use the same immutable relief.
const trees = new WeakMap()
export function surfaceTree(body) {
  if (!trees.has(body)) {
    trees.set(body, new MeshBVH(displacedGeometry(body), {maxLeafTris:6, maxDepth:36}))
  }
  return trees.get(body)
}
