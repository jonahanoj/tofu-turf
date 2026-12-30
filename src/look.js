// Shaders, sky, lighting environment and the oversized kitchen around the arena.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { rng } from './world.js';

export const PAIRS = [
  { a: 0xff431c, b: 0x2c4bff, an: 'Chili Crisp', bn: 'Butterfly Pea' },
  { a: 0xffa800, b: 0x7426e8, an: 'Turmeric', bn: 'Ube' },
  { a: 0xd81159, b: 0x0fb3c9, an: 'Beet', bn: 'Sea Salt' },
];
export const U = { uTime: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uNoise: { value: null }, uZone: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) } };

export function noiseTexture() {
  const S = 256, d = new Uint16Array(S * S * 4), r = rng(11);
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(S * S); let amp = 1, sum = 0;
    for (let f = [4, 8, 16, 32][c]; f <= 128; f *= 2) {
      const g = Float32Array.from({ length: f * f }, r); sum += amp;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const X = (x / S) * f, Y = (y / S) * f, i = X | 0, j = Y | 0; let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const q = (a, b) => g[((j + b) % f) * f + ((i + a) % f)];
        acc[y * S + x] += amp * ((q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v);
      }
      amp *= 0.5;
    }
    for (let i = 0; i < S * S; i++) d[i * 4 + c] = THREE.DataUtils.toHalfFloat(Math.max(0, Math.min(1, ((acc[i] / sum) - 0.5) * 1.7 + 0.5)));
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function levelMaterial(world) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.55 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uPaint: { value: world.paintTex }, uAo: { value: world.aoTex } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aKind; attribute vec2 aSuv, aPaint, aAo;
        varying float vKind; varying vec2 vSuv, vPaint, vAo; varying vec3 vWP, vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vKind = aKind; vSuv = aSuv; vPaint = aPaint; vAo = aAo; vWP = position; vWN = normal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uPaint, uAo, uNoise; uniform vec3 uA, uB; uniform float uTime;
        varying float vKind; varying vec2 vSuv, vPaint, vAo;
        float gInk; float gThick; vec3 gGlow = vec3(0.); varying vec3 vWP, vWN; uniform vec4 uZone[4];
        vec2 inkField(vec2 uv, vec2 s) {
          vec2 p = texture2D(uPaint, uv).rg;
          float n = texture2D(uNoise, s * .07).r - .5;
          return p + n * .16 * step(.004, max(p.r, p.g));
        }
        // Height of the wet layer: a rounded rim, then a slow rolling surface.
        float inkHeight(vec2 uv, vec2 s) {
          vec2 p = inkField(uv, s); float k = max(p.r, p.g);
          float rim = smoothstep(.44, .82, k);
          float roll = texture2D(uNoise, s * .035 + uTime * .006).r + .6 * texture2D(uNoise, s * .09 - uTime * .009).g;
          return rim * (.085 + roll * .075);
        }
        float grooves(vec2 s, float kind) {
          if (kind < .5) { vec2 g = abs(fract(s / 2.) - .5) * 2.; return smoothstep(.985, .962, max(g.x, g.y)) * .03; }
          if (kind < 1.5) { float g = abs(fract(s.y / 1.4) - .5) * 2.; return smoothstep(.985, .95, g) * .035 + texture2D(uNoise, vec2(s.x * .03, s.y * .7)).g * .006; }
          if (kind < 2.5) { float g = fract(s.y / .42) - .5; return sqrt(max(0., .25 - g * g)) * .09; }
          return 0.;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 base = diffuseColor.rgb; vec4 n1 = texture2D(uNoise, vSuv * .11), n2 = texture2D(uNoise, vSuv * .9);
          if (vKind < .5) {
            vec2 id = floor(vSuv / 2.); float h = fract(sin(dot(id, vec2(12.98, 78.23))) * 43758.5);
            vec2 g = abs(fract(vSuv / 2.) - .5) * 2.; float gr = smoothstep(.962, .985, max(g.x, g.y));
            base *= .93 + .09 * h; base = mix(base, base * vec3(1.02, .97, .9), n1.r * .6);
            base *= 1. - .3 * smoothstep(.73, .8, n2.a); base = mix(base, base * vec3(.62, .57, .52), gr);
          } else if (vKind < 1.5) {
            float pl = floor(vSuv.y / 1.4); float h = fract(sin(pl * 91.7) * 437.5);
            vec4 gn = texture2D(uNoise, vec2(vSuv.x * .025 + h * 3., vSuv.y * .55));
            float rings = sin((gn.r * 9. + vSuv.y * 3. + h * 20.) * 3.) * .5 + .5;
            base *= mix(.8, 1.08, h * .5 + gn.g * .5); base = mix(base, base * vec3(.76, .62, .5), rings * .38);
            base *= 1. - .55 * smoothstep(.95, .985, abs(fract(vSuv.y / 1.4) - .5) * 2.);
          } else if (vKind < 2.5) {
            float sl = floor(vSuv.y / .42), h = fract(sin(sl * 37.1) * 951.3); float g = abs(fract(vSuv.y / .42) - .5) * 2.;
            base *= .84 + .2 * h; base *= mix(1., .5, smoothstep(.72, 1., g));
            base = mix(base, base * vec3(.85, .74, .55), texture2D(uNoise, vec2(vSuv.x * .04 + h, sl * .13)).g * .7);
            float nx = fract(vSuv.x / 3.1 + h); base *= 1. - .3 * smoothstep(.02, .0, abs(nx - .5));
          } else if (vKind < 3.5) {
            base *= .85 + .3 * n1.r; float band = smoothstep(.03, .02, abs(vSuv.y - 3.9)) + smoothstep(.015, .008, abs(vSuv.y - 3.74));
            base = mix(base, vec3(.85, .55, .2), clamp(band, 0., 1.));
          } else if (vKind > 6.5) { base *= .7 + .7 * n2.g; base += vec3(.03,.06,.04) * smoothstep(.6,.8,n2.a);
          } else if (vKind > 5.5) { vec4 g = texture2D(uNoise, vSuv * .5); base *= .8 + .26 * smoothstep(.3, .62, g.a); base *= .95 + .1 * n1.r;
          } else if (vKind > 4.5) { base *= .93 + .12 * n1.g; vec2 c = floor(vSuv * 1.7); float h = fract(sin(dot(c, vec2(41.3, 289.1))) * 4758.5), an = h * 6.28; vec2 f = fract(vSuv * 1.7) - .5 - (vec2(fract(h * 7.), fract(h * 13.)) - .5) * .5; f = mat2(cos(an), -sin(an), sin(an), cos(an)) * f;
            float sp = (1. - smoothstep(.045, .06, max(abs(f.y) * 1.6, abs(f.x) - .1))) * step(.45, h); vec3 sc = h < .6 ? vec3(.95,.3,.35) : h < .75 ? vec3(.25,.6,.85) : h < .88 ? vec3(1.,.75,.2) : vec3(.4,.75,.4); base = mix(base, sc, sp);
          } else { base *= .92 + .14 * n1.r; base *= 1. - .25 * smoothstep(.76, .82, n2.a); }

          vec2 p = inkField(vPaint, vSuv); float k = max(p.r, p.g), w = max(fwidth(k), .02);
          gInk = smoothstep(.5 - w, .5 + w, k); gThick = smoothstep(.5, .9, k);
          float side = smoothstep(-.05, .05, p.r - p.g);
          vec3 ink = mix(uB, uA, side);
          float sw = texture2D(uNoise, vSuv * .05 + n1.g * .12).g;
          ink *= mix(.74, 1.04, gThick) * (.88 + .24 * sw);
          ink = mix(ink, ink * ink * 1.15, .22 * smoothstep(.55, .7, n1.b));
          float lum = dot(ink, vec3(.3, .59, .11)); ink = max(vec3(0.), mix(vec3(lum), ink, 1.18)) * .86;
          diffuseColor.rgb = mix(base, ink, gInk);
          if (vWN.y > .6) for (int i = 0; i < 4; i++) { vec4 z = uZone[i]; if (z.w < .5) continue; float d = length(vWP.xz - z.xy); vec3 zc = z.w < 1.5 ? vec3(1.) : z.w < 2.5 ? uA : uB; zc = mix(zc, vec3(1.), .35);
            float a = atan(vWP.z - z.y, vWP.x - z.x), ring = smoothstep(.15, .11, abs(d - z.z)) + smoothstep(.07, .04, abs(d - z.z + .38)) * step(.45, fract(a * 3.82 + uTime * .25)); ring = min(ring, 1.);
            diffuseColor.rgb = mix(diffuseColor.rgb, zc, ring); gGlow += zc * ring * .55 + zc * step(d, z.z) * .035 * (1. + sin(uTime * 3. - d * 3.)); gInk *= 1. - ring; }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        { float r0 = vKind < .5 ? .42 : vKind < 1.5 ? .62 : vKind < 2.5 ? .7 : vKind < 3.5 ? .28 : vKind < 4.5 ? .24 : vKind < 6.5 ? .55 : .4; roughnessFactor = mix(r0, .13, gInk); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 dpx = dFdx(vPaint), dpy = dFdy(vPaint), dsx = dFdx(vSuv), dsy = dFdy(vSuv);
          float fade = 1. - smoothstep(.03, .22, max(length(dsx), length(dsy)));
          float bare = 1. - gInk * .85;
          float h0 = inkHeight(vPaint, vSuv) + grooves(vSuv, vKind) * bare;
          float hx = inkHeight(vPaint + dpx, vSuv + dsx) + grooves(vSuv + dsx, vKind) * bare;
          float hy = inkHeight(vPaint + dpy, vSuv + dsy) + grooves(vSuv + dsy, vKind) * bare;
          vec2 dH = clamp(vec2(hx - h0, hy - h0), -.05, .05) * mix(.25, 1., fade);
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1);
          vec3 gr = sign(det) * (dH.x * R1 + dH.y * R2);
          normal = normalize(abs(det) * normal - gr * 1.5);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * gInk * .1 + gGlow;`)
      .replace('#include <aomap_fragment>', `
        { float ao = texture2D(uAo, vAo).r; ao = mix(ao * ao, ao, .45);
          reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix(ao, 1., .2) * mix(1., .55, gInk);
          reflectedLight.directDiffuse *= mix(ao, 1., .6); }`);
  };
  return m;
}

const THEMES = {
  dusk: { c: [[1, 0.8, 0.62], [0.98, 0.62, 0.5], [0.42, 0.55, 0.74], [0.16, 0.28, 0.5], [0.55, 0.34, 0.24]], sun: 0xffe4c0, si: 2, hemi: 0.3, env: 0.55, fog: 0xf3b890, lamp: 0.65, bokeh: 0.22 },
  night: { c: [[0.42, 0.2, 0.3], [0.24, 0.13, 0.32], [0.08, 0.09, 0.25], [0.03, 0.04, 0.13], [0.12, 0.07, 0.08]], sun: 0xffd9b0, si: 1.75, hemi: 0.42, env: 0.75, fog: 0x4a2438, lamp: 1.7, bokeh: 0.8 },
  morning: { c: [[1, 0.95, 0.84], [0.86, 0.94, 0.95], [0.5, 0.78, 0.93], [0.25, 0.56, 0.86], [0.7, 0.6, 0.52]], sun: 0xfff3dc, si: 2.05, hemi: 0.35, env: 0.5, fog: 0xf3ead8, lamp: 0.3, bokeh: 0.12 },
};
export function buildSky(scene, renderer, sun, light, hemi) {
  const cols = Array.from({ length: 5 }, () => new THREE.Vector3());
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: sun.clone().normalize() }, uBoost: { value: 0 }, uC: { value: cols }, uBokeh: { value: 0.2 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uSun, uC[5]; uniform float uBoost, uBokeh;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
      vec3 skyCol(float h){ vec3 c = mix(uC[0], uC[1], smoothstep(0.,.22,h)); c = mix(c, uC[2], smoothstep(.12,.6,h)); c = mix(c, uC[3], smoothstep(.5,1.,h)); return mix(c, uC[4], smoothstep(0.,-.25,h)); }
      void main(){ vec3 d = normalize(vD), c = skyCol(d.y); float s = max(0., dot(d, uSun));
        c += vec3(1.,.75,.45) * (pow(s, 12.) * .35 + pow(s, 300.) * 2.5) * mix(1., .4, smoothstep(.4, .8, uBokeh));
        vec2 q = vec2(atan(d.x, d.z) * 7., d.y * 13.), id = floor(q); float r = h21(id); // out-of-focus room lights
        if (r > .62 && d.y > .02 && d.y < .62) { vec2 o = (vec2(h21(id + 3.), h21(id + 7.)) - .5) * .4; float R = .13 + .16 * h21(id + 9.);
          c += smoothstep(R, R - .035, length(fract(q) - .5 - o)) * mix(vec3(1.,.7,.35), vec3(1.,.45,.35), h21(id + 1.)) * uBokeh; }
        float a = atan(d.x, d.z), win = smoothstep(.55,.6,d.y) * smoothstep(.92,.88,d.y) * step(.25, fract(a * 1.6)); c += uBoost * win * vec3(3.2,3.,2.7);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), mat), env = new THREE.Scene(), cache = {}; mesh.frustumCulled = false; mesh.renderOrder = -10; scene.fog = new THREE.Fog(0xffffff, 150, 440);
  return (name) => {
    const t = THEMES[name]; t.c.forEach((c, i) => cols[i].set(...c)); mat.uniforms.uBokeh.value = t.bokeh;
    if (!cache[name]) { env.add(mesh); mat.uniforms.uBoost.value = 1; const pm = new THREE.PMREMGenerator(renderer); cache[name] = pm.fromScene(env, 0.01, 1, 1000).texture; pm.dispose(); mat.uniforms.uBoost.value = 0; }
    scene.add(mesh); scene.environment = cache[name]; scene.environmentIntensity = t.env; scene.fog.color.set(t.fog); light.color.set(t.sun); light.intensity = t.si; hemi.intensity = t.hemi; return t;
  };
}

// Giant kitchen props around the tray. Purely decorative.
export function buildScenery(scene) {
  const r = rng(5), M = (c, rough = 0.45, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, ...o });
  const root = new THREE.Group(); root.scale.setScalar(1.42); scene.add(root);
  const add = (geo, mat, x, y, z, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; };
  const lathe = (raw, mat, x, y, z) => { const pts = raw.length > 16 ? raw : new THREE.SplineCurve(raw.map((p) => new THREE.Vector2(...p))).getPoints(raw.length * 7).map((p) => [Math.max(0, p.x), p.y]); const m = add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), 56), mat, x, y, z); mat.side = THREE.DoubleSide; return m; };
  const TY = -1.2;

  // table
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    const t = 0.85 + r() * 0.25; g.fillStyle = `rgb(${142 * t},${86 * t},${54 * t})`; g.fillRect(0, i * 128, 1024, 128);
    for (let k = 0; k < 90; k++) { g.strokeStyle = `rgba(${r() < 0.5 ? '60,28,12' : '205,140,92'},${r() * 0.16})`; g.lineWidth = 1 + r() * 2; const y = i * 128 + r() * 128, a = r() * 7; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(340, y + a, 680, y - a, 1024, y); g.stroke(); }
    g.fillStyle = 'rgba(30,12,5,.75)'; g.fillRect(0, i * 128, 1024, 3);
  }
  const wood = new THREE.CanvasTexture(c); wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(9, 9); wood.colorSpace = THREE.SRGBColorSpace; wood.anisotropy = 8;
  add(new THREE.CircleGeometry(330, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.5 }), 0, TY, 0);

  // ramen bowl
  const bowl = lathe([[0, 0], [9, 0], [9.5, 2], [15, 6], [20, 14], [21.5, 20], [22, 20.3], [21, 20.6], [19, 14], [14, 7]], M(0xc93a26, 0.22), -58, TY, 18);
  add(new THREE.CircleGeometry(20.3, 48).rotateX(-Math.PI / 2), M(0xb86a28, 0.12), 0, 17.6, 0, bowl);
  for (let i = 0; i < 26; i++) add(new THREE.TorusGeometry(3 + r() * 5, 0.55, 8, 40, 2 + r() * 3).rotateX(Math.PI / 2 + (r() - 0.5) * 0.25), M(0xf6d98c, 0.5), (r() - 0.5) * 16, 17.8 + r() * 0.8, (r() - 0.5) * 16, bowl);
  for (let i = 0; i < 2; i++) { const e = add(new THREE.SphereGeometry(4.4, 32, 16, 0, 6.3, 0, 1.57).scale(1, 0.35, 1.25), M(0xfffaf0, 0.35), 7 - i * 9, 18.2, 9 - i * 3, bowl); add(new THREE.SphereGeometry(2.3, 24, 12).scale(1, 0.4, 1), M(0xff9a1f, 0.25), 0, 1.3, 0, e); }
  add(new RoundedBoxGeometry(13, 17, 0.5, 3, 0.2), M(0x16301f, 0.6), -4, 24, -13, bowl).rotation.x = -0.25;
  for (let i = 0; i < 2; i++) { const s = add(new THREE.CylinderGeometry(0.75, 0.42, 62, 12), M(0x2a1410, 0.35), 8, 24.5, -3 + i * 3.6, bowl); s.rotation.set(0.1 * i, 0.25, 1.32); }

  // teapot
  const tea = new THREE.Group(); tea.position.set(54, TY, -30); tea.rotation.y = 2.5; root.add(tea); const iron = M(0x2f6f73, 0.3);
  const body = add(new THREE.SphereGeometry(16, 48, 32).scale(1, 0.72, 1), iron, 0, 11.5, 0, tea); body.castShadow = false;
  add(new THREE.SphereGeometry(8, 32, 16, 0, 6.3, 0, 1.4).scale(1, 0.35, 1), iron, 0, 21.8, 0, tea); add(new THREE.SphereGeometry(1.7, 20, 16), M(0xe2a93c, 0.25), 0, 25.6, 0, tea);
  add(new THREE.TorusGeometry(13, 0.9, 12, 48, Math.PI), M(0xe2a93c, 0.3), 0, 18.5, 0, tea);
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[13, 9, 0], [19, 11, 0], [21, 16, 0], [25, 19, 0]].map((p) => new THREE.Vector3(...p))), 20, 2, 14), iron, 0, 0, 0, tea);

  // sauce bottles with drip caps
  [[42, 32, 0x3a120b, 0xd8412b], [51, 24, 0x7b1d10, 0xf0b53c], [44, 46, 0x18331f, 0xf3ead6]].forEach(([x, z, col, cap], i) => {
    const h = 26 + i * 5; lathe([[0, 0], [6, 0], [6.6, 1], [6.6, h * 0.55], [5.2, h * 0.68], [2.5, h * 0.78], [2.3, h * 0.92]], M(col, 0.12), x, TY, z);
    lathe([[2.9, h * 0.9], [2.9, h], [1.2, h + 1.6], [0.7, h + 4], [0, h + 4.1]], M(cap, 0.35), x, TY, z);
    add(new THREE.CylinderGeometry(7.1, 7.1, h * 0.28, 48, 1, true), M(0xf6ead0, 0.7), x, TY + h * 0.3, z);
    add(new THREE.CylinderGeometry(7.18, 7.18, h * 0.07, 48, 1, true), M(cap, 0.7), x, TY + h * 0.3, z);
  });
  // plates + stacked steamers + cups + vegetables
  for (let i = 0; i < 6; i++) lathe([[0, 0], [8, 0], [15, 2.2], [15.4, 2.6], [14, 2.4], [8, 0.6], [0, 0.5]], M([0xf4eee0, 0x8cc3b4, 0xe9a48f][i % 3], 0.2), -46 + r(), TY + i * 1.7, -36 + r());
  for (let i = 0; i < 4; i++) { add(new THREE.CylinderGeometry(15, 15, 7, 64), M(0xd9ae68, 0.65), 8, TY + 3.6 + i * 7.6, 66); for (const o of [-2.9, 2.9]) add(new THREE.TorusGeometry(15.1, 0.45, 8, 72).rotateX(Math.PI / 2), M(0xa87338, 0.6), 8, TY + 3.6 + i * 7.6 + o, 66); }
  add(new THREE.SphereGeometry(15, 48, 16, 0, 6.3, 0, 1.57).scale(1, 0.4, 1), M(0xe5c07c, 0.7), 8, TY + 30, 66);
  [[-34, 56, 0x3f7f8a], [30, -58, 0xe0674a], [-24, -58, 0xf0c25a]].forEach(([x, z, col]) => { const k = lathe([[0, 0], [5, 0], [6, 1], [7.8, 13], [8, 13.3], [7.3, 13.2], [5.5, 3]], M(col, 0.25), x, TY, z); add(new THREE.CircleGeometry(7, 40).rotateX(-Math.PI / 2), M(0x7d9a3a, 0.1), 0, 11, 0, k); });
  const veg = (x, z, s) => { const p = new THREE.Group(); p.position.set(x, TY, z); p.scale.setScalar(s); root.add(p); add(new THREE.CylinderGeometry(1.7, 2.1, 5, 24), M(0xf4e4c8, 0.7), 0, 2.5, 0, p); add(new THREE.SphereGeometry(5, 40, 20, 0, 6.3, 0, 1.65).scale(1, 0.8, 1), M(0x9a4d2c, 0.45), 0, 4.6, 0, p); };
  veg(-32, -22, 1.2); veg(-37, -13, 0.8); veg(33, 8, 1.1); veg(28, 42, 0.9); veg(-29, 40, 1);
  for (let i = 0; i < 7; i++) { const a = r() * 6.28, s = new THREE.Mesh(new THREE.TorusGeometry(2 + r(), 0.6, 12, 32).scale(1, 1, 2.4), M(0x7fb93f, 0.4)); s.rotation.x = Math.PI / 2; s.position.set((i % 2 ? 1 : -1) * (27 + r() * 6), TY + 1.4, -40 + i * 13 + a); root.add(s); }

  // paper lanterns overhead
  const lamps = [], lampMats = [], pole = M(0x3a1d14, 0.6);
  for (const x of [-27, 27]) {
    const pts = []; for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(new THREE.Vector3(x, 27 - Math.sin(t * Math.PI * 3) ** 2 * 3.5, -60 + t * 120)); }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.14, 6), pole, 0, 0, 0);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Group(); p.position.set(x, 24.5 - (i % 2) * 1.5, -50 + i * 20); root.add(p); const col = [0xff5a36, 0xffc04d, 0xfff0d0][i % 3];
      const L = []; for (let k = 0; k <= 40; k++) { const v = k / 40; L.push([Math.sin(Math.acos(1 - 2 * (0.06 + v * 0.88))) * 3.1 + Math.abs(Math.sin(v * Math.PI * 9)) * 0.14, (v - 0.5) * 6.4]); }
      const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.65, roughness: 0.8 }); lampMats.push(m); const q = lathe(L, m, 0, -3.4, 0); p.add(q);
      for (const o of [-6.7, -0.2]) add(new THREE.CylinderGeometry(1.4, 1.4, 0.7, 24), pole, 0, o, 0, p);
      add(new THREE.ConeGeometry(0.45, 2.8, 10), M(0xe2a93c), 0, -8.3, 0, p); lamps.push(p);
    }
  }
  // team banners at the rims
  const banners = [], ends = [];
  for (const t of [1, 2]) { const G = new THREE.Group(), z = 0; scene.add(G); ends.push(G); for (const x of [-12, -4, 4, 12]) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), geo = new THREE.PlaneGeometry(6, 5, 12, 6);
    const b = add(geo, mat, x, 8.4, z, G); b.castShadow = true; banners.push({ m: b, t, x });
    for (const s of [-3.4, 3.4]) add(new THREE.CylinderGeometry(0.14, 0.14, 7.6, 10), pole, x + s, 7.6, z, G);
    add(new THREE.CylinderGeometry(0.12, 0.12, 7.4, 10).rotateZ(Math.PI / 2), pole, x, 10.9, z, G);
  } }
  return {
    fit(hz, lamp) { ends[0].position.z = -hz - 0.8; ends[1].position.z = hz + 0.8; for (const m of lampMats) m.emissiveIntensity = lamp; },
    recolor(a, b) { for (const q of banners) q.m.material.color.set(q.t === 1 ? a : b); },
    update(t) {
      lamps.forEach((l, i) => { l.rotation.z = Math.sin(t * 0.8 + i) * 0.05; l.rotation.x = Math.cos(t * 0.6 + i * 2) * 0.05; });
      for (const q of banners) { const p = q.m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(t * 2.2 + p.getX(i) * 0.9 + q.x) * 0.22 * (2.5 - p.getY(i)) / 5); p.needsUpdate = true; q.m.geometry.computeVertexNormals(); }
    },
  };
}
