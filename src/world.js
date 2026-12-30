// Arena geometry, collision, raycasts, and the paint system.
// Every paintable face owns a rectangle in one shared atlas. The CPU copy is the
// source of truth (swimming, scoring, bots); changed rectangles are streamed to the GPU.
import * as THREE from 'three';
import { ARENAS } from './arenas.js';

const TPU = 12;            // paint texels per world unit
const AOPU = 2.5;          // baked-light texels per world unit
const ATLAS = 2048, AO_ATLAS = 1024;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Packer {
  constructor(size) { this.s = size; this.x = 0; this.y = 0; this.row = 0; }
  add(w, h) {
    if (this.x + w > this.s) { this.x = 0; this.y += this.row + 1; this.row = 0; }
    if (this.y + h > this.s || w > this.s) throw new Error('paint atlas overflow');
    const r = { x: this.x, y: this.y, w, h };
    this.x += w + 1; this.row = Math.max(this.row, h);
    return r;
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class World {
  constructor(id = 'tray') {
    this.id = id; this.arena = ARENAS[id]; this.hx = this.arena.hx; this.hz = this.arena.hz;
    this.solids = this.arena.solids();
    this.paintData = new Uint8Array(ATLAS * ATLAS * 2);
    this.mask = new Uint8Array(ATLAS * ATLAS);
    this.aoData = new Uint8Array(AO_ATLAS * AO_ATLAS);
    this.counts = [0, 0, 0]; this.total = 0; this.dirty = [];
    this.buildFaces();
    this.bakeMask(); this.bakeAO(); this.buildNav();

    this.paintTex = new THREE.DataTexture(this.paintData, ATLAS, ATLAS, THREE.RGFormat);
    this.paintTex.magFilter = this.paintTex.minFilter = THREE.LinearFilter;
    this.paintTex.unpackAlignment = 1; this.paintTex.needsUpdate = true;
    this.aoTex = new THREE.DataTexture(this.aoData, AO_ATLAS, AO_ATLAS, THREE.RedFormat);
    this.aoTex.magFilter = this.aoTex.minFilter = THREE.LinearFilter;
    this.aoTex.unpackAlignment = 1; this.aoTex.needsUpdate = true;
  }

  buildFaces() {
    const list = [];
    for (const s of this.solids) {
      s.bound = Math.hypot(...s.h); s.faces = [];
      const n = s.type === 'box' ? 6 : 2;
      for (let i = 0; i < n; i++) {
        if (s.skip.includes(i)) { s.faces.push(null); continue; }
        let f;
        if (s.type === 'box') {
          const a = i >> 1, U = (a + 1) % 3, V = (a + 2) % 3;
          f = { a, sg: i & 1 ? -1 : 1, U, V, su: 2 * s.h[U], sv: 2 * s.h[V] };
        } else if (i === 0) f = { side: true, su: 2 * Math.PI * s.r, sv: 2 * s.h[1] };
        else f = { a: 1, sg: 1, U: 2, V: 0, su: 2 * s.r, sv: 2 * s.r, disc: true };
        f.s = s;
        f.score = !s.noScore && !f.side && f.sg > 0 && f.a === 1;
        s.faces.push(f); list.push(f);
      }
    }
    const pk = new Packer(ATLAS), ak = new Packer(AO_ATLAS);
    pk.add(8, 8); ak.add(4, 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) this.aoData[y * AO_ATLAS + x] = 90;
    list.sort((p, q) => q.sv - p.sv);
    for (const f of list) {
      f.R = pk.add(Math.ceil(f.su * TPU) + 1, Math.ceil(f.sv * TPU) + 1);
      f.A = ak.add(Math.ceil(f.su * AOPU) + 1, Math.ceil(f.sv * AOPU) + 1);
    }
    this.faces = list;
  }

  // Face-space (u,v in world units) -> world position and normal.
  facePoint(f, u, v, out, nrm) {
    const s = f.s, l = [0, 0, 0], n = [0, 0, 0];
    if (f.side) {
      const t = u / s.r;
      l[0] = Math.cos(t) * s.r; l[1] = v - s.h[1]; l[2] = Math.sin(t) * s.r; n[0] = Math.cos(t); n[2] = Math.sin(t);
    } else { l[f.a] = f.sg * s.h[f.a]; l[f.U] = u - s.h[f.U]; l[f.V] = v - s.h[f.V]; n[f.a] = f.sg; }
    for (let k = 0; k < 3; k++) {
      out[k] = s.c[k] + l[0] * s.ax[0][k] + l[1] * s.ax[1][k] + l[2] * s.ax[2][k];
      nrm[k] = n[0] * s.ax[0][k] + n[1] * s.ax[1][k] + n[2] * s.ax[2][k];
    }
  }

  inside(p, not) {
    for (const s of this.solids) {
      if (s === not) continue;
      const dx = p[0] - s.c[0], dy = p[1] - s.c[1], dz = p[2] - s.c[2];
      if (dx * dx + dy * dy + dz * dz > s.bound * s.bound) continue;
      const d = [dx, dy, dz], y = dot(d, s.ax[1]);
      if (Math.abs(y) > s.h[1]) continue;
      const x = dot(d, s.ax[0]), z = dot(d, s.ax[2]);
      if (s.type === 'cyl' ? x * x + z * z < s.r * s.r : Math.abs(x) < s.h[0] && Math.abs(z) < s.h[2]) return true;
    }
    return false;
  }

  bakeMask() {
    const p = [0, 0, 0], n = [0, 0, 0];
    for (const f of this.faces) {
      if (!f.score) continue;
      const { x, y, w, h } = f.R;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const u = (i / (w - 1)) * f.su, v = (j / (h - 1)) * f.sv;
        if (f.disc && Math.hypot(u - f.s.r, v - f.s.r) > f.s.r) continue;
        this.facePoint(f, u, v, p, n);
        p[1] += 0.03;
        if (this.inside(p, f.s)) continue;
        this.mask[(y + j) * ATLAS + x + i] = 1; this.total++;
      }
    }
  }

  bakeAO() {
    const r = rng(7), N = 22, dirs = [];
    for (let i = 0; i < N; i++) {
      const a = i * 2.39996, q = Math.sqrt((i + 0.5) / N);
      dirs.push([Math.cos(a) * q, Math.sin(a) * q, Math.sqrt(1 - q * q)]);
    }
    const p = [0, 0, 0], n = [0, 0, 0], o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 };
    for (const f of this.faces) {
      const { x, y, w, h } = f.A;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        this.facePoint(f, (i / (w - 1)) * f.su, (j / (h - 1)) * f.sv, p, n);
        for (let k = 0; k < 3; k++) p[k] += n[k] * 0.06;
        let ao = 0.16;
        if (!this.inside(p, f.s)) {
          const t = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
          let b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
          const bl = Math.hypot(...b); b = b.map((q) => q / bl);
          const c = [n[1] * b[2] - n[2] * b[1], n[2] * b[0] - n[0] * b[2], n[0] * b[1] - n[1] * b[0]];
          const rot = r() * 6.283, cr = Math.cos(rot), sr = Math.sin(rot);
          let occ = 0; o.x = p[0]; o.y = p[1]; o.z = p[2];
          for (const q of dirs) {
            const qx = q[0] * cr - q[1] * sr, qy = q[0] * sr + q[1] * cr;
            d.x = b[0] * qx + c[0] * qy + n[0] * q[2]; d.y = b[1] * qx + c[1] * qy + n[1] * q[2]; d.z = b[2] * qx + c[2] * qy + n[2] * q[2];
            const hit = this.raycast(o, d, 6);
            if (hit) occ += 1 - (hit.t / 6) * 0.8; else if (d.y < 0) occ += 0.35;
          }
          ao = 1 - (occ / N) * 0.92;
        }
        this.aoData[(y + j) * AO_ATLAS + x + i] = Math.max(0, Math.min(255, ao * 255));
      }
    }
  }

  // Nearest hit. o,d are {x,y,z}; d must be unit length.
  raycast(o, d, max = 200) {
    let best = max, bs = null, bf = 0;
    for (const s of this.solids) {
      const dx = o.x - s.c[0], dy = o.y - s.c[1], dz = o.z - s.c[2];
      const along = -(dx * d.x + dy * d.y + dz * d.z);
      if (along < -s.bound || along - s.bound > best) continue;
      if (dx * dx + dy * dy + dz * dz - along * along > s.bound * s.bound) continue;
      const [X, Y, Z] = s.ax;
      const ox = dx * X[0] + dy * X[1] + dz * X[2], oy = dx * Y[0] + dy * Y[1] + dz * Y[2], oz = dx * Z[0] + dy * Z[1] + dz * Z[2];
      const vx = d.x * X[0] + d.y * X[1] + d.z * X[2], vy = d.x * Y[0] + d.y * Y[1] + d.z * Y[2], vz = d.x * Z[0] + d.y * Z[1] + d.z * Z[2];
      let t0 = -1e9, t1 = 1e9, fi = 0;
      if (s.type === 'box') {
        const O = [ox, oy, oz], D = [vx, vy, vz];
        for (let a = 0; a < 3; a++) {
          if (Math.abs(D[a]) < 1e-9) { if (Math.abs(O[a]) > s.h[a]) { t0 = 1; t1 = 0; break; } continue; }
          const i = 1 / D[a], n = (-Math.sign(D[a]) * s.h[a] - O[a]) * i, x = (Math.sign(D[a]) * s.h[a] - O[a]) * i;
          if (n > t0) { t0 = n; fi = a * 2 + (D[a] > 0 ? 1 : 0); }
          if (x < t1) t1 = x;
        }
      } else {
        if (Math.abs(vy) > 1e-9) {
          const n = (-Math.sign(vy) * s.h[1] - oy) / vy, x = (Math.sign(vy) * s.h[1] - oy) / vy;
          t0 = n; t1 = x; fi = vy < 0 ? 1 : 2;
        } else if (Math.abs(oy) > s.h[1]) continue;
        const A = vx * vx + vz * vz, B = ox * vx + oz * vz, C = ox * ox + oz * oz - s.r * s.r;
        if (A > 1e-9) {
          const q = B * B - A * C; if (q < 0) continue;
          const r = Math.sqrt(q), n = (-B - r) / A, x = (-B + r) / A;
          if (n > t0) { t0 = n; fi = 0; } if (x < t1) t1 = x;
        } else if (C > 0) continue;
      }
      if (t0 > t1 || t0 < 0 || t0 >= best) continue;
      best = t0; bs = s; bf = fi;
    }
    if (!bs) return null;
    const p = { x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best };
    const l = this.toLocal(bs, p), n = [0, 0, 0];
    if (bs.type === 'box') n[bf >> 1] = bf & 1 ? -1 : 1;
    else if (bf === 0) { n[0] = l[0] / bs.r; n[2] = l[2] / bs.r; } else n[1] = bf === 1 ? 1 : -1;
    return { t: best, p, n: this.dirWorld(bs, n), solid: bs, face: bs.faces[bf] ?? null, l };
  }
  toLocal(s, p) { const d = [p.x - s.c[0], p.y - s.c[1], p.z - s.c[2]]; return [dot(d, s.ax[0]), dot(d, s.ax[1]), dot(d, s.ax[2])]; }
  dirWorld(s, n) {
    const f = (k) => n[0] * s.ax[0][k] + n[1] * s.ax[1][k] + n[2] * s.ax[2][k];
    return { x: f(0), y: f(1), z: f(2) };
  }

  // Which team owns the paint at a local point on a face (0 none, 1, 2).
  owner(f, l) {
    if (!f) return 0;
    let u, v; const s = f.s;
    if (f.side) { u = Math.atan2(l[2], l[0]); if (u < 0) u += Math.PI * 2; u *= s.r; v = l[1] + s.h[1]; } else { u = l[f.U] + s.h[f.U]; v = l[f.V] + s.h[f.V]; }
    const i = Math.round(Math.max(0, Math.min(1, u / f.su)) * (f.R.w - 1)), j = Math.round(Math.max(0, Math.min(1, v / f.sv)) * (f.R.h - 1));
    const k = ((f.R.y + j) * ATLAS + f.R.x + i) * 2;
    return this.paintData[k] > 127 ? 1 : this.paintData[k + 1] > 127 ? 2 : 0;
  }

  // Push a sphere out of all solids. Floors push straight up so slopes don't slide.
  collide(p, r, onHit) {
    for (const s of this.solids) {
      const dx = p.x - s.c[0], dy = p.y - s.c[1], dz = p.z - s.c[2], R = s.bound + r;
      if (dx * dx + dy * dy + dz * dz > R * R) continue;
      const l = this.toLocal(s, p); let q, n, pen, fi;
      if (s.type === 'box') {
        q = l.map((v, a) => Math.max(-s.h[a], Math.min(s.h[a], v)));
        const e = [l[0] - q[0], l[1] - q[1], l[2] - q[2]], L = Math.hypot(...e);
        if (L > r) continue;
        if (L > 1e-5) { n = e.map((v) => v / L); pen = r - L; } else {
          let a = 0, m = 1e9; for (let k = 0; k < 3; k++) { const g = s.h[k] - Math.abs(l[k]); if (g < m) { m = g; a = k; } }
          n = [0, 0, 0]; n[a] = Math.sign(l[a]) || 1; pen = m + r;
        }
        let a = 0; for (let k = 1; k < 3; k++) if (Math.abs(n[k]) > Math.abs(n[a])) a = k;
        fi = a * 2 + (n[a] < 0 ? 1 : 0);
      } else {
        const rad = Math.hypot(l[0], l[2]) || 1e-5, k = Math.min(1, s.r / rad);
        q = [l[0] * k, Math.max(-s.h[1], Math.min(s.h[1], l[1])), l[2] * k];
        const e = [l[0] - q[0], l[1] - q[1], l[2] - q[2]], L = Math.hypot(...e);
        if (L > r) continue;
        if (L > 1e-5) { n = e.map((v) => v / L); pen = r - L; } else {
          const gs = s.r - rad, gt = s.h[1] - Math.abs(l[1]);
          if (gs < gt) { n = [l[0] / rad, 0, l[2] / rad]; pen = gs + r; } else { n = [0, Math.sign(l[1]) || 1, 0]; pen = gt + r; }
        }
        fi = Math.abs(n[1]) > 0.707 ? 1 : 0;
      }
      const wn = this.dirWorld(s, n);
      if (wn.y > 0.6) p.y += pen / wn.y; else { p.x += wn.x * pen; p.y += wn.y * pen; p.z += wn.z * pen; }
      onHit?.(wn, s.faces[fi], q);
    }
  }

  // Splat. Returns newly claimed scoring area in square units.
  paint(p, radius, team, seed) {
    const rnd = rng(seed);
    const amp = Math.min(1, 0.25 + radius * 0.4), lobes = [], L = 4 + ((rnd() * 3) | 0), ph = rnd() * 6.283, ph2 = rnd() * 6.283;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * 6.283;
      lobes.push(0.92 + amp * (0.075 * Math.sin(a * L + ph) + 0.075 * Math.sin(a * (L - 2) + ph2)));
    }
    const mine = team - 1, other = 1 - mine, data = this.paintData; let gained = 0;
    for (const s of this.solids) {
      const dx = p.x - s.c[0], dy = p.y - s.c[1], dz = p.z - s.c[2], B = s.bound + radius * 1.2;
      if (dx * dx + dy * dy + dz * dz > B * B) continue;
      const l = this.toLocal(s, p);
      for (const f of s.faces) {
        if (!f) continue;
        let cu, cv, dn;
        if (f.side) {
          const rad = Math.hypot(l[0], l[2]); dn = rad - s.r;
          let t = Math.atan2(l[2], l[0]); if (t < 0) t += Math.PI * 2; cu = t * s.r; cv = l[1] + s.h[1];
        } else { dn = f.sg * l[f.a] - s.h[f.a]; cu = l[f.U] + s.h[f.U]; cv = l[f.V] + s.h[f.V]; }
        if (dn < -0.3 || dn > radius * 0.95) continue;
        const rr = Math.sqrt(radius * radius - Math.max(0, dn) ** 2), ext = rr * 1.12 + 0.3;
        if (cv < -ext || cv > f.sv + ext || (!f.side && (cu < -ext || cu > f.su + ext))) continue;
        const { x, y, w, h } = f.R, ku = f.su / (w - 1), kv = f.sv / (h - 1);
        let i0 = Math.floor((cu - ext) / ku), i1 = Math.ceil((cu + ext) / ku);
        const j0 = Math.max(0, Math.floor((cv - ext) / kv)), j1 = Math.min(h - 1, Math.ceil((cv + ext) / kv));
        if (!f.side) { i0 = Math.max(0, i0); i1 = Math.min(w - 1, i1); } else if (i1 - i0 >= w - 1) i1 = i0 + w - 2;
        for (let j = j0; j <= j1; j++) {
          const ev = j * kv - cv, row = (y + j) * ATLAS + x;
          for (let i = i0; i <= i1; i++) {
            const eu = i * ku - cu, d = Math.sqrt(eu * eu + ev * ev);
            if (d > ext) continue;
            const la = ((Math.atan2(ev, eu) / 6.283186 + 1) * 48) % 48, li = la | 0, lf = la - li, lob = lobes[li] * (1 - lf) + lobes[(li + 1) % 48] * lf;
            let m = 0.5 + (rr * lob - d) * 1.7;
            if (m <= 0.02) continue; if (m > 1) m = 1;
            const M = (m * 255) | 0, ii = f.side ? (i + (w - 1) * 2) % (w - 1) : i;
            const cell = row + ii, k = cell * 2, had = data[k] > 127 ? 1 : data[k + 1] > 127 ? 2 : 0;
            if (data[k + mine] < M) data[k + mine] = M;
            if (data[k + other] > 255 - M) data[k + other] = 255 - M;
            if (f.side && ii === 0) { data[(row + w - 1) * 2] = data[k]; data[(row + w - 1) * 2 + 1] = data[k + 1]; }
            if (this.mask[cell]) {
              const now = data[k] > 127 ? 1 : data[k + 1] > 127 ? 2 : 0;
              if (now !== had) { this.counts[had]--; this.counts[now]++; if (now === team) gained++; }
            }
          }
        }
        if (f.side && (i0 < 0 || i1 >= w - 1)) { i0 = 0; i1 = w - 1; }
        if (i1 >= i0 && j1 >= j0) this.dirty.push([x + i0, y + j0, i1 - i0 + 1, j1 - j0 + 1]);
      }
    }
    return gained / (TPU * TPU);
  }

  clearPaint() { this.paintData.fill(0); this.counts = [0, 0, 0]; this.dirty = [[0, 0, ATLAS, ATLAS]]; }
  coverage(team) { return this.counts[team] / this.total; }

  upload(renderer) {
    if (!this.dirty.length) return;
    const t = renderer.properties.get(this.paintTex).__webglTexture;
    if (!t) return;
    const gl = renderer.getContext();
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, ATLAS);
    for (const [x, y, w, h] of this.dirty) {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RG, gl.UNSIGNED_BYTE, this.paintData);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    this.dirty.length = 0;
  }

  // ---- bot navigation: 1-unit height grid ----
  buildNav() {
    this.nw = Math.round(this.hx * 2); this.nh = Math.round(this.hz * 2);
    this.navY = new Float32Array(this.nw * this.nh); this.navHit = [];
    const d = { x: 0, y: -1, z: 0 };
    for (let j = 0; j < this.nh; j++) for (let i = 0; i < this.nw; i++) {
      const hit = this.raycast({ x: i + 0.5 - this.hx, y: 9, z: j + 0.5 - this.hz }, d);
      this.navY[j * this.nw + i] = hit.p.y; this.navHit.push(hit);
    }
    this.navCost = new Float32Array(this.nw * this.nh);
    for (let j = 0; j < this.nh; j++) for (let i = 0; i < this.nw; i++) {
      const y = this.navY[j * this.nw + i]; let c = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const x = i + a, z = j + b;
        if (x < 0 || z < 0 || x >= this.nw || z >= this.nh || Math.abs(this.navY[z * this.nw + x] - y) > 0.8) c = 2;
      }
      this.navCost[j * this.nw + i] = c;
    }
    // Only cells you can walk to from spawn count as destinations.
    this.reach = new Uint8Array(this.nw * this.nh);
    const st = [this.cell(0, this.arena.spawn.z + 1)]; this.reach[st[0]] = 1;
    while (st.length) { const c = st.pop(); this.neighbors(c, (n) => { if (!this.reach[n]) { this.reach[n] = 1; st.push(n); } }); }
  }
  cell(x, z) {
    const i = Math.max(0, Math.min(this.nw - 1, Math.floor(x + this.hx))), j = Math.max(0, Math.min(this.nh - 1, Math.floor(z + this.hz)));
    return j * this.nw + i;
  }
  cellPos(c) { return { x: (c % this.nw) + 0.5 - this.hx, y: this.navY[c], z: Math.floor(c / this.nw) + 0.5 - this.hz }; }
  cellOwner(c) { const h = this.navHit[c]; return this.owner(h.face, h.l); }
  neighbors(c, fn) {
    const i = c % this.nw, j = (c / this.nw) | 0, y = this.navY[c];
    const ok = (a, b) => a >= 0 && b >= 0 && a < this.nw && b < this.nh && this.navY[b * this.nw + a] - y < 1.36; // slopes, or one hop
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if ((!a && !b) || !ok(i + a, j + b)) continue;
      if (a && b && (!ok(i + a, j) || !ok(i, j + b))) continue;
      const n = (j + b) * this.nw + i + a, up = this.navY[n] - y; fn(n, (a && b ? 1.414 : 1) + (up > 0.75 ? 3 : 0));
    }
  }
  // Walking distance from a point to every cell.
  distances(p) {
    const d = new Float32Array(this.nw * this.nh).fill(1e9), s = this.cell(p.x, p.z); d[s] = 0; let q = [s];
    while (q.length) { const nx = []; for (const c of q) this.neighbors(c, (n, w) => { const v = d[c] + Math.min(w, 1.5); if (v < d[n] - 1e-3) { d[n] = v; nx.push(n); } }); q = nx; }
    return d;
  }
  path(from, to) {
    const N = this.nw * this.nh, g = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1), heap = [];
    const tx = to % this.nw, tz = (to / this.nw) | 0;
    const H = (c) => Math.hypot((c % this.nw) - tx, ((c / this.nw) | 0) - tz);
    const push = (c, f) => { let k = heap.push([f, c]) - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => {
      const top = heap[0], e = heap.pop(); if (heap.length) {
        heap[0] = e; let k = 0;
        for (;;) { let m = k * 2 + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[k][0] <= heap[m][0]) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; }
      } return top[1];
    };
    g[from] = 0; push(from, H(from));
    while (heap.length) {
      const c = pop(); if (c === to) break;
      this.neighbors(c, (n, w) => { const q = g[c] + w + this.navCost[n]; if (q < g[n] - 1e-4) { g[n] = q; prev[n] = c; push(n, q + H(n)); } });
    }
    if (prev[to] < 0) return null;
    const out = []; for (let c = to; c !== from && c >= 0; c = prev[c]) out.push(c);
    return out.reverse();
  }

  // ---- render mesh ----
  buildGeometry() {
    const P = [], N = [], C = [], K = [], S = [], PU = [], AU = [], I = [], col = new THREE.Color();
    const vert = (s, l, n, f, u, v, su, sv) => {
      for (let k = 0; k < 3; k++) { P.push(s.c[k] + l[0] * s.ax[0][k] + l[1] * s.ax[1][k] + l[2] * s.ax[2][k]); }
      const w = this.dirWorld(s, n); N.push(w.x, w.y, w.z);
      C.push(col.r, col.g, col.b); K.push(s.kind); S.push(su, sv);
      if (f) {
        PU.push((f.R.x + 0.5 + (u / f.su) * (f.R.w - 1)) / ATLAS, (f.R.y + 0.5 + (v / f.sv) * (f.R.h - 1)) / ATLAS);
        AU.push((f.A.x + 0.5 + (u / f.su) * (f.A.w - 1)) / AO_ATLAS, (f.A.y + 0.5 + (v / f.sv) * (f.A.h - 1)) / AO_ATLAS);
      } else { PU.push(4 / ATLAS, 4 / ATLAS); AU.push(2 / AO_ATLAS, 2 / AO_ATLAS); }
      return P.length / 3 - 1;
    };
    const grid = (nu, nv, flip, mk) => {
      const id = []; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) id.push(mk(i, j));
      for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
        const a = id[j * nu + i], b = id[j * nu + i + 1], c = id[(j + 1) * nu + i + 1], d = id[(j + 1) * nu + i];
        if (flip) I.push(a, d, c, a, c, b); else I.push(a, b, c, a, c, d);
      }
    };
    for (const s of this.solids) {
      col.set(s.color); const b = Math.min(s.bevel, s.h[1] * 0.8);
      if (s.type === 'box') {
        for (let fi = 0; fi < 6; fi++) {
          const f = s.faces[fi]; if (!f && fi === 3 && s.c[1] - s.h[1] < 0.05) continue;
          if (!f && s.bevel < 0.01) continue;
          const a = fi >> 1, sg = fi & 1 ? -1 : 1, U = (a + 1) % 3, V = (a + 2) % 3;
          const cuts = (h) => [-h, -h + b * 0.3, -h + b * 0.65, -h + b, h - b, h - b * 0.65, h - b * 0.3, h];
          const cu = cuts(s.h[U]), cv = cuts(s.h[V]);
          grid(8, 8, sg < 0, (i, j) => {
            const l = [0, 0, 0]; l[a] = sg * s.h[a]; l[U] = cu[i]; l[V] = cv[j];
            const q = l.map((v, k) => Math.max(-s.h[k] + b, Math.min(s.h[k] - b, v)));
            const n = l.map((v, k) => v - q[k]), L = Math.hypot(...n); for (let k = 0; k < 3; k++) { n[k] /= L; l[k] = q[k] + n[k] * b; }
            const u = cu[i] + s.h[U], v = cv[j] + s.h[V];
            // Pattern space: walls keep "up" on the second axis; tops run grain along the long side.
            const sw = a === 0 || (a === 1 && s.h[V] > s.h[U]);
            return vert(s, l, n, f, u, v, sw ? v : u, sw ? u : v);
          });
        }
      } else {
        const T = 72, side = [0, 0.03, 1, 2, 3, 4], H = s.h[1];
        grid(T + 1, 6, true, (i, j) => {
          const t = (i / T) * Math.PI * 2, e = j < 2 ? 0 : ((j - 2) / 3) * Math.PI / 4;
          const y = j === 0 ? -H : j === 1 ? -H + 0.03 : H - b + Math.sin(e) * b, r = s.r - b + Math.cos(e) * b;
          const n = [Math.cos(t) * Math.cos(e), Math.sin(e), Math.sin(t) * Math.cos(e)];
          return vert(s, [Math.cos(t) * r, y, Math.sin(t) * r], n, s.faces[0], t * s.r, Math.min(2 * H, y + H), t * s.r, y + H);
        });
        const rr = [0, 0.5, 1, 1.33, 1.66, 2];
        grid(T + 1, 6, false, (i, j) => {
          const t = (i / T) * Math.PI * 2, e = j < 3 ? Math.PI / 2 : Math.PI / 2 - ((rr[j] - 1) * Math.PI) / 4;
          const r = j < 3 ? rr[j] * (s.r - b) : s.r - b + Math.cos(e) * b, y = H - b + Math.sin(e) * b;
          const x = Math.cos(t) * r, z = Math.sin(t) * r;
          return vert(s, [x, y, z], [Math.cos(t) * Math.cos(e), Math.sin(e), Math.sin(t) * Math.cos(e)], s.faces[1], z + s.r, x + s.r, z + s.r, x + s.r);
        });
      }
    }
    const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    F('position', P, 3); F('normal', N, 3); F('color', C, 3); F('aKind', K, 1); F('aSuv', S, 2); F('aPaint', PU, 2); F('aAo', AU, 2);
    g.setIndex(I); return g;
  }
}
