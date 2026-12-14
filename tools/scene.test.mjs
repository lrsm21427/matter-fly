import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { MeshBVH } from 'three-mesh-bvh'
import { sculpt } from '../src/sculpt.js'
import { createFlies } from '../src/flies.js'

const geo = sculpt()
test('the live renderer and its baked visibility use the same topology', () => {
  assert.equal(geo.attributes.position.count, statSync('public/body.bin').size)
  assert.equal(384 * 384 * 2, statSync('public/floor.bin').size)
  for (const attribute of Object.values(geo.attributes)) {
    assert.ok(attribute.array.every(Number.isFinite))
  }
})

test('the normal, tangent and position coincide across each UV seam', () => {
  for (const name of ['position', 'normal', 'tangent']) {
    const attr = geo.attributes[name]
    for (let i = 0; i < attr.count; i += 129) {
      for (const axis of ['getX', 'getY', 'getZ']) {
        assert.ok(Math.abs(attr[axis](i) - attr[axis](i+128)) < 1e-5)
      }
    }
  }
})

test('flies stay clear of the actual spiral during two minutes of flight', () => {
  const bvh = new MeshBVH(geo)
  const flies = createFlies()
  assert.equal(flies.count, 6)
  for (let i=0; i<3600; i++) {
    flies.update(1/30)
    for (const fly of flies.group.children) {
      assert.ok(fly.position.y > .13)
      assert.ok(fly.position.length() < 3.5)
      assert.equal(bvh.closestPointToPoint(fly.position,{},0,.09), null,
        fly.name + ' clearance at frame ' + i)
    }
  }
})
