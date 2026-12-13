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

// ---------------- icônes des couleurs ----------------
const SUIT_SVG = {
  oros: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#e8b923" stroke="#a87b00" stroke-width="2.5"/><circle cx="20" cy="20" r="9" fill="none" stroke="#a87b00" stroke-width="2"/><circle cx="20" cy="20" r="3" fill="#a87b00"/></svg>',
  copas: '<svg viewBox="0 0 40 40"><path d="M7 5h26c0 13-5 18-13 19C12 23 7 18 7 5z" fill="#c62828" stroke="#7f1010" stroke-width="1.5"/><path d="M11 9h18" stroke="#ffcdd2" stroke-width="2" opacity=".7"/><rect x="18" y="24" width="4" height="8" fill="#e8b923"/><ellipse cx="20" cy="34" rx="9" ry="3" fill="#e8b923" stroke="#a87b00"/></svg>',
  espadas: '<svg viewBox="0 0 40 40"><polygon points="20,1 23.5,7 23.5,27 16.5,27 16.5,7" fill="#90b4e0" stroke="#1e5aa8" stroke-width="1.5"/><line x1="20" y1="6" x2="20" y2="26" stroke="#1e5aa8"/><rect x="9" y="26.5" width="22" height="3.5" rx="1.5" fill="#1e5aa8"/><rect x="18" y="30" width="4" height="6" fill="#e8b923"/><circle cx="20" cy="37.2" r="2.3" fill="#1e5aa8"/></svg>',
  bastos: '<svg viewBox="0 0 40 40"><path d="M13 37 21 3c5-1 9 1 8 6l-9 29c-2 2-6 2-7-1z" fill="#5d8a3a" stroke="#1b5e20" stroke-width="1.5"/><circle cx="24" cy="12" r="2" fill="#1b5e20"/><circle cx="20" cy="22" r="2" fill="#1b5e20"/><circle cx="17" cy="31" r="1.8" fill="#1b5e20"/><path d="M26 7l4-2M22 17l-4-1" stroke="#1b5e20" stroke-width="1.5"/></svg>',
};

function cardHTML(c, extra = '') {
  const fig = c.v >= 10 ? ' fig' : '';
  return `<div class="card s-${c.s}${fig} ${extra}" data-id="${c.id}" title="${NAMES[c.v]} de ${c.s}">
    <span class="cv tl">${c.v}</span><div class="pip">${SUIT_SVG[c.s] || ''}</div>
    <span class="cn">${NAMES[c.v]}</span><span class="cv br">${c.v}</span></div>`;
}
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
function connect() {
  if (es) es.close();
  history.replaceState(null, '', `?room=${session.room}`);
  es = new EventSource(`/api/events?room=${encodeURIComponent(session.room)}&token=${encodeURIComponent(session.token)}`);
  es.onmessage = (ev) => { connErrors = 0; S = JSON.parse(ev.data); render(); };
  es.onerror = () => {
    connErrors++;
    render();
    if (connErrors > 4 && !S) { es.close(); es = null; saveSession(null); S = null; toast('Partie introuvable (le serveur a peut-être redémarré).', 'err'); renderHome(); }
  };
}
function leave() {
  if (!confirm('Quitter la partie ?')) return;
  if (es) es.close();
  es = null; S = null; lastLogSeen = null;
  saveSession(null);
  history.replaceState(null, '', location.pathname);
  renderHome();
}

// ---------------- toasts ----------------
function toast(msg, cls = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + cls;
  t.textContent = msg;
  const box = document.getElementById('toasts');
  box.appendChild(t);
  while (box.children.length > 2) box.firstChild.remove();
  setTimeout(() => t.remove(), 3300);
}
function processLog() {
  if (!S) return;
  const maxN = S.log.length ? S.log[S.log.length - 1].n : 0;
  if (lastLogSeen == null) { lastLogSeen = maxN; return; }
  for (const l of S.log) if (l.n > lastLogSeen && l.big) {
    let msg = l.text;
    if (l.kind === 'points') {
      const r = l.reason || '';
      if (/Bunt|bunt/.test(r)) msg = `${r.startsWith('Bunt sur') ? '💥 5 !' : r.startsWith('Triple') ? '💥💥 10 !' : '👊 BUNT !'}  ${shortTeam(l.team)} +${l.pts}`;
      else msg = `+${l.pts} ${shortTeam(l.team)} — ${r}`;
    }
    toast(msg, /BUNT|10 !|5 !|🏆|🎉/.test(msg) ? 'huge' : '');
  }
  for (const l of S.log) if (l.n > lastLogSeen && l.kind === 'points' && /Missa/.test(l.reason || '')) toast(`🧹 MISSA ! ${shortTeam(l.team)} +1`);
  lastLogSeen = maxN;
}

// ---------------- accueil ----------------
const shortTeam = (t) => S.numPlayers === 4 ? `Équipe ${t ? 'B' : 'A'}` : (S.players[t]?.name || '');
const RULES = `
<details class="rules"><summary>📜 Rappel des règles</summary>
<p><b>Cartes :</b> jeu espagnol de 40 cartes (1-7, Sota 10, Caballo 11, Rey 12). 2 joueurs face à face, ou 4 joueurs en 2 équipes (coéquipier en face).</p>
<p><b>Début :</b> tirage au hasard, la plus petite carte distribue et joue en dernier. Le joueur à sa droite commence.
Distribution : 4 cartes chacun (à 4 joueurs : 4 puis 3, 3).</p>
<p><b>Annonces</b> à chaque distribution : paire = <b>Ronda</b> (1 pt), brelan = <b>Tringat</b> (5 pts). La plus forte annonce remporte les points de toutes les annonces. Ne pas annoncer (ou fausse annonce) = 5 pts pour l'adversaire.</p>
<p><b>Jeu :</b> poser une carte de même valeur qu'une carte du tapis la ramasse, ainsi que la suite continue (ex. 2 → 3, 4, 5…; 7 est suivi de 10).
Répondre à la carte que l'adversaire vient de jouer = <b>Bunt</b> (1 pt). Re-répondre = <b>5</b>, puis <b>10</b>. Vider le tapis = <b>Missa</b> (1 pt).</p>
<p><b>Dernière carte du donneur :</b> s'il ne ramasse rien ou ramasse avec un As → 5 pts à l'adversaire et il redistribue. Ramasser avec un Rey → +5 pts. Sinon la donne passe à droite.</p>
<p><b>Fin de donne :</b> l'équipe qui a plus de 20 cartes marque l'excédent (25 cartes → 5 pts).</p>
<p><b>Score :</b> 1 pt = caillou, 5 pts = bâtonnet. Un set se gagne à 20 points (4 bâtonnets), et <b>le dernier point doit être un bunt</b>. La partie : 2 sets (40 points).</p>
</details>`;

function renderHome(err) {
  const name = localStorage.getItem('ronda-name') || '';
  const room = (params.get('room') || '').toUpperCase();
  $app.innerHTML = `
  <div class="panel">
    <h1>🃏 Ronda</h1>
    <p class="sub">Entre amis, sur le même WiFi</p>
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
function canTake(c) {
  if (S.table.some((t) => t.v === c.v)) return true;
  const la = S.lastAction;
  const prev = (S.me - 1 + S.numPlayers) % S.numPlayers;
  return !!(la && la.seat === prev && la.card.v === c.v && (la.level > 0 || la.captured.length === 0));
}

function oppHTML(seat, cls) {
  const p = S.players[seat];
  if (!p) return `<div class="opp ${cls}"></div>`;
  const badges = [];
  if (seat === S.dealer) badges.push('<span class="badge" title="Donneur">🃏</span>');
  if (S.phase === 'announce') badges.push(`<span class="badge">${S.announced[seat] ? '✓' : '…'}</span>`);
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
  const myTurn = S.phase === 'play' && S.turn === me;
  const phaseTxt = {
    draw: 'Tirage du donneur', announce: 'Annonces', play: myTurn ? '<b>À toi de jouer !</b>' : `Tour de <b>${esc(S.players[S.turn]?.name || '')}</b>`,
    handEnd: 'Fin de la donne', setEnd: 'Fin du set', gameOver: 'Partie terminée',
  }[S.phase] || '';

  const tableIds = new Set(S.table.map((c) => c.id));
  const tableHTML = S.table.length
    ? `<div class="tcards">${S.table.map((c) => cardHTML(c, prevTableIds.has(c.id) ? '' : 'new')).join('')}</div>`
    : '<div class="empty">Tapis vide</div>';
  prevTableIds = tableIds;

  let last = '';
  const la = S.lastAction;
  if (la && (S.phase === 'play' || S.phase === 'announce' || S.phase === 'handEnd')) {
    const who = S.players[la.seat]?.name || '';
    const took = la.level > 0 || la.captured.length > 0;
    last = `<div class="lastplay"><span>${esc(who)}</span> ${cardHTML(la.card)} ${took ? `+${la.captured.length + 1} cartes` : ''}
      ${la.level === 1 ? '<b>BUNT</b>' : la.level === 2 ? '<b>5 !</b>' : la.level >= 3 ? '<b>10 !</b>' : ''}</div>`;
  }

  // main du joueur
  let handCls = 'hand' + (myTurn ? '' : ' wait');
  const handHTML = S.hand.map((c) => cardHTML(c, myTurn ? `playable${canTake(c) ? ' hint' : ''}` : '')).join('');

  let prompt = '';
  if (S.phase === 'announce') {
    if (!S.myAnnounce) {
      prompt = `<div class="prompt">Annonce <span class="help">(oubli = pénalité)</span>
        <div class="btns"><button data-claim="ronda">Ronda<small> paire</small></button><button data-claim="tringat">Tringat<small> brelan</small></button><button class="secondary" data-claim="rien">Rien</button></div></div>`;
    } else {
      const n = S.announced.filter(Boolean).length;
      prompt = `<div class="prompt">Annonce : <b>${S.myAnnounce}</b> — en attente ${n}/${N}…</div>`;
    }
  }

  const myBadges = [];
  if (me === S.dealer) myBadges.push('<span class="badge">🃏 Donneur</span>');
  myBadges.push(`<span class="badge">Ramassées : ${S.piles[meP.team]}</span>`);

  const opps = N === 4
    ? oppHTML(rel(2), 'top') + oppHTML(rel(3), 'left') + oppHTML(rel(1), 'right')
    : oppHTML(rel(1), 'top');

  $app.innerHTML = `
  <div id="game">
    <div class="scorebar">
      ${scoreHTML(0)}
      <div class="center-info">Set ${S.setNumber}<br>${phaseTxt}<br><span style="opacity:.8">Paquet : ${S.deckCount}</span><br>
        <a href="#" id="logbtn">📜 journal</a> · <a href="#" id="leave">quitter</a></div>
      ${scoreHTML(1)}
    </div>
    <div class="board ${N === 2 ? 'two' : ''}">
      ${opps}
      <div class="tapis">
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
    ${modalHTML()}
    ${connErrors ? '<div class="conn">Connexion perdue… reconnexion</div>' : ''}
  </div>`;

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
    const nd = S.summary.nextDealer;
    const canGo = S.me === nd || S.host;
    return `<div class="overlay"><div class="modal"><h2>Fin de la donne</h2>
      <table><tr><td></td><td>Cartes</td><td>Points</td></tr>
      ${[0, 1].map((t) => `<tr><td style="text-align:left">${esc(S.teamNames[t])}</td><td>${S.summary.piles[t]}</td><td><b>${S.scores[t]}</b></td></tr>`).join('')}</table>
      <p class="muted">Prochain donneur : <b>${nameOf(nd)}</b></p>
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
  if (!S) { $app.innerHTML = '<div class="panel"><h1>🃏</h1><p class="sub">Connexion…</p></div>'; return; }
  processLog();
  if (S.phase === 'lobby') renderLobby(); else renderGame();
}

fetch('/api/info').then((r) => r.json()).then((j) => { infoUrls = j.urls || []; if (S && S.phase === 'lobby') render(); }).catch(() => {});
if (session && (!params.get('room') || params.get('room').toUpperCase() === session.room)) connect();
render();
