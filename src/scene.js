import * as T from 'three'
import { sculpt } from './sculpt.js'
import { createFlies } from './flies.js'

const files = ['albedo.jpg', 'normal.jpg', 'orm.jpg', 'height.png', 'water.png']
const source = file => window.matterAssets?.[file] ?? './' + file

export async function loadAssets(onProgress) {
  const loader = new T.TextureLoader()
  let progress = 0
  function loaded(resource) {
    onProgress(++progress / (files.length + 2))
    return resource
  }
  async function binary(file) {
    const response = await fetch(source(file))
    if (!response.ok) throw new Error(file)
    return new Uint8Array(await response.arrayBuffer())
  }
  const [map, normal, orm, height, water, bodyAO, floorAO] = await Promise.all([
    ...files.map(name => loader.loadAsync(source('textures/' + name))),
    binary('body.bin'), binary('floor.bin')
  ].map(p => p.then(loaded)))
  map.colorSpace = T.SRGBColorSpace
  for (const t of [map, normal, orm, height]) {
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
  }
  water.flipY = false
  water.anisotropy = 4
  const shade = new T.DataTexture(floorAO, 384, 384, T.RGFormat)
  shade.magFilter = shade.minFilter = T.LinearFilter
  shade.needsUpdate = true
  return { map, normal, orm, height, water, bodyAO, shade }
}

// Latitude/longitude studio radiance. Finite softboxes and dark flags create
// recognisable highlights on wet surfaces, without an external environment map.
function studio() {
  const w = 512, h = 256
  const data = new Float32Array(w * h * 4)
  const cards = [
    [-.7, .72, .15, 11, 14], [.12, .45, -.9, 36, 26],
    [.91, .22, .28, 47, 5], [-.6, .1, .8, 44, 2.1]
  ].map(([x, y, z, spread, intensity]) => [new T.Vector3(x, y, z).normalize(), spread, intensity])
  const dir = new T.Vector3()
  for (let i = 0; i < w * h; i++) {
    const u = ((i % w + .5) / w - .5) * Math.PI * 2
    const v = ((Math.floor(i / w) + .5) / h - .5) * Math.PI
    dir.set(Math.cos(u) * Math.cos(v), Math.sin(v), Math.sin(u) * Math.cos(v))
    let light = .145 + .2 * Math.max(dir.y, 0) + .32 * Math.max(-dir.y, 0)
    for (const [pos, spread, intensity] of cards) {
      light += intensity * Math.exp(-spread * (1 - dir.dot(pos)) * 2)
    }
    data.set([light, light, light * 1.01, 1], i * 4)
  }
  const env = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType, T.EquirectangularReflectionMapping)
  env.minFilter = env.magFilter = T.LinearFilter
  env.needsUpdate = true
  return env
}

export function createScene(assets) {
  const scene = new T.Scene()
  scene.background = new T.Color(0xffffff)
  scene.environment = studio()
  scene.environmentIntensity = .64
  const spot = new T.SpotLight(0xfff9ed, 93, 0, .34, .46, 2)
  spot.position.set(0, 6, 0)
  spot.radius = .54
  spot.castShadow = true
  spot.shadow.mapSize.set(1536, 1536)
  spot.shadow.camera.near = 2.7
  spot.shadow.camera.far = 6.7
  spot.shadow.bias = -.00035
  spot.shadow.normalBias = .009
  spot.shadow.radius = 3
  scene.add(spot, spot.target)

  const geo = sculpt()
  geo.setAttribute('visibilityFactor', new T.BufferAttribute(assets.bodyAO, 1, true))
  const mat = new T.MeshPhysicalMaterial({
    map: assets.map, normalMap: assets.normal, normalScale: new T.Vector2(.86, .86),
    aoMap: assets.orm, aoMapIntensity: 1, roughnessMap: assets.orm, roughness: 1,
    metalnessMap: assets.orm, metalness: 1,
    displacementMap: assets.height, displacementScale: .048, displacementBias: -.024,
    ior: 1.41, clearcoat: .09, clearcoatRoughness: .31,
  })
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float visibilityFactor; varying float vSky;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSky = visibilityFactor;')
    shader.fragmentShader = 'varying float vSky;\n' +
      shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Extra fibre relief in macro views, fading out at exhibition distance.
        float macro = 1.0 - smoothstep(.11,.72,length(vViewPosition));
        if (macro > 0.) {
          vec2 closeUV = vMapUv * 9.0 + vec2(.16,.63);
          vec3 fine = texture2D(normalMap, closeUV).xyz * 2.0 - 1.0;
          normal = normalize(normal + macro * .27 * (tbn * vec3(fine.xy,0.0)));
          float fleck = texture2D(map, closeUV).r - .18;
          diffuseColor.rgb *= 1. + clamp(fleck*1.6, -.21, .31)*macro;
        }
      `)
      .replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        float visibility = .035 + .965 * pow(vSky, 1.45);
        reflectedLight.directDiffuse *= smoothstep(.025,.39,vSky);
        reflectedLight.directSpecular *= smoothstep(.025,.41,vSky);
        reflectedLight.indirectDiffuse *= visibility;
        reflectedLight.indirectSpecular *= visibility;
        clearcoatSpecularIndirect *= visibility;
      `)
  }
  const body = new T.Mesh(geo, mat)
  body.castShadow = body.receiveShadow = true
  const floor = new T.Mesh(new T.PlaneGeometry(160, 160), new T.MeshBasicMaterial({ color: 0xffffff }))
  floor.rotation.x = -Math.PI / 2
  const flies = createFlies()
  // The cached mirror fallback contains only static objects. Flies use live SSR.
  flies.group.traverse(object => object.layers.set(1))
  scene.add(floor, body, flies.group)
  return { scene, body, floor, spot, flies }
}
