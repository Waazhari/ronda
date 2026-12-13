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

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------- cartes (images du jeu espagnol) ----------------
const SUITS = ['oros', 'copas', 'espadas', 'bastos'];
function cardHTML(c, extra = '', attrs = '') {
  return `<div class="card ${extra}" data-id="${c.id}" ${attrs} title="${NAMES[c.v]} de ${c.s}"><img src="cards/${c.v}-${c.s}.jpg" alt="${NAMES[c.v]} de ${c.s}" draggable="false"><span class="num n-${c.s}">${c.v}</span></div>`;
}
for (const s of SUITS) for (const v of ORDER) { const im = new Image(); im.src = `cards/${v}-${s}.jpg`; } // préchargement
const CLAIM_LABEL = { ronda: 'Ronda', ronda2: '2 Rondas', tringla: 'Tringla', rien: 'Rien' };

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
  if (!r.ok) throw new Error(j.error || 'Erreur');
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
    if (r.status === 404) return backHome("Cette partie n'existe plus (le serveur a redémarré). Crée une nouvelle partie.");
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
  if (!confirm('Quitter la partie ?')) return;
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
function processLog() {
  if (!S) return;
  const maxN = S.log.length ? S.log[S.log.length - 1].n : 0;
  if (lastLogSeen == null || S.phase === 'handEnd') { lastLogSeen = maxN; return; } // le bilan affiche déjà tout
  for (const l of S.log) if (l.n > lastLogSeen && l.big && !(l.kind === 'points' && /unt|10 points/.test(l.reason || ''))) {
    let msg = l.text;
    if (l.kind === 'points') {
      const r = l.reason || '';
      if (/Bunt|bunt/.test(r)) msg = `${r.startsWith('Bunt sur') ? '💥 5 !' : r.startsWith('Triple') ? '💥💥 10 !' : '👊 BUNT !'}  ${shortTeam(l.team)} +${l.pts}`;
      else msg = `+${l.pts} ${shortTeam(l.team)} — ${r}`;
    }
    toast(msg, /BUNT|10 !|5 !|🏆|🎉/.test(msg) ? 'huge' : '');
  }
  lastLogSeen = maxN;
}

// ---------------- accueil ----------------
const shortTeam = (t) => S.numPlayers === 4 ? `Équipe ${t ? 'B' : 'A'}` : (S.players[t]?.name || '');
const RULES = '<p style="text-align:center;margin-top:1rem"><button class="secondary rulesbtn">📖 Règles du jeu</button></p>';

// ---------------- fenêtre des règles (FR / EN / RO / AR) ----------------
let rulesLang = localStorage.getItem('ronda-lang') || 'fr';
function renderRules(open) {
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
  else if (t.dataset.lang) { rulesLang = t.dataset.lang; localStorage.setItem('ronda-lang', rulesLang); renderRules(true); }
  else if (t.classList.contains('closerules') || e.target === t) renderRules(false);
});

function renderHome(err) {
  const name = localStorage.getItem('ronda-name') || '';
  const room = (params.get('room') || '').toUpperCase();
  $app.innerHTML = `
  <div class="panel">
    <h1>🃏 Ronda</h1>
    <p class="sub">Entre amis, sur téléphone</p>
    <div class="field"><label>Ton prénom</label><input id="name" maxlength="16" value="${esc(name)}" placeholder="ex. Karim"></div>
    ${room ? '' : `
    <div class="field"><label>Nombre de joueurs</label>
      <div class="seg" id="np"><button data-n="2" class="${createOpts.numPlayers === 2 ? 'on' : ''}">2 joueurs</button><button data-n="4" class="${createOpts.numPlayers === 4 ? 'on' : ''}">4 joueurs (2 équipes)</button></div></div>
    <div class="row">
      <div class="field"><label>Points par set</label><input id="target" type="number" min="5" max="100" value="${createOpts.target}"></div>
      <div class="field"><label>Sets pour gagner</label><input id="sets" type="number" min="1" max="5" value="${createOpts.setsToWin}"></div>
    </div>
    <button id="create" style="width:100%">Créer une partie</button>
    <div class="or">— ou —</div>`}
    <div class="row">
      <input id="code" maxlength="4" placeholder="CODE" value="${esc(room)}" style="text-transform:uppercase;letter-spacing:.2em;text-align:center">
      <button id="join">Rejoindre</button>
    </div>
    ${room ? '<p class="help" style="text-align:center"><a href="/" style="color:#ffe28a">Créer une autre partie</a></p>' : ''}
    ${err ? `<p style="color:#ffb4b4">${esc(err)}</p>` : ''}
    ${RULES}
  </div>`;
  const getName = () => {
    const n = document.getElementById('name').value.trim();
    if (!n) { toast('Entre ton prénom', 'err'); return null; }
    localStorage.setItem('ronda-name', n);
    return n;
  };
  document.querySelectorAll('#np button').forEach((b) => b.onclick = () => { createOpts.numPlayers = +b.dataset.n; renderHome(); });
  const cb = document.getElementById('create');
  if (cb) cb.onclick = async () => {
    const n = getName(); if (!n) return;
    createOpts.target = +document.getElementById('target').value || 20;
    createOpts.setsToWin = +document.getElementById('sets').value || 2;
    try { const r = await post('/api/create', { name: n, ...createOpts }); saveSession({ ...r, name: n }); lastLogSeen = null; connect(); }
    catch (e) { renderHome(e.message); }
  };
  document.getElementById('join').onclick = async () => {
    const n = getName(); if (!n) return;
    const code = document.getElementById('code').value.trim().toUpperCase();
    if (!code) return toast('Entre le code de la partie', 'err');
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
    const t = i % 2 ? 'tB' : 'tA';
    const teamLbl = N === 4 ? `<small>Équipe ${i % 2 ? 'B' : 'A'}</small>` : '';
    return `<div class="seatbox ${p ? 'filled' : ''} ${t} ${i === S.mySeat ? 'me' : ''}" style="${pos[i]}">
      ${p ? `<b>${esc(p.name)}</b>${p.connected ? '' : ' <small>(déconnecté)</small>'}` : '<small>Place libre</small>'}
      ${teamLbl}
      ${!p ? `<button class="secondary" data-seat="${i}">Prendre la place</button>` : ''}
    </div>`;
  }).join('');
  const full = S.players.filter(Boolean).length === N;
  $app.innerHTML = `
  <div class="panel">
    <h1>Salon</h1>
    <p class="sub">Code de la partie</p>
    <div class="code">${S.room}</div>
    <p class="help">Les amis connectés au même WiFi ouvrent ce lien sur leur téléphone :</p>
    <div class="links">${urls.map((u) => `<div><a href="${link(u)}">${link(u)}</a></div>`).join('')}</div>
    <div class="seats">${seats}<div style="grid-column:2;grid-row:2;display:flex;align-items:center;justify-content:center;opacity:.6;font-size:2rem">🟩</div></div>
    ${N === 4 ? '<p class="help">Les coéquipiers sont face à face. Le jeu tourne vers la droite (sens inverse des aiguilles d\'une montre).</p>' : ''}
    ${S.host ? `<button id="start" style="width:100%" ${full ? '' : 'disabled'}>${full ? 'Lancer la partie' : `En attente des joueurs (${S.players.filter(Boolean).length}/${N})`}</button>`
      : `<p style="text-align:center">${full ? "L'hôte va lancer la partie…" : `En attente des joueurs (${S.players.filter(Boolean).length}/${N})…`}</p>`}
    <p style="text-align:center"><button class="secondary" id="leave">Quitter</button></p>
    <p class="help">Objectif : ${S.target} points par set, ${S.setsToWin} set(s) pour gagner.</p>
    ${RULES}
  </div>`;
  document.querySelectorAll('[data-seat]').forEach((b) => b.onclick = () => act('seat', { seat: +b.dataset.seat }));
  const st = document.getElementById('start'); if (st) st.onclick = () => act('start');
  document.getElementById('leave').onclick = leave;
}

// ---------------- table de jeu ----------------

function oppHTML(seat, cls) {
  const p = S.players[seat];
  if (!p) return `<div class="opp ${cls}"></div>`;
  const badges = [];
  if (seat === S.dealer) badges.push('<span class="badge" title="Donneur">🃏</span>');
  if (S.phase === 'announce') badges.push(`<span class="badge">${S.announced[seat] ? '✓' : '…'}</span>`);
  if (S.claims && S.claims[seat] && S.claims[seat] !== 'rien') badges.push(`<span class="badge claim">${CLAIM_LABEL[S.claims[seat]]}</span>`);
  const turn = S.phase === 'play' && S.turn === seat;
  const n = Math.min(p.handCount, 8);
  return `<div class="opp ${cls}">
    <div class="pname t${p.team ? 'B' : 'A'} ${turn ? 'turn' : ''} ${p.connected ? '' : 'off'}">${esc(p.name)}${p.connected ? '' : ' ⚠️'}</div>
    <div class="backs">${backHTML().repeat(n)}</div>
    <div>${badges.join(' ')}</div>
  </div>`;
}

function scoreHTML(t) {
  const N = S.numPlayers;
  const names = S.players.filter((p) => p && p.team === t).map((p) => p.name).join(' & ');
  return `<div class="tscore t${t ? 'B' : 'A'}">
    <div class="tn">${N === 4 ? `Équipe ${t ? 'B' : 'A'} · ` : ''}${esc(names)}</div>
    <div class="pts">${S.scores[t]} <small>/ ${S.target}</small></div>
    <div class="marks">${marksHTML(S.scores[t])}</div>
    <div class="sets">Sets : ${'🏆'.repeat(S.setsWon[t]) || '0'}</div>
  </div>`;
}

let prevTableIds = new Set();

function renderGame() {
  const N = S.numPlayers, me = S.me;
  const rel = (k) => (me + k) % N;
  const meP = S.players[me];
  const myTurn = S.phase === 'play' && S.turn === me && !anim;
  const phaseTxt = {
    draw: 'Tirage du donneur', announce: 'Annonces', play: S.phase === 'play' && S.turn === me ? '<b>À toi de jouer !</b>' : `Tour de <b>${esc(S.players[S.turn]?.name || '')}</b>`,
    handEnd: 'Fin de la donne', setEnd: 'Fin du set', gameOver: 'Partie terminée',
  }[S.phase] || '';

  const tableIds = new Set(S.table.map((c) => c.id));
  let tableHTML = S.table.length
    ? `<div class="tcards">${S.table.map((c) => cardHTML(c, prevTableIds.has(c.id) ? '' : 'new')).join('')}</div>`
    : '<div class="empty">Tapis vide</div>';
  prevTableIds = tableIds;
  if (anim) tableHTML = animTableHTML(anim.la);

  let last = '';
  const la = S.lastAction;
  if (la && !anim && (S.phase === 'play' || S.phase === 'announce' || S.phase === 'handEnd')) {
    const who = S.players[la.seat]?.name || '';
    const took = la.level > 0 || la.captured.length > 0;
    last = `<div class="lastplay"><span>${esc(who)}</span> ${cardHTML(la.card)} ${took ? `+${la.captured.length + 1} cartes` : ''}
      ${la.level === 1 ? '<b>BUNT</b>' : la.level === 2 ? '<b>5 !</b>' : la.level >= 3 ? '<b>10 !</b>' : ''}</div>`;
  }

  // main du joueur
  let handCls = 'hand' + (myTurn ? '' : ' wait');
  const handHTML = S.hand.map((c) => cardHTML(c, myTurn ? 'playable' : '')).join('');

  let prompt = '';
  if (S.phase === 'announce') {
    if (!S.myAnnounce) {
      prompt = `<div class="prompt">Annonce <span class="help">(oubli = pénalité)</span>
        <div class="btns"><button data-claim="ronda">Ronda<small> paire</small></button><button data-claim="ronda2">2 Rondas</button><button data-claim="tringla">Tringla<small> brelan</small></button><button class="secondary" data-claim="rien">Rien</button></div></div>`;
    } else {
      const n = S.announced.filter(Boolean).length;
      prompt = `<div class="prompt">Annonce : <b>${CLAIM_LABEL[S.myAnnounce]}</b> — en attente ${n}/${N}…</div>`;
    }
  }

  const myBadges = [];
  if (me === S.dealer) myBadges.push('<span class="badge">🃏 Donneur</span>');
  if (S.claims && S.claims[me] && S.claims[me] !== 'rien') myBadges.push(`<span class="badge claim">${CLAIM_LABEL[S.claims[me]]}</span>`);
  myBadges.push(`<span class="badge">Ramassées : ${S.piles[meP.team]}</span>`);

  const opps = N === 4
    ? oppHTML(rel(2), 'top') + oppHTML(rel(3), 'left') + oppHTML(rel(1), 'right')
    : oppHTML(rel(1), 'top');

  const keepTapis = anim && document.querySelector(`.tapis[data-anim="${anim.la.n}"]`);
  $app.innerHTML = `
  <div id="game">
    <div class="scorebar">
      ${scoreHTML(0)}
      <div class="center-info">Set ${S.setNumber}<br>${phaseTxt}<br>${S.deckCount === 0 && (S.phase === 'play' || S.phase === 'announce') ? '<span class="lastcards">⚠️ Dernières cartes</span>' : `<span style="opacity:.8">Paquet : ${S.deckCount}</span>`}<br>
        <a href="#" class="rulesbtn">📖 règles</a> · <a href="#" id="logbtn">📜 journal</a> · <a href="#" id="leave">quitter</a></div>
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
      <div class="me-head"><span class="pname t${meP.team ? 'B' : 'A'} ${myTurn ? 'turn' : ''}">${esc(meP.name)} (toi)</span>${myBadges.join(' ')}</div>
      ${prompt}
      <div class="${handCls}" id="hand">${handHTML}</div>
    </div>
    ${logOpen ? logHTML() : ''}
    ${anim ? '' : modalHTML()}
    ${connErrors ? '<div class="conn">Connexion perdue… reconnexion</div>' : ''}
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
    const lbl = la.level === 1 ? 'BUNT ! +1' : la.level === 2 ? 'BUNT ! +5' : 'BUNT ! +10';
    coup = `<div class="bunt lvl${Math.min(la.level, 3)}">${cardHTML(la.answered)}<div class="zaps">${zaps}</div>${cardHTML(la.card, 'played')}<div class="bunt-lbl">${who} : ${lbl}</div></div>`;
  } else {
    coup = `<div class="coup">${cardHTML(la.card, 'played')}<span>${who} ramasse ${la.captured.length + 1} carte(s)</span></div>`;
  }
  const missaDelay = (0.9 + la.captured.length * step).toFixed(2);
  const broom = la.missa ? `<div class="broom" style="animation-delay:${missaDelay}s"><span>🧹</span><b>MISSA ! +1</b></div>` : '';
  return `${coup}<div class="tcards">${cards}</div>${broom}`;
}

function logHTML() {
  return `<div class="logpanel" id="logpanel"><div style="display:flex;justify-content:space-between;align-items:center"><b>Journal</b><button class="secondary" id="closelog" style="padding:.3em .7em">✕</button></div>
    ${S.log.map((l) => `<div class="l ${l.kind} ${l.big ? 'big' : ''}">${esc(l.text)}</div>`).join('')}</div>`;
}

function modalHTML() {
  const N = S.numPlayers;
  const nameOf = (s) => esc(S.players[s]?.name || '');
  if (S.phase === 'draw') {
    const canGo = S.me === S.dealer || S.host;
    return `<div class="overlay"><div class="modal"><h2>Tirage au sort</h2>
      <p class="muted">La plus petite carte distribue et joue en dernier.</p>
      <div class="draws">${S.drawCards.map((c, i) => `<div class="${i === S.dealer ? 'low' : ''}">${cardHTML(c)}<span>${nameOf(i)}</span></div>`).join('')}</div>
      <p><b>${nameOf(S.dealer)}</b> distribue. <b>${nameOf((S.dealer + 1) % N)}</b> (à sa droite) commence.</p>
      ${canGo ? '<button id="proceed">Distribuer les cartes</button>' : `<p class="muted">En attente de ${nameOf(S.dealer)}…</p>`}
    </div></div>`;
  }
  if (S.phase === 'handEnd') {
    const sm = S.summary;
    const nd = sm.nextDealer;
    const canGo = S.me === nd || S.host;
    const T = (t) => esc(shortTeam(t));
    const mini = (cards) => `<span class="mini">${cards.map((c) => cardHTML(c)).join('')}</span>`;
    // dernière carte du donneur
    let dl = '';
    if (sm.dealerLast) {
      const d = sm.dealerLast, dt = d.seat % 2, opp = 1 - dt, who = nameOf(d.seat);
      const out = {
        rien: `❌ <b>${who}</b> n'a rien ramassé avec sa dernière carte → <b class="neg">pénalité : +5 pour ${T(opp)}</b>. ${who} redistribue.`,
        as: `❌ <b>${who}</b> a ramassé avec un <b>As</b> → <b class="neg">pénalité : +5 pour ${T(opp)}</b>. ${who} redistribue.`,
        rey: `⭐ <b>${who}</b> a ramassé avec un <b>Rey</b> → <b class="pos">bonus : +5 pour ${T(dt)}</b>. La donne passe à ${nameOf(nd)}.`,
        ok: `✅ <b>${who}</b> a ramassé ${d.count} carte(s) → pas de pénalité. La donne passe à ${nameOf(nd)}.`,
      }[d.outcome];
      dl = `<div class="bl"><h3>Dernière carte du donneur</h3><div class="blrow">${mini([d.card])}<p>${out}</p></div></div>`;
    }
    // reste du tapis
    const rest = sm.rest
      ? `<div class="blrow">${mini(sm.rest.cards || [])}<p><b>${sm.rest.count}</b> carte(s) restée(s) sur le tapis → <b>${nameOf(sm.rest.seat)}</b>${S.numPlayers === 4 ? ` (${T(sm.rest.seat % 2)})` : ''}, qui a fait le dernier pli.</p></div>`
      : '<p>Aucune carte restée sur le tapis.</p>';
    // comptage
    const [a, b] = sm.piles;
    const cnt = a > 20 ? `→ <b class="pos">+${a - 20} pour ${T(0)}</b>` : b > 20 ? `→ <b class="pos">+${b - 20} pour ${T(1)}</b>` : '→ 20 partout : personne ne marque.';
    // points de la donne par catégorie
    const CATS = [['annonces', 'Annonces (Ronda, Tringla)'], ['bunt', 'Bunt (1, 5, 10)'], ['missa', 'Missa'], ['penalites', "Pénalités de l'adversaire"], ['dernier', 'Dernière carte du donneur'], ['cartes', 'Cartes ramassées']];
    const hp = sm.handPts || [{}, {}];
    const rows = CATS.filter(([k]) => hp[0][k] || hp[1][k]).map(([k, l]) => `<tr><td>${l}</td><td>${hp[0][k] ? '+' + hp[0][k] : '–'}</td><td>${hp[1][k] ? '+' + hp[1][k] : '–'}</td></tr>`).join('');
    const tot = (t) => CATS.reduce((x, [k]) => x + (hp[t][k] || 0), 0);
    const lost = [0, 1].filter((t) => hp[t].perdus).map((t) => `${T(t)} : ${hp[t].perdus} pt(s) non compté(s), car le dernier point d'un set doit être un bunt.`).join('<br>');
    return `<div class="overlay"><div class="modal bilan"><h2>Bilan de la donne</h2>
      ${dl}
      <div class="bl"><h3>Reste du tapis</h3>${rest}</div>
      <div class="bl"><h3>Cartes ramassées</h3><p>${T(0)} : <b>${a}</b> · ${T(1)} : <b>${b}</b> ${cnt}</p></div>
      <div class="bl"><h3>Points gagnés pendant cette donne</h3>
        <table><tr><th></th><th>${T(0)}</th><th>${T(1)}</th></tr>${rows || '<tr><td colspan="3">Aucun point</td></tr>'}
        <tr class="tot"><td>Total</td><td>+${tot(0)}</td><td>+${tot(1)}</td></tr>
        <tr class="tot"><td>Score</td><td>${sm.startScores ? sm.startScores[0] + ' → ' : ''}<b>${S.scores[0]}</b> / ${S.target}</td><td>${sm.startScores ? sm.startScores[1] + ' → ' : ''}<b>${S.scores[1]}</b> / ${S.target}</td></tr></table>
        ${lost ? `<p class="muted">${lost}</p>` : ''}
      </div>
      <p class="muted">Prochain donneur : <b>${nameOf(nd)}</b>${sm.sameDealer ? ' (redistribue après la pénalité)' : ''}</p>
      ${canGo ? '<button id="proceed">Distribuer</button>' : `<p class="muted">En attente de ${nameOf(nd)}…</p>`}
      <p><button class="secondary" onclick="logOpen=true;render()">Voir le journal</button></p>
    </div></div>`;
  }
  if (S.phase === 'setEnd' || S.phase === 'gameOver') {
    const over = S.phase === 'gameOver';
    return `<div class="overlay"><div class="modal"><h2>${over ? '🎉 Victoire !' : '🏆 Set gagné !'}</h2>
      <p><b>${esc(S.teamNames[S.winner])}</b> ${over ? 'remporte la partie' : `remporte le set ${S.setNumber}`} sur un bunt !</p>
      <p>Score du set : ${S.scores[0]} – ${S.scores[1]}<br>Sets : ${S.setsWon[0]} – ${S.setsWon[1]}</p>
      <button id="proceed">${over ? 'Rejouer une partie' : 'Set suivant'}</button>
    </div></div>`;
  }
  return '';
}

function render() {
  if (!session) return renderHome();
  if (!S) {
    $app.innerHTML = '<div class="panel"><h1>🃏</h1><p class="sub">Connexion…</p><p style="text-align:center"><button class="secondary" id="gohome">Retour à l\'accueil</button></p></div>';
    document.getElementById('gohome').onclick = () => backHome();
    return;
  }
  processLog();
  if (S.phase === 'lobby') renderLobby(); else renderGame();
}

fetch('/api/info').then((r) => r.json()).then((j) => { infoUrls = j.urls || []; if (S && S.phase === 'lobby') render(); }).catch(() => {});
if (session && (!params.get('room') || params.get('room').toUpperCase() === session.room)) connect();
render();
