// Tofu Turf room server: serves the game page and relays messages inside rooms.
//   npm run server   -> this computer only (http://localhost:8080)
//   npm run lan      -> also reachable from other devices on your network
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PORT = +process.env.PORT || 8080, HOST = process.argv.includes('--lan') ? '0.0.0.0' : process.env.HOST || '127.0.0.1';
const PAGE = fileURLToPath(new URL('./TofuTurf.html', import.meta.url)), MAX = 8, MAX_ROOMS = 200, BUDGET = 120;
const rooms = new Map();

const web = http.createServer((q, r) => {
  const p = q.url.split('?')[0]; if (p === '/health') return r.end('ok');
  if (p !== '/') { r.writeHead(404); return r.end('Not found'); }
  fs.readFile(PAGE, (e, d) => { if (e) { r.writeHead(500); return r.end('Run "npm run build" first.'); } r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); r.end(d); });
});
const wss = new WebSocketServer({ server: web, maxPayload: 64 * 1024 }); wss.on('error', () => {});
const clean = (s, n = 14) => String(s ?? '').replace(/[^\p{L}\p{N} _.!-]/gu, '').trim().slice(0, n);
const send = (c, o) => { if (c.ws.readyState === 1) c.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
const cast = (room, o, not) => { const s = JSON.stringify(o); for (const c of room.clients.values()) if (c !== not) send(c, s); };
const info = (room) => { for (const c of room.clients.values()) send(c, { t: 'room', code: room.code, you: c.id, host: room.host, state: room.state, set: room.set, players: [...room.clients.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, weapon: p.weapon })) }); };
const newCode = () => { const A = 'BCDFGHJKLMNPQRSTVWXZ'; let s; do s = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); while (rooms.has(s)); return s; };
let nextId = 1;

wss.on('connection', (ws) => {
  const me = { ws, id: nextId++, name: 'Tofu', team: 1, weapon: 'squeeze', room: null, budget: BUDGET }; ws.alive = true;
  ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  ws.on('message', (raw) => {
    if (--me.budget < 0) return; let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return; const room = me.room;
    if (m.t === 'join') {
      if (room) return; me.name = clean(m.name) || 'Tofu'; me.weapon = clean(m.weapon) || 'squeeze'; let R;
      if (m.code) { R = rooms.get(String(m.code).toUpperCase().trim()); if (!R) return send(me, { t: 'err', m: 'No room has that code. Check it and try again.' }); if (R.clients.size >= MAX) return send(me, { t: 'err', m: 'That room is full.' }); } else {
        if (rooms.size >= MAX_ROOMS) return send(me, { t: 'err', m: 'The server is full right now.' });
        R = { code: newCode(), clients: new Map(), host: me.id, state: 'lobby', set: { mode: 'territory', arena: 'tray', level: 'medium', bots: true } }; rooms.set(R.code, R);
      }
      const n = (t) => [...R.clients.values()].filter((c) => c.team === t).length; me.team = n(1) <= n(2) ? 1 : 2; me.room = R; R.clients.set(me.id, me); return info(R);
    }
    if (!room) return; const host = room.host === me.id;
    if (m.t === 'me') { if (m.weapon) me.weapon = clean(m.weapon); if ((m.team === 1 || m.team === 2) && room.state === 'lobby' && [...room.clients.values()].filter((c) => c.team === m.team && c !== me).length < 4) me.team = m.team; info(room); }
    else if (m.t === 'set' && host && m.set && typeof m.set === 'object') { for (const k of ['mode', 'arena', 'level']) if (m.set[k]) room.set[k] = clean(m.set[k]); if (typeof m.set.bots === 'boolean') room.set.bots = m.set.bots; info(room); }
    else if (m.t === 'start' && host && room.state === 'lobby') { room.state = 'play'; info(room); cast(room, { t: 'start', cfg: m.cfg }); }
    else if (m.t === 'end' && host && room.state === 'play') { room.state = 'lobby'; cast(room, { t: 'end', o: m.o }); info(room); }
    else if (m.t === 'm' && host && room.state === 'play') cast(room, { t: 'm', s: m.s }, me);
    else if (m.t === 'u' && room.state === 'play') cast(room, { t: 'u', from: me.id, s: m.s, e: m.e }, me);
  });
  ws.on('close', () => { const R = me.room; if (!R) return; R.clients.delete(me.id); if (!R.clients.size) return rooms.delete(R.code); if (R.host === me.id) R.host = R.clients.keys().next().value; info(R); });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 10000);
setInterval(() => { for (const R of rooms.values()) for (const c of R.clients.values()) c.budget = BUDGET; }, 1000);
web.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is the server already running in another window?` : e.message); process.exit(1); });
web.listen(PORT, HOST, () => {
  console.log(`\n  Tofu Turf server is running.\n\n  On this computer:  http://localhost:${PORT}`);
  if (HOST === '0.0.0.0') for (const l of Object.values(os.networkInterfaces()).flat()) if (l.family === 'IPv4' && !l.internal) console.log(`  On your network:   http://${l.address}:${PORT}`);
  console.log('\n  Leave this window open while you play. Press Ctrl+C to stop.\n');
});
