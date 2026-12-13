'use strict';
// Robot : annonce toujours la vérité et choisit une carte avec une petite part de hasard.
const { VALUES, bestCombo } = require('./game');

const rank = (v) => VALUES.indexOf(v);

function botAnnounce(g, seat) {
  const combo = bestCombo(g.dealHands ? g.dealHands[seat] : g.players[seat].hand);
  if (!combo) return 'rien';
  if (combo.type === 'tringla') return 'tringla';
  return combo.count > 1 ? 'ronda2' : 'ronda';
}

// Ce que ramasserait la carte c (sans modifier la partie)
function simulate(g, seat, c) {
  const lp = g.lastPlay;
  const table = [...g.table];
  let level = 0, n = 0;
  if (lp && lp.seat === (seat - 1 + g.numPlayers) % g.numPlayers && lp.value === c.v && lp.level >= 0) {
    if (lp.level === 0) {
      const i = table.findIndex((x) => x.id === lp.cardId);
      if (i >= 0) { table.splice(i, 1); level = 1; n = 1; }
    } else level = lp.level + 1;
  }
  if (level === 0) {
    const i = table.findIndex((x) => x.v === c.v);
    if (i >= 0) { table.splice(i, 1); n = 1; }
  }
  const took = level > 0 || n > 0;
  if (took) {
    for (let k = rank(c.v) + 1; k < VALUES.length; k++) {
      const i = table.findIndex((x) => x.v === VALUES[k]);
      if (i < 0) break;
      table.splice(i, 1); n++;
    }
  }
  return { level, took, n, empty: took && table.length === 0, tableAfter: table };
}

function botPlay(g, seat) {
  const hand = g.players[seat].hand;
  const lastOfHand = g.deck.length === 0 && g.players.every((p, i) => p.hand.length === (i === seat ? 1 : 0));
  let best = null, bestScore = -Infinity;
  for (const c of hand) {
    const r = simulate(g, seat, c);
    let s = Math.random() * 3; // un peu de hasard
    if (r.level) s += 60 + r.level * 25;
    if (r.took) s += 8 * (r.n + 1) + (r.empty ? 12 : 0);
    else {
      // poser une carte : éviter les valeurs que l'adversaire pourrait reprendre avec une suite
      s -= 4;
      if (r.tableAfter.some((x) => rank(x.v) === rank(c.v) - 1)) s -= 6;
      s += rank(c.v) * 0.3; // garder plutôt les petites cartes pour ramasser
      if (hand.some((x) => x !== c && x.v === c.v)) s += 3; // on garde la paire pour répondre en bunt
    }
    if (lastOfHand) {
      if (!r.took) s -= 100;
      else if (c.v === 1) s -= 80;
      else if (c.v === 12) s += 40;
    }
    if (s > bestScore) { bestScore = s; best = c; }
  }
  return best;
}

module.exports = { botAnnounce, botPlay };
