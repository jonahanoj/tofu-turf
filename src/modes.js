// Rules for each mode. The authority (solo player or online host) runs update()/timeUp();
// everyone else mirrors it through state()/apply(). notice() turns changes into banners for all.
import * as THREE from 'three';
export const MODES = {
  territory: { name: 'Territory Control', desc: 'Cover the most ground.', time: 180 },
  knockouts: { name: 'Most Knockouts', desc: 'Five minutes, no mercy.', time: 300 },
  king: { name: 'King of the Ink', desc: 'Hold both zones at the end.', time: 240 },
  relic: { name: 'Relic Run', desc: 'Take the Mill to their pot.', time: 240 },
};
const pct = (v) => Math.floor(v * 100 + 1e-6);

class Mode {
  constructor(g, id) { this.g = g; this.id = id; this.ot = false; this.otT = 0; this.last = false; }
  update() { return null; } state() { return []; } apply() {} notice() {} markers() { return []; } goal() { return null; } dispose() {} score() { return null; }
  result(w, a, b, la, lb) { const s = a + b || 1; return { w, fa: a / s, fb: b / s, la, lb }; }
}
class Territory extends Mode {
  timeUp() { const a = this.g.world.coverage(1), b = this.g.world.coverage(2); return { w: a >= b ? 1 : 2, fa: a, fb: b, la: (a * 100).toFixed(1) + '%', lb: (b * 100).toFixed(1) + '%' }; }
}
class Knockouts extends Mode {
  score(t) { let n = 0; for (const a of this.g.actors) if (a.team === t) n += a.kills; return n; }
  end() { const a = this.score(1), b = this.score(2); return this.result(a > b ? 1 : 2, a, b, String(a), String(b)); }
  update() { return this.ot && this.score(1) !== this.score(2) ? this.end() : null; }
  timeUp() { return this.score(1) === this.score(2) ? null : this.end(); }
  otText() { return 'Tied! Next knockout wins'; }
  goal(bot) { // go looking for trouble about half the time
    if (Math.random() < 0.45) return null; const a = bot.a; let best = null, d = 1e9;
    for (const e of this.g.actors) if (e.team !== a.team && !e.dead) { const L = e.pos.distanceTo(a.pos); if (L < d) { d = L; best = e; } }
    return best ? this.g.world.cell(best.pos.x, best.pos.z) : null;
  }
}
class King extends Mode {
  constructor(g, id) {
    super(g, id); const w = g.world; this.t = 0; this.prev = [0, 0];
    this.z = w.arena.zones.map(([x, z, r], i) => {
      const pts = [], cells = [];
      for (let a = -r; a <= r; a += 0.35) for (let b = -r; b <= r; b += 0.35) { if (a * a + b * b > r * r) continue; const h = w.raycast({ x: x + a, y: 9, z: z + b }, { x: 0, y: -1, z: 0 }); if (h?.face && h.n.y > 0.6) pts.push(h); }
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const c = w.cell(x + a, z + b); if (w.reach[c]) cells.push(c); }
      return { x, z, r, y: w.navY[w.cell(x, z)], pts, cells, own: 0, f: [0, 0], name: 'AB'[i] };
    }); this.zoneU();
  }
  // Claiming takes 70% of a zone; in overtime that eases to 52% so it can't stall forever.
  need() { return this.ot ? Math.max(0.52, 0.7 - this.otT * 0.004) : 0.7; }
  update(dt) {
    this.t -= dt; if (this.t > 0) return null; this.t = 0.2; const need = this.need(); let win = 0;
    for (const z of this.z) {
      let a = 0, b = 0; for (const h of z.pts) { const o = this.g.world.owner(h.face, h.l); if (o === 1) a++; else if (o === 2) b++; }
      z.f = [a / z.pts.length, b / z.pts.length]; const c = z.f[0] >= need ? 1 : z.f[1] >= need ? 2 : 0;
      if (c && c !== z.own) { z.own = c; if (this.ot) win ||= c; }
    }
    return win ? this.end(win) : null;
  }
  score(t) { return this.z.filter((z) => z.own === t).length; }
  end(w) { const n = (t) => `${this.score(t)} zone${this.score(t) === 1 ? '' : 's'}`; return this.result(w, this.score(1), this.score(2), n(1), n(2)); }
  timeUp() { const [a, b] = this.z; return a.own && a.own === b.own ? this.end(a.own) : null; }
  otText() { return 'Next zone claimed wins'; }
  state() { return this.z.flatMap((z) => [z.own, +z.f[0].toFixed(2), +z.f[1].toFixed(2)]); }
  apply(s) { this.z.forEach((z, i) => { z.own = s[i * 3]; z.f = [s[i * 3 + 1], s[i * 3 + 2]]; }); }
  zoneU() { this.z.forEach((z, i) => this.g.setZone(i, z.x, z.z, z.r, z.own)); }
  notice() { this.z.forEach((z, i) => { if (z.own === this.prev[i]) return; this.prev[i] = z.own; this.zoneU(); const ours = z.own === this.g.me; this.g.hud.banner(ours ? `Zone ${z.name} is ours` : `They took zone ${z.name}`, 1500); this.g.audio.play(ours ? 'ready' : 'end'); }); }
  markers() { return this.z.map((z) => ({ p: [z.x, z.y + 3, z.z], label: z.name, team: z.own, fill: z.f.map((f) => Math.min(100, pct(f / this.need()))) })); }
  goal(bot) {
    const w = this.g.world, a = bot.a, t = a.team, d = (z) => Math.hypot(z.x - a.pos.x, z.z - a.pos.z), near = this.z.filter((z) => z.own !== t || z.f[2 - t] > 0.12).sort((p, q) => d(p) - d(q));
    if (!near.length || Math.random() < 0.2) return null; const z = near[a.slot % 2 ? near.length - 1 : 0], c = z.cells.filter((q) => w.cellOwner(q) !== t), L = c.length ? c : z.cells; return L[(Math.random() * L.length) | 0];
  }
}
class Relic extends Mode {
  constructor(g, id) {
    super(g, id); const A = g.world.arena; this.home = new THREE.Vector3(...A.relic); this.p = this.home.clone(); this.by = -1; this.prev = -1; this.idle = -9.4; this.pour = 0; /* locked for the first 10 seconds */ this.best = [0, 0];
    this.goals = [null, new THREE.Vector3(...A.goal), new THREE.Vector3(-A.goal[0], A.goal[1], -A.goal[2])]; // indexed by the team that delivers there
    this.field = [null, g.world.distances(this.goals[1]), g.world.distances(this.goals[2])]; this.d0 = [0, 1, 2].map((t) => (t ? this.field[t][g.world.cell(0, 0)] : 0));
    for (const t of [1, 2]) g.setZone(t + 1, this.goals[t].x, this.goals[t].z, 2.2, t);
    this.grp = new THREE.Group(); g.scene.add(this.grp); this.mill = g.makeMill(); this.grp.add(this.mill);
    const beam = (c, r, h) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); this.grp.add(m); return m; };
    this.beam = beam(0xffc93c, 0.5, 14);
    for (const t of [1, 2]) { beam(g.fx.color(t), 1.5, 6).position.copy(this.goals[t]); const pot = g.makePot(g.fx.color(t)); pot.position.copy(this.goals[t]); this.grp.add(pot); }
  }
  dispose() { this.g.scene.remove(this.grp); }
  // Pots stay shut for the first 45 seconds, so an opening rush can't end the match.
  get sealed() { return this.g.time > MODES.relic.time - 45; }
  carrier() { return this.by >= 0 ? this.g.actors[this.by] : null; }
  update(dt) {
    const g = this.g, c = this.carrier();
    if (!c || c.dead) this.pour = 0;
    if (c?.dead) { this.by = -1; this.idle = 0; const h = g.world.raycast({ x: c.pos.x, y: c.pos.y + 0.6, z: c.pos.z }, { x: 0, y: -1, z: 0 }); this.p.set(c.pos.x, h ? h.p.y : 0, c.pos.z); } else if (c) {
      this.p.copy(c.pos); const t = c.team, d = this.field[t][g.world.cell(c.pos.x, c.pos.z)]; if (d < 1e8) this.best[t - 1] = Math.max(this.best[t - 1], Math.min(0.99, 1 - d / this.d0[t]));
      if (!this.sealed && Math.hypot(c.pos.x - this.goals[t].x, c.pos.z - this.goals[t].z) < 2.2 && c.pos.y < 3) { this.pour += dt / 2.6; if (this.pour >= 1) { this.best[t - 1] = 1; return this.end(); } } else this.pour = 0;
    } else {
      this.idle += dt; if (this.idle > 14 && this.p.distanceTo(this.home) > 1) { this.p.copy(this.home); this.idle = 0; }
      if (this.idle > 0.6) for (const a of g.actors) if (!a.dead && !a.sq && a.pos.distanceTo(this.p) < 1.5) { this.by = a.id; break; }
    }
    if (this.last) { const k = this.carrier(); if (!k || k.team === this.lead()) return this.end(); } else if (this.ot && this.lead()) return this.end();
    return null;
  }
  lead() { const [a, b] = this.best; return Math.abs(a - b) < 0.005 ? 0 : a > b ? 1 : 2; }
  end() { const [a, b] = this.best, s = (v) => (v >= 1 ? 'Delivered!' : pct(v) + '%'); return this.result(this.lead() || 1, a, b, s(a), s(b)); }
  // The trailing team gets to finish a run already in progress.
  timeUp() { const L = this.lead(), c = this.carrier(); if (!L) return null; if (c && c.team !== L) { this.last = true; return null; } return this.end(); }
  otText() { return this.last ? 'Last run!' : 'Tied! Next to push further wins'; }
  score(t) { return pct(this.best[t - 1]) + '%'; }
  state() { return [this.by, +this.p.x.toFixed(2), +this.p.y.toFixed(2), +this.p.z.toFixed(2), +this.best[0].toFixed(4), +this.best[1].toFixed(4), +this.pour.toFixed(2)]; }
  apply(s) { this.by = s[0]; this.pour = s[6]; this.p.set(s[1], s[2], s[3]); this.best = [s[4], s[5]]; }
  notice() {
    const g = this.g, c = this.carrier(); for (const a of g.actors) a.setRelic(a.id === this.by && !a.dead);
    if (this.by !== this.prev) { if (c) { g.hud.banner(c.isPlayer ? 'Run it to their pot!' : c.team === g.me ? `${c.name} has the Mill` : 'They have the Mill!', 1700); g.audio.play(c.team === g.me ? 'ready' : 'end'); } else g.hud.banner('The Mill is loose', 1200); this.prev = this.by; }
    if (this.wasSealed && !this.sealed) { g.hud.banner('The pots are open!', 1800); g.audio.play('go'); } this.wasSealed = this.sealed;
    this.mill.visible = !c; this.mill.position.set(this.p.x, this.p.y + 1.1 + Math.sin(g.t * 2.4) * 0.15, this.p.z); this.mill.rotation.set(0.25, g.t * 1.3, 0); this.beam.position.copy(c ? c.pos : this.p); this.beam.visible = !c?.isPlayer;
  }
  markers() { const c = this.carrier(), g = this.g, q = c ? c.pos : this.p, e = this.goals[g.me], m = [{ p: [e.x, e.y + 3.4, e.z], label: this.sealed ? 'Their pot (sealed)' : 'Their pot', team: g.me }]; if (this.pour > 0 && c) { const f = [0, 0]; f[c.team - 1] = pct(this.pour); if (c.team === g.me) m[0].fill = f; else { const o = this.goals[c.team]; m.push({ p: [o.x, o.y + 3.4, o.z], label: 'Our pot!', team: c.team, fill: f }); } } if (!c?.isPlayer) m.push({ p: [q.x, q.y + 3, q.z], label: 'Mill', team: c ? c.team : 3 }); return m; }
  goal(bot) {
    const w = this.g.world, a = bot.a, c = this.carrier(), at = (p) => w.cell(p.x, p.z); if (c === a) return at(this.goals[a.team]);
    if (!c) return a.slot === 2 && Math.random() < 0.6 ? null : at(this.p); if (c.team !== a.team) return at(c.pos); if (Math.random() < 0.35) return null;
    const f = this.field[a.team]; let k = at(c.pos); for (let i = 0; i < 6; i++) { let b = k; w.neighbors(k, (n) => { if (f[n] < f[b]) b = n; }); k = b; } return k;
  }
}
export const makeMode = (g, id) => new ({ territory: Territory, knockouts: Knockouts, king: King, relic: Relic }[id])(g, id);
