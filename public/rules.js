'use strict';
/* Règles du jeu en 4 langues : français, anglais, roumain, arabe */
window.RULES_I18N = {
  fr: {
    label: 'Français', dir: 'ltr', title: 'Règles de la Ronda', close: 'Fermer',
    sections: [
      ['Les cartes', "Jeu espagnol de 40 cartes : As (1), 2, 3, 4, 5, 6, 7, Sota (10), Caballo (11), Rey (12), en 4 couleurs : oros, copas, espadas, bastos. L'ordre est 1 → 7 puis 10, 11, 12 (le 7 est suivi du 10)."],
      ['Joueurs', "2 joueurs face à face, ou 4 joueurs en 2 équipes. À 4, le coéquipier est en face. Le jeu tourne vers la droite."],
      ['Qui commence ?', "Chacun tire une carte au hasard : la plus petite distribue et jouera en dernier. Le joueur à sa droite commence."],
      ['Distribution', "À 2 joueurs : 4 cartes chacun, cinq fois. À 4 joueurs : 4 cartes chacun, puis 3, puis 3. Le tapis commence vide. Un message prévient de la dernière distribution."],
      ['Annonces', "Après chaque distribution, chacun annonce : Ronda (une paire, 1 point), 2 Rondas (deux paires, 2 points), Tringla (un brelan, 5 points) ou Rien. Les autres voient seulement le type annoncé, jamais la valeur. Quand les cartes de la distribution sont jouées, les valeurs sont révélées : la plus forte annonce (Tringla bat Ronda, puis la plus haute carte) gagne les points de toutes les annonces. Exemple : 3 Rondas → 3 points ; 3 Rondas + 1 Tringla → 5 + 3 points. Oublier d'annoncer ou annoncer à tort : 5 points pour l'adversaire."],
      ['Jouer une carte', "À ton tour, pose la carte de ton choix. Si une carte de même valeur est sur le tapis, tu la ramasses avec ta carte, puis toute la suite continue au-dessus (ex. un 2 ramasse le 2, puis 3, 4, 5… s'ils sont sur le tapis)."],
      ['Bunt et Missa', "Bunt : répondre avec la même valeur à la carte que le joueur précédent vient de poser → 1 point. Si le suivant répond encore avec la même valeur → 5 points, puis le suivant → 10 points. Seul le dernier bunt compte : celui qui répond fait perdre à l'adversaire les points de son bunt (ex. un bunt à 5 annule le bunt à 1 adverse). La missa qui accompagne un bunt est annulée avec lui : elle ne compte qu'une fois, pour le dernier. La chaîne s'arrête à chaque nouvelle distribution : on ne peut pas faire de bunt sur une carte posée pendant la distribution précédente (on peut seulement la ramasser normalement). Missa : ramasser et laisser le tapis vide → 1 point."],
      ['Dernière carte du donneur', "Le donneur joue la toute dernière carte. S'il ne ramasse rien, ou ramasse avec un As : 5 points pour l'adversaire, et il redistribue. S'il ramasse avec un Rey : +5 points pour son équipe. Sinon la donne passe au joueur de droite. Les cartes restées sur le tapis vont à celui qui a fait le dernier pli."],
      ['Comptage des cartes', "À la fin de la donne, l'équipe qui a ramassé plus de 20 cartes marque l'excédent (25 cartes → 5 points)."],
      ['Score et victoire', "1 point = un caillou, 5 points = un bâtonnet. Un set se gagne à 20 points (4 bâtonnets), et le dernier point doit être un bunt. Si l'adversaire a une carte de la même valeur, il peut encore répondre (bunt à 5) et annuler ce bunt ; le joueur peut alors répondre avec un 10. Le set est gagné quand plus personne ne répond. La partie se gagne en 2 sets (40 points)."],
    ],
  },
  en: {
    label: 'English', dir: 'ltr', title: 'Ronda rules', close: 'Close',
    sections: [
      ['The cards', 'Spanish 40-card deck: Ace (1), 2, 3, 4, 5, 6, 7, Sota (10), Caballo (11), Rey (12), in 4 suits: oros (coins), copas (cups), espadas (swords), bastos (clubs). The order is 1 → 7, then 10, 11, 12 (7 is followed by 10).'],
      ['Players', '2 players face to face, or 4 players in 2 teams. With 4, your partner sits opposite you. Play goes to the right.'],
      ['Who starts?', 'Everyone draws a random card: the lowest card deals and plays last. The player on the dealer’s right starts.'],
      ['Dealing', 'With 2 players: 4 cards each, five times. With 4 players: 4 cards each, then 3, then 3. The table starts empty. A message warns everyone of the last deal.'],
      ['Announcements', 'After each deal, every player announces: Ronda (a pair, 1 point), 2 Rondas (two pairs, 2 points), Tringla (three of a kind, 5 points) or Nothing. Others only see the type announced, never the value. When the cards of the deal have been played, the values are revealed: the strongest announcement (Tringla beats Ronda, then the highest card) wins the points of all announcements. Example: 3 Rondas → 3 points; 3 Rondas + 1 Tringla → 5 + 3 points. Forgetting to announce, or announcing falsely: 5 points to the opponents.'],
      ['Playing a card', 'On your turn, play any card you like. If a card of the same value is on the table, you take it with your card, plus the whole continuous run above it (e.g. a 2 takes the 2, then 3, 4, 5… if they are on the table).'],
      ['Bunt and Missa', 'Bunt: answering with the same value the card the previous player just played → 1 point. If the next player answers again with the same value → 5 points, then the next → 10 points. Only the last bunt counts: whoever answers cancels the opponent’s bunt points (e.g. a 5-point bunt cancels the opponent’s 1-point bunt). A missa made with a bunt is cancelled with it: it only counts once, for the last one. The chain stops at each new deal: you cannot bunt a card played during the previous deal (you can only take it normally). Missa: taking cards and leaving the table empty → 1 point.'],
      ['Dealer’s last card', 'The dealer plays the very last card. If they take nothing, or take with an Ace: 5 points to the opponents, and they deal again. If they take with a Rey: +5 points for their team. Otherwise the deal passes to the right. Cards left on the table go to whoever made the last capture.'],
      ['Counting cards', 'At the end of the hand, the team that captured more than 20 cards scores the extra (25 cards → 5 points).'],
      ['Score and winning', '1 point = a pebble, 5 points = a stick. A set is won at 20 points (4 sticks), and the final point must be a bunt. If the opponent holds a card of the same value, they can still answer (5-point bunt) and cancel it; the player can then answer with a 10. The set is won once nobody answers. The game is won with 2 sets (40 points).'],
    ],
  },
  ro: {
    label: 'Română', dir: 'ltr', title: 'Regulile Ronda', close: 'Închide',
    sections: [
      ['Cărțile', 'Pachet spaniol de 40 de cărți: As (1), 2, 3, 4, 5, 6, 7, Sota (10), Caballo (11), Rey (12), în 4 culori: oros (monede), copas (cupe), espadas (săbii), bastos (bâte). Ordinea este 1 → 7, apoi 10, 11, 12 (după 7 urmează 10).'],
      ['Jucători', '2 jucători față în față sau 4 jucători în 2 echipe. La 4, coechipierul stă în fața ta. Jocul se desfășoară spre dreapta.'],
      ['Cine începe?', 'Fiecare trage o carte la întâmplare: cea mai mică împarte și joacă ultimul. Jucătorul din dreapta lui începe.'],
      ['Împărțirea', 'La 2 jucători: câte 4 cărți fiecăruia, de cinci ori. La 4 jucători: câte 4 cărți, apoi 3, apoi 3. Masa începe goală. Un mesaj anunță ultima împărțire.'],
      ['Anunțuri', 'După fiecare împărțire, fiecare anunță: Ronda (o pereche, 1 punct), 2 Rondas (două perechi, 2 puncte), Tringla (trei cărți la fel, 5 puncte) sau Nimic. Ceilalți văd doar tipul anunțat, niciodată valoarea. După ce cărțile împărțirii au fost jucate, valorile sunt dezvăluite: cel mai puternic anunț (Tringla bate Ronda, apoi cartea cea mai mare) câștigă punctele tuturor anunțurilor. Exemplu: 3 Rondas → 3 puncte; 3 Rondas + 1 Tringla → 5 + 3 puncte. Dacă uiți să anunți sau anunți greșit: 5 puncte pentru adversar.'],
      ['Jucarea unei cărți', 'La rândul tău, pune orice carte vrei. Dacă pe masă este o carte de aceeași valoare, o iei împreună cu cartea ta, plus tot șirul continuu de deasupra (ex. un 2 ia 2-ul, apoi 3, 4, 5… dacă sunt pe masă).'],
      ['Bunt și Missa', 'Bunt: răspunzi cu aceeași valoare la cartea pe care jucătorul anterior tocmai a pus-o → 1 punct. Dacă următorul răspunde din nou cu aceeași valoare → 5 puncte, apoi următorul → 10 puncte. Contează doar ultimul bunt: cine răspunde anulează punctele bunt-ului adversarului (ex. un bunt de 5 anulează bunt-ul de 1 al adversarului). Missa făcută odată cu un bunt se anulează împreună cu el: contează o singură dată, pentru ultimul. Lanțul se oprește la fiecare nouă împărțire: nu poți face bunt pe o carte pusă în împărțirea anterioară (o poți doar lua normal). Missa: iei cărți și lași masa goală → 1 punct.'],
      ['Ultima carte a celui care împarte', 'Cel care împarte joacă ultima carte. Dacă nu ia nimic sau ia cu un As: 5 puncte pentru adversar și împarte din nou. Dacă ia cu un Rey: +5 puncte pentru echipa lui. Altfel, împărțirea trece la jucătorul din dreapta. Cărțile rămase pe masă le ia cel care a făcut ultima luare.'],
      ['Numărarea cărților', 'La sfârșitul mâinii, echipa care a strâns mai mult de 20 de cărți primește diferența (25 de cărți → 5 puncte).'],
      ['Scor și victorie', '1 punct = o pietricică, 5 puncte = un bețișor. Un set se câștigă la 20 de puncte (4 bețișoare), iar ultimul punct trebuie să fie un bunt. Dacă adversarul are o carte de aceeași valoare, mai poate răspunde (bunt de 5) și îl anulează; jucătorul poate apoi răspunde cu un 10. Setul e câștigat când nimeni nu mai răspunde. Partida se câștigă cu 2 seturi (40 de puncte).'],
    ],
  },
  ar: {
    label: 'العربية', dir: 'rtl', title: 'قواعد لعبة الروندا', close: 'إغلاق',
    sections: [
      ['الأوراق', 'ورق اللعب الإسباني من 40 ورقة: الآس (1)، 2، 3، 4، 5، 6، 7، الصوطا (10)، الكابال (11)، الري (12)، في 4 ألوان: الذهب (oros)، الكأس (copas)، السيف (espadas)، العصا (bastos). الترتيب: من 1 إلى 7 ثم 10، 11، 12 (بعد 7 يأتي 10).'],
      ['اللاعبون', 'لاعبان وجهاً لوجه، أو 4 لاعبين في فريقين. في حالة 4 لاعبين، يجلس الشريك مقابلك. يدور اللعب نحو اليمين.'],
      ['من يبدأ؟', 'يسحب كل لاعب ورقة عشوائياً: صاحب أصغر ورقة يوزّع ويلعب في الأخير. اللاعب الذي على يمينه يبدأ.'],
      ['التوزيع', 'بين لاعبَين: 4 أوراق لكل واحد، خمس مرات. بين 4 لاعبين: 4 أوراق لكل واحد، ثم 3، ثم 3. تبدأ الطاولة فارغة. تنبّه رسالةٌ الجميعَ عند التوزيع الأخير.'],
      ['الإعلانات', 'بعد كل توزيع، يعلن كل لاعب: روندا (زوج، نقطة واحدة)، 2 روندا (زوجان، نقطتان)، ترينگلا (ثلاث أوراق متشابهة، 5 نقاط) أو لا شيء. يرى الآخرون نوع الإعلان فقط، وليس القيمة. عندما تُلعب أوراق التوزيع، تُكشف القيم: أقوى إعلان (الترينگلا تغلب الروندا، ثم الورقة الأعلى) يربح نقاط كل الإعلانات. مثال: 3 روندا ← 3 نقاط؛ 3 روندا + ترينگلا ← 5 + 3 نقاط. من نسي الإعلان أو أعلن خطأً: 5 نقاط للخصم.'],
      ['لعب ورقة', 'في دورك، العب الورقة التي تريدها. إذا كانت على الطاولة ورقة بنفس القيمة، تأخذها مع ورقتك، ومعها كل السلسلة المتتالية فوقها (مثلاً: الـ2 يأخذ الـ2 ثم 3، 4، 5… إن كانت على الطاولة).'],
      ['البونت والميسا', 'البونت: أن تردّ بنفس القيمة على الورقة التي وضعها اللاعب السابق للتو ← نقطة واحدة. إذا ردّ اللاعب التالي مرة أخرى بنفس القيمة ← 5 نقاط، ثم التالي ← 10 نقاط. البونت الأخير وحده يُحتسب: من يردّ يُلغي نقاط بونت الخصم (مثلاً بونت بـ5 يُلغي بونت الخصم بنقطة واحدة). الميسا المرافقة للبونت تُلغى معه: تُحتسب مرة واحدة فقط، للأخير. تتوقف السلسلة مع كل توزيع جديد: لا يمكن عمل بونت على ورقة وُضعت في التوزيع السابق (يمكن فقط أخذها بشكل عادي). الميسا: أن تأخذ الأوراق وتترك الطاولة فارغة ← نقطة واحدة.'],
      ['آخر ورقة للموزّع', 'يلعب الموزّع آخر ورقة. إذا لم يأخذ شيئاً، أو أخذ بالآس: 5 نقاط للخصم ويعيد التوزيع. إذا أخذ بالري: 5 نقاط إضافية لفريقه. وإلا ينتقل التوزيع إلى اللاعب الذي على اليمين. الأوراق الباقية على الطاولة يأخذها من قام بآخر أخذ.'],
      ['عدّ الأوراق', 'في نهاية الجولة، الفريق الذي جمع أكثر من 20 ورقة يربح الفارق (25 ورقة ← 5 نقاط).'],
      ['النقاط والفوز', 'النقطة الواحدة = حصاة، 5 نقاط = عود. يُربح الشوط عند 20 نقطة (4 أعواد)، ويجب أن تكون النقطة الأخيرة بونت. إذا كان لدى الخصم ورقة بنفس القيمة، يمكنه الرد (بونت بـ5) وإلغاؤه؛ ثم يمكن للاعب الرد بـ10. يُربح الشوط عندما لا يرد أحد. تُربح المباراة بشوطين (40 نقطة).'],
    ],
  },
};
