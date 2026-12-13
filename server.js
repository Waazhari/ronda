'use strict';
// Serveur Ronda : aucun module externe. Lancer : node server.js  (port 3000 par défaut)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { RondaGame } = require('./game');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const rooms = new Map(); // code -> { code, game, tokens: Map<token, seat>, streams: Map<token, Set<res>>, host, timers }

function lanUrls() {
  const out = [];
  let ifaces = {};
  try { ifaces = os.networkInterfaces(); } catch { return out; } // Android (Termux) peut refuser cet accès
  for (const list of Object.values(ifaces))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
  return out;
}

function newCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do c = Array.from({ length: 4 }, () => L[crypto.randomInt(L.length)]).join('');
  while (rooms.has(c));
  return c;
}

function viewFor(room, token) {
  const seat = room.tokens.get(token);
  const v = room.game.view(seat);
  v.room = room.code;
  v.host = room.host === token;
  v.mySeat = seat;
  return v;
}

function broadcast(room) {
  for (const [token, set] of room.streams) {
    const v = viewFor(room, token);
    const data = `data: ${JSON.stringify(v)}\n\n`;
    for (const res of set) res.write(data);
  }
}

function setConnected(room, token) {
  const seat = room.tokens.get(token);
  if (seat == null || !room.game.players[seat]) return;
  const on = (room.streams.get(token) || new Set()).size > 0;
  room.game.players[seat].connected = on;
  clearTimeout(room.timers.get(token));
  if (!on && room.game.phase === 'lobby') {
    // En salle d'attente : on libère la place si le joueur ne revient pas
    room.timers.set(token, setTimeout(() => {
      if ((room.streams.get(token) || new Set()).size) return;
      room.game.players[seat] = null;
      room.tokens.delete(token);
      if (room.host === token) room.host = [...room.tokens.keys()][0] || null;
      broadcast(room);
    }, 8000));
  }
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (d) => { b += d; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function joinRoom(room, name) {
  const seat = room.game.players.findIndex((p) => !p);
  if (room.game.phase !== 'lobby' || seat < 0) throw new Error('La partie est complète ou déjà commencée');
  const token = crypto.randomBytes(16).toString('hex');
  room.game.players[seat] = { name, hand: [], connected: false };
  room.tokens.set(token, seat);
  if (!room.host) room.host = token;
  return token;
}

const cleanName = (n) => String(n || '').trim().slice(0, 16) || 'Joueur';

async function api(req, res, url) {
  if (url.pathname === '/api/info') return json(res, 200, { urls: lanUrls(), port: PORT });

  if (url.pathname === '/api/state') { // secours si le temps réel (SSE) est bloqué
    const room = rooms.get((url.searchParams.get('room') || '').toUpperCase());
    const token = url.searchParams.get('token');
    if (!room || !room.tokens.has(token)) return json(res, 404, { error: 'Partie ou joueur introuvable' });
    res.setHeader('Cache-Control', 'no-store');
    return json(res, 200, viewFor(room, token));
  }

  if (url.pathname === '/api/events') {
    const room = rooms.get((url.searchParams.get('room') || '').toUpperCase());
    const token = url.searchParams.get('token');
    if (!room || !room.tokens.has(token)) return json(res, 404, { error: 'Partie ou joueur introuvable' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': ok\n\n');
    if (!room.streams.has(token)) room.streams.set(token, new Set());
    room.streams.get(token).add(res);
    setConnected(room, token);
    broadcast(room);
    const ping = setInterval(() => res.write('data: ping\n\n'), 15000);
    req.on('close', () => {
      clearInterval(ping);
      room.streams.get(token)?.delete(res);
      setConnected(room, token);
      broadcast(room);
    });
    return;
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'POST attendu' });
  let body;
  try { body = await readBody(req); } catch { return json(res, 400, { error: 'JSON invalide' }); }

  try {
    if (url.pathname === '/api/create') {
      const code = newCode();
      const room = {
        code,
        game: new RondaGame({
          numPlayers: Number(body.numPlayers) === 2 ? 2 : 4,
          target: Math.max(5, Math.min(100, Number(body.target) || 20)),
          setsToWin: Math.max(1, Math.min(5, Number(body.setsToWin) || 2)),
        }),
        tokens: new Map(), streams: new Map(), timers: new Map(), host: null,
      };
      rooms.set(code, room);
      const token = joinRoom(room, cleanName(body.name));
      return json(res, 200, { room: code, token });
    }
    if (url.pathname === '/api/join') {
      const room = rooms.get(String(body.room || '').toUpperCase().trim());
      if (!room) return json(res, 404, { error: 'Code de partie inconnu' });
      const token = joinRoom(room, cleanName(body.name));
      broadcast(room);
      return json(res, 200, { room: room.code, token });
    }
    if (url.pathname === '/api/action') {
      const room = rooms.get(String(body.room || '').toUpperCase());
      if (!room || !room.tokens.has(body.token)) return json(res, 404, { error: 'Partie ou joueur introuvable' });
      const seat = room.tokens.get(body.token);
      const g = room.game;
      switch (body.type) {
        case 'seat': { // changer de place dans le salon
          const to = Number(body.seat);
          if (g.phase !== 'lobby' || !(to >= 0 && to < g.numPlayers) || g.players[to]) throw new Error('Place indisponible');
          g.players[to] = g.players[seat];
          g.players[seat] = null;
          room.tokens.set(body.token, to);
          break;
        }
        case 'start':
          if (room.host !== body.token) throw new Error("Seul l'hôte peut lancer la partie");
          g.start();
          break;
        case 'proceed':
          if (g.phase === 'draw' || g.phase === 'handEnd') {
            const d = g.phase === 'handEnd' ? g.nextDealer : g.dealer;
            if (seat !== d && room.host !== body.token) throw new Error('Le donneur doit distribuer');
          }
          g.proceed();
          break;
        case 'announce': g.announce(seat, body.claim); break;
        case 'play': g.play(seat, body.cardId); break;
        default: throw new Error('Action inconnue');
      }
      broadcast(room);
      return json(res, 200, { ok: true });
    }
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
  return json(res, 404, { error: 'Introuvable' });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (!p || p === '.') p = 'index.html';
  const file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Introuvable'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  🃏  Serveur Ronda lancé !\n');
  console.log(`  Sur cet ordinateur : http://localhost:${PORT}`);
  const urls = lanUrls();
  for (const u of urls) console.log(`  Pour les amis (même WiFi) : ${u}`);
  if (!urls.length) console.log(`  Pour les amis : http://<adresse IP de cet appareil>:${PORT}\n  (l'adresse IP se trouve dans Paramètres → Wi-Fi → détails du réseau)`);
  console.log('\n  (Ctrl+C pour arrêter)\n');
});
