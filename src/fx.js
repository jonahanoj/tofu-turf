// Sauce globs, droplets, dumpling bombs and explosions.
import * as THREE from 'three';
import { U } from './look.js';
import { weaponOf } from './actor.js';
import { rng } from './world.js';
const V = THREE.Vector3, rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const MAXG = 420, MAXD = 900;

export class FX {
  constructor(g) {
    this.g = g; this.globs = []; this.drops = []; this.bombs = []; this.rings = []; this.bid = 0;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.12, envMapIntensity: 1.1 });
    this.gm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), mat, MAXG); this.dm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), mat, MAXD);
    for (const m of [this.gm, this.dm]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); g.scene.add(m); } this.gm.castShadow = true;
    this.ringGeo = new THREE.TorusGeometry(1, 0.09, 8, 48).rotateX(Math.PI / 2);
    this.dough = new THREE.MeshStandardMaterial({ color: 0xfff0d6, roughness: 0.45 });
    const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(Math.sin(t * Math.PI) ** 0.75 * 0.36 * (1 - t * 0.25), -0.22 + t * 0.52)); }
    this.bombGeo = new THREE.LatheGeometry(pts, 40); const p = this.bombGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + Math.cos(Math.atan2(z, x) * 11) * 0.12 * Math.max(0, (y + 0.05) * 3); p.setXYZ(i, x * k, y, z * k); } this.bombGeo.computeVertexNormals();
  }
  color(t) { return t === 1 ? U.uA.value : U.uB.value; }
  clear() { this.globs.length = this.drops.length = 0; for (const b of this.bombs) this.g.scene.remove(b.m); for (const r of this.rings) this.g.scene.remove(r.m); this.bombs.length = this.rings.length = 0; }

  vec(e, i) { const n = (v) => (Number.isFinite(v) ? v : 0); return new V(n(e[i]), n(e[i + 1]), n(e[i + 2])); }
  // Turns one trigger pull into globs. Seeded, so every player sees the same spray; only the owner's copy (auth) paints and hits.
  fire(a, m, dir, key, k, seed, auth) {
    const c = weaponOf(key); if (!c || !Number.isFinite(m.x + m.y + m.z + dir.x + dir.y + dir.z + k)) return; const r = rng(seed), g = this.g; a.kick(); this.muzzle(m, dir, a.team);
    const put = (d, sp, kk = 1) => { if (this.globs.length < MAXG) this.globs.push({ p: m.clone(), v: d.normalize().multiplyScalar(sp), a, team: a.team, t: 0, st: c.straight * (0.4 + 0.6 * kk), dmg: c.dmg * kk, r: c.splat, s: c.size * (0.85 + r() * 0.4), drip: c.drip, acc: r() * 1.2, hit: null, pierce: !!c.charge && !c.burst && !c.blast, blast: c.blast, bn: c.bounce || 0, name: c.name, auth }); };
    if (c.globs) for (let n = 0; n < c.globs; n++) { const d = dir.clone().applyAxisAngle(new V(0, 1, 0), (n / (c.globs - 1) - 0.5) * 0.3); d.y += 0.25 + r() * 0.05; put(d, c.speed * (0.72 + 0.38 * r())); }
    else if (c.line) for (let n = 0; n < c.line; n++) { const d = dir.clone(); d.y += 0.04; put(d, c.speed * (0.22 + (0.78 * (n + 1)) / c.line)); }
    else { const d = dir.clone(); d.y += c.up || 0; const kk = c.charge && !c.burst ? 0.3 + 0.7 * k * k : 1; put(d, c.speed * (c.charge && !c.burst ? 0.4 + 0.6 * k : 1), kk); }
    g.audio.at(c.globs || c.line ? 'slosh' : c.blast ? 'pop2' : c.charge && !c.burst ? 'jet' : 'shot', a.pos);
  }
  muzzle(p, d, team) { for (let i = 0; i < 4; i++) this.drop(p, new V(d.x * 6 + rnd(2), d.y * 6 + 1 + rnd(1.5), d.z * 6 + rnd(2)), team, 0.05 + Math.random() * 0.05, 0.35); }
  drop(p, v, team, s, life = 0.9, col) { if (this.drops.length >= MAXD) this.drops.shift(); this.drops.push({ p: p.clone(), v, c: col || this.color(team), s, life, t: 0 }); }
  burst(p, team, n, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, h = Math.random(); this.drop(p, new V(Math.cos(a) * sp * h, sp * (0.3 + Math.random() * 0.8), Math.sin(a) * sp * h), team, 0.04 + Math.random() * 0.1 * Math.min(1.6, sp / 5), 0.9); } }
  chunks(p, team) { const c = new THREE.Color(team === 1 ? 0xfff6e2 : 0xe3a04a); for (let i = 0; i < 16; i++) this.drop(p, new V(rnd(6), 4 + Math.random() * 6, rnd(6)), team, 0.1 + Math.random() * 0.13, 1.3, c); }
  wake(a) { const n = a.wall || { x: 0, y: 1, z: 0 }, p = a.pos.clone(); p.y += 0.1; for (let i = 0; i < 2; i++) this.drop(p, new V(rnd(2.2) + n.x * 3, 1.5 + Math.random() * 2.4, rnd(2.2) + n.z * 3), a.team, 0.04 + Math.random() * 0.06, 0.6); }
  ring(p, team, r) { const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: this.color(team), transparent: true })); m.position.copy(p); m.position.y += 0.08; this.g.scene.add(m); this.rings.push({ m, t: 0, r }); }
  // splat(): called only by whoever owns the shot. applySplat(): run by everyone, from the same numbers.
  splat(p, r, by) {
    const g = this.g; if (g.over) return; const q = (v) => Math.round(v * 100) / 100, x = q(p.x), y = q(p.y), z = q(p.z), R = q(r), seed = (Math.random() * 1e9) | 0;
    this.applySplat(x, y, z, R, by, seed); g.net?.emit('s', by.id, x, y, z, R, seed);
  }
  applySplat(x, y, z, r, by, seed) { if (this.g.over || !Number.isFinite(x + y + z + r)) return; const got = this.g.world.paint({ x, y, z }, Math.min(r, 8), by.team, seed | 0); by.score += got * 10; if (by.local && !by.sq) by.special = Math.min(1, by.special + got / 180); }
  // Main blob plus a few flung satellites.
  impact(p, n, r, by, auth) {
    if (auth) { this.splat(p, r, by);
      for (let i = 0; i < 2; i++) this.splat(new V(p.x + rnd(r * 1.6) * (1 - Math.abs(n.x)), p.y + rnd(r * 1.6) * (1 - Math.abs(n.y)), p.z + rnd(r * 1.6) * (1 - Math.abs(n.z))), 0.2 + Math.random() * 0.25, by); }
    const q = new V(p.x + n.x * 0.1, p.y + n.y * 0.1, p.z + n.z * 0.1); for (let i = 0; i < 4; i++) this.drop(q, new V(n.x * 3 + rnd(2.6), n.y * 3 + rnd(2.2) + 1, n.z * 3 + rnd(2.6)), by.team, 0.04 + Math.random() * 0.07, 0.6);
    this.g.audio.at('splat', p);
  }
  throwBomb(a) {
    const p = a.muzzle(), d = a.aim.clone().sub(p).normalize(); d.y += 0.32; d.normalize().multiplyScalar(16); const id = ++this.bid, q = (v) => Math.round(v * 100) / 100;
    this.addBomb(a, id, p, d, true); this.g.net?.emit('b', a.id, id, q(p.x), q(p.y), q(p.z), q(d.x), q(d.y), q(d.z));
  }
  addBomb(a, id, p, v, auth) {
    const m = new THREE.Group(), b = new THREE.Mesh(this.bombGeo, this.dough); b.castShadow = true; m.add(b); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshStandardMaterial({ color: this.color(a.team), emissive: this.color(a.team), emissiveIntensity: 0.6, roughness: 0.2 })); tip.position.y = 0.31; m.add(tip); m.scale.setScalar(1.15); this.g.scene.add(m);
    this.bombs.push({ m, b, tip, p, v, a, id, auth, fuse: null, t: 0 }); if (!auth) this.g.audio.at('throw', p);
  }
  // Authoritative blast: paint, damage, and tell everyone else to show it.
  explode(p, by, r, dmg, kind, big, bomb = 0) {
    this.splat(p, r, by); for (let i = 0; i < (big ? 16 : r > 2.5 ? 7 : 4); i++) { const a = Math.random() * 6.283, d = r * (0.85 + Math.random() * 0.45); this.splat(new V(p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d), 0.35 + Math.random() * 0.6 * Math.min(1, r / 3), by); }
    this.boom(p, by, r, big ? 1 : 0, 0); this.g.net?.emit('x', by.id, bomb, ...p.toArray().map((v) => Math.round(v * 100) / 100), r, big ? 1 : 0);
    const c = new V(); for (const a of this.g.actors) { if (a.dead || a.team === by.team) continue; a.chest(c); const L = c.distanceTo(p); if (L > r + 0.4) continue; const d = c.clone().sub(p).divideScalar(L || 1); if (L > 0.6 && this.g.world.raycast(p, d, L - 0.4)) continue; a.hurt(dmg * (1 - 0.72 * Math.min(1, L / r)), by, kind); }
  }
  boom(p, by, r, big, bomb) {
    if (bomb) { const i = this.bombs.findIndex((b) => b.id === bomb && b.a === by); if (i >= 0) { this.g.scene.remove(this.bombs[i].m); this.bombs.splice(i, 1); } }
    this.burst(p, by.team, big ? 130 : Math.round(r * 17), big ? 14 : 4 + r * 1.6); this.ring(p, by.team, r * 1.15); this.g.audio.at(big ? 'slam' : r < 2.5 ? 'pop' : 'boom', p); this.g.shake(p, big ? 0.9 : r * 0.14);
  }

  update(dt) {
    const g = this.g, w = g.world, c = new V(), d = new V();
    for (let i = this.globs.length - 1; i >= 0; i--) {
      const b = this.globs[i]; b.t += dt; if (b.t > b.st) { b.v.y -= 26 * dt; const k = Math.exp(-1.1 * dt); b.v.x *= k; b.v.z *= k; }
      const L = b.v.length() * dt; d.copy(b.v).normalize(); const h = w.raycast(b.p, d, L + 0.05); const go = h ? h.t : L; let dead = !!h || b.t > 4;
      for (const a of g.actors) {
        if (a.dead || a.team === b.team || a === b.hit) continue; const top = a.height(), rad = 0.55 + b.s;
        const s = Math.max(0, Math.min(go, (a.pos.x - b.p.x) * d.x + (a.pos.y + top / 2 - b.p.y) * d.y + (a.pos.z - b.p.z) * d.z));
        c.copy(b.p).addScaledVector(d, s); if (c.y < a.pos.y - b.s || c.y > a.pos.y + top + b.s || Math.hypot(c.x - a.pos.x, c.z - a.pos.z) > rad) continue;
        if (b.auth) a.hurt(b.dmg, b.a, b.name); b.hit = a; this.burst(c, b.team, 6, 4); g.audio.at('hit', c); if (!b.pierce) { if (b.auth) this.splat(a.pos.clone().setY(a.pos.y + 0.2), 0.7, b.a); dead = true; } break;
      }
      b.acc += go; if (b.acc > 1.15 && b.auth) { b.acc = Math.random() * 0.35; const f = w.raycast(b.p, { x: 0, y: -1, z: 0 }, 5.5); if (f) { this.splat(new V(f.p.x + rnd(0.2), f.p.y, f.p.z + rnd(0.2)), b.drip * (0.75 + Math.random() * 0.5), b.a); } }
      b.p.addScaledVector(d, go); if (b.blast && !h && b.t > 1.5) dead = true;
      if (h && b.bn > 0 && !b.hit && b.t < 1.5) { b.bn--; dead = false; const k = b.v.x * h.n.x + b.v.y * h.n.y + b.v.z * h.n.z; b.v.x = (b.v.x - 2 * k * h.n.x) * 0.72; b.v.y = (b.v.y - 2 * k * h.n.y) * 0.72; b.v.z = (b.v.z - 2 * k * h.n.z) * 0.72; b.p.x += h.n.x * 0.06; b.p.y += h.n.y * 0.06; b.p.z += h.n.z * 0.06; if (b.auth) this.splat(b.p, 0.7, b.a); g.audio.at('splat', b.p); }
      else if (b.blast) { if (dead && b.auth) this.explode(b.p.clone(), b.a, b.blast[0], b.blast[1], b.name, false); }
      else if (h && !(dead && b.hit && !b.pierce)) this.impact(h.p, h.n, b.r * (0.85 + Math.random() * 0.3), b.a, b.auth);
      if (dead) { this.globs[i] = this.globs[this.globs.length - 1]; this.globs.pop(); }
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i]; b.t += dt; b.v.y -= 24 * dt; b.p.addScaledVector(b.v, dt); let n0 = null; w.collide(b.p, 0.3, (n) => { n0 = n; });
      if (n0) { if (b.fuse === null) b.fuse = 0.95; const k = b.v.x * n0.x + b.v.y * n0.y + b.v.z * n0.z; if (k < 0) { b.v.x -= n0.x * k * 1.4; b.v.y -= n0.y * k * 1.4; b.v.z -= n0.z * k * 1.4; } const f = Math.exp(-3 * dt); b.v.x *= f; b.v.z *= f; }
      if (b.fuse !== null) { b.fuse -= dt; const s = 1 + Math.sin(b.t * (22 + (1 - b.fuse) * 40)) * 0.12; b.b.scale.set(s, 2 - s, s); b.tip.scale.setScalar(1 + (0.95 - b.fuse) * 1.6); }
      b.m.position.copy(b.p); b.m.rotation.x += b.v.length() * dt * 0.5; if ((b.fuse !== null && b.fuse <= (b.auth ? 0 : -0.6)) || b.t > 5) { g.scene.remove(b.m); this.bombs.splice(i, 1); if (b.auth) this.explode(b.p, b.a, 3.2, 165, 'Dumpling Bomb', false, b.id); }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt * 2.6; r.m.scale.setScalar(0.3 + r.r * (1 - (1 - Math.min(1, r.t)) ** 3)); r.m.material.opacity = 1 - r.t; if (r.t >= 1) { g.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); } }
    this.drops = this.drops.filter((q) => { q.t += dt; q.v.y -= 20 * dt; q.p.addScaledVector(q.v, dt); return q.t < q.life && q.p.y > -0.1; });
    // instances
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new V(), Z = new V(0, 0, 1); let k = 0;
    for (const b of this.globs) { const sp = b.v.length(); Q.setFromUnitVectors(Z, d.copy(b.v).divideScalar(sp)); const s = b.s * Math.min(1, 0.5 + b.t * 6), e = 1 + Math.min(1.5, sp * 0.03); S.set(s, s, s * e); this.gm.setMatrixAt(k, M.compose(b.p, Q, S)); this.gm.setColorAt(k++, this.color(b.team)); }
    this.gm.count = k; k = 0; Q.identity(); for (const q of this.drops) { const s = q.s * Math.min(1, (q.life - q.t) * 4); this.dm.setMatrixAt(k, M.compose(q.p, Q, S.set(s, s, s))); this.dm.setColorAt(k++, q.c); } this.dm.count = k;
    for (const m of [this.gm, this.dm]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
}
