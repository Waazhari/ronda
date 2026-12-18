'use strict';
/* Client Ronda — vanilla JS. Reçoit l'état via Server-Sent Events, envoie les actions en POST. */
const $app = document.getElementById('app');
const NAMES = { 1: 'As', 2: 'Dos', 3: 'Tres', 4: 'Cuatro', 5: 'Cinco', 6: 'Seis', 7: 'Siete', 10: 'Sota', 11: 'Caballo', 12: 'Rey' };
const ORDER = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];

let session = JSON.parse(localStorage.getItem('ronda-session') || 'null');
let S = null;          // dernier état reçu
let es = null;         // EventSource
let lastLogSeen = null;
let logOpen = false;
let connErrors = 0;
let createOpts = { numPlayers: 4, target: 20, setsToWin: 2 };
let infoUrls = [];
const params = new URLSearchParams(location.search);

// ---------------- langue ----------------
let lang = localStorage.getItem('ronda-lang') || ((navigator.language || 'fr').slice(0, 2));
if (!window.I18N[lang]) lang = 'fr';
function t(key, p = {}) {
  const d = window.I18N[lang] || window.I18N.fr;
  let s = d[key] != null ? d[key] : window.I18N.fr[key] != null ? window.I18N.fr[key] : key;
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p[k] != null ? p[k] : m));
}
function applyLang() {
  document.documentElement.lang = lang;
  document.body.classList.toggle('rtl', lang === 'ar');
}
function setLang(l) {
  if (!window.I18N[l]) return;
  const ni = document.getElementById('name'); if (ni && ni.value.trim()) localStorage.setItem('ronda-name', ni.value.trim());
  lang = l; localStorage.setItem('ronda-lang', l); applyLang();
  render();
  if (document.querySelector('.rules-modal')) renderRules(true);
}
const langSelectHTML = (cls = '') => `<select class="langsel ${cls}" aria-label="${t('lang')}">${Object.keys(window.I18N).map((k) => `<option value="${k}" ${k === lang ? 'selected' : ''}>🌐 ${window.I18N[k]['lang.name']}</option>`).join('')}</select>`;
document.addEventListener('change', (e) => { if (e.target.classList.contains('langsel')) setLang(e.target.value); });

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------- cartes (images du jeu espagnol) ----------------
const SUITS = ['oros', 'copas', 'espadas', 'bastos'];
function cardHTML(c, extra = '', attrs = '') {
  return `<div class="card ${extra}" data-id="${c.id}" ${attrs} title="${NAMES[c.v]} de ${c.s}"><img src="cards/${c.v}-${c.s}.jpg" alt="${NAMES[c.v]} de ${c.s}" draggable="false"><span class="num n-${c.s}">${c.v}</span></div>`;
}
for (const s of SUITS) for (const v of ORDER) { const im = new Image(); im.src = `cards/${v}-${s}.jpg`; } // préchargement
const claimLabel = (c) => t('claim.' + c);
const comboText = (c) => `${t(c.type === 'tringla' ? 'claim.tringla' : c.count > 1 ? 'claim.ronda2' : 'claim.ronda')} (${NAMES[c.v]})`;
const cardText = (c) => `${NAMES[c.v]} de ${c.s}`;

// ---------------- animations des prises ----------------
let anim = null;          // { la, until }
let lastActionN;          // undefined = premier état pas encore reçu
function startAnim(la) {
  const n = la.captured.length;
  const dur = la.level >= 3 ? 4600 : la.level > 0 ? 3800 : 2600 + 450 * n;
  anim = { la, until: Date.now() + dur };
  if (la.level >= 3) {
    const f = document.createElement('div'); f.className = 'flash';
    document.body.appendChild(f); setTimeout(() => f.remove(), 1600);
  }
  clearTimeout(startAnim.t);
  startAnim.t = setTimeout(() => { anim = null; render(); }, dur);
}
const ZAP = '<svg class="zap" viewBox="0 0 60 100"><polygon points="40,0 8,56 27,56 16,100 54,38 34,38 48,0"/></svg>';

const backHTML = () => '<div class="back"></div>';

function marksHTML(score) {
  const sticks = Math.floor(score / 5), pebbles = score % 5;
  return '<span class="stick"></span>'.repeat(sticks) + '<span class="pebble"></span>'.repeat(pebbles);
}

// ---------------- réseau ----------------
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(t(j.error || 'e.generic'));
  return j;
}
async function act(type, data = {}) {
  try { await post('/api/action', { room: session.room, token: session.token, type, ...data }); }
  catch (e) { toast(e.message, 'err'); }
}
function saveSession(s) {
  session = s;
  if (s) localStorage.setItem('ronda-session', JSON.stringify(s)); else localStorage.removeItem('ronda-session');
}
let poll = null;
let lastSse = 0;        // dernier message temps réel reçu
let lastJson = '';
function applyState(ns, raw) {
  if (raw === lastJson) return;   // rien de nouveau
  lastJson = raw;
  const la = ns.lastAction;
  if (lastActionN !== undefined && la && la.n !== lastActionN && (la.level > 0 || la.captured.length)) startAnim(la);
  lastActionN = la ? la.n : null;
  S = ns; render();
}
function stopConn() {
  if (es) es.close();
  es = null;
  clearInterval(poll); poll = null;
}
function backHome(msg) {
  stopConn();
  saveSession(null);
  S = null; lastLogSeen = null; lastActionN = undefined; lastJson = ''; connErrors = 0;
  history.replaceState(null, '', location.pathname);
  params.delete('room');
  if (msg) toast(msg, 'err');
  renderHome();
}
async function fetchState() {
  if (!session) return;
  try {
    const r = await fetch(`/api/state?room=${encodeURIComponent(session.room)}&token=${encodeURIComponent(session.token)}`, { cache: 'no-store' });
    if (r.status === 404) return backHome(t('gone'));
    if (!r.ok) throw new Error();
    const raw = await r.text();
    if (connErrors) { connErrors = 0; lastJson = ''; }
    applyState(JSON.parse(raw), raw);
  } catch { connErrors++; render(); }
}
function connect() {
  stopConn();
  history.replaceState(null, '', `?room=${session.room}`);
  lastSse = 0;
  fetchState();   // affichage immédiat, même si le temps réel tarde
  es = new EventSource(`/api/events?room=${encodeURIComponent(session.room)}&token=${encodeURIComponent(session.token)}`);
  es.onmessage = (ev) => {
    lastSse = Date.now();
    if (ev.data === 'ping') return;
    connErrors = 0;
    applyState(JSON.parse(ev.data), ev.data);
  };
  es.onerror = () => { fetchState(); };
  // secours : si le temps réel ne passe pas, on interroge le serveur toutes les 2 s
  poll = setInterval(() => { if (!lastSse || Date.now() - lastSse > 25000) fetchState(); }, 2000);
}
function leave() {
  if (!confirm(t('confirm.leave'))) return;
  backHome();
}

// ---------------- toasts ----------------
function toast(msg, cls = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + cls;
  t.textContent = msg;
  const box = document.getElementById('toasts');
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), 5800);
}
const pn = (seat) => (S && S.players[seat] ? S.players[seat].name : '?');
const dispName = (p) => (p.bot ? '🤖 ' : '') + esc(p.name);
const shortTeam = (tm) => S.numPlayers === 4 ? t('team', { t: tm ? 'B' : 'A' }) : pn(tm);
const fullTeam = (tm) => S.numPlayers === 4
  ? `${t('team', { t: tm ? 'B' : 'A' })} (${S.players.filter((p) => p && p.team === tm).map((p) => p.name).join(' & ')})`
  : pn(tm);
function reasonText(key, p = {}) {
  return t('r.' + key, { name: p.seat != null ? pn(p.seat) : '', combo: p.combo ? comboText(p.combo) : '', n: p.n });
}
function logText(l, short) {
  const p = l.p || {};
  switch (l.key) {
    case 'draw': return t('log.draw', { list: p.draws.map((d) => `${pn(d.seat)} → ${NAMES[d.v]}`).join(', ') });
    case 'dealer': return t('log.dealer', { dealer: pn(p.dealer), first: pn(p.first) });
    case 'newHand': return t('log.newHand', { set: p.set, dealer: pn(p.dealer) });
    case 'announces': return t('log.announces', { list: p.list.map((x) => `${pn(x.seat)} : ${claimLabel(x.claim)} !`).join(' · ') });
    case 'forgot': return t('log.forgot', { name: pn(p.seat), combo: comboText(p.combo) });
    case 'false': return t('log.false', { name: pn(p.seat), claim: claimLabel(p.claim) });
    case 'reveal': return t('log.reveal', { list: p.list.map((x) => `${pn(x.seat)} ${comboText(x.combo)}`).join(' · ') });
    case 'play': return t(p.took ? 'log.playTake' : 'log.play', { name: pn(p.seat), card: cardText(p.card), n: p.n });
    case 'dealerNone': case 'dealerAs': return t('log.' + l.key, { name: pn(p.seat) });
    case 'lastTrick': return t('log.lastTrick', { name: pn(p.seat), n: p.n });
    case 'count': return t('log.count', { a: `${fullTeam(0)} ${p.a}`, b: `${fullTeam(1)} ${p.b}` });
    case 'setWon': return t('log.setWon', { team: fullTeam(p.team), set: p.set, s0: p.s0, s1: p.s1 });
    case 'gameWon': return t('log.gameWon', { team: fullTeam(p.team) });
    case 'pendingWin': return t('log.pendingWin', { team: short ? shortTeam(p.team) : fullTeam(p.team), target: p.target, name: pn(p.seat), card: NAMES[p.v], pts: p.pts });
    case 'cancel': return t(p.missa ? 'log.cancelMissa' : 'log.cancel', { pts: p.pts, team: short ? shortTeam(p.team) : fullTeam(p.team) });
    case 'points': return t('log.points', { pts: p.pts, team: short ? shortTeam(p.team) : fullTeam(p.team), reason: reasonText(p.r, p.rp) })
      + (p.capped ? t('log.capped', { after: p.after }) : '');
    default: return t('log.' + l.key, p);
  }
}
function processLog() {
  if (!S) return;
  const maxN = S.log.length ? S.log[S.log.length - 1].n : 0;
  if (lastLogSeen == null || S.phase === 'handEnd') { lastLogSeen = maxN; return; } // le bilan affiche déjà tout
  for (const l of S.log) if (l.n > lastLogSeen && l.big && !(l.kind === 'points' && l.cat === 'bunt')) {
    toast(logText(l, true), l.key === 'setWon' || l.key === 'gameWon' || l.pts >= 5 ? 'huge' : '');
  }
  lastLogSeen = maxN;
}

// ---------------- chat ----------------
const $chat = document.getElementById('chat');
let chatOpen = false, chatSeen = null, chatUnread = 0, chatRoom = null;
const QUICK = ['👍', '😂', '😮', '😡', '🔥', '👏', 'Bunt ⚡', 'GG'];
function chatLineHTML(m) {
  const mine = S && m.seat === S.mySeat && !m.bot;
  return `<div class="cmsg ${mine ? 'mine' : ''}"><b class="t${m.seat % 2 ? 'B' : 'A'}">${m.bot ? '🤖 ' : ''}${esc(m.name)}</b> <span>${esc(m.text)}</span></div>`;
}
function renderChat() {
  if (!S || S.phase == null) { $chat.innerHTML = ''; chatRoom = null; return; }
  const msgs = S.chat || [];
  const last = msgs.length ? msgs[msgs.length - 1].n : 0;
  if (chatRoom !== S.room) { // nouvelle partie : on construit la fenêtre une fois
    chatRoom = S.room; chatSeen = last; chatUnread = 0;
    $chat.innerHTML = `<button id="chatbtn" aria-label="${t('chat.title')}">💬<span class="cbadge"></span></button>
      <div id="chatbox"><div class="chead"><b></b><button class="secondary" id="chatclose">✕</button></div>
      <div class="clist"></div><div class="cquick">${QUICK.map((q) => `<button type="button" class="secondary" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form id="chatform"><input id="chatin" maxlength="200" autocomplete="off" enterkeyhint="send"><button>➤</button></form></div>`;
    $chat.querySelector('#chatbtn').onclick = () => { chatOpen = !chatOpen; renderChat(); if (chatOpen) $chat.querySelector('#chatin').focus(); };
    $chat.querySelector('#chatclose').onclick = () => { chatOpen = false; renderChat(); };
    $chat.querySelector('#chatform').onsubmit = (e) => {
      e.preventDefault();
      const inp = $chat.querySelector('#chatin');
      const v = inp.value.trim(); if (!v) return;
      inp.value = ''; act('chat', { text: v });
    };
    $chat.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => act('chat', { text: b.dataset.q }));
    $chat.dataset.n = '';
  }
  // nouveaux messages
  for (const m of msgs) if (m.n > chatSeen) {
    const mine = m.seat === S.mySeat && !m.bot;
    if (!chatOpen && !mine) { chatUnread++; toast(`💬 ${m.bot ? '🤖 ' : ''}${m.name} : ${m.text}`, 'chat'); }
  }
  chatSeen = Math.max(chatSeen, last);
  if (chatOpen) chatUnread = 0;
  const list = $chat.querySelector('.clist');
  if ($chat.dataset.n !== String(last)) {
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.innerHTML = msgs.length ? msgs.map(chatLineHTML).join('') : `<p class="muted">${t('chat.empty')}</p>`;
    if (atBottom || chatOpen) list.scrollTop = list.scrollHeight;
    $chat.dataset.n = String(last);
  }
  $chat.querySelector('.chead b').textContent = t('chat.title');
  $chat.querySelector('#chatin').placeholder = t('chat.ph');
  $chat.classList.toggle('open', chatOpen);
  const badge = $chat.querySelector('.cbadge');
  badge.textContent = chatUnread > 9 ? '9+' : chatUnread || '';
  badge.style.display = chatUnread ? '' : 'none';
}

// ---------------- accueil ----------------
const rulesBtn = () => `<p style="text-align:center;margin-top:1rem"><button class="secondary rulesbtn">${t('rules.btn')}</button></p>`;

// ---------------- fenêtre des règles (FR / EN / RO / AR) ----------------
function renderRules(open) {
  const rulesLang = lang;
  const box = document.getElementById('rules');
  if (!open) { box.innerHTML = ''; return; }
  const R = window.RULES_I18N[rulesLang] || window.RULES_I18N.fr;
  box.innerHTML = `<div class="overlay rules-ov"><div class="modal rules-modal" dir="${R.dir}" lang="${rulesLang}">
    <div class="langs" dir="ltr">${Object.entries(window.RULES_I18N).map(([k, L]) => `<button class="${k === rulesLang ? 'on' : ''}" data-lang="${k}">${L.label}</button>`).join('')}</div>
    <h2>${R.title}</h2>
    ${R.sections.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t)}</p>`).join('')}
    <button class="closerules">${R.close}</button>
  </div></div>`;
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('.rulesbtn, [data-lang], .closerules, .rules-ov');
  if (!t) return;
  if (t.classList.contains('rulesbtn')) { e.preventDefault(); renderRules(true); }
  else if (t.dataset.lang) setLang(t.dataset.lang);
  else if (t.classList.contains('closerules') || e.target === t) renderRules(false);
});

function renderHome(err) {
  const name = localStorage.getItem('ronda-name') || '';
  const room = (params.get('room') || '').toUpperCase();
  $app.innerHTML = `
  <div class="panel">
    <div class="langrow">${langSelectHTML()}</div>
    <h1>🃏 Ronda</h1>
    <p class="sub">${t('home.sub')}</p>
    <div class="field"><label>${t('home.name')}</label><input id="name" maxlength="16" value="${esc(name)}" placeholder="${t('home.namePh')}"></div>
    ${room ? '' : `
    <div class="field"><label>${t('home.players')}</label>
      <div class="seg" id="np"><button data-n="2" class="${createOpts.numPlayers === 2 ? 'on' : ''}">${t('home.p2')}</button><button data-n="4" class="${createOpts.numPlayers === 4 ? 'on' : ''}">${t('home.p4')}</button></div></div>
    <div class="row">
      <div class="field"><label>${t('home.target')}</label><input id="target" type="number" min="5" max="100" value="${createOpts.target}"></div>
      <div class="field"><label>${t('home.sets')}</label><input id="sets" type="number" min="1" max="5" value="${createOpts.setsToWin}"></div>
    </div>
    <button id="create" style="width:100%">${t('home.create')}</button>
    <button id="vsbots" class="secondary" style="width:100%;margin-top:.6rem">${t('home.vsBots')}</button>
    ${createOpts.numPlayers === 4 ? `<p class="help" style="text-align:center">${t('home.mixHint')}</p>` : ''}
    <div class="or">${t('home.or')}</div>`}
    <div class="row">
      <input id="code" maxlength="4" placeholder="${t('home.code')}" value="${esc(room)}" style="text-transform:uppercase;letter-spacing:.2em;text-align:center">
      <button id="join">${t('home.join')}</button>
    </div>
    ${room ? `<p class="help" style="text-align:center"><a href="/" style="color:#ffe28a">${t('home.other')}</a></p>` : ''}
    ${err ? `<p style="color:#ffb4b4">${esc(err)}</p>` : ''}
    ${rulesBtn()}
  </div>`;
  const getName = () => {
    const n = document.getElementById('name').value.trim();
    if (!n) { toast(t('err.name'), 'err'); return null; }
    localStorage.setItem('ronda-name', n);
    return n;
  };
  document.querySelectorAll('#np button').forEach((b) => b.onclick = () => { createOpts.numPlayers = +b.dataset.n; renderHome(); });
  const create = async (vsBots) => {
    const n = getName(); if (!n) return;
    createOpts.target = +document.getElementById('target').value || 20;
    createOpts.setsToWin = +document.getElementById('sets').value || 2;
    try { const r = await post('/api/create', { name: n, ...createOpts, vsBots }); saveSession({ ...r, name: n }); lastLogSeen = null; connect(); }
    catch (e) { renderHome(e.message); }
  };
  const cb = document.getElementById('create'); if (cb) cb.onclick = () => create(false);
  const vb = document.getElementById('vsbots'); if (vb) vb.onclick = () => create(true);
  document.getElementById('join').onclick = async () => {
    const n = getName(); if (!n) return;
    const code = document.getElementById('code').value.trim().toUpperCase();
    if (!code) return toast(t('err.code'), 'err');
    try { const r = await post('/api/join', { name: n, room: code }); saveSession({ ...r, name: n }); lastLogSeen = null; connect(); }
    catch (e) { renderHome(e.message); }
  };
}

// ---------------- salon ----------------
function renderLobby() {
  const N = S.numPlayers;
  const link = (u) => `${u}/?room=${S.room}`;
  const onThisMachine = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const urls = onThisMachine && infoUrls.length ? infoUrls : [location.origin];
  // disposition autour de la table : siège 0 en bas, 1 à droite, 2 en haut, 3 à gauche
  const pos = N === 4 ? { 0: 'grid-column:2;grid-row:3', 1: 'grid-column:3;grid-row:2', 2: 'grid-column:2;grid-row:1', 3: 'grid-column:1;grid-row:2' }
    : { 0: 'grid-column:2;grid-row:3', 1: 'grid-column:2;grid-row:1' };
  const seats = [...Array(N).keys()].map((i) => {
    const p = S.players[i];
    const tc = i % 2 ? 'tB' : 'tA';
    const teamLbl = N === 4 ? `<small>${t('team', { t: i % 2 ? 'B' : 'A' })}</small>` : '';
    return `<div class="seatbox ${p ? 'filled' : ''} ${tc} ${i === S.mySeat ? 'me' : ''}" style="${pos[i]}">
      ${p ? `<b>${dispName(p)}</b>${p.connected ? '' : ` <small>${t('lobby.off')}</small>`}` : `<small>${t('lobby.free')}</small>`}
      ${teamLbl}
      ${!p ? `<button class="secondary" data-seat="${i}">${t('lobby.take')}</button>` : ''}
      ${!p && S.host ? `<button class="secondary small" data-bot="${i}">${t('lobby.botHere')}</button>` : ''}
      ${p && p.bot && S.host ? `<button class="secondary small" data-unbot="${i}">${t('lobby.removeBot')}</button>` : ''}
    </div>`;
  }).join('');
  const full = S.players.filter(Boolean).length === N;
  $app.innerHTML = `
  <div class="panel">
    <div class="langrow">${langSelectHTML()}</div>
    <h1>${t('lobby.title')}</h1>
    <p class="sub">${t('lobby.code')}</p>
    <div class="code">${S.room}</div>
    <p class="help">${t('lobby.share')}</p>
    <div class="links">${urls.map((u) => `<div><a href="${link(u)}">${link(u)}</a></div>`).join('')}</div>
    <div class="seats">${seats}<div style="grid-column:2;grid-row:2;display:flex;align-items:center;justify-content:center;opacity:.6;font-size:2rem">🟩</div></div>
    ${N === 4 ? `<p class="help">${t('lobby.partners')}</p>` : ''}
    ${S.host && !full ? `<p class="help">${t('lobby.mixHint')}</p>` : ''}
    ${S.host && !full ? `<p style="text-align:center"><button class="secondary" id="addbot">${t('lobby.addBot')}</button></p>` : ''}
    ${S.host ? `<button id="start" style="width:100%" ${full ? '' : 'disabled'}>${full ? t('lobby.start') : t('lobby.waiting', { n: S.players.filter(Boolean).length, N })}</button>`
      : `<p style="text-align:center">${full ? t('lobby.hostWill') : t('lobby.waiting', { n: S.players.filter(Boolean).length, N }) + '…'}</p>`}
    <p style="text-align:center"><button class="secondary" id="leave">${t('lobby.leave')}</button></p>
    <p class="help">${t('lobby.goal', { target: S.target, sets: S.setsToWin })}</p>
    ${rulesBtn()}
  </div>`;
  document.querySelectorAll('[data-seat]').forEach((b) => b.onclick = () => act('seat', { seat: +b.dataset.seat }));
  const st = document.getElementById('start'); if (st) st.onclick = () => act('start');
  const ab = document.getElementById('addbot'); if (ab) ab.onclick = () => act('addBot');
  document.querySelectorAll('[data-bot]').forEach((b) => b.onclick = () => act('addBot', { seat: +b.dataset.bot }));
  document.querySelectorAll('[data-unbot]').forEach((b) => b.onclick = () => act('removeBot', { seat: +b.dataset.unbot }));
  document.getElementById('leave').onclick = leave;
}

// ---------------- table de jeu ----------------

function oppHTML(seat, cls) {
  const p = S.players[seat];
  if (!p) return `<div class="opp ${cls}"></div>`;
  const badges = [];
  if (seat === S.dealer) badges.push(`<span class="badge" title="${t('g.dealer')}">🃏</span>`);
  if (S.phase === 'announce') badges.push(`<span class="badge">${S.announced[seat] ? '✓' : '…'}</span>`);
  if (S.claims && S.claims[seat] && S.claims[seat] !== 'rien') badges.push(`<span class="badge claim">${claimLabel(S.claims[seat])}</span>`);
  const turn = S.phase === 'play' && S.turn === seat;
  const n = Math.min(p.handCount, 8);
  return `<div class="opp ${cls}">
    <div class="pname t${p.team ? 'B' : 'A'} ${turn ? 'turn' : ''} ${p.connected ? '' : 'off'}">${dispName(p)}${p.connected ? '' : ' ⚠️'}</div>
    <div class="backs">${backHTML().repeat(n)}</div>
    <div>${badges.join(' ')}</div>
  </div>`;
}

function scoreHTML(tm) {
  const N = S.numPlayers;
  const names = S.players.filter((p) => p && p.team === tm).map((p) => p.name).join(' & ');
  return `<div class="tscore t${tm ? 'B' : 'A'}">
    <div class="tn">${N === 4 ? `${t('team', { t: tm ? 'B' : 'A' })} · ` : ''}${esc(names)}</div>
    <div class="pts">${S.scores[tm]} <small>/ ${S.target}</small></div>
    <div class="marks">${marksHTML(S.scores[tm])}</div>
    <div class="sets">${t('g.sets', { n: '🏆'.repeat(S.setsWon[tm]) || '0' })}</div>
  </div>`;
}

let prevTableIds = new Set();

function renderGame() {
  const N = S.numPlayers, me = S.me;
  const rel = (k) => (me + k) % N;
  const meP = S.players[me];
  const myTurn = S.phase === 'play' && S.turn === me && !anim;
  const phaseTxt = {
    draw: t('ph.draw'), announce: t('ph.announce'), play: S.phase === 'play' && S.turn === me ? `<b>${t('ph.myTurn')}</b>` : t('ph.turnOf', { name: `<b>${esc(S.players[S.turn]?.name || '')}</b>` }),
    handEnd: t('ph.handEnd'), setEnd: t('ph.setEnd'), gameOver: t('ph.gameOver'),
  }[S.phase] || '';

  const tableIds = new Set(S.table.map((c) => c.id));
  let tableHTML = S.table.length
    ? `<div class="tcards">${S.table.map((c) => cardHTML(c, prevTableIds.has(c.id) ? '' : 'new')).join('')}</div>`
    : `<div class="empty">${t('g.empty')}</div>`;
  prevTableIds = tableIds;
  if (anim) tableHTML = animTableHTML(anim.la);

  let last = '';
  const la = S.lastAction;
  if (la && !anim && (S.phase === 'play' || S.phase === 'announce' || S.phase === 'handEnd')) {
    const who = S.players[la.seat]?.name || '';
    const took = la.level > 0 || la.captured.length > 0;
    last = `<div class="lastplay"><span>${esc(who)}</span> ${cardHTML(la.card)} ${took ? t('g.plusCards', { n: la.captured.length + 1 }) : ''}
      ${la.level === 1 ? '<b>BUNT</b>' : la.level === 2 ? '<b>5 !</b>' : la.level >= 3 ? '<b>10 !</b>' : ''}</div>`;
  }

  // main du joueur
  let handCls = 'hand' + (myTurn ? '' : ' wait');
  const handHTML = S.hand.map((c) => cardHTML(c, myTurn ? 'playable' : '')).join('');

  let prompt = '';
  if (S.phase === 'announce') {
    if (!S.myAnnounce) {
      prompt = `<div class="prompt">${t('ann.title')} <span class="help">${t('ann.hint')}</span>
        <div class="btns"><button data-claim="ronda">${t('claim.ronda')}<small> ${t('ann.pair')}</small></button><button data-claim="ronda2">${t('claim.ronda2')}</button><button data-claim="tringla">${t('claim.tringla')}<small> ${t('ann.brelan')}</small></button><button class="secondary" data-claim="rien">${t('claim.rien')}</button></div></div>`;
    } else {
      const n = S.announced.filter(Boolean).length;
      prompt = `<div class="prompt">${t('ann.done', { claim: `<b>${claimLabel(S.myAnnounce)}</b>`, n, N })}</div>`;
    }
  }

  const myBadges = [];
  if (me === S.dealer) myBadges.push(`<span class="badge">${t('g.dealer')}</span>`);
  if (S.claims && S.claims[me] && S.claims[me] !== 'rien') myBadges.push(`<span class="badge claim">${claimLabel(S.claims[me])}</span>`);
  myBadges.push(`<span class="badge">${t('g.picked', { n: S.piles[meP.team] })}</span>`);

  const opps = N === 4
    ? oppHTML(rel(2), 'top') + oppHTML(rel(3), 'left') + oppHTML(rel(1), 'right')
    : oppHTML(rel(1), 'top');

  const keepTapis = anim && document.querySelector(`.tapis[data-anim="${anim.la.n}"]`);
  $app.innerHTML = `
  <div id="game">
    <div class="scorebar">
      ${scoreHTML(0)}
      <div class="center-info">${t('g.set', { n: S.setNumber })}<br>${phaseTxt}<br>${S.pendingWin != null && S.phase === 'play' ? `<span class="lastcards">${t('g.pending', { team: esc(shortTeam(S.pendingWin)) })}</span>` : S.deckCount === 0 && (S.phase === 'play' || S.phase === 'announce') ? `<span class="lastcards">${t('g.lastCards')}</span>` : `<span style="opacity:.8">${t('g.deck', { n: S.deckCount })}</span>`}<br>
        <a href="#" class="rulesbtn">${t('g.rules')}</a> · <a href="#" id="logbtn">${t('g.log')}</a> · <a href="#" id="leave">${t('g.leave')}</a><br>${langSelectHTML('mini')}</div>
      ${scoreHTML(1)}
    </div>
    <div class="board ${N === 2 ? 'two' : ''}">
      ${opps}
      <div class="tapis" ${anim ? `data-anim="${anim.la.n}"` : ''}>
        <div class="deckpile">${S.deckCount ? backHTML() : ''}<div>${S.deckCount}</div></div>
        ${tableHTML}
        ${last}
      </div>
    </div>
    <div class="me-area">
      <div class="me-head"><span class="pname t${meP.team ? 'B' : 'A'} ${myTurn ? 'turn' : ''}">${t('g.you', { name: esc(meP.name) })}</span>${myBadges.join(' ')}</div>
      ${prompt}
      <div class="${handCls}" id="hand">${handHTML}</div>
    </div>
    ${logOpen ? logHTML() : ''}
    ${anim ? '' : modalHTML()}
    ${connErrors ? `<div class="conn">${t('conn.lost')}</div>` : ''}
  </div>`;

  if (keepTapis) document.querySelector('.tapis').replaceWith(keepTapis);
  document.querySelectorAll('#hand .card.playable').forEach((el) => el.onclick = () => {
    el.style.transform = 'translateY(-30px)';
    act('play', { cardId: el.dataset.id });
  });
  document.querySelectorAll('[data-claim]').forEach((b) => b.onclick = () => act('announce', { claim: b.dataset.claim }));
  document.getElementById('logbtn').onclick = (e) => { e.preventDefault(); logOpen = !logOpen; render(); };
  document.getElementById('leave').onclick = (e) => { e.preventDefault(); leave(); };
  const cl = document.getElementById('closelog'); if (cl) cl.onclick = () => { logOpen = false; render(); };
  const pr = document.getElementById('proceed'); if (pr) pr.onclick = () => act('proceed');
  const lg = document.getElementById('logpanel'); if (lg) lg.scrollTop = lg.scrollHeight;
}

function animTableHTML(la) {
  const who = esc(S.players[la.seat]?.name || '');
  const order = new Map(la.captured.map((c, k) => [c.id, k]));
  const answeredId = la.level === 1 && la.answered ? la.answered.id : null;
  const step = 0.45;
  const cards = la.tableBefore.filter((c) => c.id !== answeredId).map((c) => {
    if (!order.has(c.id)) return cardHTML(c);
    const k = Math.max(0, order.get(c.id) - (answeredId ? 1 : 0));
    return cardHTML(c, 'taken', `style="animation-delay:${(0.5 + k * step).toFixed(2)}s" data-k="${k + 1}"`);
  }).join('');
  let coup;
  if (la.level > 0) {
    const zaps = ZAP.repeat(la.level >= 3 ? 3 : la.level);
    const pts = la.level === 1 ? 1 : la.level === 2 ? 5 : 10;
    coup = `<div class="bunt lvl${Math.min(la.level, 3)}">${cardHTML(la.answered)}<div class="zaps">${zaps}</div>${cardHTML(la.card, 'played')}<div class="bunt-lbl">${t('g.bunt', { name: who, pts })}</div></div>`;
  } else {
    coup = `<div class="coup">${cardHTML(la.card, 'played')}<span>${t('g.takes', { name: who, n: la.captured.length + 1 })}</span></div>`;
  }
  const missaDelay = (0.9 + la.captured.length * step).toFixed(2);
  const broom = la.missa ? `<div class="broom" style="animation-delay:${missaDelay}s"><span>🧹</span><b>${t('g.missa')}</b></div>` : '';
  return `${coup}<div class="tcards">${cards}</div>${broom}`;
}

function logHTML() {
  return `<div class="logpanel" id="logpanel"><div style="display:flex;justify-content:space-between;align-items:center"><b>${t('log.title')}</b><button class="secondary" id="closelog" style="padding:.3em .7em">✕</button></div>
    ${S.log.map((l) => `<div class="l ${l.kind} ${l.big ? 'big' : ''}">${esc(logText(l))}</div>`).join('')}</div>`;
}

function modalHTML() {
  const N = S.numPlayers;
  const nameOf = (s) => `<bdi>${esc(S.players[s]?.name || '')}</bdi>`;
  if (S.phase === 'draw') {
    const canGo = S.me === S.dealer || S.host || S.players[S.dealer]?.bot;
    return `<div class="overlay"><div class="modal"><h2>${t('draw.title')}</h2>
      <p class="muted">${t('draw.sub')}</p>
      <div class="draws">${S.drawCards.map((c, i) => `<div class="${i === S.dealer ? 'low' : ''}">${cardHTML(c)}<span>${nameOf(i)}</span></div>`).join('')}</div>
      <p>${t('draw.who', { dealer: `<b>${nameOf(S.dealer)}</b>`, first: `<b>${nameOf((S.dealer + 1) % N)}</b>` })}</p>
      ${canGo ? `<button id="proceed">${t('draw.deal')}</button>` : `<p class="muted">${t('waitFor', { name: nameOf(S.dealer) })}</p>`}
    </div></div>`;
  }
  if (S.phase === 'handEnd') {
    const sm = S.summary;
    const nd = sm.nextDealer;
    const canGo = S.me === nd || S.host || S.players[nd]?.bot;
    const T = (tm) => `<bdi>${esc(shortTeam(tm))}</bdi>`;
    const mini = (cards) => `<span class="mini">${cards.map((c) => cardHTML(c)).join('')}</span>`;
    // dernière carte du donneur
    let dl = '';
    if (sm.dealerLast) {
      const d = sm.dealerLast, dt = d.seat % 2, opp = 1 - dt, who = nameOf(d.seat);
      const W = `<b>${who}</b>`;
      const pen = `<b class="neg">${t('b.pen', { team: T(opp) })}</b>`;
      const out = {
        rien: t('b.rien', { who: W, pen }),
        as: t('b.as', { who: W, pen }),
        rey: t('b.rey', { who: W, bonus: `<b class="pos">${t('b.bonus', { team: T(dt) })}</b>`, next: nameOf(nd) }),
        ok: t('b.ok', { who: W, n: d.count, next: nameOf(nd) }),
      }[d.outcome];
      dl = `<div class="bl"><h3>${t('b.last')}</h3><div class="blrow">${mini([d.card])}<p>${out}</p></div></div>`;
    }
    // reste du tapis
    const rest = sm.rest
      ? `<div class="blrow">${mini(sm.rest.cards || [])}<p>${t('b.restLine', { n: `<b>${sm.rest.count}</b>`, name: `<b>${nameOf(sm.rest.seat)}</b>${S.numPlayers === 4 ? ` (${T(sm.rest.seat % 2)})` : ''}` })}</p></div>`
      : `<p>${t('b.noRest')}</p>`;
    // comptage
    const [a, b] = sm.piles;
    const cnt = a > 20 ? `→ <b class="pos">${t('b.cntPlus', { pts: a - 20, team: T(0) })}</b>` : b > 20 ? `→ <b class="pos">${t('b.cntPlus', { pts: b - 20, team: T(1) })}</b>` : `→ ${t('b.cntEven')}`;
    // points de la donne par catégorie
    const CATS = ['annonces', 'bunt', 'missa', 'penalites', 'dernier', 'cartes'].map((k) => [k, t('cat.' + k)]);
    const hp = sm.handPts || [{}, {}];
    const sg = (x) => (x ? (x > 0 ? '+' : '') + x : '–');
    const rows = CATS.filter(([k]) => hp[0][k] || hp[1][k]).map(([k, l]) => `<tr><td>${l}</td><td>${sg(hp[0][k])}</td><td>${sg(hp[1][k])}</td></tr>`).join('');
    const tot = (t) => CATS.reduce((x, [k]) => x + (hp[t][k] || 0), 0);
    const lost = [0, 1].filter((tm) => hp[tm].perdus).map((tm) => t('b.lost', { team: T(tm), n: hp[tm].perdus })).join('<br>');
    return `<div class="overlay"><div class="modal bilan"><h2>${t('b.title')}</h2>
      ${dl}
      <div class="bl"><h3>${t('b.rest')}</h3>${rest}</div>
      <div class="bl"><h3>${t('b.cards')}</h3><p>${T(0)} : <b>${a}</b> · ${T(1)} : <b>${b}</b> ${cnt}</p></div>
      <div class="bl"><h3>${t('b.points')}</h3>
        <table><tr><th></th><th>${T(0)}</th><th>${T(1)}</th></tr>${rows || `<tr><td colspan="3">${t('b.none')}</td></tr>`}
        <tr class="tot"><td>${t('b.total')}</td><td>+${tot(0)}</td><td>+${tot(1)}</td></tr>
        <tr class="tot"><td>${t('b.score')}</td><td>${sm.startScores ? sm.startScores[0] + ' → ' : ''}<b>${S.scores[0]}</b> / ${S.target}</td><td>${sm.startScores ? sm.startScores[1] + ' → ' : ''}<b>${S.scores[1]}</b> / ${S.target}</td></tr></table>
        ${lost ? `<p class="muted">${lost}</p>` : ''}
      </div>
      <p class="muted">${t('b.next', { name: `<b>${nameOf(nd)}</b>` })}${sm.sameDealer ? t('b.again') : ''}</p>
      ${canGo ? `<button id="proceed">${t('b.deal')}</button>` : `<p class="muted">${t('waitFor', { name: nameOf(nd) })}</p>`}
      <p><button class="secondary" onclick="logOpen=true;render()">${t('b.seeLog')}</button></p>
    </div></div>`;
  }
  if (S.phase === 'setEnd' || S.phase === 'gameOver') {
    const over = S.phase === 'gameOver';
    const W = `<b>${esc(fullTeam(S.winner))}</b>`;
    return `<div class="overlay"><div class="modal"><h2>${over ? t('w.game') : t('w.set')}</h2>
      <p>${over ? t('w.gameTxt', { team: W }) : t('w.setTxt', { team: W, n: S.setNumber })}</p>
      <p>${t('w.score', { a: S.scores[0], b: S.scores[1] })}<br>${t('w.sets', { a: S.setsWon[0], b: S.setsWon[1] })}</p>
      <button id="proceed">${over ? t('w.replay') : t('w.next')}</button>
    </div></div>`;
  }
  return '';
}

function render() {
  renderChat();
  if (!session) return renderHome();
  if (!S) {
    $app.innerHTML = `<div class="panel"><h1>🃏</h1><p class="sub">${t('conn.wait')}</p><p style="text-align:center"><button class="secondary" id="gohome">${t('conn.home')}</button></p></div>`;
    document.getElementById('gohome').onclick = () => backHome();
    return;
  }
  processLog();
  if (S.phase === 'lobby') renderLobby(); else renderGame();
}

applyLang();
fetch('/api/info').then((r) => r.json()).then((j) => { infoUrls = j.urls || []; if (S && S.phase === 'lobby') render(); }).catch(() => {});
if (session && (!params.get('room') || params.get('room').toUpperCase() === session.room)) connect();
render();
