// Client side of multiplayer. Each client simulates its own tofu; the host also runs bots and rules.
const NET_DT = 0.05, r2 = (v) => Math.round(v * 100) / 100;
export class Net {
  constructor(g) { this.g = g; this.room = null; this.you = 0; this.ev = []; this.acc = 0; this.mAcc = 0; }
  get host() { return !!this.room && this.room.host === this.you; }
  // http:// pages come straight from a local server, so talk to that. Anything else uses the public one.
  static address() {
    if (location.protocol === 'http:') return location.origin; if (__SERVER__) return __SERVER__;
    return location.protocol === 'https:' ? location.origin : 'http://localhost:8080';
  }
  static get remote() { return Net.address().startsWith('https:'); }
  // Free hosting sleeps when idle; a quick request starts waking it before anyone presses a button.
  static wake() { if (Net.remote) fetch(Net.address() + '/health', { mode: 'no-cors' }).catch(() => {}); }
  async connect(name, code, weapon, onWait) {
    const url = Net.address().replace(/^http/, 'ws'), wait = Net.remote ? 100000 : 5000, end = performance.now() + wait, slow = setTimeout(() => { if (!this.left) onWait?.(); }, 2500);
    try {
      for (;;) {
        const left = end - performance.now(), r = await this.attempt(url, name, code, weapon, Math.min(left, 30000)); if (r === 'ok') return; if (r !== 'down') throw new Error(r);
        if (this.left) throw new Error(''); if (wait <= 5000) throw new Error('No server found. Start it with "npm run server", then try again.');
        if (end - performance.now() < 3000) throw new Error("The server isn't answering. Try again in a minute."); await new Promise((k) => setTimeout(k, 2000)); if (this.left) throw new Error('');
      }
    } finally { clearTimeout(slow); }
  }
  // One try: resolves 'ok', 'down' (nothing there yet), or the server's reason for saying no.
  attempt(url, name, code, weapon, ms) {
    return new Promise((done) => {
      const ws = (this.ws = new WebSocket(url)); let joined = false; const t = setTimeout(() => ws.close(), ms);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name, code, weapon }));
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data); if (m.t === 'err') { clearTimeout(t); this.left = true; ws.close(); return done(m.m); }
        if (m.t === 'room' && !joined) { joined = true; clearTimeout(t); } this.on(m); if (joined) done('ok');
      };
      ws.onclose = () => { clearTimeout(t); if (!joined) done('down'); else if (!this.left) this.g.netLost(); };
    });
  }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  leave() { this.left = true; this.ws?.close(); }
  emit(...e) { if (this.g.live) this.ev.push(e); }
  on(m) {
    const g = this.g; if (this.left) return;
    if (m.t === 'room') { this.room = m; this.you = m.you; g.onRoom(m); } else if (m.t === 'start') g.begin(m.cfg);
    else if (m.t === 'end') g.endMatch(m.o); else if (m.t === 'm') g.onModeState(m.s); else if (m.t === 'u') this.update(m);
  }
  update(m) {
    const g = this.g; if (!g.live) return; const A = g.actors, fx = g.fx, now = performance.now();
    for (const s of m.s || []) { const a = A[s[0]]; if (a && !a.local && a.owner === m.from) a.push(s, now); }
    for (const e of m.e || []) {
      const [k, id] = e, a = A[id]; if (!a) continue;
      if (k === 's') fx.applySplat(e[2], e[3], e[4], e[5], a, e[6]); else if (k === 'f') fx.fire(a, fx.vec(e, 2), fx.vec(e, 5), e[8], e[9], e[10], false);
      else if (k === 'b') fx.addBomb(a, e[2], fx.vec(e, 3), fx.vec(e, 6), false); else if (k === 'x') fx.boom(fx.vec(e, 3), a, e[6], e[7], e[2]);
      else if (k === 'h') { if (a.local) a.hurt(e[2], A[e[3]], e[4], true); } else if (k === 'k' && !a.local) a.die(A[e[2]], e[3]);
    }
  }
  tick(dt) {
    this.acc += dt; if (this.acc < NET_DT) return; this.acc %= NET_DT; const g = this.g; if (!g.live) { this.ev.length = 0; return; }
    this.send({ t: 'u', s: g.actors.filter((a) => a.local).map((a) => a.pack(r2)), e: this.ev }); this.ev = [];
    this.mAcc += NET_DT; if (this.host && this.mAcc >= 0.15) { this.mAcc = 0; this.send({ t: 'm', s: [r2(g.time), g.mode.ot ? 1 : 0, g.mode.last ? 1 : 0, ...g.mode.state()] }); }
  }
}
