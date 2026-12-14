varying vec2 vUv;
uniform BVH model;
uniform sampler2D normals, tangents, texUV, baseMap, microMap, materialMap;
uniform sampler2D radiance, lastFrame, guide, depthBuffer, waterMap;
uniform mat4 invVP;
uniform vec3 eye;
uniform vec2 resolution;
uniform float sampleIndex, lamp, wet;

const float PI = 3.14159265;
uint state;
float random01() {
  state = state * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return float((word >> 22u) ^ word) * (1. / 4294967296.);
}

mat3 frame(vec3 n) {
  vec3 u = normalize(cross(abs(n.z) < .99 ? vec3(0.,0.,1.) : vec3(0.,1.,0.), n));
  return mat3(u, cross(n,u), n);
}
vec3 disk() {
  float a = random01() * 2. * PI;
  float r2 = random01();
  return vec3(sqrt(r2) * vec2(cos(a),sin(a)),sqrt(1.-r2));
}
vec3 sky(vec3 d) {
  vec2 uv = vec2(atan(d.z,d.x) / (2.*PI), asin(clamp(d.y,-1.,1.)) / PI) + .5;
  return textureLod(radiance, uv, 0.).rgb * .64;
}
vec3 schlick(vec3 f0, float c) {
  return f0 + (1.-f0) * pow(1.-clamp(c,0.,1.),5.);
}
float smith(float c, float a2) {
  return 2.*c / max(.0001,c + sqrt(a2 + (1.-a2)*c*c));
}

// Next-event estimation with a disk emitter. Cast a visibility ray to an
// independently sampled point on the aperture at every diffuse/glossy hit.
vec3 direct(vec3 p, vec3 n, vec3 v, vec3 base, vec3 f0, float a2) {
  vec2 offset = disk().xy * .54;
  vec3 l = vec3(offset.x,6.,offset.y) - p;
  float d2 = dot(l,l);
  l *= inversesqrt(d2);
  float nl = dot(n,l);
  if (nl<=0. || lamp<.001) return vec3(0.);
  uvec4 ids = uvec4(0);
  vec3 face = vec3(0.), bar = vec3(0.);
  float side = 0., distanceToBlocker = 0.;
  if (bvhIntersectFirstHit(model,p,l,ids,face,bar,side,distanceToBlocker)) return vec3(0.);
  vec3 h = normalize(v+l);
  float nv = max(.001,dot(n,v)), nh = max(.0,dot(n,h));
  float d = nh*nh*(a2-1.)+1.;
  float D = a2 / (PI*d*d);
  vec3 F = schlick(f0, dot(h,v));
  float G = smith(nv,a2)*smith(nl,a2);
  float cone = smoothstep(.943,.984,normalize(vec3(0.,6.,0.)-p).y);
  vec3 brdf = (1.-F) * base/PI + D*F*G / (4.*nv*nl);
  return vec3(1.,.948,.849)*brdf * (nl*lamp*cone/d2);
}

vec3 path(vec3 ro, vec3 rd, vec3 reference, float primaryDistance) {
  vec3 sum = vec3(0.), weight = vec3(1.);
  for (int bounce=0; bounce<4; ++bounce) {
    uvec4 ids = uvec4(0);
    vec3 face = vec3(0.), bar = vec3(0.);
    float side=0., t=1e8;
    bool hit = bvhIntersectFirstHit(model,ro,rd,ids,face,bar,side,t);
    float ground = rd.y < -.00001 ? -ro.y/rd.y : 1e9;
    // Keep translucent moving insects from the raster pass at their true depth.
    if (bounce == 0 && primaryDistance + .085 < min(t,ground)) return reference;
    if (ground < t) {
      vec3 p = ro + rd*ground;
      vec2 uv = p.xz/8. + .5;
      if (bounce == 0) {
        // A ray-traced reflection of the actual geometry supplements SSR,
        // including surfaces occluded from the primary camera.
        if (length(p.xz)>3.8 || wet<.5) return reference;
        float thickness = textureLod(waterMap,uv,1.).r;
        if (thickness < .01) return reference;
        vec2 dx = vec2(1./2048.,0.);
        vec2 slope = vec2(
          textureLod(waterMap,uv+dx,1.).r - textureLod(waterMap,uv-dx,1.).r,
          textureLod(waterMap,uv+dx.yx,1.).r - textureLod(waterMap,uv-dx.yx,1.).r
        ) * 1.5;
        vec3 n = normalize(vec3(-slope.x,1.,-slope.y) + disk().xzy*.016);
        float f = schlick(vec3(.0204), -dot(rd,n)).x * smoothstep(.01,.38,thickness);
        rd = reflect(rd,n);
        if (rd.y < .01) return reference;
        sum = (1.-f)*reference;
        weight = vec3(f);
        ro = p + vec3(0.,.002,0.);
        continue;
      }
      // Diffuse return from the white cyc, including shadowing by the model.
      p.y = .001;
      sum += weight * (vec3(.37) + direct(p,vec3(0.,1.,0.),-rd,vec3(.9),vec3(.025),.54));
      break;
    }
    if (!hit) {
      sum += weight * (bounce == 0 ? reference : sky(rd));
      break;
    }

    vec2 uv = textureSampleBarycoord(texUV, bar, ids.xyz).xy;
    vec3 n = normalize(textureSampleBarycoord(normals, bar, ids.xyz).xyz) * side;
    vec4 tangent = textureSampleBarycoord(tangents, bar, ids.xyz);
    vec3 T = normalize(tangent.xyz - n*dot(tangent.xyz,n));
    vec3 B = cross(n,T) * sign(tangent.w);
    float lod = bounce == 0 ? clamp(log2(t*1120./resolution.y),.0,5.) : 4.3;
    vec3 mapN = textureLod(microMap,uv,lod).xyz*2.-1.;
    n = normalize(mat3(T,B,n)*vec3(mapN.xy*.86,mapN.z));
    vec3 v = -rd;
    if (dot(n,v) < .04) n = normalize(n+v*(.06-dot(n,v)));
    vec3 orm = textureLod(materialMap,uv,lod).rgb;
    vec3 color = textureLod(baseMap,uv,lod).rgb;
    vec3 base = color * (1.-orm.b) * orm.r;
    float a = max(.055,orm.g*orm.g);
    float a2 = a*a;
    vec3 f0 = mix(vec3(.034),color,orm.b);
    ro += rd*t + face*.0004;
    sum += weight * direct(ro,n,v,base,f0,a2);
    if (bounce == 3) break;

    // Sample a mixture of cosine-weighted Lambert and GGX reflection.
    float nv = max(.001,dot(n,v));
    float q = clamp(.23 + (1.-nv)*.5,.23,.78);
    if (random01() < q) {
      vec3 u = disk();
      vec3 h = frame(n)*normalize(vec3(u.xy*a,u.z));
      float vh = dot(v,h);
      rd = reflect(-v,h);
      float nl = dot(n,rd);
      if (nl <= 0. || vh<=0.) break;
      weight *= schlick(f0,vh)*smith(nv,a2)*smith(nl,a2)*vh / (q*nv*max(.001,dot(n,h)));
    } else {
      rd = frame(n)*disk();
      weight *= base*(1.-schlick(f0,nv))/(1.-q);
    }
    if (dot(rd,face)<0. || max(weight.r,max(weight.g,weight.b)) < .001) break;
  }
  return min(sum,vec3(3.));
}

void main(){
  state = uint(gl_FragCoord.x) + uint(gl_FragCoord.y)*65537u + uint(sampleIndex)*15485863u;
  vec2 uv = vUv + (vec2(random01(),random01())-.5)/resolution;
  vec4 p = invVP*vec4(uv*2.-1., texture2D(depthBuffer,uv).r*2.-1., 1.);
  vec3 v = p.xyz/p.w-eye;
  vec3 color = path(eye,normalize(v),texture2D(guide,uv).rgb,length(v));
  if (sampleIndex > 0.) color = mix(texture2D(lastFrame,vUv).rgb,color,1./(sampleIndex+1.));
  gl_FragColor = vec4(color,1.);
}
