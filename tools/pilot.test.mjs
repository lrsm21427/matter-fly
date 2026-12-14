import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBVH } from 'three-mesh-bvh'
import { PerspectiveCamera } from 'three'
import { sculpt } from '../src/sculpt.js'
import { FlyPilot, clearance } from '../src/pilot.js'
import { createFlies } from '../src/flies.js'

const tree = new MeshBVH(sculpt())
function move(pilot, seconds, keys, fps=60) {
  for (let i=0; i<seconds*fps; i++) pilot.update(1/fps,keys)
}

test('land at reticle, crawl on the coil and lift off', () => {
  const player = new FlyPilot(tree)
  const camera = new PerspectiveCamera()
  player.toggleLanding()
  move(player,2)
  assert.equal(player.surface,'模型')
  const start = player.position.clone()
  for (let i=0; i<360; i++) {
    const previous = player.view.clone()
    player.update(1/60,{forward:1})
    player.apply(camera)
    assert.ok(player.grounded)
    assert.ok(previous.angleTo(player.view)<.061)
    assert.ok(Math.abs(tree.closestPointToPoint(player.position).distance-clearance)<.002)
    assert.ok(tree.closestPointToPoint(camera.position).distance>.07)
  }
  assert.ok(player.position.y > start.y+.68)
  player.toggleLanding()
  move(player,.5,{lift:1})
  assert.equal(player.grounded,false)
  assert.equal(player.landing,false)
})

test('descend to the floor, traverse from floor to wall and launch with space', () => {
  const player = new FlyPilot(tree)
  move(player,1.6,{lift:-1})
  assert.equal(player.surface,'地面')
  assert.equal(player.position.y,clearance)
  move(player,7,{forward:1})
  assert.equal(player.surface,'模型')
  assert.ok(player.position.y > .35)
  move(player,.7,{lift:1})
  assert.ok(!player.grounded)
})

test('a boosted approach cannot tunnel through the model even at 10 FPS', () => {
  const player = new FlyPilot(tree)
  move(player,.8,{forward:1,boost:true},10)
  assert.ok(player.grounded)
  assert.ok(tree.closestPointToPoint(player.position).distance > .075)
  player.reset()
  player.toggleLanding()
  player.toggleLanding()
  const spawn = player.position.clone()
  move(player,.5)
  assert.ok(player.position.equals(spawn))
  move(player,2,{side:1,boost:true})
  assert.ok(Math.hypot(player.position.x,player.position.z)<=5.20001)
})

test('leaving the cockpit restores the autonomous fly and its render layer', () => {
  const flies = createFlies()
  const mesh = flies.group.children.at(-1)
  mesh.traverse(o=>o.layers.set(1))
  const old = mesh.position.clone()
  const pilot = new FlyPilot(tree)
  flies.setPilot(pilot)
  flies.update(.05)
  assert.equal(mesh.layers.mask,4)
  assert.ok(mesh.position.distanceTo(pilot.position)<.1)
  flies.setPilot(null)
  assert.equal(mesh.layers.mask,2)
  assert.ok(mesh.position.equals(old))
})
