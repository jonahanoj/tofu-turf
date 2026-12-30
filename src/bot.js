// Bot brain: picks unpainted ground, paths there, swims when it can, fights what it sees.
import * as THREE from 'three';
export const LEVELS = { mild: { err: 0.17, react: 0.75, duty: 0.55 }, medium: { err: 0.1, react: 0.42, duty: 0.75 }, spicy: { err: 0.05, react: 0.2, duty: 0.95 } };

export class Bot {
  constructor(a, level) { this.a = a; this.level = level; this.reset(); }
  reset() { this.path = null; this.think = Math.random() * 0.3; this.foe = null; this.seen = 0; this.stuck = 0; this.last = new THREE.Vector3(); this.sweep = Math.random() * 6; this.strafe = 1; this.refill = false; this.ex = this.ey = 0; }
  visible(e) {
    const a = this.a; if (e.dead) return false; const p = a.chest(), q = e.chest(), d = q.sub(p), L = d.length(); if (L > 28 || (e.hidden && L > 3.5)) return false;
    return !a.g.world.raycast(p, d.divideScalar(L), L - 0.3);
  }
  goal() {
    const a = this.a, w = a.g.world, here = w.cell(a.pos.x, a.pos.z); let best = -1e9, pick = a.g.mode?.goal(this) ?? null; if (pick === here && !a.relic) pick = null; this.re = 2 + Math.random();
    if (pick !== null && w.reach[pick]) { this.path = pick === here ? [] : w.path(here, pick); this.k = 0; if (this.path) return; }
    pick = here;
    for (let i = 0; i < 26; i++) {
      const c = (Math.random() * w.nw * w.nh) | 0; if (!w.reach[c]) continue; const p = w.cellPos(c), dist = Math.hypot(p.x - a.pos.x, p.z - a.pos.z); let s = 0;
      for (const [x, z] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const o = w.cellOwner(w.cell(p.x + x, p.z + z)); s += o === a.team ? 0 : o ? 1.4 : 1; }
      s = s * 2.2 - dist * 0.2 + Math.random() * 1.5 - (dist < 3 ? 4 : 0); if (s > best) { best = s; pick = c; }
    }
    this.path = w.path(here, pick); this.k = 0;
  }
  update(dt) {
    const a = this.a, g = a.g, w = g.world, i = a.input, c = a.cfg; if (a.dead) { this.reset(); return; }
    this.think -= dt; this.sweep += dt; this.breakT = Math.max(0, (this.breakT || 0) - dt);
    if (this.think <= 0) {
      this.think = 0.22 + Math.random() * 0.12; let bd = 1e9, f = null;
      for (const e of g.actors) if (e.team !== a.team && this.visible(e)) { const d = e.pos.distanceTo(a.pos); if (d < bd) { bd = d; f = e; } }
      if (f !== this.foe) { this.foe = f; this.seen = 0; } if (Math.random() < 0.3) this.strafe *= -1;
      this.ex = (Math.random() - 0.5) * 2 * this.level.err; this.ey = (Math.random() - 0.5) * this.level.err; this.shootOk = Math.random() < this.level.duty;
      this.re -= 0.28; if (!this.path || this.k >= this.path.length || (this.re <= 0 && g.mode?.id !== 'territory')) this.goal();
      if (a.pos.distanceTo(this.last) < 0.35) { if (++this.stuck > 3) { if (!i.melt) i.jump = true; this.strafe *= -1; this.breakT = 0.8; this.goal(); this.stuck = 0; } } else this.stuck = 0; this.last.copy(a.pos);
      if (a.soak < 16) this.refill = true; if (a.soak > 85) this.refill = false;
    }
    let mx = 0, mz = 0, ahead = null;
    if (this.path && this.k < this.path.length) {
      let p = w.cellPos(this.path[this.k]); if (Math.hypot(p.x - a.pos.x, p.z - a.pos.z) < 0.75) { this.k++; if (this.k < this.path.length) p = w.cellPos(this.path[this.k]); }
      mx = p.x - a.pos.x; mz = p.z - a.pos.z; if (p.y - a.pos.y > 0.4 && a.grounded && Math.hypot(mx, mz) < 1.5 && !a.melting) i.jump = true; const L = Math.hypot(mx, mz) || 1; mx /= L; mz /= L; ahead = w.cellPos(this.path[Math.min(this.path.length - 1, this.k + 5)]);
    }
    const aim = new THREE.Vector3(), onOwn = a.under === a.team; i.fire = i.bomb = i.special = false; i.melt = false;
    if (this.foe && !this.foe.dead) {
      this.seen += dt; const e = this.foe, d = e.pos.distanceTo(a.pos); e.chest(aim); aim.addScaledVector(e.vel, (d / c.speed) * 0.8);
      const px = (e.pos.x - a.pos.x) / d, pz = (e.pos.z - a.pos.z) / d, want = c.range * 0.62, push = d > want ? 1 : d < want * 0.5 ? -0.7 : 0;
      if (this.refill && onOwn && !a.relic) { mx = -px; mz = -pz; i.melt = true; } else if ((!(this.breakT > 0) || !ahead) && !a.relic) { mx = px * push - pz * this.strafe * 0.8; mz = pz * push + px * this.strafe * 0.8; }
      aim.x += this.ex * d; aim.z += this.ex * d * -Math.sign(px * pz || 1); aim.y += this.ey * d + (c.straight < 0.3 ? Math.max(0, d - 6) * 0.13 : 0);
      if (!i.melt && this.seen > this.level.react) {
        if (c.charge) i.fire = d < c.range && a.charge < 0.98 && !a.burstN; else i.fire = d < c.range && this.shootOk;
        if (d > 5 && d < 14 && a.soak > 60 && a.bombCool <= 0 && Math.random() < dt * 0.4) i.bomb = true; if (a.special >= 1 && d < 7) i.special = true;
      } else if (d > c.range && onOwn) i.melt = true;
    } else {
      const f = ahead || a.pos, dx = f.x - a.pos.x, dz = f.z - a.pos.z, base = Math.hypot(dx, dz) > 0.5 ? Math.atan2(dx, dz) : a.yaw, yw = base + Math.sin(this.sweep * 2.3) * 0.65, r = Math.min(c.range * 0.7, 5 + Math.sin(this.sweep * 1.7) * 2.5);
      aim.set(a.pos.x + Math.sin(yw) * r, 0, a.pos.z + Math.cos(yw) * r); aim.y = w.navY[w.cell(aim.x, aim.z)]; if (aim.y > a.pos.y + 1) aim.y -= Math.random() * (aim.y - a.pos.y);
      const mine = w.cellOwner(w.cell(aim.x, aim.z)) === a.team;
      if (this.refill && onOwn) { i.melt = true; if (!this.path) mx = mz = 0; } else if (mine && onOwn && ahead && w.cellOwner(w.cell(ahead.x, ahead.z)) === a.team) i.melt = true; else i.fire = (!mine || Math.sin(this.sweep * 5) > 0) && (!c.charge || (a.charge < 0.75 && !a.burstN));
      if (a.special >= 1 && g.time < 60 && Math.random() < dt * 0.3) i.special = true;
    }
    i.x = mx; i.z = mz; const dx = aim.x - a.pos.x, dz = aim.z - a.pos.z, dy = aim.y - a.pos.y - 0.85; let dyaw = (Math.atan2(dx, dz) - a.yaw) % 6.28319; if (dyaw > Math.PI) dyaw -= 6.28319; if (dyaw < -Math.PI) dyaw += 6.28319;
    a.yaw += dyaw * (1 - Math.exp(-11 * dt)); a.pitch = Math.max(-1, Math.min(1, Math.atan2(dy, Math.hypot(dx, dz)))); const L = Math.hypot(dx, dz);
    a.aim.set(a.pos.x + Math.sin(a.yaw) * L, aim.y, a.pos.z + Math.cos(a.yaw) * L);
  }
}
