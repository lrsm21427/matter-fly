import * as THREE from 'three'

// RGB stores three periodic, independently seeded flow fields. A holds the
// stationary emission envelope, in the box [-2.4,2.4] × [0,4.8] × [-2.4,2.4].
function makeField(random) {
  const size = 64
  const voxels = new Uint8Array(size ** 3 * 4)
  const smooth = x => x * x * (3 - 2 * x)
  const mix = (a, b, t) => a + (b - a) * t
  for (let c = 0; c < 3; c++) {
    const grid = Float32Array.from({ length: 512 }, random)
    const at = (x, y, z) => grid[(x & 7) + (y & 7) * 8 + (z & 7) * 64]
    let i = c
    for (let z = 0; z < size; z++) {
      const k = z >> 3, w = smooth((z & 7) / 8)
      for (let y = 0; y < size; y++) {
        const j = y >> 3, v = smooth((y & 7) / 8)
        const column = x => mix(
          mix(at(x, j, k), at(x, j + 1, k), v),
          mix(at(x, j, k + 1), at(x, j + 1, k + 1), v), w)
        let a, b = column(0)
        for (let x = 0; x < size; x++, i += 4) {
          if ((x & 7) === 0) {
            a = b
            b = column((x >> 3) + 1)
          }
          voxels[i] = 255 * mix(a, b, smooth((x & 7) / 8))
        }
      }
    }
  }
  // x, z, start/end heights, plume width, concentration, phase
  const sources = [
    [-1.17, .61, .18, 2.47, .63, .96, 1.7],
    [1.02, -.65, .4, 2.81, .54, 1, 4.3],
    [.1, -.87, .82, 3.09, .75, .84, 2.2],
    [-.16, .13, 1.96, 3.72, .49, 1, 3.8],
    [.74, .48, .43, 1.57, .39, .25, 5.2],
  ]
  for (const [x, z, lo, hi, width, strength, phase] of sources) {
    for (let j = 0; j < size; j++) {
      const t = ((j + .5) * 4.8 / size - lo) / (hi - lo)
      if (t <= 0 || t >= 1) continue
      const fade = smooth(Math.min(1, t * 5, (1 - t) * 1.56))
      const r = width * (.55 + .75 * t)
      const cx = x + .19 * Math.sin(7 * t + phase) + .16 * t
      const cz = z + .14 * Math.cos(8 * t + phase)
      for (let k = 0; k < size; k++) {
        const dz = (k + .5) * 4.8 / size - 2.4 - cz
        for (let i = 0; i < size; i++) {
          const dx = (i + .5) * 4.8 / size - 2.4 - cx
          const f = 1 - (dx * dx + dz * dz) / (r * r)
          if (f <= 0) continue
          const a = (i + size * (j + size * k)) * 4 + 3
          voxels[a] = Math.max(voxels[a], 255 * fade * strength * smooth(f))
        }
      }
    }
  }
  const volume = new THREE.Data3DTexture(voxels, size, size, size)
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping
  volume.minFilter = volume.magFilter = THREE.LinearFilter
  volume.needsUpdate = true
  return volume
}

const screenVertex = /* glsl */ `
  varying vec2 screenUV;
  void main() {
    screenUV = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`

const march = /* glsl */ `
  varying vec2 screenUV;
  uniform highp sampler3D field;
  uniform sampler2D sceneDepth;
  uniform mat4 invProjection, cameraWorld;
  uniform float clockTime, gas, lightShaft;

  float density(vec3 p) {
    vec3 q = p / 4.8 + vec3(.5, 0., .5);
    // Faster upward advection at small scales rolls the edges into filaments.
    vec3 u = q - vec3(.005, .047, -.004) * clockTime;
    vec3 eddy = texture(field, u).rgb - .5;
    vec3 curl = texture(field, u.zxy * 2.27 + .13 * eddy.yzx
      + vec3(0., .014, -.027) * clockTime).rgb - .5;
    vec3 w = .147 * eddy + .067 * curl;
    float mask = texture(field, q + w).a;
    if (mask <= .03) return 0.;
    float detail = texture(field, (u + w * .9) * 5.58).g - .5;
    float d = .58 * mask + .42 * eddy.z + 1.13 * curl.x + .81 * detail;
    return smoothstep(.03, .23, mask) * smoothstep(.158, .78, d);
  }

  void main() {
    // Clip the world-space ray to opaque geometry and the participating medium.
    float z = texture2D(sceneDepth, screenUV).r;
    vec4 view = invProjection * vec4(screenUV * 2. - 1., z * 2. - 1., 1.);
    vec3 ray = mat3(cameraWorld) * (view.xyz / view.w);
    // Preserve the readability of the relief when orbiting behind a plume.
    vec3 hit = cameraPosition + ray;
    float foreground = smoothstep(.04,.18,hit.y) * (1. - smoothstep(1.4,1.65,length(hit.xz)));
    float scatter = gas * mix(1.,.32,foreground);
    float end = length(ray);
    ray /= end;
    vec3 invRay = 1. / mix(ray, vec3(1.e-6), lessThan(abs(ray), vec3(1.e-6)));
    vec3 a = (vec3(-2.7, 0., -2.7) - cameraPosition) * invRay;
    vec3 b = (vec3(2.7, 6., 2.7) - cameraPosition) * invRay;
    vec3 nears = min(a,b), fars = max(a,b);
    float start = max(max(nears.x, nears.y), max(nears.z, 0.));
    end = min(min(fars.x, fars.y), min(fars.z, end));
    if (end <= start) {
      gl_FragColor = vec4(0.);
      return;
    }

    vec3 hash = fract(gl_FragCoord.xyx * vec3(.1031, .103, .0973));
    hash += dot(hash, hash.yzx + 33.33);
    float jitter = fract((hash.x + hash.y) * hash.z);
    float steps = clamp(ceil((end - start) * 9.), 4., 48.);
    float ds = (end - start) / steps;
    vec3 p = cameraPosition + ray * (start + ds * jitter);
    vec4 sum = vec4(0.);
    for (int i = 0; i < 48; ++i, p += ray * ds) {
      if (float(i) >= steps) break;
      vec3 toLight = vec3(0.,6.,0.) - p;
      float r = length(p.xz);
      float radius = .331 * toLight.y;
      float edge = r - radius;
      float lit = 1. - smoothstep(-.12,.055,edge);
      // Project a slowly varying dust field from the light. Each angular
      // variation is fixed in world space as the camera orbits.
      vec2 dir = mat2(.879,.477,-.477,.879) * toLight.xz;
      dir /= max(.1, toLight.y + .36 * dir.y);
      vec2 pattern = texture(field, vec3(2.82 * dir.x, clockTime * .012, .037 * dir.y)).rg;
      float shaft = smoothstep(.18,.69,pattern.g * .78 + pattern.r * .22);
      float air = lightShaft * (1. - .55 * ray.y * ray.y) * (1. - smoothstep(.08,.71,edge))
        * .093 * smoothstep(.03,.45,p.y) * mix(1.17, .062, lit) * (1.2 - shaft * .58);
      // A cooler, unlit dust fringe distinguishes the beam against white.
      vec3 source = mix(vec3(.027,.039,.045), vec3(1.81,1.63,1.22), lit);
      air += .071 * lightShaft * lit * (1. - foreground) * (1. - shaft);
      source = mix(source, vec3(.089,.107,.142), (1. - foreground) * lit * .83);
      float fog = 0.;
      if (gas > 0. && p.y < 3.88 && p.y > .05 && r < 2.2) {
        fog = 1.42 * scatter * density(p) * (1. - smoothstep(2.,2.2,r));
        if (fog > .001) {
          // A second short integration towards the lamp gives self-shadowing.
          vec3 l = normalize(toLight);
          float optical = .19 * density(p + l * .115) + .33 * density(p + l * .37);
          float incoming = (.52 + .48 * lit) * exp(-1.9 * gas * optical);
          vec3 albedo = mix(vec3(.15,.195,.033), vec3(.607,.675,.18), incoming);
          source = mix(source, albedo, fog / (air + fog));
        }
      }
      float aStep = 1. - exp(-(air + fog) * ds);
      sum += (1. - sum.a) * aStep * vec4(source, 1.);
    }
    gl_FragColor = sum;
  }
`

const upsample = /* glsl */ `
  varying vec2 screenUV;
  uniform sampler2D fogLayer, sceneDepth;
  uniform mat4 invProjection;
  float depthAt(vec2 p) {
    return 1. / (invProjection[2].w * (texture2D(sceneDepth, p).r * 2. - 1.)
                 + invProjection[3].w);
  }
  void main() {
    vec2 size = vec2(textureSize(fogLayer, 0));
    vec2 pixel = screenUV * size - .5;
    vec2 f = fract(pixel);
    float depth = depthAt(screenUV);
    vec4 sum = vec4(0.);
    float total = 0.;
    for (int j=0; j<2; ++j) for (int i=0; i<2; ++i) {
      vec2 offset = vec2(i, j);
      vec2 uv = (floor(pixel) + offset + .5) / size;
      vec2 w = mix(1. - f, f, offset);
      float dz = (depthAt(uv) - depth) * 9.;
      float weight = (w.x * w.y + .0001) / (1. + dz * dz);
      sum += weight * texture2D(fogLayer, uv);
      total += weight;
    }
    gl_FragColor = sum / total;
  }
`

function dustMotes(random, uniforms) {
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array(420 * 3)
  for (let i = 0; i < positions.length; i += 3) {
    const angle = random() * Math.PI * 2
    const y = .2 + random() * 4.2
    const r = Math.sqrt(random()) * .314 * (6 - y)
    positions.set([Math.cos(angle) * r, y, Math.sin(angle) * r], i)
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, premultipliedAlpha: true, toneMapped: false,
    depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float clockTime;
      uniform vec2 resolution;
      varying float brightness;
      void main() {
        float t = clockTime * .47 + position.y * 17.;
        vec3 p = position + .092 * vec3(sin(t), sin(t * .77), cos(t * 1.12));
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        brightness = .5 + .5 * sin(t * 1.35);
        gl_PointSize = clamp((.012 + brightness * .009) * resolution.y *
          projectionMatrix[1].y / (-2. * view.z), 1., 10.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 resolution;
      uniform sampler2D sceneDepth;
      uniform float lightShaft;
      varying float brightness;
      void main() {
        if (gl_FragCoord.z > texture2D(sceneDepth, gl_FragCoord.xy / resolution).r) discard;
        vec2 d = gl_PointCoord - .5;
        float f = exp(-dot(d,d) * 20.);
        float a = min(1., f * (.24 + .37 * brightness) * lightShaft);
        gl_FragColor = vec4(mix(vec3(.31,.33,.23), vec3(1.36,1.29,1.04), f) * a, a);
      }
    `,
  })
  const motes = new THREE.Points(geometry, material)
  motes.renderOrder = 1
  return motes
}

export function createMist() {
  let seed = 130621
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  const field = makeField(random)
  const layer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  const uniforms = {
    field: { value: field }, fogLayer: { value: layer.texture },
    invProjection: { value: null }, cameraWorld: { value: null }, sceneDepth: { value: null },
    gas: { value: 1 }, lightShaft: { value: 1 }, clockTime: { value: 0 },
    resolution: { value: new THREE.Vector2() },
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3))
  function screenPass(fragmentShader, transparent) {
    const scene = new THREE.Scene()
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader: screenVertex, fragmentShader,
      transparent, premultipliedAlpha: transparent, toneMapped: false,
      depthWrite: false, depthTest: false,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    scene.add(mesh)
    return scene
  }
  const volume = screenPass(march, false)
  const composite = screenPass(upsample, true)
  const motes = dustMotes(random, uniforms)
  composite.add(motes)

  function render(renderer, camera, depthTexture, outputTarget, timeSeconds,
    gasIntensity = 1, beamIntensity = 1) {
    if (gasIntensity <= 0 && beamIntensity <= 0) return
    const { width, height } = outputTarget
    const scale = Math.min(.5, 540 / height, 960 / width)
    layer.setSize(Math.ceil(width * scale), Math.ceil(height * scale))
    uniforms.resolution.value.set(width, height)
    uniforms.invProjection.value = camera.projectionMatrixInverse
    uniforms.cameraWorld.value = camera.matrixWorld
    uniforms.sceneDepth.value = depthTexture
    uniforms.clockTime.value = timeSeconds
    uniforms.gas.value = Math.max(gasIntensity, 0)
    uniforms.lightShaft.value = Math.max(beamIntensity, 0)
    motes.visible = beamIntensity > 0
    const oldClear = renderer.autoClear
    const previous = renderer.getRenderTarget()
    try {
      renderer.autoClear = false
      renderer.setRenderTarget(layer)
      renderer.render(volume, camera)
      renderer.setRenderTarget(outputTarget)
      renderer.render(composite, camera)
    } finally {
      renderer.autoClear = oldClear
      renderer.setRenderTarget(previous)
    }
  }

  function dispose() {
    field.dispose()
    layer.dispose()
    geometry.dispose()
    motes.geometry.dispose()
    for (const scene of [volume, composite]) {
      for (const obj of scene.children) obj.material.dispose()
    }
  }

  return { render, dispose }
}
