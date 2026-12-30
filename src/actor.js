// A tofu: movement, melting/swimming, soak (ammo), health, and its animated model.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { U } from './look.js';

export const WEAPONS = {
  squeeze: { name: 'Squeeze Bottle', desc: 'Fast, steady stream. Good at everything.', rate: 0.105, speed: 31, dmg: 27, spread: 0.04, cost: 1.15, splat: 1.0, straight: 0.2, size: 0.17, drip: 0.62, range: 12, moveMul: 0.74, stats: [3, 4, 3] },
  ladle: { name: 'Soup Ladle', desc: 'Lobs a wide wave over cover. Huge puddles.', rate: 0.62, speed: 16.5, dmg: 12, spread: 0.0, cost: 8, splat: 1.35, straight: 0.05, size: 0.27, drip: 0.55, range: 8.5, moveMul: 0.85, globs: 8, stats: [5, 3, 2] },
  baster: { name: 'Turkey Baster', desc: 'Hold to charge, release a long piercing jet.', rate: 0.28, speed: 58, dmg: 120, spread: 0.0, cost: 13, splat: 1.0, straight: 0.42, size: 0.24, drip: 0.95, range: 21, moveMul: 0.5, charge: 0.85, stats: [3, 5, 5] },
};
Object.assign(WEAPONS, {
  twins: { name: 'Chopstick Twins', desc: 'Two quick streams. Strong up close, light on your feet.', rate: 0.075, speed: 27, dmg: 20, spread: 0.055, cost: 0.85, splat: 0.85, straight: 0.16, size: 0.14, drip: 0.5, range: 9, moveMul: 0.88, twin: true, stats: [3, 5, 2] },
  popper: { name: 'Popcorn Popper', desc: 'Kernels bounce around corners, then burst.', rate: 0.55, speed: 17, dmg: 30, spread: 0.015, cost: 7, splat: 0.9, straight: 0.05, size: 0.26, drip: 0.4, range: 12, moveMul: 0.75, bounce: 2, blast: [2.1, 62], up: 0.16, stats: [4, 2, 4] },
  noodle: { name: 'Noodle Whip', desc: 'Cracks a long straight lane of sauce to swim down.', rate: 0.46, speed: 30, dmg: 11, spread: 0, cost: 6, splat: 0.95, straight: 0.16, size: 0.19, drip: 0.7, range: 9, moveMul: 0.9, line: 9, stats: [4, 3, 3] },
  beater: { name: 'Egg Beater', desc: 'Wind it up, then let a long burst rip.', rate: 0.055, speed: 33, dmg: 24, spread: 0.045, cost: 0.75, splat: 0.95, straight: 0.26, size: 0.16, drip: 0.6, range: 14, moveMul: 0.6, charge: 0.9, burst: 26, stats: [4, 4, 4] },
});
export const RELIC = { name: 'Golden Mill', rate: 0.45, speed: 25, dmg: 60, spread: 0, cost: 0, splat: 1.4, straight: 0.14, size: 0.36, drip: 1, range: 14, moveMul: 0.75, charge: 0.8, blast: [3, 105], up: 0.08 };
export const weaponOf = (k) => (k === 'relic' ? RELIC : Object.hasOwn(WEAPONS, k) ? WEAPONS[k] : null);
const R = 0.45, GRAV = 24;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => { let d = (b - a) % 6.28319; if (d > Math.PI) d -= 6.28319; if (d < -Math.PI) d += 6.28319; return d; };

export class Actor {
  constructor(g, o) {
    this.g = g; Object.assign(this, { team: 1, name: 'Tofu', weapon: 'squeeze', topping: 0, isPlayer: false, id: 0, owner: 0, local: true, isBot: false }, o); this.relic = false; this.buf = []; this.burstN = 0;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.input = { x: 0, z: 0, jump: false, melt: false, fire: false, bomb: false, special: false };
    this.yaw = 0; this.pitch = 0; this.aim = new THREE.Vector3(); this.score = 0; this.kills = 0; this.deaths = 0;
    this.buildModel(); this.spawn(0);
  }
  spawn(slot = this.slot) {
    this.slot = slot; const s = this.team === 1 ? -1 : 1, sp = this.g.world.arena.spawn;
    this.pos.set((slot - 1.5) * 3 * -s, sp.y, s * -sp.z); this.vel.set(0, 0, 0); this.yaw = this.bodyYaw = s < 0 ? 0 : Math.PI; this.pitch = 0;
    this.hp = 100; this.soak = 100; this.dead = false; this.cool = 0; this.bombCool = 0; this.charge = 0; this.shield = 2.2; this.hurtT = 9; this.wall = null; this.sq = null;
    this.melted = 0; this.grounded = true; this.wob = 0; this.wobV = 0; this.walk = 0; this.recoil = 0; this.under = 0; this.air = 0; this.flash = 0; this.root.visible = true; this.fireT = 9;
    if (this.special === undefined) this.special = 0;
  }
  get cfg() { return this.relic ? RELIC : WEAPONS[this.weapon]; }
  get gunKey() { return this.relic ? 'relic' : this.weapon; }
  get swimming() { return this.melting && (this.wall || (this.grounded && this.under === this.team)); }
  get hidden() { return this.swimming; }
  height() { return this.melting ? 0.5 : 1.5; }
  chest(v = new THREE.Vector3()) { return v.set(this.pos.x, this.pos.y + (this.melting ? 0.25 : 0.85), this.pos.z); }

  update(dt) {
    if (!this.local) return this.remote();
    const g = this.g, w = g.world, i = this.input;
    if (this.dead) { this.respawn -= dt; if (this.respawn <= 0) { this.spawn(); g.fx.burst(this.pos, this.team, 14, 4); } return; }
    this.shield = Math.max(0, this.shield - dt); this.cool -= dt; this.bombCool = Math.max(0, this.bombCool - dt); this.hurtT += dt; this.fireT += dt;

    // what's underfoot
    const h = w.raycast({ x: this.pos.x, y: this.pos.y + 0.4, z: this.pos.z }, { x: 0, y: -1, z: 0 }, 0.95);
    this.under = h && h.n.y > 0.5 ? w.owner(h.face, h.l) : 0;
    const enemyInk = this.grounded && this.under && this.under !== this.team;
    if (i.melt && !this.sq) this.burstN = 0; // melting cancels a burst
    const was = this.melting; this.melting = i.melt && !this.sq && this.cool < 0.12 && !(this.charge > 0) && !this.burstN;
    if (was !== this.melting) { this.wobV += this.melting ? -5 : 6; g.audio.at('melt', this.pos); }
    if (!this.melting) this.wall = null;

    // horizontal motion
    let sp = 6.3; const swim = this.swimming, firing = this.fireT < 0.2 || this.charge > 0 || this.burstN > 0;
    if (this.melting) sp = swim ? 12 : enemyInk ? 1.8 : 3; else if (enemyInk) sp = 3; else if (firing) sp *= this.cfg.moveMul; if (this.relic) sp = Math.min(sp * 0.8, 7);
    let mx = i.x, mz = i.z; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const acc = this.grounded || this.wall ? (swim ? 7 : 13) : 4.5;
    if (!this.sq) {
      if (this.wall) {
        const n = this.wall, into = -(mx * n.x + mz * n.z), tx = mx + n.x * into, tz = mz + n.z * into;
        this.vel.x = damp(this.vel.x, tx * 9 - n.x * 1.5, 10, dt); this.vel.z = damp(this.vel.z, tz * 9 - n.z * 1.5, 10, dt);
        this.vel.y = damp(this.vel.y, into > 0.1 ? into * 9.5 : into < -0.3 ? -5 : -0.6, 12, dt);
        if (i.jump) { this.vel.set(n.x * 7, 8, n.z * 7); this.wall = null; this.grounded = false; this.jumpT = 0.25; }
      } else {
        this.vel.x = damp(this.vel.x, mx * sp, acc, dt); this.vel.z = damp(this.vel.z, mz * sp, acc, dt);
        this.vel.y -= GRAV * dt;
        if (i.jump && this.air < 0.1 && !(this.jumpT > 0)) { this.vel.y = swim ? 10.5 : enemyInk ? 6 : 9; this.grounded = false; this.air = 1; this.jumpT = 0.25; this.wobV += 5; g.audio.at('jump', this.pos); if (swim) g.fx.burst(this.pos, this.team, 10, 5); }
      }
    } else this.squeezeStep(dt);
    this.jumpT = Math.max(0, (this.jumpT || 0) - dt);

    // integrate + collide
    const wasG = this.grounded, vy = this.vel.y, steps = Math.ceil((this.vel.length() * dt) / 0.3) || 1;
    let wall = null, ground = false;
    for (let s = 0; s < steps; s++) {
      this.pos.addScaledVector(this.vel, dt / steps);
      const hit = (n, face, l) => {
        if (n.y > 0.6) { ground = true; return; }
        if (n.y < -0.5) { this.vel.y = Math.min(this.vel.y, 0); return; }
        const d = this.vel.x * n.x + this.vel.z * n.z;
        if (this.melting && Math.abs(n.y) < 0.55 && w.owner(face, l) === this.team) wall = n; 
        if (d < 0) { this.vel.x -= n.x * d; this.vel.z -= n.z * d; }
      };
      const p = { x: this.pos.x, y: this.pos.y + R, z: this.pos.z }; w.collide(p, R, hit); this.pos.set(p.x, p.y - R, p.z);
      if (!this.melting) { const q = { x: this.pos.x, y: this.pos.y + 1.1, z: this.pos.z }, oy = q.y; w.collide(q, R * 0.95, (n) => { if (n.y < -0.5) this.vel.y = Math.min(this.vel.y, 0); }); this.pos.x = q.x; this.pos.z = q.z; if (q.y < oy) this.pos.y += q.y - oy; }
    }
    this.pos.x = clamp(this.pos.x, -w.hx + R, w.hx - R); this.pos.z = clamp(this.pos.z, -w.hz + R, w.hz - R);
    if (this.pos.y < 0) { this.pos.y = 0; ground = true; }
    if (!ground && wasG && !(this.jumpT > 0) && !this.sq && !wall) {
      const s = w.raycast({ x: this.pos.x, y: this.pos.y + 0.4, z: this.pos.z }, { x: 0, y: -1, z: 0 }, 0.8);
      if (s && s.n.y > 0.6) { this.pos.y = s.p.y; ground = true; }
    }
    if (ground && this.vel.y <= 0.01) { if (vy < -7) { this.wobV -= Math.min(9, -vy * 0.55); g.audio.at('land', this.pos); } this.vel.y = Math.max(this.vel.y, -1); }
    this.grounded = ground && !(this.jumpT > 0.1); this.air = this.grounded ? 0 : this.air + dt;
    // climb only while pushing in, or already attached and off the ground
    const pushing = wall && -(mx * wall.x + mz * wall.z) > 0.15;
    const next = wall && !(this.jumpT > 0) && (pushing || (this.wall && !this.grounded)) ? wall : null;
    if (this.wall && !next && !(this.jumpT > 0) && this.vel.y > 2) this.vel.y = Math.max(this.vel.y, 6.5); // hop over the lip
    this.wall = next;

    // soak + health
    if (this.swimming) { this.soak = Math.min(100, this.soak + 42 * dt); if (Math.hypot(this.vel.x, this.vel.y, this.vel.z) > 5 && Math.random() < dt * 26) g.fx.wake(this); } else if (this.fireT > 0.5) this.soak = Math.min(100, this.soak + 6 * dt);
    if (enemyInk && this.hp > 45 && !this.shield) { this.hp -= 14 * dt; this.hurtT = Math.min(this.hurtT, 0.6); }
    if (this.hurtT > 1.4) this.hp = Math.min(100, this.hp + (this.swimming ? 65 : 18) * dt);

    this.combat(dt); this.input.jump = false;
  }

  combat(dt) {
    const g = this.g, i = this.input, c = this.cfg;
    if (this.sq) return;
    if (i.special && this.special >= 1) { this.sq = { t: 0, slam: false }; this.special = 0; this.vel.set(0, 14, 0); this.melting = false; this.wall = null; this.charge = 0; this.burstN = 0; g.audio.at('special', this.pos); g.onSpecial?.(this); return; }
    if (i.bomb) {
      i.bomb = false;
      if (this.bombCool <= 0 && this.soak >= 45) { this.soak -= 45; this.bombCool = 1.4; this.fireT = 0; this.recoil = 1; this.input.melt = this.melting = false; g.fx.throwBomb(this); g.audio.at('throw', this.pos); } else if (this.isPlayer) g.hud.empty();
    }
    if (this.melting) { this.charge = 0; return; }
    if (this.burstN > 0) { while (this.burstN > 0 && this.cool <= 0) { if (this.soak < c.cost) { this.burstN = 0; if (this.isPlayer) g.hud.empty(); break; } this.burstN--; this.soak -= c.cost; this.cool += c.rate; this.fire(1); } return; }
    if (c.charge) {
      if (i.fire && this.cool <= 0) { if (!this.charge) g.audio.at('charge', this.pos); this.charge = Math.min(1, this.charge + dt / c.charge + 0.0001); } else if (this.charge > 0) {
        const k = this.charge, cost = c.burst ? 3 : c.cost ? 3 + c.cost * k : 0; this.charge = 0;
        if (c.burst) { this.burstN = Math.max(4, Math.round(c.burst * k)); this.cool = 0; return; }
        if (this.soak >= cost) { this.soak -= cost; this.cool = c.rate; this.fire(k); } else if (this.isPlayer) g.hud.empty();
      }
      return;
    }
    if (i.fire && this.cool <= 0) {
      if (this.soak < c.cost) { this.cool = 0.25; if (this.isPlayer) g.hud.empty(); return; }
      this.soak -= c.cost; this.cool = c.rate; this.fire(1);
    }
  }
  muzzle() {
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), c = this.chest(), m = c.clone().addScaledVector(f, 0.95); m.x -= f.z * 0.42; m.z += f.x * 0.42;
    const d = m.clone().sub(c), L = d.length(), h = this.g.world.raycast(c, d.divideScalar(L), L);
    if (h) m.copy(c).addScaledVector(d, Math.max(0, h.t - 0.12)); return m;
  }
  fire(k) {
    const g = this.g, c = this.cfg, m = this.muzzle(), dir = this.aim.clone().sub(m).normalize();
    if (c.twin && (this.alt = !this.alt)) { m.x += Math.cos(this.yaw) * 0.95; m.z -= Math.sin(this.yaw) * 0.95; }
    dir.x += (Math.random() - 0.5) * 2 * c.spread; dir.y += (Math.random() - 0.5) * c.spread; dir.z += (Math.random() - 0.5) * 2 * c.spread; dir.normalize();
    const seed = (Math.random() * 1e9) | 0, q = (v) => Math.round(v * 1000) / 1000; g.fx.fire(this, m, dir, this.gunKey, k, seed, true);
    g.net?.emit('f', this.id, q(m.x), q(m.y), q(m.z), q(dir.x), q(dir.y), q(dir.z), this.gunKey, q(k), seed);
  }
  kick() { this.fireT = 0; this.recoil = 1; this.wobV += 1.2; }
  // Special: leap up, then wring out everything you've soaked up.
  squeezeStep(dt) {
    const s = this.sq, g = this.g; s.t += dt; this.shield = 0.3;
    this.vel.x = damp(this.vel.x, this.input.x * 7, 4, dt); this.vel.z = damp(this.vel.z, this.input.z * 7, 4, dt);
    if (s.t < 0.75) this.vel.y = damp(this.vel.y, 0, 5, dt); else { this.vel.y = -40; s.slam = true; }
    if (s.slam && s.t > 0.8 && this.grounded) {
      this.sq = null; this.vel.set(0, 0, 0); this.wobV = -16; this.soak = 100; this.fireT = 9;
      g.fx.explode(this.pos.clone().setY(this.pos.y + 0.4), this, 6.2, 170, 'Big Squeeze', true); this.special = 0;
    } else if (!s.slam) this.grounded = false;
  }
  // Shooters decide hits; the victim's own game decides health and knockouts.
  hurt(d, by, kind) {
    const g = this.g; if (this.dead || this.shield > 0 || g.over || !(d > 0)) return false; this.flash = 1; this.wobV += 3;
    if (!this.local) { if (by?.local) { if (by.isPlayer) g.hud.hit(false); g.net?.emit('h', this.id, Math.round(d), by.id, kind); } return true; }
    this.hp -= d; this.hurtT = 0; this.lastBy = by; if (this.isPlayer) g.onHurt(d);
    if (this.hp <= 0) { g.net?.emit('k', this.id, by ? by.id : -1, kind); this.die(by, kind); } else if (by?.isPlayer) g.hud.hit(false);
    return true;
  }
  die(by, kind) {
    if (this.dead) return; const g = this.g; this.dead = true; this.deaths++; this.respawn = 4.5; this.root.visible = false; this.puddle.visible = false; this.charge = 0; this.burstN = 0; this.special *= 0.5; this.lastBy = by;
    if (by) { by.kills++; const p = this.pos.clone(); p.y += 0.4; if (this.local) g.fx.splat(p, 2.6, by); g.fx.burst(p, by.team, 46, 9); g.fx.ring(p, by.team, 2.6); g.fx.chunks(p, this.team); if (by.isPlayer) g.hud.hit(true); }
    g.audio.at('pop', this.pos); g.onKill(this, by, kind);
  }

  // ---------- network mirror ----------
  pack(r) { const p = this.pos, v = this.vel, w = this.wall; return [this.id, r(p.x), r(p.y), r(p.z), r(v.x), r(v.y), r(v.z), r(this.yaw), r(this.pitch), (this.melting ? 1 : 0) | (this.grounded ? 2 : 0) | (this.dead ? 4 : 0) | (this.sq ? 8 : 0) | (this.shield > 0 ? 16 : 0) | (this.under << 5), Math.round(this.hp), Math.round(this.soak), r(this.charge), this.deaths, w ? r(w.x) : 0, w ? r(w.y) : 0, w ? r(w.z) : 0]; }
  push(s, t) { if (s.every?.(Number.isFinite)) { this.buf.push({ s, t }); if (this.buf.length > 30) this.buf.shift(); } }
  remote() {
    const B = this.buf, T = performance.now() - 120; if (!B.length) return; while (B.length > 2 && B[1].t <= T) B.shift();
    const a = B[0], b = B[1] || a, k = b === a ? 1 : clamp((T - a.t) / Math.max(1, b.t - a.t), 0, 1), A = a.s, S = b.s, L = (i) => A[i] + (S[i] - A[i]) * k, f = k > 0.5 ? S[9] : A[9], jump = Math.hypot(S[1] - A[1], S[3] - A[3]) > 5;
    if (f & 4) { this.dead = true; this.root.visible = this.puddle.visible = false; return; }
    if (this.dead) { if (S[13] < this.deaths) return; this.dead = false; this.melted = 0; this.g.fx.burst(this.pos.set(S[1], S[2], S[3]), this.team, 14, 4); }
    if (jump) this.pos.set(S[1], S[2], S[3]); else this.pos.set(L(1), L(2), L(3));
    this.vel.set(L(4), L(5), L(6)); this.yaw = A[7] + angDiff(A[7], S[7]) * k; this.pitch = L(8); this.melting = !!(f & 1); this.grounded = !!(f & 2); this.sq = f & 8 ? this.sq || { t: 0 } : null; this.shield = f & 16 ? 0.2 : 0; this.under = (f >> 5) & 3;
    this.hp = S[10]; this.soak = S[11]; this.charge = S[12]; this.wall = S[14] || S[15] || S[16] ? { x: S[14], y: S[15], z: S[16] } : null; this.fireT += 1 / 60;
  }

  // ---------- model ----------
  buildModel() {
    const crispy = (this.crispy = this.team === 2), col = (this.team === 1 ? U.uA : U.uB);
    const root = (this.root = new THREE.Group()), body = (this.body = new THREE.Group()); root.add(body);
    this.uSoak = { value: 1 }; this.uFlash = { value: 0 }; this.uMelt = { value: 0 }; this.uFull = { value: 0 };
    const skin = (tint) => {
      const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: crispy ? 0.62 : 0.34, sheen: 0.12, sheenRoughness: 0.5, sheenColor: 0xffe8c8, envMapIntensity: 0.7 });
      m.customProgramCacheKey = () => (crispy ? 'crispy' : 'silken');
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { uMelt: this.uMelt, uFull: this.uFull, uSoak: this.uSoak, uFlash: this.uFlash, uCol: col, uNoise: U.uNoise, uTime: U.uTime });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;' + MORPH).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 mN = objectNormal; vec3 mP = morph(position, mN); objectNormal = mN;').replace('#include <begin_vertex>', 'vec3 transformed = mP; vL = position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; uniform float uSoak, uFlash, uTime, uFull; uniform vec3 uCol; uniform sampler2D uNoise; float gW;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec4 n = texture2D(uNoise, vL.xy * .8 + vL.z * .7), n3 = texture2D(uNoise, vec2(vL.x + vL.z, vL.y) * 1.7);
            ${crispy ? 'diffuseColor.rgb *= mix(vec3(.62,.42,.28), vec3(1.12,1.05,.95), smoothstep(.25,.7,n.b));' : 'diffuseColor.rgb *= 1. - .16 * smoothstep(.72,.82,n3.a);'}
            float lv = mix(-.72, .78, max(uSoak, uFull * 1.1)) + (n.g - .5) * .16 + sin(uTime * 3. + vL.x * 6. + vL.z * 5.) * .018;
            gW = smoothstep(lv + .035, lv - .035, vL.y) * step(.005, uSoak);
            float halo = smoothstep(lv + .28, lv, vL.y) * .35;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(1.), uCol, .8), halo);
            diffuseColor.rgb = mix(diffuseColor.rgb, uCol * (.9 + .2 * n.g), gW * .93);`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .2, gW);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .07 + vec3(uFlash * .55);');
      };
      return m;
    };
    const mk = (geo, mat, x, y, z, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
    const std = (c, r = 0.5, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o });
    const base = crispy ? 0xe3a04a : 0xfff6e2;
    const block = mk(blockGeo(), skin(base), 0, 0.9, 0), dm = new THREE.MeshDepthMaterial(); block.frustumCulled = false;
    dm.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uMelt: this.uMelt, uTime: U.uTime }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + MORPH).replace('#include <begin_vertex>', 'vec3 dN = vec3(0., 1., 0.); vec3 transformed = morph(position, dN);'); }; dm.customProgramCacheKey = () => 'tofu-depth'; block.customDepthMaterial = dm;
    const face = (this.face = new THREE.Group()), band = (this.band = new THREE.Group()); body.add(face, band);
    const limb = std(base, 0.5), dark = std(0x1c1512, 0.15);
    this.legs = [-0.24, 0.24].map((x) => { const p = new THREE.Group(); p.position.set(x, 0.38, 0); body.add(p); mk(new THREE.CapsuleGeometry(0.115, 0.14, 6, 14), limb, 0, -0.14, 0, p); mk(new RoundedBoxGeometry(0.26, 0.15, 0.36, 3, 0.06), dark, 0, -0.3, 0.05, p); return p; });
    this.arms = [0.6, -0.6].map((x) => { const p = new THREE.Group(); p.position.set(x, 0.92, 0.05); body.add(p); mk(new THREE.CapsuleGeometry(0.1, 0.24, 6, 14), limb, 0, -0.16, 0, p); return p; });
    // face
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff }), blush = new THREE.MeshBasicMaterial({ color: 0xff7d6b, transparent: true, opacity: 0.55 });
    this.eyes = [-0.21, 0.21].map((x) => { const e = mk(new THREE.SphereGeometry(0.095, 20, 16).scale(0.82, 1.25, 0.35), dark, x, 0.93, 0.385, face); mk(new THREE.SphereGeometry(0.03, 10, 8), white, 0.022, 0.05, 0.03, e).castShadow = false; if (crispy) { const b = mk(new RoundedBoxGeometry(0.24, 0.05, 0.05, 2, 0.02), dark, x, 1.09, 0.4, face); b.rotation.z = x > 0 ? 0.35 : -0.35; } return e; });
    for (const x of [-0.36, 0.36]) mk(new THREE.CircleGeometry(0.075, 20), blush, x, 0.79, 0.394, face).castShadow = false;
    const mo = (this.mouth = mk(new THREE.TorusGeometry(0.065, 0.02, 8, 16, Math.PI), dark, 0, 0.8, 0.388, face)); mo.rotation.z = crispy ? 0 : Math.PI;
    // knotted headband
    const cloth = (this.cloth = std(0xffffff, 0.7)); cloth.color = col.value;
    mk(new RoundedBoxGeometry(1.08, 0.17, 0.84, 4, 0.07), cloth, 0, 1.23, 0, band); mk(new THREE.SphereGeometry(0.1, 14, 10), cloth, 0, 1.23, -0.45, band);
    this.tails = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * 0.04, 1.22, -0.47); p.rotation.z = s * 0.45; band.add(p); mk(new RoundedBoxGeometry(0.13, 0.46, 0.035, 2, 0.015), cloth, 0, -0.24, 0, p); return p; });
    this.buildTopping(mk, std); this.buildWeapon(mk, std, col);
    // puddle form
    const gm = std(0xffffff, 0.12); gm.color = col.value; this.puddle = new THREE.Mesh(new THREE.SphereGeometry(0.8, 32, 12, 0, 6.3, 0, 1.6), gm); this.puddle.visible = false;
    for (const x of [-0.17, 0.17]) mk(new THREE.SphereGeometry(0.09, 14, 10), dark, x, 0.72, 0.36, this.puddle);
    this.g.scene.add(root, this.puddle);
  }
  buildTopping(mk, std) {
    const t = new THREE.Group(); t.position.y = 1.45; this.body.add(t); this.top = t; const green = std(0x5aa636, 0.4), pale = std(0xe9f3c0, 0.5);
    switch (this.topping % 6) {
      case 0: [[-0.08, 0.32, 0.3], [0.1, 0.44, -0.12], [0.02, 0.36, -0.45]].forEach(([x, h, r]) => { const m = mk(new THREE.CylinderGeometry(0.05, 0.065, h, 12), green, x, h / 2, 0, t); m.rotation.z = r; }); break;
      case 1: mk(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 16), pale, 0, 0.1, 0, t); mk(new THREE.SphereGeometry(0.3, 24, 12, 0, 6.3, 0, 1.6).scale(1, 0.75, 1), std(0xa0522d, 0.4), 0, 0.16, 0, t); break;
      case 2: mk(new THREE.SphereGeometry(0.22, 24, 16), std(0xe23420, 0.15), 0, 0.19, 0, t); mk(new THREE.ConeGeometry(0.12, 0.07, 5), green, 0, 0.42, 0, t); break;
      case 3: { const m = mk(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 32), std(0xf7d23a, 0.4), 0, 0.24, 0, t); m.rotation.x = 1.35; mk(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 32), std(0xfff2a0, 0.25), 0, 0, 0, m); break; }
      case 4: for (let i = 0; i < 3; i++) { const m = mk(new THREE.TorusGeometry(0.13, 0.045, 10, 22), green, [-0.15, 0.14, 0][i], 0.06 + (i === 2 ? 0.08 : 0), [0.05, 0.08, -0.12][i], t); m.rotation.x = 1.4 - i * 0.3; } break;
      default: { const m = mk(new THREE.ConeGeometry(0.1, 0.55, 14), std(0xd92818, 0.18), 0, 0.22, 0, t); m.rotation.z = 0.6; mk(new THREE.CylinderGeometry(0.02, 0.03, 0.14, 8), green, 0, -0.32, 0, m); }
    }
  }
  buildWeapon(mk, std, col) {
    if (this.gun) this.body.remove(this.gun);
    const g = (this.gun = new THREE.Group()); g.position.set(-0.62, 0.72, 0.3); this.body.add(g);
    const sauce = std(0xffffff, 0.18); sauce.color = col.value; const cream = std(0xfff3dc, 0.4), steel = std(0xcfd4d8, 0.22, { metalness: 0.85 }), wood = std(0x9c6238, 0.6);
    const z = (m) => { m.rotation.x = Math.PI / 2; return m; };
    const W = this.gunKey, rod = (r0, r1, h, m, x, y, zz) => z(mk(new THREE.CylinderGeometry(r0, r1, h, 18), m, x, y, zz, g));
    if (W === 'relic') { const m = makeMill(); m.rotation.x = Math.PI / 2; m.position.z = 0.45; g.add(m); } else if (W === 'twins') { for (const x of [0, 1.24]) { rod(0.03, 0.055, 1.0, wood, x, 0, 0.35); rod(0.06, 0.06, 0.2, sauce, x, 0, -0.05); mk(new THREE.SphereGeometry(0.06, 12, 10), sauce, x, 0, 0.87, g); } }
    else if (W === 'popper') { rod(0.27, 0.2, 0.5, cream, 0, 0.04, 0.12); for (let i = 0; i < 6; i++) { const m = rod(0.03, 0.03, 0.5, sauce, Math.cos(i * 1.047) * 0.235, 0.04 + Math.sin(i * 1.047) * 0.235, 0.12); m.scale.set(1.6, 1, 1.6); } for (let i = 0; i < 9; i++) mk(new THREE.SphereGeometry(0.075 + (i % 3) * 0.015, 10, 8), std(0xfff0c0, 0.7), Math.cos(i * 2.4) * 0.05 * (i % 4), 0.04 + Math.sin(i * 2.4) * 0.05 * (i % 4), 0.4, g); }
    else if (W === 'noodle') { rod(0.06, 0.075, 0.5, wood, 0, 0, 0.1); for (let i = 0; i < 4; i++) { const c = new THREE.CatmullRomCurve3([0, 1, 2, 3, 4, 5].map((k) => new THREE.Vector3(Math.sin(k * 1.3 + i) * 0.05 * k, -k * k * 0.018 + Math.cos(k + i) * 0.03, 0.33 + k * 0.15))); mk(new THREE.TubeGeometry(c, 20, 0.026, 7), std(0xf6d98c, 0.45), 0, 0, 0, g); } }
    else if (W === 'beater') { mk(new RoundedBoxGeometry(0.24, 0.26, 0.5, 3, 0.08), sauce, 0, 0.03, 0.05, g); this.whisks = [-0.11, 0.11].map((x) => { const p = new THREE.Group(); p.position.set(x, 0, 0.3); g.add(p); const q = mk(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8), steel, 0, 0, 0.15, p); q.rotation.x = Math.PI / 2; for (let i = 0; i < 2; i++) { const t = mk(new THREE.TorusGeometry(0.11, 0.016, 6, 24).scale(1, 1.5, 1).rotateX(Math.PI / 2), steel, 0, 0, 0.42, p); t.rotation.z = (i * Math.PI) / 2; } return p; }); }
    else if (W === 'squeeze') { z(mk(new THREE.CylinderGeometry(0.17, 0.19, 0.55, 24), sauce, 0, 0, 0.05, g)); z(mk(new THREE.CylinderGeometry(0.195, 0.195, 0.14, 24), cream, 0, 0, 0.0, g)); z(mk(new THREE.CylinderGeometry(0.12, 0.18, 0.1, 24), cream, 0, 0, 0.37, g)); z(mk(new THREE.CylinderGeometry(0.035, 0.1, 0.3, 20), cream, 0, 0, 0.55, g)); } else if (W === 'ladle') {
      z(mk(new THREE.CylinderGeometry(0.045, 0.055, 1.0, 14), wood, 0, 0, 0.25, g)); const b = mk(new THREE.SphereGeometry(0.33, 28, 14, 0, 6.3, 1.57, 1.57), steel, 0, 0.1, 1.0, g); b.material.side = THREE.DoubleSide; mk(new THREE.CircleGeometry(0.31, 28).rotateX(-Math.PI / 2), sauce, 0, 0.07, 1.0, g);
    } else { mk(new THREE.SphereGeometry(0.22, 24, 18).scale(1, 1, 1.35), sauce, 0, 0, -0.08, g); z(mk(new THREE.CylinderGeometry(0.1, 0.12, 0.8, 20), std(0xeaf6f8, 0.08, { transparent: true, opacity: 0.45 }), 0, 0, 0.55, g)); this.tube = z(mk(new THREE.CylinderGeometry(0.075, 0.075, 0.78, 16), sauce, 0, 0, 0.55, g)); z(mk(new THREE.CylinderGeometry(0.03, 0.1, 0.24, 18), steel, 0, 0, 1.07, g)); }
  }
  setRelic(on) { if (on === this.relic) return; this.relic = on; this.charge = 0; this.burstN = 0; this.regun(); }
  setWeapon(w) { if (w === this.weapon) return; this.weapon = w; this.regun(); }
  regun() { this.tube = this.whisks = null; const col = this.team === 1 ? U.uA : U.uB; this.buildWeapon((geo, mat, x, y, z, p) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; }, (c, r = 0.5, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o }), col); }

  animate(dt, t) {
    if (this.dead) return;
    const v = Math.hypot(this.vel.x, this.vel.z), hid = this.swimming, g = this.g;
    // Melt: slump from the feet up, then slip under. Rise: well up as a blob, stretch, snap square, jiggle.
    const m0 = this.melted; this.melted = clamp(m0 + (this.melting ? dt / 0.24 : -dt / 0.3), 0, 1); const m = this.melted, up = !this.melting && m > 0;
    if (hid && m >= 0.8 && m0 < 0.8) { g.fx.ring(this.pos, this.team, 1.5); g.fx.burst(this.pos, this.team, 12, 4.5); }
    if (up && m0 >= 1 && this.under === this.team) { g.fx.ring(this.pos, this.team, 1.3); g.fx.burst(this.pos, this.team, 16, 6); }
    if (!this.melting && m <= 0.22 && m0 > 0.22) this.wobV += 7;
    this.uMelt.value = m; this.uFull.value = damp(this.uFull.value, hid ? 1 : 0, hid ? 16 : 7, dt);
    this.wobV += (-this.wob * 260 - this.wobV * 13) * dt; this.wob = clamp(this.wob + this.wobV * dt, -0.4, 0.4);
    // jelly lean: the body lags behind sudden changes of speed
    const sy0 = Math.sin(this.bodyYaw), cy0 = Math.cos(this.bodyYaw), J = (this.jel ||= { x: 0, z: 0, vx: 0, vz: 0, px: 0, pz: 0 }), ax = clamp(this.vel.x - J.px, -4, 4), az = clamp(this.vel.z - J.pz, -4, 4); J.px = this.vel.x; J.pz = this.vel.z;
    J.vx += -(ax * cy0 - az * sy0) * 0.32; J.vz += -(ax * sy0 + az * cy0) * 0.32; J.vx += (-J.x * 210 - J.vx * 11) * dt; J.vz += (-J.z * 210 - J.vz * 11) * dt; J.x = clamp(J.x + J.vx * dt, -0.22, 0.22); J.z = clamp(J.z + J.vz * dt, -0.22, 0.22);
    let ty = this.fireT < 0.6 || this.charge > 0 || v < 0.5 ? this.yaw : Math.atan2(this.vel.x, this.vel.z);
    if (this.fireT >= 0.6 && !this.charge && v < 0.5) ty = this.bodyYaw + clamp(angDiff(this.bodyYaw, this.yaw), -0.8, 0.8) * 0.5;
    this.bodyYaw += angDiff(this.bodyYaw, ty) * (1 - Math.exp(-14 * dt));
    this.root.position.copy(this.pos); this.root.rotation.y = this.bodyYaw;
    const str = (up ? 0.3 : 0.1) * Math.sin(Math.PI * m), sy = 1 + this.wob + str, sx = 1 - this.wob * 0.5 - str * 0.35; this.body.scale.set(sx, sy, sx); this.root.visible = !(hid && m >= 1);
    // clothes and limbs get swallowed on the way down; the face slides to the top of the puddle
    const fold = 1 - THREE.MathUtils.smoothstep(m, 0.05, 0.5), limb = Math.max(0.001, fold); for (const q of [...this.legs, ...this.arms, this.gun]) q.scale.setScalar(limb);
    const e = THREE.MathUtils.smoothstep(m, 0.15, 0.95); this.face.position.set(0, -0.62 * e, 0.12 * e + 0.3 * Math.sin(Math.PI * m)); this.mouth.visible = m < 0.5; if (this.crispy) this.mouth.rotation.z = this.party ? Math.PI : 0;
    this.band.position.y = -0.95 * e; this.band.scale.set(1 + 0.25 * e, 1 - 0.5 * e, 1 + 0.25 * e); this.band.visible = m < 0.72; this.top.position.y = 1.45 - 1.15 * e; this.top.scale.setScalar(Math.max(0.001, 1 - THREE.MathUtils.smoothstep(m, 0.6, 0.98)));
    this.walk += v * dt * 2.1; const st = this.grounded ? clamp(v / 6, 0, 1) : 0.3, s = Math.sin(this.walk);
    this.legs[0].rotation.x = s * 0.9 * st; this.legs[1].rotation.x = -s * 0.9 * st;
    this.body.position.y = Math.abs(Math.cos(this.walk)) * 0.09 * st; this.body.rotation.z = (s * 0.06 * st - J.x) * (1 - m); this.body.rotation.x = (clamp(v * 0.018, 0, 0.14) + J.z) * (1 - m); if (this.whisks) this.whisks.forEach((q, k) => { this.spin = (this.spin || 0) + dt * (this.charge * 26 + (this.fireT < 0.15 ? 30 : 0)); q.rotation.z = (k ? -1 : 1) * this.spin; });
    this.recoil = damp(this.recoil, 0, 12, dt); const ap = this.gunKey === 'ladle' || this.gunKey === 'noodle' ? -0.35 + this.recoil * 1.2 : 0;
    this.gun.rotation.x = -this.pitch * 0.9 + ap; this.gun.position.z = 0.3 - this.recoil * 0.13; this.gun.scale.multiplyScalar(1 + this.recoil * 0.08);
    if (this.tube) this.tube.scale.y = 0.15 + 0.85 * this.charge;
    this.arms[1].rotation.x = -1.25 - this.pitch; this.arms[0].rotation.x = -s * 0.8 * st; this.arms[0].rotation.z = 0.3; this.arms[1].rotation.z = -0.15;
    this.tails.forEach((q, k) => { q.rotation.x = 0.25 + clamp(v * 0.11, 0, 1.1) + Math.sin(t * 9 + k * 2) * 0.08 * (1 + v * 0.2) - clamp(this.vel.y * 0.05, -0.8, 0.5); });
    this.top.rotation.z = this.wob * 1.5; const bl = (t * 0.31 + this.slot * 0.37) % 1 > 0.965 ? 0.1 : 1; this.eyes.forEach((e) => { e.scale.y = bl; });
    this.uSoak.value = this.soak / 100; this.flash = damp(this.flash, 0, 9, dt); this.uFlash.value = this.flash + (this.shield > 0 && !this.sq ? 0.25 + 0.2 * Math.sin(t * 18) : 0);
    // the little bulge that glides through sauce
    const p = this.puddle; p.visible = hid && m > 0.6;
    if (p.visible) { const inn = THREE.MathUtils.smoothstep(m, 0.6, 1);
      const sp = this.vel.length(); p.position.copy(this.pos);
      if (this.wall) { const n = new THREE.Vector3(this.wall.x, this.wall.y, this.wall.z), f = sp > 1 ? this.vel.clone() : new THREE.Vector3(0, 1, 0); f.addScaledVector(n, -f.dot(n)).normalize(); p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(n.clone().cross(f), n, f)); p.position.addScaledVector(this.wall, -R).y += R; } else p.rotation.set(0, this.bodyYaw, 0);
      const show = clamp(sp / 9, 0.12, 1); p.scale.set(0.85 * inn, 0.34 * show * (1 + 0.12 * Math.sin(t * 14)) * inn, (0.85 + show * 0.5) * inn); 
    }
  }
}

// Vertex morph between tofu block (0) and puddle (1). The base goes first and the top follows.
const MORPH = `
uniform float uMelt, uTime;
vec3 morph(vec3 p, inout vec3 n) {
  if (uMelt <= 0.) return p;
  float h = clamp((p.y + .56) / 1.12, 0., 1.), k = smoothstep(0., 1., clamp(uMelt * 1.6 - h * .6, 0., 1.)), mid = sin(3.1416 * uMelt);
  vec3 d = normalize(p / vec3(.51, .56, .39)); float a = atan(d.z, d.x);
  float rim = 1. + .09 * sin(a * 5. + uTime * 3.) + .06 * sin(a * 3. - uTime * 2.);
  vec3 q = vec3(d.x * .88 * rim, -.87 + max(d.y, -.1) * .3, d.z * .88 * rim), r = mix(p, q, k);
  r.xz *= 1. + .3 * mid * (1. - h) * (1. - k);
  r.xz += d.xz * sin(p.y * 10. + uTime * 24.) * .035 * mid; r.y = max(r.y, -.89);
  n = normalize(mix(n, normalize(vec3(d.x * .5, max(d.y, .1) + .35, d.z * .5)), k)); return r;
}`;
let BLOCK;
function blockGeo() {
  if (BLOCK) return BLOCK; const g = new THREE.BoxGeometry(1.02, 1.12, 0.78, 18, 20, 16), p = g.attributes.position, n = g.attributes.normal, h = [0.51, 0.56, 0.39], r = 0.15;
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], q = v.map((x, k) => clamp(x, -h[k] + r, h[k] - r)), d = v.map((x, k) => x - q[k]), L = Math.hypot(...d) || 1; p.setXYZ(i, ...q.map((x, k) => x + (d[k] / L) * r)); n.setXYZ(i, ...d.map((x) => x / L)); }
  return (BLOCK = g);
}
// The Golden Mill: a pepper grinder, and Relic Run's prize.
export function makeMill() {
  const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xffc23a, metalness: 0.9, roughness: 0.2, emissive: 0xb86a00, emissiveIntensity: 0.35 }), red = new THREE.MeshStandardMaterial({ color: 0x8c1d1d, roughness: 0.3 });
  const add = (geo, m, y) => { const q = new THREE.Mesh(geo, m); q.position.y = y; q.castShadow = true; g.add(q); return q; };
  add(new THREE.LatheGeometry([[0, -0.6], [0.3, -0.6], [0.32, -0.5], [0.24, -0.3], [0.17, 0], [0.22, 0.25], [0.27, 0.32], [0, 0.34]].map((p) => new THREE.Vector2(...p)), 32), gold, 0); add(new THREE.CylinderGeometry(0.29, 0.29, 0.07, 32), red, 0.38);
  add(new THREE.SphereGeometry(0.25, 28, 18).scale(1, 0.85, 1), gold, 0.58); add(new THREE.SphereGeometry(0.08, 16, 12), red, 0.83); const c = add(new THREE.TorusGeometry(0.17, 0.025, 8, 24, 4.4), gold, 0.98); c.rotation.z = -0.6; return g;
}
