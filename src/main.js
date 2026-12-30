import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
import { World } from './world.js';
import { U, PAIRS, noiseTexture, levelMaterial, buildSky, buildScenery } from './look.js';
import { Actor, WEAPONS, makeMill } from './actor.js';
import { ARENAS } from './arenas.js';
import { MODES, makeMode } from './modes.js';
import { Net } from './net.js';
import { FX } from './fx.js';
import { Bot, LEVELS } from './bot.js';
import { Audio } from './audio.js';
import { Hud, esc } from './hud.js';

const $ = (id) => document.getElementById(id), V = THREE.Vector3;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const DEBUG = location.hash.includes('debug');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('curd:' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('curd:' + k, JSON.stringify(v)); } catch { /* storage blocked */ } } };

class Game {
  constructor() {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(68, 1, 0.1, 900);
    U.uNoise.value = noiseTexture(); const sun = new V(-34, 44, -22);
    const L = new THREE.DirectionalLight(0xffe4c0, 2.0); L.position.copy(sun).multiplyScalar(1.7); L.castShadow = true; L.shadow.mapSize.set(4096, 4096); Object.assign(L.shadow.camera, { left: -56, right: 56, top: 44, bottom: -44, near: 5, far: 180 }); L.shadow.bias = -0.0004; L.shadow.normalBias = 0.05; this.scene.add(L); this.sun = L; const hemi = new THREE.HemisphereLight(0xcfe0ff, 0xe0a070, 0.3); this.scene.add(hemi); this.theme = buildSky(this.scene, r, sun, L, hemi);
    this.scenery = buildScenery(this.scene); this.worlds = {}; this.actors = []; this.bots = []; this.me = 1; this.t = 0; this.net = null; this.mode = null;
    this.audio = new Audio(this); this.fx = new FX(this); this.setPair(PAIRS[0]); this.hud = new Hud(this);
    this.opt = { weapon: store.get('weapon', 'squeeze'), mode: store.get('mode', 'territory'), arena: store.get('arena', 'tray'), name: store.get('name', ''), level: store.get('level', 'medium'), sens: store.get('sens', 1), vol: store.get('vol', 0.7), music: store.get('music', 0.5), quality: store.get('quality', 'high'), invert: store.get('invert', false) };
    for (const [k, T, d] of [['weapon', WEAPONS, 'squeeze'], ['mode', MODES, 'territory'], ['arena', ARENAS, 'tray'], ['level', LEVELS, 'medium']]) if (!Object.hasOwn(T, this.opt[k])) this.opt[k] = d;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.comp = new EffectComposer(r, rt); this.comp.addPass(new RenderPass(this.scene, this.camera)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.16, 0.35, 1.25); this.comp.addPass(this.bloom); this.comp.addPass(new OutputPass());
    this.keys = {}; this.shakeV = 0; this.fov = 68; this.camH = 1.7; this.view = { yaw: 0, pitch: 0 }; this.bindInput(); this.bindMenu(); this.resize(); addEventListener('resize', () => this.resize());
    this.toMenu(); r.compile(this.scene, this.camera); this.prev = performance.now(); r.setAnimationLoop((n) => this.frame(n)); this.keepAlive(); $('loading').classList.add('gone');
  }
  setPair(p) { this.pair = p; const css = (h) => '#' + h.toString(16).padStart(6, '0'), rgb = (h) => [h >> 16, (h >> 8) & 255, h & 255]; p.cssA = css(p.a); p.cssB = css(p.b); p.rgbA = rgb(p.a); p.rgbB = rgb(p.b); U.uA.value.set(p.a); U.uB.value.set(p.b); const st = document.documentElement.style, f = this.me === 2; st.setProperty('--a', f ? p.cssB : p.cssA); st.setProperty('--b', f ? p.cssA : p.cssB); this.scenery.recolor(p.a, p.b); }
  resize() { const q = this.opt.quality; const pr = Math.min(devicePixelRatio, q === 'high' ? 1.5 : q === 'medium' ? 1 : 0.75); this.renderer.setPixelRatio(pr); this.renderer.setSize(innerWidth, innerHeight, false); this.comp.setPixelRatio(pr); this.comp.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); const s = q === 'high' ? 4096 : 2048; if (this.sun.shadow.mapSize.x !== s) { this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }

  setWorld(id) {
    if (this.world?.id === id) return; if (this.level) this.scene.remove(this.level);
    if (!this.worlds[id]) { const w = new World(id), mesh = new THREE.Mesh(w.buildGeometry(), levelMaterial(w)); mesh.castShadow = mesh.receiveShadow = true; this.worlds[id] = { w, mesh }; }
    this.world = this.worlds[id].w; this.level = this.worlds[id].mesh; this.scene.add(this.level); const t = this.theme(this.world.arena.theme); this.scenery.fit(this.world.hz, t.lamp);
  }
  setZone(i, x, z, r, own) { U.uZone.value[i].set(x, z, r, own + 1); }
  makeMill() { const m = makeMill(); m.scale.setScalar(1.25); return m; }
  makePot(c) { const g = new THREE.Group(), iron = new THREE.MeshStandardMaterial({ color: 0x2b2b31, roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide }), pot = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.02], [1, 0.02], [1.25, 0.3], [1.3, 0.85], [1.42, 0.9], [1.2, 0.9], [1.12, 0.35]].map((p) => new THREE.Vector2(...p)), 40), iron), soup = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: c, roughness: 0.1 })); soup.position.y = 0.72; pot.castShadow = true; g.add(pot, soup); for (const x of [-1.5, 1.5]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.07, 8, 20), iron); h.position.set(x, 0.75, 0); g.add(h); } return g; }

  // ---- match flow ----
  get isHost() { return !this.net || this.net.host; }
  get live() { return this.state === 'play' || this.state === 'count'; }
  // Describes a whole match: everyone builds the same thing from it.
  makeCfg(players, set, host) {
    const names = [['Silky', 'Momo', 'Yuba', 'Soba'], ['Agé', 'Crunch', 'Panko', 'Tempu']], ws = Object.keys(WEAPONS), roster = [], off = (Math.random() * ws.length) | 0;
    const size = Math.max(4, ...[1, 2].map((t) => players.filter((p) => p.team === t).length));
    for (const team of [1, 2]) { const hs = players.filter((p) => p.team === team).slice(0, 4); for (let i = 0; i < (set.bots ? size : hs.length); i++) { const h = hs[i]; roster.push(h ? { team, slot: i, name: h.name, weapon: h.weapon, owner: h.id } : { team, slot: i, name: names[team - 1][i], weapon: ws[(off + roster.length * 2) % ws.length], owner: host, bot: 1 }); } }
    return { mode: set.mode, arena: set.arena, level: set.level, pair: (Math.random() * PAIRS.length) | 0, roster };
  }
  build(cfg, you) {
    this.mode?.dispose(); this.mode = null; for (const a of this.actors) this.scene.remove(a.root, a.puddle); this.fx.clear(); for (let i = 0; i < 4; i++) this.setZone(i, 0, 0, 0, -1);
    this.setWorld(Object.hasOwn(ARENAS, cfg.arena) ? cfg.arena : 'tray'); this.world.clearPaint(); this.actors = []; this.bots = []; this.level_ = LEVELS[cfg.level] || LEVELS.medium;
    const mine = cfg.roster.find((r) => !r.bot && r.owner === you); this.me = mine ? mine.team : 1; this.setPair(PAIRS[cfg.pair] || PAIRS[0]);
    cfg.roster.slice(0, 8).forEach((r, id) => {
      const a = new Actor(this, { id, team: r.team === 2 ? 2 : 1, name: r === mine ? 'You' : String(r.name).slice(0, 14), weapon: Object.hasOwn(WEAPONS, r.weapon) ? r.weapon : 'squeeze', topping: (r.team - 1) * 3 + r.slot, isPlayer: r === mine, owner: r.owner, local: r.owner === you, isBot: !!r.bot }); a.spawn(r.slot); this.actors.push(a);
      if (r === mine) this.player = a; if (r.bot && a.local) this.addBot(a);
    });
    this.over = false; this.paused = false; this.mode = makeMode(this, Object.hasOwn(MODES, cfg.mode) ? cfg.mode : 'territory'); this.time = MODES[this.mode.id].time; this.otShown = false; this.hud.cache = {}; this.hud.hits = null;
  }
  addBot(a) { this.bots.push(new Bot(a, a.team === this.me && !this.net ? LEVELS.medium : this.level_)); }
  show(id) { for (const s of ['menu', 'online', 'pause', 'result']) $(s).classList.toggle('on', s === id); $('hud').classList.toggle('on', this.live); }
  toMenu(msg) {
    if (this.net) { this.net.leave(); this.net = null; } this.clearEnd(); document.exitPointerLock?.(); this.state = 'menu'; this.build(this.makeCfg([], { mode: 'territory', arena: this.opt.arena, level: 'medium', bots: true }, 0), 0); this.player = this.actors[1]; this.time = 999; this.show('menu'); this.toast(msg || '');
  }
  toast(m) { $('toast').textContent = m; $('toast').classList.toggle('on', !!m); clearTimeout(this.tt); if (m) this.tt = setTimeout(() => $('toast').classList.remove('on'), 5000); }
  startMatch() { this.last = { set: { mode: this.opt.mode, arena: this.opt.arena, level: this.opt.level, bots: true } }; this.begin(this.makeCfg([{ id: 0, team: 1, name: 'You', weapon: this.opt.weapon }], this.last.set, 0)); }
  begin(cfg) {
    if (!cfg || !Array.isArray(cfg.roster) || !cfg.roster.length) return; const you = this.net ? this.net.you : 0; if (!cfg.roster.some((r) => !r.bot && r.owner === you)) return;
    this.clearEnd(); this.audio.duck(false); this.state = 'count'; this.build(cfg, you); this.count = 3.6; this.shown = 4; this.view = { yaw: this.me === 1 ? 0 : Math.PI, pitch: -0.12 }; this.camH = 1.7; this.camY = undefined; this.keys = {}; this.show(null); this.hud.begin(); this.hud.banner(MODES[this.mode.id].name, 1500); this.lock(); this.prev = performance.now();
  }
  finish(o) { if (this.net) this.net.send({ t: 'end', o }); else this.endMatch(o); }

  // ---- online ----
  async goOnline(code) {
    const err = $('oerr'); err.textContent = ''; err.classList.remove('info'); const name = $('oname').value.trim() || 'Tofu'; this.opt.name = $('oname').value.trim(); store.set('name', this.opt.name); if (code !== null && !/^[a-z]{4}$/i.test(code)) { err.textContent = 'Room codes are four letters.'; return; }
    for (const b of ['ocreate', 'ojoin']) $(b).disabled = true; const n = new Net(this); this.net = n; try { await n.connect(name, code, this.opt.weapon, () => { err.classList.add('info'); err.textContent = 'Waking up the server. This can take about a minute.'; }); } catch (e) { if (this.net === n) this.net = null; err.classList.remove('info'); err.textContent = e.message; } for (const b of ['ocreate', 'ojoin']) $(b).disabled = false;
  }
  onRoom(m) {
    const ids = new Set(m.players.map((p) => p.id)); if (this.live) for (const a of this.actors) if (!ids.has(a.owner) || (a.isBot && a.owner !== m.host)) { a.owner = m.host; if (m.host === m.you && !a.local) { a.local = true; a.isBot = true; a.buf = []; a.sq = null; if (a.dead) a.respawn = 3; this.addBot(a); } }
    this.lobby(m); if (this.state === 'menu') this.show('online');
  }
  lobby(m) {
    const host = m.host === m.you, me = m.players.find((p) => p.id === m.you), S = m.set, opt = (T, v) => Object.entries(T).map(([k, x]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${x.name || k[0].toUpperCase() + k.slice(1)}</option>`).join('');
    $('ojoinbox').hidden = true; $('olobby').hidden = false; $('ocode').textContent = m.code;
    for (const t of [1, 2]) $('ot' + t).innerHTML = `<h3>${t === 1 ? 'Silken' : 'Crispy'}</h3>` + m.players.filter((p) => p.team === t).map((p) => `<div class="${p.id === m.you ? 'me' : ''}"><b>${esc(p.name)}</b><span>${esc(WEAPONS[p.weapon]?.name || '')}${p.id === m.host ? ', host' : ''}</span></div>`).join('') + (me.team !== t && m.state === 'lobby' ? `<button data-team="${t}">Join this team</button>` : '');
    $('oweapon').innerHTML = opt(WEAPONS, me.weapon); $('omode').innerHTML = opt(MODES, S.mode); $('oarena').innerHTML = opt(ARENAS, S.arena); $('olevel').innerHTML = opt(LEVELS, S.level); $('obots').checked = S.bots; for (const k of ['omode', 'oarena', 'olevel', 'obots']) $(k).disabled = !host;
    const both = [1, 2].every((t) => m.players.some((p) => p.team === t)); $('ostart').hidden = !host; $('ostart').disabled = m.state !== 'lobby' || (!S.bots && !both); $('ohint').textContent = m.state === 'play' ? 'A match is running. You can join the next one.' : !host ? 'Waiting for the host to start.' : !S.bots && !both ? 'Without bots, both teams need a player.' : 'Friends can join with the code above.';
  }
  onModeState(s) { if (this.isHost || !this.live || !Array.isArray(s)) return; if (this.state === 'play') this.time = Math.abs(this.time - s[0]) > 0.4 ? s[0] : this.time + (s[0] - this.time) * 0.1; this.mode.ot = !!s[1]; this.mode.last = !!s[2]; this.mode.apply(s.slice(3)); }
  netLost() { this.net = null; this.toMenu('Lost the connection to the server.'); }

  // ---- the finale: slow-mo, tug of war, silence, slam, party ----
  endMatch(o) {
    if (!this.live) return; this.state = 'end'; this.over = true; this.endT = 0; this.cue = 0; this.o = o; this.paused = false; this.keys = {}; this.show(null); document.exitPointerLock?.(); this.audio.duck(true); this.hud.banner('Time!', 1500); this.audio.play('end');
    for (const b of this.fx.bombs) this.scene.remove(b.m); this.fx.bombs.length = 0; $('hud').classList.add('on', 'fin');
    const a = this.me === 1 ? o.fa : o.fb, b = this.me === 1 ? o.fb : o.fa, share = a + b > 0 ? a / (a + b) : 0.5; this.final = Math.max(6, Math.min(94, share * 100)); this.won = o.w === this.me; this.bound = 50; this.bv = 0;
    // Never let the bar contradict the winner on a hair-thin result.
    this.final = this.won ? Math.max(51.5, this.final) : Math.min(48.5, this.final); $('tn1').textContent = $('tn2').textContent = '?'; $('tl1').textContent = this.me === 1 ? this.pair.an : this.pair.bn; $('tl2').textContent = this.me === 1 ? this.pair.bn : this.pair.an; $('tally').className = ''; $('tally').style.setProperty('--l', 0); $('tally').style.setProperty('--r', 0);
  }
  clearEnd() { $('tally').className = ''; $('wipe').className = ''; $('hud').classList.remove('fin'); $('result').classList.remove('on'); $('stamp').className = ''; for (const a of this.actors) a.party = false; }
  skip() { if (this.state !== 'end') return; if (this.endT > 2.2 && this.endT < 6.7) this.endT = 6.7; else if (this.endT > 7.3 && this.endT < 9) this.endT = 9; }
  cueAt(n, t, fn) { if (this.cue === n && this.endT >= t) { this.cue++; fn(); } }
  endStep(dt) {
    const T = (this.endT += dt), A = this.audio, tl = $('tally'), cam = this.camera, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.cueAt(0, 1.35, () => { $('wipe').className = 'in'; });
    this.cueAt(1, 1.75, () => { $('wipe').className = 'out'; $('hud').classList.remove('on', 'fin'); tl.className = 'on'; this.shot = 'map'; for (const a of this.actors) a.root.visible = a.puddle.visible = false; });
    this.cueAt(2, 3.2, () => { A.play('thump'); this.shakeV = 0.5; tl.classList.add('clash'); A.play('rise'); this.roll = 0; });
    this.cueAt(3, 5.6, () => { tl.classList.add('hush'); A.play('thump'); });
    this.cueAt(4, 6.2, () => A.play('thump'));
    this.cueAt(5, 6.7, () => { this.cue = 6; tl.classList.remove('hush'); tl.classList.add('slam', this.won ? 'win' : 'loss'); A.play('reveal'); this.shakeV = 1.2; this.bv = (this.final - 50) * 16; $('tn1').textContent = this.me === 1 ? this.o.la : this.o.lb; $('tn2').textContent = this.me === 1 ? this.o.lb : this.o.la; });
    this.cueAt(6, 9, () => { $('wipe').className = 'in'; });
    this.cueAt(7, 9.4, () => { $('wipe').className = 'out'; tl.className = ''; this.podium(); this.shot = 'podium'; });
    this.cueAt(8, 9.75, () => { $('stamp').textContent = this.won ? 'Delicious victory!' : 'Left on the plate'; $('stamp').className = 'on ' + (this.won ? 'win' : 'loss'); A.play('thump'); A.play(this.won ? 'win' : 'lose'); this.shakeV = 0.5; });
    this.cueAt(9, 10.9, () => { this.results(); A.duck(false); });
    // the tug of war itself
    if (T > 1.75 && T < 9.4) {
      let l, r; if (T < 3.2) { const k = Math.min(1, (T - 1.95) / 1.25); l = r = 50 * Math.max(0, k) ** 2.2; } else {
        if (T < 5.6) { const u = (T - 3.2) / 2.4, lean = this.won ? -1 : 1; this.bound = 50 + Math.sin(T * 5.2) * (2 + u * 7) + lean * Math.sin(u * Math.PI) * 7 + (Math.random() - 0.5) * 1.6; this.roll -= dt; if (this.roll <= 0) { A.play('roll'); this.roll = 0.15 - u * 0.095; } this.shakeV = Math.max(this.shakeV, u * 0.16); } else if (T < 6.7) this.bound += (50 - this.bound) * (1 - Math.exp(-9 * dt)) + (Math.random() - 0.5) * 0.35; else { this.bv += ((this.final - this.bound) * 190 - this.bv * 15) * dt; this.bound += this.bv * dt; }
        l = this.bound; r = 100 - this.bound;
      } tl.style.setProperty('--l', l.toFixed(2)); tl.style.setProperty('--r', r.toFixed(2));
    }
    this.shakeV = damp(this.shakeV, 0, 5, dt); const q = calm ? 0 : this.shakeV, j = () => (Math.random() - 0.5) * q;
    if (this.shot === 'map' && T < 9.4) { const w = this.world, h = Math.max(w.hz * 2.15 / cam.aspect, w.hx * 2.6) * 1.55, z = 1 - 0.16 * THREE.MathUtils.smoothstep(T, 1.75, 6.7); cam.fov = 40; cam.up.set(this.me === 1 ? 1 : -1, 0, 0); cam.position.set(j() * 1.6, h * z, j() * 1.6); cam.lookAt(cam.position.x + (this.me === 1 ? -5 : 5) * z, 0, cam.position.z); cam.updateProjectionMatrix(); } else if (this.shot === 'podium') {
      const u = T - 9.4, b = this.base, e = 1 - Math.exp(-u * 1.6), a = 0.3 + Math.sin(u * 0.25) * 0.22; cam.fov = 46; cam.up.set(0, 1, 0); const D = 11 - 3.6 * e; cam.position.set(Math.sin(a) * D + j() * 0.3, b + 1.5 + (1 - e) * 2.4 + j() * 0.3, Math.cos(a) * D); const wide = cam.aspect > 1.25 && this.cue > 9 ? 1 : 0; this.pan = damp(this.pan || 0, wide, 3, dt); cam.lookAt(Math.cos(a) * 2.3 * this.pan, b + 1.2, -Math.sin(a) * 2.3 * this.pan); cam.updateProjectionMatrix();
      for (const p of this.actors) if (p.party) { const hop = Math.abs(Math.sin(u * 5.2 + p.slot * 0.9)), was = p.hop || 0; p.pos.y = b + hop * 0.75; if (hop > was && !p.rose) { p.wobV -= 7; p.rose = true; } if (hop < was) p.rose = false; p.hop = hop; p.vel.set(0, 0, 0); p.yaw = a + Math.sin(u * 2.6 + p.slot) * 0.35; }
      this.fount = (this.fount || 0) - dt; if (this.fount <= 0) { this.fount = 0.12; const s = Math.random() < 0.5 ? -1 : 1; for (let i = 0; i < 5; i++) this.fx.drop(new V(s * 4.4, b, -1.2), new V(-s * Math.random() * 2.5, 9 + Math.random() * 5, (Math.random() - 0.5) * 3), this.o.w, 0.08 + Math.random() * 0.14, 1.6); }
    } else { this.viewCamera(dt * 0.3); }
  }
  podium() {
    this.fx.clear(); this.mode.dispose(); this.base = this.world.navY[this.world.cell(0.01, 0.01)]; this.pan = 0; let n = 0; const W = this.actors.filter((a) => a.team === this.o.w);
    for (const a of this.actors) { a.setRelic(false); a.puddle.visible = false; a.party = a.team === this.o.w; if (!a.party) { a.dead = true; a.root.visible = false; continue; } a.dead = a.melting = false; a.melted = 0; a.wall = a.sq = null; a.grounded = true; a.shield = 0; a.hp = a.soak = 100; a.charge = 0; a.fireT = 0; a.pitch = 0.5; const k = n++ - (W.length - 1) / 2; a.pos.set(k * 1.42, this.base, -Math.abs(k) * 0.35); a.bodyYaw = a.yaw = 0.3; }
  }
  results() {
    const R = (t) => (t === this.me ? 1 : 2), o = this.o; $('rs1').textContent = this.me === 1 ? o.la : o.lb; $('rs2').textContent = this.me === 1 ? o.lb : o.la; $('rmode').textContent = `${MODES[this.mode.id].name}, ${this.world.arena.name}`;
    const best = [...this.actors].sort((a, b) => b.kills * 220 + b.score - a.kills * 220 - a.score)[0];
    $('rtable').innerHTML = '<tr><th>Tofu</th><th>Weapon</th><th>Knockouts</th><th>Outs</th><th>Sauce</th></tr>' + [...this.actors].sort((p, q) => R(p.team) - R(q.team) || q.score - p.score).map((p, i) => `<tr style="--i:${i}" class="t${R(p.team)} ${p.isPlayer ? 'me' : ''}"><td>${esc(p.name)}${p === best ? '<em>Top tofu</em>' : ''}</td><td>${WEAPONS[p.weapon].name}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${Math.round(p.score)}p</td></tr>`).join('');
    $('again').textContent = this.net ? 'Back to room' : 'Play again'; $('tomenu').textContent = this.net ? 'Leave room' : 'Main menu'; this.show('result');
  }
  pause(on) { if (this.state !== 'play' && this.state !== 'count') return; this.paused = on; $('ptitle').textContent = this.net ? 'Menu' : 'Paused'; this.show(on ? 'pause' : null); if (on) { document.exitPointerLock?.(); this.keys = {}; } else this.lock(); }
  lock() { if (DEBUG) return; try { const p = $('view').requestPointerLock(); p?.catch?.(() => {}); } catch { /* falls back to unlocked mouse-look */ } }

  // ---- events ----
  onKill(v, by, how) { if (this.state === 'menu') return; this.hud.feed(v, by, how); if (by?.isPlayer) this.hud.banner(`Splashed ${v.name}!`, 1100); }
  onSpecial(a) { if (a.isPlayer) this.hud.banner('The Big Squeeze', 900); }
  onHurt(d) { this.shakeV = Math.min(1, this.shakeV + d * 0.006); }
  shake(p, k) { this.shakeV = Math.min(1.2, this.shakeV + k / (1 + (this.camera.position.distanceTo(p) / 9) ** 2)); }

  bindInput() {
    const live = () => (this.state === 'play' || this.state === 'count') && !this.paused;
    addEventListener('keydown', (e) => { if (this.state === 'end' && ['Space', 'Enter', 'Escape'].includes(e.code) && !$('result').classList.contains('on')) { e.preventDefault(); return this.skip(); } if (e.code === 'Escape' && !document.pointerLockElement && live()) return this.pause(true); if (e.code === 'KeyP' && live()) return this.pause(true); if (!live()) return; this.keys[e.code] = true; if (['Space', 'Tab'].includes(e.code) || e.ctrlKey) e.preventDefault(); if (e.repeat) return; const i = this.player.input; if (e.code === 'Space') i.jump = true; if (e.code === 'KeyE') i.bomb = true; if (e.code === 'KeyQ' || e.code === 'KeyF') i.special = true; });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    $('view').addEventListener('mousedown', (e) => { if (this.state === 'end') return this.skip(); if (!live()) return; if (!document.pointerLockElement) this.lock(); if (e.button === 0) this.keys.M0 = true; if (e.button === 2) this.player.input.bomb = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.keys.M0 = false; }); addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('blur', () => { this.keys = {}; if (live() && !DEBUG) this.pause(true); });
    addEventListener('mousemove', (e) => { if (!live()) return; const s = 0.0023 * this.opt.sens; this.view.yaw -= Math.max(-200, Math.min(200, e.movementX)) * s; this.view.pitch = Math.max(-1.25, Math.min(1.1, this.view.pitch - Math.max(-200, Math.min(200, e.movementY)) * s * (this.opt.invert ? -1 : 1))); });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && live()) this.pause(true); });
  }
  bindMenu() {
    const o = this.opt, bar = (n) => '<u>' + [1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'f' : ''}"></i>`).join('') + '</u>', tap = () => { this.audio.start(); this.audio.play('click'); };
    const draw = () => {
      $('modes').innerHTML = Object.entries(MODES).map(([k, m]) => `<button class="card" data-v="${k}" aria-pressed="${k === o.mode}"><b>${m.name}</b><p>${m.desc}</p></button>`).join(''); $('arenas').innerHTML = Object.entries(ARENAS).map(([k, a]) => `<button data-v="${k}" aria-pressed="${k === o.arena}" title="${a.desc}">${a.name}</button>`).join('');
      $('weapons').innerHTML = Object.entries(WEAPONS).map(([k, w]) => `<button data-v="${k}" aria-pressed="${k === o.weapon}">${w.name}</button>`).join(''); const w = WEAPONS[o.weapon]; $('winfo').innerHTML = `<p>${w.desc}</p><dl><dt>Cover</dt><dd>${bar(w.stats[0])}</dd><dt>Speed</dt><dd>${bar(w.stats[1])}</dd><dt>Reach</dt><dd>${bar(w.stats[2])}</dd></dl>`; $('levels').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === o.level));
    };
    draw(); for (const [id, k] of [['modes', 'mode'], ['arenas', 'arena'], ['weapons', 'weapon'], ['levels', 'level']]) $(id).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; o[k] = b.dataset.v; store.set(k, o[k]); draw(); tap(); $(id).querySelector(`[data-v="${o[k]}"]`)?.focus(); if (k === 'arena') setTimeout(() => this.toMenu(), 30); };
    $('play').onclick = () => { this.audio.start(); this.startMatch(); }; $('again').onclick = () => { if (!this.net) return this.startMatch(); this.roomView(); }; $('resume').onclick = () => this.pause(false); $('quit').onclick = $('tomenu').onclick = () => { this.audio.duck(false); this.toMenu(); };
    $('online_').onclick = () => { tap(); $('oname').value = o.name; $('ojoinbox').hidden = false; $('olobby').hidden = true; $('oerr').textContent = ''; Net.wake(); this.show('online'); }; $('oback').onclick = $('oleave').onclick = () => { tap(); this.toMenu(); };
    $('ocreate').onclick = () => { tap(); this.goOnline(null); }; $('ojoin').onclick = () => { tap(); this.goOnline($('ocodein').value.trim()); }; $('ocodein').onkeydown = (e) => { if (e.key === 'Enter') $('ojoin').click(); };
    $('olobby').addEventListener('click', (e) => { const t = e.target.dataset.team; if (t) this.net?.send({ t: 'me', team: +t }); }); $('oweapon').onchange = (e) => { o.weapon = e.target.value; store.set('weapon', o.weapon); draw(); this.net?.send({ t: 'me', weapon: o.weapon }); };
    for (const k of ['mode', 'arena', 'level']) $('o' + k).onchange = (e) => this.net?.send({ t: 'set', set: { [k]: e.target.value } }); $('obots').onchange = (e) => this.net?.send({ t: 'set', set: { bots: e.target.checked } });
    $('ostart').onclick = () => { const r = this.net?.room; if (r && this.net.host) { this.audio.start(); this.net.send({ t: 'start', cfg: this.makeCfg(r.players, r.set, this.net.you) }); } };
    for (const k of ['sens', 'vol', 'music']) { $(k).value = o[k]; $(k).oninput = (e) => { o[k] = +e.target.value; store.set(k, o[k]); if (k === 'vol') this.audio.setVol(o.vol); if (k === 'music') this.audio.setMusic(o.music); }; } this.audio.vol = o.vol; this.audio.music = o.music;
    $('quality').value = o.quality; $('quality').onchange = (e) => { o.quality = e.target.value; store.set('quality', o.quality); this.resize(); }; $('invert').checked = o.invert; $('invert').onchange = (e) => { o.invert = e.target.checked; store.set('invert', o.invert); };
  }

  roomView() { const n = this.net; this.clearEnd(); this.audio.duck(false); this.state = 'menu'; this.build(this.makeCfg([], { mode: 'territory', arena: n.room.set.arena, level: 'medium', bots: true }, 0), 0); this.player = this.actors[1]; this.time = 999; this.lobby(n.room); this.show('online'); }

  readPlayer(dt) {
    const p = this.player, k = this.keys, i = p.input; let fx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), fz = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), melt = !!(k.ShiftLeft || k.ShiftRight), fire = !!k.M0;
    const gp = navigator.getGamepads?.()[0];
    if (gp) { const dz = (v) => (Math.abs(v) > 0.16 ? v : 0), b = (n) => gp.buttons[n]?.pressed, was = this.gp || {}; fx += dz(gp.axes[0]); fz -= dz(gp.axes[1]); this.view.yaw -= dz(gp.axes[2]) * 3 * dt * this.opt.sens; this.view.pitch = Math.max(-1.25, Math.min(1.1, this.view.pitch - dz(gp.axes[3]) * 2 * dt * this.opt.sens)); melt ||= b(6); fire ||= b(7); if (b(0) && !was.a) i.jump = true; if (b(5) && !was.b) i.bomb = true; if (b(3) && !was.c) i.special = true; this.gp = { a: b(0), b: b(5), c: b(3) }; }
    const s = Math.sin(this.view.yaw), c = Math.cos(this.view.yaw); i.x = s * fz - c * fx; i.z = c * fz + s * fx; i.melt = melt && !fire; i.fire = fire; if (p.special < 1) i.special = false; p.yaw = this.view.yaw; p.pitch = this.view.pitch;
  }
  viewCamera(dt) {
    const p = this.player, v = this.view, cam = this.camera; const low = p.melting; this.camH = damp(this.camH, low ? 1.0 : 1.75, 10, dt); const tgt = new V(p.pos.x, p.pos.y + this.camH, p.pos.z); this.camY = Math.abs((this.camY ?? tgt.y) - tgt.y) > 4 ? tgt.y : damp(this.camY ?? tgt.y, tgt.y, 18, dt); tgt.y = this.camY;
    if (p.dead) { const e = p.lastBy && !p.lastBy.dead ? p.lastBy : p; cam.position.lerp(new V(p.pos.x, p.pos.y + 6, p.pos.z - 6 * Math.cos(v.yaw)), 1 - Math.exp(-3 * dt)); const m = new THREE.Matrix4().lookAt(cam.position, e.chest(), cam.up); cam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), 1 - Math.exp(-6 * dt)); v.yaw = 0; v.pitch = -0.12; return; }
    const cp = Math.cos(v.pitch), f = new V(Math.sin(v.yaw) * cp, Math.sin(v.pitch), Math.cos(v.yaw) * cp), rt = new V(-Math.cos(v.yaw), 0, Math.sin(v.yaw)); const side = new V().copy(rt).multiplyScalar(0.75), h0 = this.world.raycast(tgt, rt, 1.0); if (h0) side.multiplyScalar(Math.max(0, h0.t - 0.25) / 0.75); tgt.add(side);
    const back = f.clone().negate(), want = 4.7, h = this.world.raycast(tgt, back, want + 0.3); let d = h ? Math.max(0.6, h.t - 0.3) : want; this.camD ??= want; this.camD = d < this.camD ? d : damp(this.camD, d, 6, dt); cam.position.copy(tgt).addScaledVector(back, this.camD); if (cam.position.y < 0.25) cam.position.y = 0.25;
    this.shakeV = damp(this.shakeV, 0, 5, dt); const k = this.shakeV * 0.22; cam.position.x += (Math.random() - 0.5) * k; cam.position.y += (Math.random() - 0.5) * k; cam.up.set(0, 1, 0); cam.lookAt(cam.position.clone().add(f));
    this.fov = damp(this.fov, 68 + (p.swimming ? Math.min(12, p.vel.length() * 0.95) : 0) - p.charge * 10, 7, dt); cam.fov = this.fov; cam.updateProjectionMatrix();
    // crosshair -> world target
    const st = cam.position.clone().addScaledVector(f, this.camD + 0.6), hit = this.world.raycast(st, f, 60); let t = hit ? hit.t : 60; this.aimFoe = null; for (const a of this.actors) { if (a.team === this.me || a.dead || a.hidden) continue; const c = a.chest().sub(st), s = c.dot(f); if (s < 0 || s > t) continue; if (c.addScaledVector(f, -s).length() < 0.8) { t = s; this.aimFoe = a; } }
    p.aim.copy(st).addScaledVector(f, Math.max(1.5, t)); this.aimFar = t > p.cfg.range + 1.5; if (this.aimFoe && this.aimFar) this.aimFoe = null; p.root.visible &&= this.camD > 1.3 || this.state === 'end';
  }

  step(dt) {
    this.t += dt; U.uTime.value = this.t; const M = this.mode;
    if (this.state !== 'count' && !this.over) for (const b of this.bots) b.update(dt);
    if (this.state === 'count') { this.count -= dt; const n = Math.ceil(this.count - 0.6); if (n < this.shown) { this.shown = n; if (n > 0) { if (n < 3) this.hud.banner(String(n), 800); this.audio.play('tick'); } else { this.hud.banner('Get saucy!', 1000); this.audio.play('go'); this.state = 'play'; } } }
    if (this.state === 'play') {
      if (!this.paused) this.readPlayer(dt); else Object.assign(this.player.input, { x: 0, z: 0, fire: false, melt: false }); const was = this.time; this.time = Math.max(0, this.time - dt); if (M.ot) M.otT += dt;
      if (was > 30 && this.time <= 30) this.hud.banner('30 seconds left', 2200); if (this.time < 10 && Math.ceil(was) !== Math.ceil(this.time) && this.time > 0) this.audio.play('tick');
      for (const a of this.actors) a.update(dt);
      if (this.isHost && !this.sent) { let o = M.update(dt); if (!o && !M.ot && this.time <= 0) { o = M.timeUp(); if (!o) M.ot = true; } if (o) { this.sent = true; this.finish(o); } }
      if (this.state === 'play') { M.notice(dt); if (M.ot && !this.otShown) { this.otShown = true; this.hud.banner(M.otText?.() || 'Overtime', 2600); this.audio.play('go'); } }
    } else { this.sent = false; if (this.state === 'menu') for (const a of this.actors) a.update(dt); }
    const slow = this.state === 'end' && this.endT < 1.75 ? 0.22 : 1; this.fx.update(dt * slow); for (const a of this.actors) if (this.state !== 'end' || slow < 1 || a.party) a.animate(dt * slow, this.t); this.scenery.update(this.t);
    if (this.state === 'menu') { const a = this.t * 0.07 + 2.4; this.camera.up.set(0, 1, 0); this.camera.position.set(Math.sin(a) * 23, 11 + Math.sin(a * 2) * 1.2, Math.cos(a) * 34); this.camera.fov = 50; this.camera.lookAt(-Math.cos(a) * -7, 0.5, Math.sin(a) * -7); this.camera.updateProjectionMatrix(); if (this.world.counts[1] + this.world.counts[2] > this.world.total * 0.93) this.world.clearPaint(); } else if (this.state === 'end') this.endStep(dt); else { this.viewCamera(dt); this.hud.update(dt); }
    this.net?.tick(dt);
  }
  advance(now, cap) { const dt = Math.min(cap, (now - this.prev) / 1000); this.prev = now; if (this.frozen || (this.paused && !this.net)) return; const n = Math.ceil(dt / 0.034) || 1; for (let i = 0; i < n; i++) this.step(dt / n); }
  // Browsers stop drawing hidden tabs. A worker timer keeps an online match (and the host's bots) running anyway.
  keepAlive() { try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)']))); w.onmessage = () => { if (document.hidden && this.net) this.advance(performance.now(), 0.5); }; } catch { /* workers blocked: hidden tabs will pause */ } }
  frame(now) {
    this.advance(performance.now(), 0.1);
    this.world.upload(this.renderer); if (this.opt.quality === 'low') this.renderer.render(this.scene, this.camera); else this.comp.render(); this.frames = (this.frames || 0) + 1;
  }
}
requestAnimationFrame(() => setTimeout(() => { try { const g = new Game(); if (DEBUG) window.game = g; } catch (e) { console.error(e); $('loading').innerHTML = '<p>Tofu Turf needs WebGL 2. Turn on hardware acceleration in your browser, then reload.</p>'; } }, 30));
