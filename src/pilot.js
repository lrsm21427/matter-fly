import { Vector3, Quaternion, Matrix4, Ray, DoubleSide, MathUtils } from 'three'

const UP = new Vector3(0,1,0)
const { clamp, damp } = MathUtils
export const clearance = .078
const ceiling = 4.5, radius = 5.2

// The player's head is a rolling sphere. The centre follows an offset of the
// surface, keeping the near plane clear of bumps and rounding small creases.
export class FlyPilot {
  constructor(tree) {
    this.tree = tree
    this.position = new Vector3()
    this.velocity = new Vector3()
    this.up = new Vector3()
    this.forward = new Vector3()
    this.direction = new Vector3()
    this.right = new Vector3()
    this.contact = new Vector3()
    this.motion = new Vector3()
    this.previous = new Vector3()
    this.normal = new Vector3()
    this.closest = {point: new Vector3()}
    this.ray = new Ray()
    this.rotation = new Quaternion()
    this.tilt = new Quaternion()
    this.pose = new Matrix4()
    this.view = new Quaternion()
    this.reset()
  }

  reset() {
    this.position.set(1.64,1.64,2.94)
    this.up.copy(UP)
    this.forward.set(-1.64,0,-2.94).normalize()
    this.velocity.set(0,0,0)
    this.grounded = false
    this.landing = false
    this.surface = ''
    this.pitch = -.195
    this.bank = this.speed = this.clock = this.launchTime = 0
    this.updateFrame()
    this.alignView(1,Infinity)
  }

  updateFrame() {
    this.right.crossVectors(this.forward, this.up).normalize()
    this.direction.copy(this.forward).applyAxisAngle(this.right, this.pitch)
  }

  // Transport the local heading over each change of normal, even on steep walls.
  grip(normal, surface) {
    this.tilt.setFromUnitVectors(this.up, normal)
    this.forward.applyQuaternion(this.tilt).projectOnPlane(normal).normalize()
    this.up.copy(normal)
    if (surface !== this.surface) this.pitch = surface === '地面' ? .12 : -.28
    this.surface = surface
    this.updateFrame()
  }

  touchDown(normal, surface) {
    this.grounded = true
    this.landing = false
    this.velocity.set(0,0,0)
    this.grip(normal, surface)
  }

  launch() {
    // Take off along the surface normal and smoothly restore a level horizon.
    this.velocity.copy(this.up).multiplyScalar(1.35)
    this.velocity.y = Math.max(.72, this.velocity.y)
    this.pitch = clamp(Math.asin(clamp(this.direction.y,-1,1)), -.6, .46)
    this.forward.copy(this.direction).projectOnPlane(UP)
    if (this.forward.lengthSq()<.025) this.forward.crossVectors(UP,this.right)
    if (this.forward.lengthSq()<1e-6) this.forward.set(0,0,-1)
    this.forward.normalize()
    this.up.copy(UP)
    this.grounded = false
    this.surface = ''
    this.launchTime = .26
    this.updateFrame()
  }

  toggleLanding() {
    if (this.grounded) return this.launch()
    if (this.landing) {
      this.landing = false
      this.velocity.set(0,0,0)
      return
    }
    this.launchTime = 0
    this.landing = true
    this.ray.origin.copy(this.position)
    this.ray.direction.set(0,0,-1).applyQuaternion(this.view)
    const hit = this.tree.raycastFirst(this.ray, DoubleSide, 0, 8)
    if (hit && hit.point.y >= 0) this.contact.copy(hit.point)
    else {
      const t = -this.position.y / this.ray.direction.y
      if (t > 0 && t < 7) this.ray.at(t,this.contact)
      else this.contact.copy(this.position).setY(0)
      this.contact.clampLength(0,radius-.01)
    }
  }

  // Resolve both constraints at the foot of the pile. A shallow cave can
  // place several triangles inside the radius, so repeat the projection.
  constrain(walk) {
    const p = this.position
    let support = '', dist = Infinity
    for (let i=0; i<6; i++) {
      const hit = this.tree.closestPointToPoint(p, this.closest, 0, clearance + .026)
      const onBody = hit && hit.distance < p.y
      const gap = onBody ? hit.distance : p.y
      if (gap >= clearance-1e-7 && (!walk || i>0)) break
      if (i===0) {
        dist = gap
        support = onBody ? '模型' : '地面'
        if (onBody) this.normal.subVectors(p,hit.point).normalize()
        else this.normal.copy(UP)
      }
      if (onBody) {
        const n = this.motion.subVectors(p, hit.point).normalize()
        p.addScaledVector(n,clearance-gap)
      } else p.y = clearance
    }
    p.y = clamp(p.y, clearance, ceiling)
    const r = Math.hypot(p.x,p.z)
    if (r>radius) { p.x *= radius/r; p.z *= radius/r }
    if (!support) return
    if (walk) this.grip(this.normal,support)
    else if (!this.launchTime && dist < clearance) this.touchDown(this.normal,support)
    else this.velocity.addScaledVector(this.normal,-Math.min(0,this.velocity.dot(this.normal)))
  }

  step(dt, forward, side, lift, boost) {
    const p = this.position
    const v = this.velocity
    const desired = this.motion
    const walk = this.grounded
    if (this.landing) {
      desired.subVectors(this.contact,p)
      const speed = clamp((desired.length()-clearance)*5+.25,.25,2.65)
      desired.setLength(speed)
      v.copy(desired)
    } else {
      desired.copy(walk ? this.forward : this.direction).multiplyScalar(forward)
        .addScaledVector(this.right,side)
      if (!walk) desired.y += lift
      desired.clampLength(0,1).multiplyScalar(walk ? (boost ? .63 : .38) : (boost ? 3.8 : 1.72))
      if (walk) v.copy(desired)
      else v.lerp(desired,1-Math.exp(-(this.launchTime ? 3.3 : 8.6)*dt))
    }
    this.launchTime = Math.max(0,this.launchTime-dt)
    if (v.lengthSq()<1e-7) { v.set(0,0,0); return }
    p.addScaledVector(v, dt)
    this.constrain(walk)
  }

  update(dt, input={}) {
    const {forward=0,side=0,lift=0,boost=false,lookX=0,lookY=0,turnX=0,turnY=0} = input
    dt = Math.min(.1,dt)
    this.clock += dt
    const yaw = lookX + turnX*dt*2
    this.forward.applyAxisAngle(this.up,-yaw).normalize()
    this.pitch = clamp(this.pitch-lookY-turnY*dt*1.6, -1.46, 1.46)
    this.updateFrame()
    if (lift>0 && this.grounded) this.launch()
    if (lift>0) this.landing = false
    const bank = this.grounded ? 0 : clamp(-.095*side-.032*yaw/Math.max(.009,dt),-.18,.18)
    this.bank = damp(this.bank,bank,6,dt)
    // Substeps cap travel below half the head radius even during a fast dive.
    this.previous.copy(this.position)
    const steps = Math.max(1,Math.ceil(dt*120))
    for (let i=0;i<steps;i++) this.step(dt/steps,forward,side,lift,boost)
    this.speed = dt ? this.position.distanceTo(this.previous)/dt : 0
    const slew = this.grounded || this.launchTime ? 3.6 : 8.5
    this.alignView(1-Math.exp(-(this.grounded?10:22)*dt),slew*dt+Math.hypot(lookX,lookY))
  }

  alignView(factor,limit) {
    this.pose.lookAt(FlyPilot.origin,this.direction,this.up)
    this.rotation.setFromRotationMatrix(this.pose)
    this.tilt.setFromAxisAngle(FlyPilot.zAxis,this.bank)
    this.rotation.multiply(this.tilt)
    // Limit sudden camera flips at seams where neighbouring normals disagree.
    this.view.rotateTowards(this.rotation, Math.min(limit,this.view.angleTo(this.rotation)*factor))
  }

  apply(camera) {
    camera.position.copy(this.position)
    const sway = this.grounded ? .0018*Math.min(1,this.speed*4) : .003
    camera.position.addScaledVector(this.up, sway*Math.sin(this.clock*(this.grounded?27:9)))
    camera.quaternion.copy(this.view)
  }

  static origin = new Vector3()
  static zAxis = new Vector3(0,0,1)
}
