'use strict';
// Moteur du jeu Ronda (règles décrites dans README.md)
const crypto = require('crypto');

const VALUES = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
const SUITS = ['oros', 'copas', 'espadas', 'bastos'];
const NAMES = { 1: 'As', 2: 'Dos', 3: 'Tres', 4: 'Cuatro', 5: 'Cinco', 6: 'Seis', 7: 'Siete', 10: 'Sota', 11: 'Caballo', 12: 'Rey' };
const rank = (v) => VALUES.indexOf(v);
const cardName = (c) => `${NAMES[c.v]} de ${c.s}`;

function newDeck() {
  const d = [];
  for (const s of SUITS) for (const v of VALUES) d.push({ v, s, id: `${v}-${s}` });
  for (let i = d.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

// Meilleure combinaison d'une main : { type: 'tringla'|'ronda', v, count } ou null
// count = nombre de paires (1 ou 2) pour une Ronda
function bestCombo(hand) {
  const count = {};
  for (const c of hand) count[c.v] = (count[c.v] || 0) + 1;
  const vals = Object.keys(count).map(Number).sort((a, b) => rank(b) - rank(a));
  const t = vals.find((v) => count[v] >= 3);
  if (t != null) return { type: 'tringla', v: t, count: 1 };
  const pairs = vals.filter((v) => count[v] === 2);
  if (pairs.length) return { type: 'ronda', v: pairs[0], count: pairs.length };
  return null;
}
function comboBeats(a, b) {
  if (a.type !== b.type) return a.type === 'tringla';
  return rank(a.v) > rank(b.v);
}
const CLAIM_LABEL = { ronda: 'Ronda', ronda2: '2 Rondas', tringla: 'Tringla', rien: 'Rien' };
const comboLabel = (c) => (c.type === 'tringla' ? 'Tringla' : c.count > 1 ? '2 Rondas' : 'Ronda');

class RondaGame {
  constructor({ numPlayers = 4, target = 20, setsToWin = 2 } = {}) {
    this.numPlayers = numPlayers === 2 ? 2 : 4;
    this.target = target;
    this.setsToWin = setsToWin;
    this.players = new Array(this.numPlayers).fill(null); // index = siège ; { name, hand }
    this.phase = 'lobby';
    this.scores = [0, 0];
    this.setsWon = [0, 0];
    this.setNumber = 1;
    this.log = [];
    this.logSeq = 0;
    this.dealer = null;
    this.turn = null;
    this.table = [];
    this.deck = [];
    this.piles = [0, 0];
    this.lastPlay = null;
    this.lastAction = null;
    this.pendingWin = null;
    this.announces = {};
    this.drawCards = null;
    this.summary = null;
    this.winner = null;
  }

  // ---------- utilitaires ----------
  team(seat) { return seat % 2; }
  next(seat) { return (seat + 1) % this.numPlayers; }
  teamName(t) {
    const names = this.players.filter((p, i) => p && i % 2 === t).map((p) => p.name);
    return this.numPlayers === 2 ? names[0] || `Joueur ${t + 1}` : `Équipe ${t ? 'B' : 'A'} (${names.join(' & ')})`;
  }
  pname(seat) { return this.players[seat] ? this.players[seat].name : `Siège ${seat + 1}`; }
  // Le journal contient des codes (key + paramètres) : chaque téléphone les traduit dans sa langue
  addLog(key, p = {}, kind = 'info', extra = {}) {
    this.log.push({ n: ++this.logSeq, key, p, kind, ...extra });
    if (this.log.length > 200) this.log.shift();
  }
  isFull() { return this.players.filter(Boolean).length === this.numPlayers; }

  // bunt = true : ces points peuvent faire gagner le set. Sinon le score est plafonné à target-1
  addPoints(team, pts, reason, bunt = false) {
    if (pts <= 0 || this.phase === 'setEnd' || this.phase === 'gameOver') return;
    const before = this.scores[team];
    let after = before + pts;
    let capped = false;
    if (!bunt && after >= this.target) { after = Math.max(before, this.target - 1); capped = true; }
    this.scores[team] = after;
    const cat = reason.cat;
    if (this.handPts) {
      this.handPts[team][cat] = (this.handPts[team][cat] || 0) + (after - before);
      if (capped) this.handPts[team].perdus = (this.handPts[team].perdus || 0) + (before + pts - after);
    }
    this.addLog('points', { team, pts, r: reason.key, rp: reason.p || {}, capped, after }, 'points', { team, pts, cat, big: pts >= 5 || bunt || cat === 'annonces' || cat === 'penalites' });
    if (bunt && after >= this.target) this.pendingWin = team; // validé à la fin du coup (l'adversaire peut encore répondre)
  }

  // Bunt sur bunt : l'adversaire perd les points de son bunt (et de sa missa éventuelle)
  cancelGain(g) {
    if (!g || this.phase === 'setEnd' || this.phase === 'gameOver') return;
    const before = this.scores[g.team];
    const want = (g.bunt || 0) + (g.missa || 0);
    if (want <= 0) return;
    const after = Math.max(0, before - want);
    const lost = before - after;
    this.scores[g.team] = after;
    if (this.handPts) {
      const hp = this.handPts[g.team];
      const m = Math.min(g.missa || 0, lost);
      if (m) hp.missa = (hp.missa || 0) - m;
      if (lost - m) hp.bunt = (hp.bunt || 0) - (lost - m);
    }
    this.addLog('cancel', { team: g.team, pts: lost, after, missa: !!g.missa }, 'penalty', { team: g.team, pts: -lost, cat: 'bunt', big: true });
    if (this.pendingWin === g.team && this.scores[g.team] < this.target) this.pendingWin = null;
  }

  // Valide la victoire en attente : personne n'a répondu au bunt gagnant
  settlePending() {
    const t = this.pendingWin;
    this.pendingWin = null;
    if (t != null && this.scores[t] >= this.target && this.phase === 'play') this.winSet(t);
  }

  // ---------- déroulement ----------
  start() {
    if (this.phase !== 'lobby') throw new Error('e.started');
    if (!this.isFull()) throw new Error('e.missing');
    this.addLog('start', { target: this.target, sets: this.setsToWin }, 'big');
    this.drawForDealer();
  }

  drawForDealer() {
    // Tirage au hasard : le plus petit distribue (en cas d'égalité, on retire)
    for (;;) {
      const d = newDeck();
      const cards = this.players.map(() => d.pop());
      const min = Math.min(...cards.map((c) => rank(c.v)));
      const holders = cards.map((c, i) => (rank(c.v) === min ? i : -1)).filter((i) => i >= 0);
      if (holders.length === 1) {
        this.drawCards = cards;
        this.dealer = holders[0];
        break;
      }
    }
    this.phase = 'draw';
    this.addLog('draw', { draws: this.drawCards.map((c, i) => ({ seat: i, v: c.v })) });
    this.addLog('dealer', { dealer: this.dealer, first: this.next(this.dealer) }, 'big');
  }

  startHand() {
    this.deck = newDeck();
    this.table = [];
    this.piles = [0, 0];
    this.lastPlay = null;
    this.lastAction = null;
    this.lastCaptureTeam = null;
    this.lastCaptureSeat = null;
    this.restOfTable = null;
    this.dealerLast = null;
    this.handPts = [{}, {}];
    this.handStartScores = [...this.scores];
    this.dealsDone = 0;
    this.summary = null;
    for (const p of this.players) p.hand = [];
    this.addLog('newHand', { set: this.setNumber, dealer: this.dealer }, 'section');
    this.deal();
  }

  deal() {
    const n = this.numPlayers === 2 ? 4 : this.dealsDone === 0 ? 4 : 3;
    let s = this.next(this.dealer);
    for (let k = 0; k < this.numPlayers; k++) {
      this.players[s].hand.push(...this.deck.splice(-n, n));
      s = this.next(s);
    }
    this.dealsDone++;
    this.lastPlay = null; // pas de bunt sur une carte posée pendant la distribution précédente
    this.announces = {};
    this.claimsPublic = false;
    this.dealHands = this.players.map((p) => [...p.hand]); // mains au moment de la distribution
    this.phase = 'announce';
    this.turn = this.next(this.dealer);
    this.addLog('deal', { n, left: this.deck.length });
    if (this.deck.length === 0)
      this.addLog('lastDeal', { n }, 'big', { big: true, lastDeal: true });
  }

  announce(seat, claim) {
    if (this.phase !== 'announce') throw new Error('e.notAnnounce');
    if (!CLAIM_LABEL[claim]) throw new Error('e.badClaim');
    if (this.announces[seat]) throw new Error('e.already');
    this.announces[seat] = claim;
    if (Object.keys(this.announces).length < this.numPlayers) return;
    // Tout le monde a annoncé : on révèle seulement le TYPE (pas la valeur)
    this.claimsPublic = true;
    const said = [];
    for (let k = 0, s = this.next(this.dealer); k < this.numPlayers; k++, s = this.next(s))
      if (this.announces[s] !== 'rien') said.push({ seat: s, claim: this.announces[s] }); // type seulement, jamais la valeur
    if (said.length) this.addLog('announces', { list: said }, 'announce', { big: true });
    else this.addLog('noAnnounce', {}, 'announce');
    this.phase = 'play';
  }

  // Appelé quand toutes les cartes de la distribution ont été jouées
  resolveAnnounces() {
    if (!this.dealHands) return;
    const valid = []; // { seat, combo }
    const anyClaim = Object.values(this.announces).some((c) => c !== 'rien');
    for (let k = 0, s = this.next(this.dealer); k < this.numPlayers; k++, s = this.next(s)) {
      const claim = this.announces[s];
      const combo = bestCombo(this.dealHands[s]);
      const opp = 1 - this.team(s);
      if (!claim) continue;
      if (claim === 'rien') {
        if (combo) {
          this.addLog('forgot', { seat: s, combo }, 'penalty', { big: true });
          this.addPoints(opp, 5, { cat: 'penalites', key: 'forgot', p: { seat: s } });
        }
        continue;
      }
      const ok = combo && (claim === 'ronda' || (claim === 'ronda2' && combo.type === 'ronda' && combo.count >= 2) || (claim === 'tringla' && combo.type === 'tringla'));
      if (!ok) {
        this.addLog('false', { seat: s, claim }, 'penalty', { big: true });
        this.addPoints(opp, 5, { cat: 'penalites', key: 'false', p: { seat: s } });
        continue;
      }
      const c = claim === 'ronda' ? { type: 'ronda', v: combo.v, count: 1 } : combo;
      valid.push({ seat: s, combo: c });
    }
    if (anyClaim && valid.length) {
      this.addLog('reveal', { list: valid.map((x) => ({ seat: x.seat, combo: x.combo })) }, 'announce', { big: true });
      let best = valid[0];
      for (const x of valid) if (comboBeats(x.combo, best.combo)) best = x;
      const pts = valid.reduce((a, x) => a + (x.combo.type === 'tringla' ? 5 : x.combo.count), 0);
      this.addPoints(this.team(best.seat), pts, valid.length > 1
        ? { cat: 'annonces', key: 'annonces', p: { seat: best.seat, combo: best.combo } }
        : { cat: 'annonces', key: 'annonce', p: { combo: best.combo } });
    }
    this.dealHands = null;
  }

  play(seat, cardId) {
    if (this.phase !== 'play') throw new Error('e.notPlay');
    if (this.turn !== seat) throw new Error('e.notTurn');
    const hand = this.players[seat].hand;
    const idx = hand.findIndex((c) => c.id === cardId);
    if (idx < 0) throw new Error('e.noCard');
    const card = hand.splice(idx, 1)[0];
    const v = card.v;
    const team = this.team(seat);
    const lastCardOfHand = this.deck.length === 0 && this.players.every((p) => p.hand.length === 0);
    const lp = this.lastPlay;
    const tableBefore = [...this.table];
    const captured = [];
    let level = 0;

    // Bunt : on répond à la carte que le joueur précédent vient de jouer
    if (lp && lp.seat === (seat - 1 + this.numPlayers) % this.numPlayers && lp.value === v && lp.level >= 0) {
      if (lp.level === 0) {
        const i = this.table.findIndex((c) => c.id === lp.cardId);
        if (i >= 0) { captured.push(this.table.splice(i, 1)[0]); level = 1; }
      } else level = lp.level + 1;
    }
    if (level === 0) {
      const i = this.table.findIndex((c) => c.v === v);
      if (i >= 0) captured.push(this.table.splice(i, 1)[0]);
    }
    const took = level > 0 || captured.length > 0;
    if (took) {
      // Suite continue : v+1, v+2, ... (7 est suivi par 10)
      for (let k = rank(v) + 1; k < VALUES.length; k++) {
        const i = this.table.findIndex((c) => c.v === VALUES[k]);
        if (i < 0) break;
        captured.push(this.table.splice(i, 1)[0]);
      }
      this.piles[team] += captured.length + 1;
      this.lastCaptureTeam = team;
      this.lastCaptureSeat = seat;
    } else {
      this.table.push(card);
    }
    this.lastPlay = { seat, value: v, cardId: card.id, card, level: took ? (level > 0 ? level : -1) : 0 };
    this.lastAction = { seat, card, captured, level, n: this.logSeq + 1, tableBefore, answered: level > 0 ? lp.card : null, missa: took && this.table.length === 0 };
    this.addLog('play', { seat, card, took, n: captured.length + 1 }, 'play', { seat });

    if (level >= 2) this.cancelGain(lp.gain);
    const gain = { team, bunt: 0, missa: 0 };
    if (level > 0) {
      const before = this.scores[team];
      if (level === 1) this.addPoints(team, 1, { cat: 'bunt', key: 'bunt1' }, true);
      else if (level === 2) this.addPoints(team, 5, { cat: 'bunt', key: 'bunt2' }, true);
      else this.addPoints(team, 10, { cat: 'bunt', key: 'bunt3' }, true);
      gain.bunt = this.scores[team] - before;
    }
    if (took && this.table.length === 0) {
      const before = this.scores[team];
      this.addPoints(team, 1, { cat: 'missa', key: 'missa' });
      gain.missa = this.scores[team] - before;
    }
    this.lastPlay.gain = gain;

    // Bunt gagnant : le joueur suivant peut encore répondre (5, puis 10) s'il a une carte de cette valeur
    if (this.pendingWin != null) {
      const nxt = this.next(seat);
      const canAnswer = level > 0 && this.pendingWin === team && this.players[nxt].hand.some((c) => c.v === v);
      if (canAnswer) {
        this.addLog('pendingWin', { team, seat: nxt, v, pts: level >= 2 ? 10 : 5, target: this.target }, 'big', { big: true });
      } else {
        this.settlePending();
        if (this.phase !== 'play') return;
      }
    }
    if (this.players.every((p) => p.hand.length === 0)) this.resolveAnnounces();

    if (lastCardOfHand) {
      // Dernière carte du donneur
      let nextDealer;
      this.dealerLast = { seat, card, took, count: took ? captured.length + 1 : 0, outcome: !took ? 'rien' : v === 1 ? 'as' : v === 12 ? 'rey' : 'ok' };
      if (!took || v === 1) {
        this.addLog(!took ? 'dealerNone' : 'dealerAs', { seat }, 'penalty', { big: true });
        this.addPoints(1 - team, 5, { cat: 'dernier', key: 'dealerPen' });
        nextDealer = this.dealer;
      } else {
        if (v === 12) this.addPoints(team, 5, { cat: 'dernier', key: 'rey' });
        nextDealer = this.next(this.dealer);
      }
      this.endHand(nextDealer);
      return;
    }

    this.turn = this.next(seat);
    if (this.players.every((p) => p.hand.length === 0)) this.deal();
  }

  endHand(nextDealer) {
    if (this.phase !== 'play') return;
    if (this.table.length) {
      const who = this.lastCaptureSeat != null ? this.lastCaptureSeat : this.dealer;
      const t = this.team(who);
      this.restOfTable = { count: this.table.length, seat: who, cards: [...this.table] };
      this.addLog('lastTrick', { seat: who, n: this.table.length }, 'big', { big: true });
      this.piles[t] += this.table.length;
      this.table = [];
    }
    const [a, b] = this.piles;
    this.addLog('count', { a, b }, 'section');
    const half = 20;
    if (a > half) this.addPoints(0, a - half, { cat: 'cartes', key: 'cards', p: { n: a } });
    else if (b > half) this.addPoints(1, b - half, { cat: 'cartes', key: 'cards', p: { n: b } });
    this.summary = {
      piles: [a, b], nextDealer, rest: this.restOfTable || null, dealerLast: this.dealerLast,
      handPts: this.handPts, startScores: this.handStartScores, scores: [...this.scores],
      dealer: this.dealer, sameDealer: nextDealer === this.dealer,
    };
    this.nextDealer = nextDealer;
    if (this.phase === 'play') this.phase = 'handEnd';
  }

  winSet(team) {
    this.setsWon[team]++;
    this.winner = team;
    this.addLog('setWon', { team, set: this.setNumber, s0: this.scores[0], s1: this.scores[1] }, 'big', { big: true });
    if (this.setsWon[team] >= this.setsToWin) {
      this.phase = 'gameOver';
      this.addLog('gameWon', { team }, 'big', { big: true });
    } else {
      this.phase = 'setEnd';
    }
    this.nextDealer = this.next(this.dealer);
  }

  // Bouton « continuer » (donneur ou n'importe qui)
  proceed() {
    if (this.phase === 'draw') return this.startHand();
    if (this.phase === 'handEnd') { this.dealer = this.nextDealer; return this.startHand(); }
    if (this.phase === 'setEnd') {
      this.scores = [0, 0];
      this.setNumber++;
      this.dealer = this.nextDealer;
      this.winner = null;
      return this.startHand();
    }
    if (this.phase === 'gameOver') {
      this.scores = [0, 0];
      this.setsWon = [0, 0];
      this.setNumber = 1;
      this.winner = null;
      this.addLog('newGame', {}, 'section');
      return this.drawForDealer();
    }
    throw new Error('e.nothing');
  }

  view(seat) {
    return {
      phase: this.phase,
      me: seat,
      numPlayers: this.numPlayers,
      target: this.target,
      setsToWin: this.setsToWin,
      setNumber: this.setNumber,
      players: this.players.map((p, i) => (p ? { name: p.name, seat: i, team: i % 2, connected: !!p.connected, bot: !!p.bot, handCount: p.hand.length } : null)),
      teamNames: [this.teamName(0), this.teamName(1)],
      hand: seat != null && this.players[seat] ? [...this.players[seat].hand].sort((a, b) => rank(a.v) - rank(b.v)) : [],
      table: this.table,
      scores: this.scores,
      setsWon: this.setsWon,
      piles: this.piles,
      dealer: this.dealer,
      turn: this.turn,
      deckCount: this.deck.length,
      announced: this.players.map((_, i) => !!this.announces[i]),
      myAnnounce: this.announces[seat] || null,
      claims: this.claimsPublic && this.phase !== 'announce' ? this.players.map((_, i) => this.announces[i] || null) : null,
      drawCards: this.phase === 'draw' ? this.drawCards : null,
      summary: this.summary,
      winner: this.winner,
      pendingWin: this.pendingWin ?? null,
      lastAction: this.lastAction,
      log: this.log.slice(-60),
    };
  }
}

module.exports = { RondaGame, VALUES, SUITS, NAMES, bestCombo, newDeck };
