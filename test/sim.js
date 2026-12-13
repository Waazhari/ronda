'use strict';
const assert = require('assert');
const { RondaGame, bestCombo } = require('../game');

function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }

// --- tests ciblés ---
function setup(n) {
  const g = new RondaGame({ numPlayers: n });
  for (let i = 0; i < n; i++) g.players[i] = { name: 'P' + i, hand: [] };
  return g;
}
const C = (v, s = 'oros') => ({ v, s, id: `${v}-${s}` });
{ // bunt + missa, puis 5, puis 10
  const g = setup(4); g.phase = 'play'; g.dealer = 3; g.turn = 0; g.deck = [C(1,'x')];
  g.players[0].hand = [C(5,'oros'), C(1)]; g.players[1].hand = [C(5,'copas'), C(2)];
  g.players[2].hand = [C(5,'espadas'), C(3)]; g.players[3].hand = [C(5,'bastos'), C(4)];
  g.play(0, '5-oros'); assert.deepStrictEqual(g.scores, [0, 0]);
  g.play(1, '5-copas'); assert.deepStrictEqual(g.scores, [0, 2]); // bunt + missa
  g.play(2, '5-espadas'); assert.deepStrictEqual(g.scores, [6, 0]); // 5 + missa, B perd son bunt et sa missa
  g.play(3, '5-bastos'); assert.deepStrictEqual(g.scores, [0, 11]); // 10 + missa, A perd son bunt et sa missa
  assert.deepStrictEqual(g.piles, [1, 3]);
}
{ // suite continue : 2 sur tapis 2,3,4,6 → prend 2,3,4
  const g = setup(2); g.phase = 'play'; g.dealer = 1; g.turn = 0; g.deck = [C(1,'x')];
  g.table = [C(3), C(2), C(4), C(6)]; g.players[0].hand = [C(2,'copas'), C(7)]; g.players[1].hand = [C(7,'copas')];
  g.play(0, '2-copas'); assert.strictEqual(g.table.length, 1); assert.strictEqual(g.piles[0], 4);
  // 7 → 10 consécutif
  const h = setup(2); h.phase = 'play'; h.dealer = 1; h.turn = 0; h.deck = [C(1,'x')];
  h.table = [C(7), C(10), C(11)]; h.players[0].hand = [C(7,'copas'), C(1)]; h.players[1].hand = [C(1,'b')];
  h.play(0, '7-copas'); assert.strictEqual(h.table.length, 0); assert.deepStrictEqual(h.scores, [1, 0]);
}
{ // annonces : 3 rondas + 1 tringat → tringat gagne 5+3
  const g = setup(4); g.dealer = 3; g.phase = 'announce';
  g.players[0].hand = [C(2), C(2,'c'), C(5), C(6)]; g.players[1].hand = [C(12), C(12,'c'), C(5,'c'), C(6,'c')];
  g.players[2].hand = [C(3), C(3,'c'), C(3,'e'), C(7)]; g.players[3].hand = [C(11), C(11,'c'), C(1), C(4)];
  g.dealHands = g.players.map((p) => [...p.hand]);
  g.announce(0, 'ronda'); g.announce(1, 'ronda'); g.announce(2, 'tringla'); g.announce(3, 'ronda');
  assert.deepStrictEqual(g.scores, [0, 0], 'rien avant la fin de la distribution'); assert.strictEqual(g.phase, 'play');
  const ann = g.log.filter((l) => l.key === 'announces'); assert.strictEqual(ann.length, 1);
  assert.ok(!/"v"/.test(JSON.stringify(ann)), 'valeurs cachées');
  g.resolveAnnounces();
  assert.deepStrictEqual(g.scores, [8, 0]);
  // oubli → pénalité 5
  const h = setup(2); h.dealer = 1; h.phase = 'announce';
  h.players[0].hand = [C(2), C(2,'c'), C(5), C(6)]; h.players[1].hand = [C(1), C(3), C(5,'c'), C(6,'c')];
  h.dealHands = h.players.map((p) => [...p.hand]);
  h.announce(0, 'rien'); h.announce(1, 'rien'); h.resolveAnnounces(); assert.deepStrictEqual(h.scores, [0, 5]);
  // 2 Rondas = 2 points, plus forte que la Ronda adverse de 7
  const k = setup(2); k.dealer = 1; k.phase = 'announce';
  k.players[0].hand = [C(2), C(2,'c'), C(10), C(10,'c')]; k.players[1].hand = [C(7), C(7,'c'), C(5,'c'), C(6,'c')];
  k.dealHands = k.players.map((p) => [...p.hand]);
  k.announce(0, 'ronda2'); k.announce(1, 'ronda'); k.resolveAnnounces(); assert.deepStrictEqual(k.scores, [3, 0]);
  // fausse annonce 2 Rondas
  const f = setup(2); f.dealer = 1; f.phase = 'announce';
  f.players[0].hand = [C(2), C(2,'c'), C(5), C(10,'c')]; f.players[1].hand = [C(7), C(1,'c'), C(5,'c'), C(6,'c')];
  f.dealHands = f.players.map((p) => [...p.hand]);
  f.announce(0, 'ronda2'); f.announce(1, 'rien'); f.resolveAnnounces(); assert.deepStrictEqual(f.scores, [0, 5]);
}
{ // plafond : le dernier point doit être un bunt
  const g = setup(2); g.scores = [19, 0]; g.phase = 'play'; g.addPoints(0, 3, { cat: 'missa', key: 'missa' }); assert.strictEqual(g.scores[0], 19);
  g.addPoints(0, 1, { cat: 'bunt', key: 'bunt1' }, true); assert.strictEqual(g.phase, 'setEnd'); assert.deepStrictEqual(g.setsWon, [1, 0]);
}

{ // le reste du tapis va au joueur du dernier pli
  const g = setup(2); g.phase = 'play'; g.dealer = 1; g.turn = 0; g.deck = [];
  g.table = [C(3), C(6)]; g.players[0].hand = [C(3,'c')]; g.players[1].hand = [C(12,'c')];
  g.handPts = [{}, {}];
  g.play(0, '3-c'); g.play(1, '12-c');
  assert.strictEqual(g.phase, 'handEnd');
  assert.strictEqual(g.summary.rest.count, 2); assert.strictEqual(g.summary.rest.seat, 0);
  assert.deepStrictEqual(g.summary.rest.cards.map((c) => c.v), [6, 12]);
  // bilan : le donneur (siège 1) n'a rien ramassé → pénalité de 5 pour l'équipe 0, il redistribue
  assert.strictEqual(g.summary.dealerLast.outcome, 'rien'); assert.strictEqual(g.summary.sameDealer, true);
  assert.strictEqual(g.summary.handPts[0].dernier, 5);
  assert.deepStrictEqual(g.piles, [4, 0]);
}
// tout message du journal est un code + paramètres (traduit sur chaque téléphone)
const KNOWN = ['start','draw','dealer','newHand','deal','lastDeal','announces','noAnnounce','forgot','false','reveal','play','dealerNone','dealerAs','lastTrick','count','setWon','gameWon','newGame','points','cancel'];
// --- simulations aléatoires ---
let games = 0, hands = 0;
for (const n of [2, 4]) for (let t = 0; t < 300; t++) {
  const g = new RondaGame({ numPlayers: n });
  for (let i = 0; i < n; i++) g.players[i] = { name: 'P' + i, hand: [] };
  g.start();
  let steps = 0;
  while (g.phase !== 'gameOver' && steps++ < 1e6) {
    if (g.phase === 'draw' || g.phase === 'setEnd') g.proceed();
    else if (g.phase === 'handEnd') {
      hands++;
      assert.strictEqual(g.summary.piles[0] + g.summary.piles[1], 40, 'total cartes = 40');
      for (const t of [0, 1]) {
        const sum = Object.entries(g.summary.handPts[t]).filter(([k]) => k !== 'perdus').reduce((x, [, y]) => x + y, 0);
        assert.strictEqual(g.summary.startScores[t] + sum, g.summary.scores[t], 'bilan = écart de score');
      }
      g.proceed();
    } else if (g.phase === 'announce') {
      for (let s = 0; s < n; s++) if (!g.announces[s] && g.phase === 'announce') {
        const c = bestCombo(g.players[s].hand);
        g.announce(s, Math.random() < 0.1 ? 'rien' : !c ? 'rien' : c.type === 'tringla' ? 'tringla' : c.count > 1 ? 'ronda2' : 'ronda');
      }
    } else if (g.phase === 'play') {
      const s = g.turn;
      const total = g.players.reduce((a, p) => a + p.hand.length, 0) + g.deck.length + g.table.length + g.piles[0] + g.piles[1];
      assert.strictEqual(total, 40, 'conservation des cartes');
      if (g.deck.length === 0 && g.players.reduce((a, p) => a + p.hand.length, 0) === 1) assert.strictEqual(s, g.dealer, 'le donneur joue en dernier');
      g.play(s, rnd(g.players[s].hand).id);
    }
    for (const sc of g.scores) assert(sc <= g.target + 10 && sc >= 0);
  }
  assert.strictEqual(g.phase, 'gameOver');
  for (const l of g.log) { assert.ok(KNOWN.includes(l.key), 'code inconnu ' + l.key); assert.ok(!('text' in l)); }
  games++;
}
console.log(`OK : tests ciblés + ${games} parties simulées, ${hands} donnes complètes.`);
