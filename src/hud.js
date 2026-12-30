export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = (id) => document.getElementById(id);
export class Hud {
  constructor(g) { this.g = g; this.mm = $('map'); this.mc = this.mm.getContext('2d'); this.mt = 0; this.cache = {}; this.tags = []; this.marks = []; }
  // Everything on screen is relative to your side: your team is always on the left in color --a.
  rel(t) { return t === this.g.me ? 1 : 2; }
  fit() { const w = this.g.world; this.W = w.hx * 4; this.H = w.hz * 4; this.mm.width = this.W; this.mm.height = this.H; this.img = this.mc.createImageData(this.W, this.H); this.hits = null; this.mm.style.height = (120 * this.H) / this.W + 'px'; }
  set(id, k, v) { const c = id + k; if (this.cache[c] === v) return; this.cache[c] = v; if (k === 'text') $(id).textContent = v; else $(id).style.setProperty(k, v); }
  cls(id, c, on) { const k = id + '.' + c; if (this.cache[k] === on) return; this.cache[k] = on; $(id).classList.toggle(c, on); }
  begin() {
    const g = this.g; $('feed').innerHTML = ''; $('tags').innerHTML = ''; $('marks').innerHTML = ''; this.tags = []; this.marks = []; this.fit();
    for (const t of [1, 2]) { const el = $('team' + this.rel(t)); el.classList.toggle('crispy', t === 2); el.innerHTML = g.actors.filter((a) => a.team === t).map((a) => `<i class="${a.isPlayer ? 'me' : ''}"></i>`).join(''); }
    for (const a of g.actors) if (a.team === g.me && !a.isPlayer) { const e = document.createElement('div'); e.className = 'tag'; e.textContent = a.name; $('tags').append(e); this.tags.push([a, e]); }
  }
  banner(text, ms = 1600) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.style.setProperty('--ms', ms + 'ms'); b.classList.add('show'); }
  hit(kill) { const x = $('mark'); x.className = ''; void x.offsetWidth; x.className = kill ? 'kill' : 'hit'; this.g.audio.play(kill ? 'kill' : 'mark'); }
  empty() { const s = $('soak'); s.classList.remove('shake'); void s.offsetWidth; s.classList.add('shake'); this.g.audio.play('empty'); }
  feed(v, by, how) { const d = document.createElement('div'); d.innerHTML = by ? `<b class="t${this.rel(by.team)}">${esc(by.name)}</b><span>${esc(how)}</span><b class="t${this.rel(v.team)}">${esc(v.name)}</b>` : `<b class="t${this.rel(v.team)}">${esc(v.name)}</b>`; $('feed').prepend(d); setTimeout(() => d.remove(), 5000); while ($('feed').children.length > 4) $('feed').lastChild.remove(); }
  update(dt) {
    const g = this.g, p = g.player, t = Math.max(0, Math.ceil(g.time)); this.set('clock', 'text', g.mode.ot ? 'Overtime' : `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`); this.cls('clock', 'low', t <= 30 || g.mode.ot);
    for (const n of [1, 2]) { const v = g.mode.score(n), id = 'sc' + this.rel(n); this.cls(id, 'on', v !== null); if (v !== null) this.set(id, 'text', String(v)); }
    this.objectives();
    this.set('soak', '--v', p.soak.toFixed(0)); this.set('soakn', 'text', p.soak.toFixed(0)); this.cls('soak', 'low', p.soak < 20); this.set('spec', '--v', (p.special * 100).toFixed(0)); this.cls('spec', 'ready', p.special >= 1);
    if (p.special >= 1 && !this.wasReady) g.audio.play('ready'); this.wasReady = p.special >= 1; this.cls('bomb', 'off', p.soak < 45 || p.bombCool > 0); this.set('score', 'text', String(Math.round(p.score)).padStart(4, '0') + 'p');
    this.set('hurt', 'opacity', p.dead ? '0' : Math.max(0, 1 - p.hp / 90).toFixed(2)); this.cls('dead', 'on', p.dead); if (p.dead) { this.set('deadby', 'text', p.lastBy ? `Splashed by ${p.lastBy.name}` : 'Splashed'); this.set('deadt', 'text', `Back on the board in ${Math.max(1, Math.ceil(p.respawn))}`); }
    this.cls('cross', 'on', !!g.aimFoe); this.cls('cross', 'far', g.aimFar); this.cls('cross', 'hide', p.dead || p.melting); this.set('cross', '--c', p.charge.toFixed(2));
    for (const n of [1, 2]) { const k = g.actors.filter((a) => a.team === n), e = $('team' + this.rel(n)).children; k.forEach((a, i) => { if (e[i] && e[i].dataset.d !== String(a.dead)) { e[i].dataset.d = a.dead; e[i].classList.toggle('out', a.dead); } }); }
    for (const [a, e] of this.tags) { const v = a.chest().setY(a.pos.y + 2.2).project(g.camera), on = !a.dead && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; e.style.opacity = on ? 1 : 0; if (on) e.style.transform = `translate(-50%,-100%) translate(${(v.x * 0.5 + 0.5) * innerWidth}px,${(0.5 - v.y * 0.5) * innerHeight}px)`; }
    this.mt -= dt; if (this.mt <= 0) { this.mt = 0.12; this.map(); }
  }
  // World-space objective markers that cling to the screen edge when off camera.
  objectives() {
    const g = this.g, M = g.mode.markers(), box = $('marks'); while (this.marks.length < M.length) { const e = document.createElement('div'); e.innerHTML = '<b></b><i></i>'; box.append(e); this.marks.push(e); }
    this.marks.forEach((e, i) => { const m = M[i]; e.style.display = m ? '' : 'none'; if (!m) return; const v = g.camera.position.clone().set(...m.p).applyMatrix4(g.camera.matrixWorldInverse), back = v.z > 0; v.applyMatrix4(g.camera.projectionMatrix); let x = back ? -v.x : v.x, y = back ? -1 : v.y; if (back) { const k = 1 / Math.max(0.01, Math.abs(x)); x *= k; }
      x = Math.max(-0.92, Math.min(0.92, x)); y = Math.max(-0.45, Math.min(0.74, y)); const t = m.team === 3 ? 'gold' : m.team ? 't' + this.rel(m.team) : 'free', c = 'mk ' + t; if (e.className !== c) e.className = c; if (e.firstChild.textContent !== m.label) e.firstChild.textContent = m.label;
      e.lastChild.style.display = m.fill ? '' : 'none'; if (m.fill) { e.style.setProperty('--x', m.fill[g.me - 1]); e.style.setProperty('--y', m.fill[2 - g.me]); } e.style.transform = `translate(-50%,-50%) translate(${(x * 0.5 + 0.5) * innerWidth}px,${(0.5 - y * 0.5) * innerHeight}px)`; });
  }
  map() {
    const g = this.g, w = g.world, F = g.me === 2 ? -1 : 1, d = this.img.data, A = g.pair.rgbA, B = g.pair.rgbB;
    if (!this.hits) { this.hits = []; for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) this.hits.push(w.raycast({ x: F * (w.hx - (i + 0.5) / 2), y: 9, z: F * (w.hz - (j + 0.5) / 2) }, { x: 0, y: -1, z: 0 })); }
    this.hits.forEach((h, k) => { const o = h.face ? w.owner(h.face, h.l) : 0, s = 0.78 + Math.min(0.3, h.p.y * 0.075), c = o === 1 ? A : o === 2 ? B : [196, 184, 168]; for (let q = 0; q < 3; q++) d[k * 4 + q] = c[q] * s; d[k * 4 + 3] = 255; });
    const c = this.mc; c.putImageData(this.img, 0, 0);
    for (const a of g.actors) { if (a.dead || (a.team !== g.me && !a.relic && (a.hidden || a.fireT > 1))) continue; const x = (w.hx - F * a.pos.x) * 2, y = (w.hz - F * a.pos.z) * 2, yaw = a.yaw + (F < 0 ? Math.PI : 0); c.fillStyle = '#1c1512'; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); c.fillStyle = a.relic ? '#ffd23f' : a.isPlayer ? '#fff' : a.team === 1 ? g.pair.cssA : g.pair.cssB; c.beginPath(); c.arc(x, y, 2.8, 0, 7); c.fill(); if (a.isPlayer) { c.beginPath(); c.moveTo(x - Math.sin(yaw) * 8, y - Math.cos(yaw) * 8); c.lineTo(x - Math.cos(yaw) * 3, y + Math.sin(yaw) * 3); c.lineTo(x + Math.cos(yaw) * 3, y - Math.sin(yaw) * 3); c.fill(); } }
  }
}
