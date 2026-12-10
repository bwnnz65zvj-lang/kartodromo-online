// Servidor do Kartódromo de São Roque — multiplayer online
// Serve o jogo (public/index.html) e faz a ponte entre os pilotos via WebSocket.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 5;
const PAGE = path.join(__dirname, 'public', 'index.html');

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (url.pathname !== '/' && url.pathname !== '/index.html') { res.writeHead(404); res.end('Não encontrado'); return; }
  fs.stat(PAGE, (err, st) => {
    if (err) { res.writeHead(500); res.end('Jogo não encontrado'); return; }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(PAGE).pipe(res);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });
const rooms = new Map(); // código -> { code, stage, host, players: Map(id -> {id,name,slot,ws}), racing }
let nextId = 1;

function makeCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do { code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join(''); }
  while (rooms.has(code));
  return code;
}
function cleanName(n) {
  return String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Piloto';
}
function cleanToken(t) { return String(t || '').replace(/[^a-z0-9]/gi, '').slice(0, 40) || ('anon' + Math.random()); }
function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function playerList(room) {
  return [...room.players.values()].map(({ id, name, slot }) => ({ id, name, slot }));
}
function broadcast(room, msg, exceptId) {
  const data = JSON.stringify(msg);
  for (const p of room.players.values()) if (p.id !== exceptId && p.ws.readyState === 1) p.ws.send(data);
}
function sendPlayers(room) { broadcast(room, { t: 'players', host: room.host, players: playerList(room) }); }

function pickHost(room) {
  if (room.host || room.players.size === 0) return;
  const first = [...room.players.values()].sort((a, b) => a.slot - b.slot)[0];
  room.host = first.id; room.hostToken = first.token;
}
function addToRoom(ws, room, name) {
  if (room.players.size >= MAX_PLAYERS) { send(ws, { t: 'error', msg: 'Sala cheia (máximo 5 pilotos).' }); return; }
  if (room.deleteTimer) { clearTimeout(room.deleteTimer); room.deleteTimer = null; }
  const used = new Set([...room.players.values()].map(p => p.slot));
  // quem recarregou a página (troca de fase) volta para a mesma vaga do grid
  let slot = room.slots.get(ws.token);
  if (slot === undefined || used.has(slot)) { slot = 0; while (used.has(slot)) slot++; }
  room.slots.set(ws.token, slot);
  const player = { id: ws.id, name: ws.name, slot, ws, token: ws.token };
  room.players.set(ws.id, player);
  if (ws.token && ws.token === room.hostToken) room.host = ws.id;
  else if (!room.host && Date.now() >= room.reloadUntil) { room.host = ws.id; room.hostToken = ws.token; }
  ws.room = room;
  send(ws, { t: 'joined', code: room.code, id: ws.id, stage: room.stage, host: room.host,
    players: playerList(room), racing: room.racing });
  sendPlayers(room);
}
function leave(ws) {
  const room = ws.room; if (!room) return;
  ws.room = null;
  room.players.delete(ws.id);
  if (room.host === ws.id) {
    room.host = null;
    // durante a troca de fase todo mundo recarrega: guarda a vaga de anfitrião por alguns segundos
    if (Date.now() >= room.reloadUntil) pickHost(room);
  }
  if (room.players.size === 0) {
    // sala vazia: espera um pouco antes de apagar (alguém pode estar recarregando)
    room.deleteTimer = setTimeout(() => { if (room.players.size === 0) rooms.delete(room.code); }, 60000);
    return;
  }
  sendPlayers(room);
}

wss.on('connection', ws => {
  ws.id = 'p' + (nextId++);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', data => {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    const room = ws.room;
    switch (m.t) {
      case 's': // posição do kart: repassa para os outros da sala
        if (!room) return;
        broadcast(room, { t: 's', id: ws.id, x: +m.x, z: +m.z, a: +m.a, vx: +m.vx, vz: +m.vz,
          d: +m.d, l: m.l | 0, f: typeof m.f === 'number' ? m.f : null }, ws.id);
        return;
      case 'create': {
        if (room) leave(ws);
        ws.name = cleanName(m.name);
        ws.token = cleanToken(m.token);
        const code = makeCode();
        const created = { code, stage: m.stage === '1' ? '1' : '2', host: null, hostToken: null, players: new Map(),
          slots: new Map(), racing: false, reloadUntil: 0, deleteTimer: null };
        rooms.set(code, created);
        addToRoom(ws, created, ws.name);
        return;
      }
      case 'join': {
        const target = rooms.get(String(m.code || '').toUpperCase());
        if (!target) { send(ws, { t: 'error', msg: 'Sala não encontrada. Confira o código.' }); return; }
        if (room === target) return;
        if (room) leave(ws);
        ws.name = cleanName(m.name);
        ws.token = cleanToken(m.token);
        addToRoom(ws, target, ws.name);
        return;
      }
      case 'start': {
        if (!room || room.host !== ws.id) return;
        const laps = [3, 5, 10].includes(+m.laps) ? +m.laps : 3;
        const weather = m.weather === 'rain' ? 'rain' : 'dry';
        room.racing = true;
        broadcast(room, { t: 'start', laps, weather,
          grid: playerList(room).map(({ id, name, slot }) => ({ id, name, slot })) });
        return;
      }
      case 'stage': {
        if (!room || room.host !== ws.id) return;
        const stage = m.stage === '1' ? '1' : '2';
        if (stage === room.stage) return;
        room.stage = stage;
        room.racing = false;
        room.reloadUntil = Date.now() + 20000;
        setTimeout(() => { pickHost(room); if (room.players.size) sendPlayers(room); }, 20500);
        broadcast(room, { t: 'stage', stage });
        return;
      }
      case 'leave':
        leave(ws);
        return;
    }
  });
  ws.on('close', () => leave(ws));
});

// Mantém as conexões vivas e derruba as que caíram
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    try { ws.ping(); } catch {}
  }
}, 25000);

server.listen(PORT, () => console.log('Kartódromo online na porta ' + PORT));
