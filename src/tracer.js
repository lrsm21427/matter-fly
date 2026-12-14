import * as T from 'three'
import { MeshBVHUniformStruct, FloatVertexAttributeTexture,
  shaderStructs, shaderIntersectFunction } from 'three-mesh-bvh'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { surfaceTree } from './displacement.js'
import pathGLSL from './path.glsl?raw'

const vertexShader = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'

// Bilateral reconstruction uses the full resolution preview as an edge guide.
const filter = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D lastFrame, guide;
  uniform float sampleIndex;
  uniform vec2 resolution;
  void main(){
    vec3 base = texture2D(guide,vUv).rgb;
    vec3 center = texture2D(lastFrame,vUv).rgb;
    vec3 sum = center;
    float weight = 1.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      if (i==0 && j==0) continue;
      vec2 off = vec2(i,j);
      vec2 uv = vUv + off/resolution;
      vec3 c = texture2D(lastFrame,uv).rgb;
      vec3 dg = texture2D(guide,uv).rgb-base;
      vec3 dc = c-center;
      float w = exp(-dot(off,off)*.36 - dot(dg,dg)*42. - dot(dc,dc)*min(6.,sampleIndex*.08));
      sum += c*w;
      weight += w;
    }
    vec3 finalColor = mix(sum/weight,center,.62*smoothstep(10.,150.,sampleIndex));
    gl_FragColor = vec4(mix(base,finalColor,smoothstep(0.,10.,sampleIndex)),1.);
  }
`

export function createTracer(renderer, world, assets, pipeline, highRes = false) {
  const tree = surfaceTree(world.body)
  const geometry = tree.geometry
  const model = new MeshBVHUniformStruct()
  model.updateFrom(tree)
  function attr(name) {
    const texture = new FloatVertexAttributeTexture()
    texture.updateFrom(geometry.attributes[name])
    return {value:texture}
  }
  const target = () => new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  const guide = target()
  let front = target(), back = target()
  const u = {
    model:{value:model}, normals:attr('normal'), tangents:attr('tangent'), texUV:attr('uv'),
    baseMap:{value:assets.map}, microMap:{value:assets.normal}, materialMap:{value:assets.orm},
    waterMap:{value:assets.water}, radiance:{value:world.scene.environment},
    invVP:{value:new T.Matrix4()}, eye:{value:null}, resolution:{value:new T.Vector2()},
    depthBuffer:{value:pipeline.raw.depthTexture}, lastFrame:{value:front.texture},
    guide:{value:guide.texture}, sampleIndex:{value:0}, lamp:{value:0}, wet:{value:1},
  }
  function quad(fragmentShader) {
    return new FullScreenQuad(new T.ShaderMaterial({
      uniforms:u, vertexShader,fragmentShader, depthWrite:false, depthTest:false,
    }))
  }
  const trace = quad('precision highp usampler2D;\n#define BVH_STACK_DEPTH 42\n' +
    shaderStructs + shaderIntersectFunction + pathGLSL)
  const resolve = quad(filter)
  return {
    get samples() { return u.sampleIndex.value },
    start(camera, params) {
      u.lamp.value = world.spot.intensity
      u.wet.value = params.wet
    },
    reset(camera) {
      const { width, height } = pipeline.result
      const scale = highRes ? 1 : Math.min(1, Math.sqrt(1_900_000/(width*height)))
      const w = Math.round(width*scale), h = Math.round(height*scale)
      u.resolution.value.set(w,h)
      u.sampleIndex.value = 0
      u.invVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
      u.eye.value = camera.position
      front.setSize(w,h)
      back.setSize(w,h)
      guide.setSize(width,height)
      renderer.initRenderTarget(guide)
      renderer.copyTextureToTexture(pipeline.result.texture, guide.texture)
    },
    sample() {
      renderer.setRenderTarget(back)
      trace.render(renderer)
      const prev = front
      front = back
      back = prev
      u.lastFrame.value = front.texture
      u.sampleIndex.value++
      renderer.setRenderTarget(pipeline.result)
      resolve.render(renderer)
      renderer.setRenderTarget(null)
      return true
    },
  }
}
