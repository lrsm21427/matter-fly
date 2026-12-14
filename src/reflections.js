import * as T from 'three'
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const fullscreen = /* glsl */ `
  varying vec2 texCoord;
  void main() {
    texCoord = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`

function quad(uniforms, fragmentShader) {
  return new FullScreenQuad(new T.ShaderMaterial({
    uniforms, vertexShader: fullscreen, fragmentShader, depthWrite: false, depthTest: false,
  }))
}

const floorFragment = /* glsl */ `
  varying vec2 texCoord;
  uniform sampler2D albedo, depth, water, shade, mirror;
  uniform mat4 invViewProjection, viewProjection;
  uniform vec3 eye;
  uniform float amount, strength, lamp;
  uniform vec2 planes;

  float linearZ(float depthValue) {
    return planes.x * planes.y / (planes.y - (planes.y-planes.x) * depthValue);
  }
  // Project the reflected world-space ray, test it against the actual depth
  // buffer, then bisect the first crossing for sub-pixel hits.
  vec4 traceScreen(vec3 start, vec3 dir) {
    vec4 origin = viewProjection * vec4(start, 1.);
    vec4 stepDir = viewProjection * vec4(dir, 0.);
    float t = .016;
    float prev = t;
    for (int i = 0; i < 46; ++i) {
      t += .031 + t * .06;
      vec4 pos = origin + t * stepDir;
      vec2 uv = pos.xy / pos.w * .5 + .5;
      if (any(greaterThan(abs(uv - .5), vec2(.5))) || pos.w < .1) break;
      float delta = pos.w - linearZ(textureLod(depth, uv, 0.).r);
      if (delta > 0.) {
        for (int j = 0; j < 6; ++j) {
          float m = (prev + t) * .5;
          vec4 hit = origin + m * stepDir;
          uv = hit.xy / hit.w * .5 + .5;
          if (hit.w > linearZ(textureLod(depth, uv, 0.).r)) t = m;
          else prev = m;
        }
        pos = origin + t * stepDir;
        uv = pos.xy / pos.w * .5 + .5;
        float error = pos.w - linearZ(textureLod(depth, uv, 0.).r);
        vec2 edge = smoothstep(vec2(.0), vec2(.05), .5 - abs(uv - .5));
        return vec4(textureLod(albedo, uv, 0.).rgb, edge.x * edge.y * (1. - smoothstep(.02, .22, error)));
      }
      prev = t;
    }
    return vec4(0.);
  }

  void main() {
    vec3 color = texture2D(albedo, texCoord).rgb;
    float z = texture2D(depth, texCoord).r;
    vec4 world = invViewProjection * vec4(texCoord*2. - 1., z*2.-1., 1.);
    vec3 p = world.xyz / world.w;
    gl_FragColor = vec4(color, 1.);
    if (z >= 1. || abs(p.y) > .001 || dot(p.xz, p.xz) > 15.99) return;

    vec2 uv = p.xz / 8. + .5;
    vec2 s = texture2D(shade, uv).rg * .36;
    s += (texture2D(shade, uv + vec2(.004,.0)).rg + texture2D(shade, uv - vec2(.004,.0)).rg +
          texture2D(shade, uv + vec2(.0,.004)).rg + texture2D(shade, uv - vec2(.0,.004)).rg) * .16;
    float d = length(p.xz);
    s *= 1. - smoothstep(3.0,3.86,d);
    float beam = (1. - smoothstep(1.1, 2.18, d)) * lamp;
    float occlusion = clamp(1. - pow(max(0., 1. - s.x), 1.58) * (1. - .36 * s.y * lamp), 0., .994);
    vec3 base = vec3(1. - .063 * (1. - smoothstep(1.25, 3.86, d)) + .08 * beam * (1.-s.y));
    base *= 1. - occlusion * vec3(.984, .997, 1.003);
    vec2 st = fwidth(uv);
    float h = texture2D(water, uv).r;
    float mask = smoothstep(.003, .22, h) * amount;
    // Refracted shadow just outside each bead, oriented away from the key.
    float meniscus = texture2D(water, uv - vec2(.00095,.001)).r;
    base *= 1. - amount * .2 * smoothstep(.0,.32,meniscus) * (1.-mask);
    if (mask > 0.) {
      // Meniscus normals from the local slope of the 4096² liquid height field.
      vec2 dt = max(vec2(1.65 / 4096.), .44 * st);
      vec2 slope = vec2(
         texture2D(water, uv + vec2(dt.x,0.)).r - texture2D(water, uv - vec2(dt.x,0.)).r,
         texture2D(water, uv + vec2(0.,dt.y)).r - texture2D(water, uv - vec2(0.,dt.y)).r
      ) * .012 / (16. * dt);
      vec3 n = normalize(vec3(-slope.x,1.,-slope.y));
      vec3 v = normalize(eye - p);
      vec3 r = reflect(-v,n);
      float f = pow(1. - max(0., dot(v,n)),5.);
      float edge = smoothstep(.02,.56, length(slope));
      float fresnel = clamp(.17 + .80*f + .23 * edge, 0., .99);
      vec3 env = mix(vec3(.12,.13,.14), vec3(1.13), smoothstep(-.1,.59,r.y));
      float key = pow(max(0., dot(r, normalize(vec3(-.52,.67,-.45)))), 36.);
      float rim = pow(max(0., dot(r, normalize(vec3(.42,.19,-.91)))), 110.);
      env += 4.6 * key + 3.8 * rim + 4. * pow(max(0., r.y),20.) * lamp;
      if (strength > 0. && r.y > .018) {
        vec4 hit = traceScreen(vec3(p.x,.003,p.z), r);
        // A mirror-view buffer fills the unseen lower surfaces and screen edges.
        vec2 ripple = (viewProjection * vec4(slope.x, 0., slope.y, 0.)).xy;
        vec2 reflectedUV = vec2(texCoord.x, 1.-texCoord.y) + vec2(-ripple.x,ripple.y)*.13;
        vec3 fallback = textureLod(mirror, reflectedUV, 1.45).rgb;
        float coverage = 1. - smoothstep(.68, .98, dot(fallback, vec3(.33333)));
        vec3 reflected = mix(env, fallback, coverage * (1. - edge));
        float confidence = hit.a * (.44+.56*coverage) * (1. - smoothstep(.26, .71, dot(hit.rgb, vec3(.3333))));
        env = mix(env, mix(reflected, hit.rgb, confidence), strength);
      }
      env *= 1. - .89 * smoothstep(.42,.94,s.x);
      vec3 wet = base * vec3(.84, .879, .906) * (1. - .25 * edge);
      wet = mix(wet, env, fresnel);
      // A fine caustic at the curved contact line opposite the softbox.
      wet += .23 * max(0.,dot(n.xz, vec2(-.75,.66))) * edge;
      base = mix(base, wet, mask);
    }
    gl_FragColor = vec4(max(base,0.), 1.);
  }
`

export function createPipeline(assets) {
  const raw = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType, depthTexture: new T.DepthTexture(1, 1),
  })
  const result = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
  const reflection = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, generateMipmaps:true, minFilter:T.LinearMipmapLinearFilter})
  const inverted = new T.PerspectiveCamera()
  const lastMatrix = new T.Matrix4()
  const plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
  let lastLight
  const uniforms = {
    mirror: {value:reflection.texture},
    albedo: { value: raw.texture }, depth: { value: raw.depthTexture },
    invViewProjection: { value: new T.Matrix4() }, viewProjection: { value: new T.Matrix4() },
    eye: { value: null }, planes: { value: new T.Vector2() }, water: { value: assets.water },
    shade: { value: assets.shade }, amount: { value: 1 }, strength: { value: 1 }, lamp: { value: 1 },
  }
  const floorPass = quad(uniforms, floorFragment)
  const output = new FullScreenQuad(new T.ShaderMaterial({
    uniforms: { tDiffuse:{value:result.texture}, resolution:{value:new T.Vector2()} },
    vertexShader:FXAAShader.vertexShader,
    fragmentShader:FXAAShader.fragmentShader
      .replace('return texture( tex2D, uv );','return textureLod( tex2D, uv, 0. );')
      // Keep one unconditional return on D3D shader compilers.
      .replace(/if \( ShouldSkipPixel[\s\S]*?float pixelBlend/, 'if (!ShouldSkipPixel(luminance)) { float pixelBlend')
      .replace('return Sample( tex2D, uv );', '} return Sample( tex2D, uv );')
      .replace(
      'gl_FragColor = ApplyFXAA( tDiffuse, resolution.xy, vUv );',
      'gl_FragColor = clamp(ApplyFXAA( tDiffuse, resolution.xy, vUv ), 0., 1.);\n#include <colorspace_fragment>'),
    depthWrite:false, depthTest:false,
  }))
  return {
    raw, result,
    resize(w, h) {
      output.material.uniforms.resolution.value.set(1/w,1/h)
      raw.setSize(w, h)
      result.setSize(w, h)
      reflection.setSize(Math.ceil(w/2), Math.ceil(h/2))
      lastMatrix.identity()
    },
    live(renderer, scene, camera, params, floor) {
      renderer.setRenderTarget(raw)
      renderer.render(scene, camera)
      uniforms.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      if (params.wet && params.ssr && (!uniforms.viewProjection.value.equals(lastMatrix) || lastLight !== params.light)) {
        lastMatrix.copy(uniforms.viewProjection.value)
        lastLight = params.light
        inverted.copy(camera)
        inverted.layers.set(0)
        inverted.layers.enable(2)
        // Reflect camera roll as well as pitch when walking on a wall.
        inverted.up.set(0,1,0).applyQuaternion(camera.quaternion)
        inverted.up.x *= -1
        inverted.up.z *= -1
        inverted.position.y *= -1
        const dir = camera.getWorldDirection(new T.Vector3())
        dir.y *= -1
        inverted.lookAt(dir.add(inverted.position))
        renderer.setRenderTarget(reflection)
        floor.visible = false
        renderer.clippingPlanes = [plane]
        renderer.shadowMap.autoUpdate = false
        renderer.render(scene, inverted)
        renderer.shadowMap.autoUpdate = true
        renderer.clippingPlanes = []
        floor.visible = true
      }
      uniforms.invViewProjection.value.copy(uniforms.viewProjection.value).invert()
      uniforms.eye.value = camera.position
      uniforms.planes.value.set(camera.near, camera.far)
      uniforms.amount.value = params.wet
      uniforms.strength.value = params.ssr
      uniforms.lamp.value = params.light
      renderer.setRenderTarget(result)
      floorPass.render(renderer)
      renderer.setRenderTarget(null)
    },
    finish(renderer) {
      renderer.setRenderTarget(null)
      output.render(renderer)
    },
  }
}
