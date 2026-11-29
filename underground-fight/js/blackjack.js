// Blackjack arcade dengan chip virtual GRATIS (tidak bisa dibeli, ditukar, atau dikirim).
// Aturan: 4 dek, dealer berdiri di 17 (termasuk soft 17), blackjack bayar 3:2, double di 2 kartu pertama.
// Logika murni (tanpa DOM).

export const SUITS = ['♠', '♥', '♦', '♣'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const DECKS = 4;
export const DAILY_CHIPS = 1000;
export const BETS = [10, 25, 50, 100, 250];

function randInt(n, rng) {
  if (rng) return Math.floor(rng() * n);
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

export function newShoe(rng) {
  const cards = [];
  for (let d = 0; d < DECKS; d++) for (const s of SUITS) for (const r of RANKS) cards.push({ r, s });
  for (let i = cards.length - 1; i > 0; i--) { const j = randInt(i + 1, rng); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return { cards, total: cards.length };
}

export const cardValue = (c) => (c.r === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.r) ? 10 : Number(c.r));

export function handValue(cards) {
  let total = 0, aces = 0;
  for (const c of cards) { total += cardValue(c); if (c.r === 'A') aces++; }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 && total <= 21 };
}

export const isBlackjack = (cards) => cards.length === 2 && handValue(cards).total === 21;

export class BlackjackRound {
  constructor(shoe, bet, rng) {
    this.rng = rng;
    // kocok ulang bila sisa kartu < 25%
    this.shoe = shoe && shoe.cards.length > shoe.total * 0.25 ? shoe : newShoe(rng);
    this.reshuffled = this.shoe !== shoe;
    this.bet = bet;
    this.player = [];
    this.dealer = [];
    this.state = 'player'; // 'player' | 'dealer' | 'done'
    this.result = null;    // {outcome, payout, label}
    this.doubled = false;
    this.player.push(this.draw()); this.dealer.push(this.draw());
    this.player.push(this.draw()); this.dealer.push(this.draw());
    if (isBlackjack(this.player) || isBlackjack(this.dealer)) this.finish();
  }

  draw() { return this.shoe.cards.pop(); }

  canDouble(chips) { return this.state === 'player' && this.player.length === 2 && chips >= this.bet; }

  hit() {
    if (this.state !== 'player') return;
    this.player.push(this.draw());
    const v = handValue(this.player).total;
    if (v > 21) this.finish();
    else if (v === 21) this.stand();
  }

  stand() {
    if (this.state !== 'player') return;
    this.state = 'dealer';
    while (handValue(this.dealer).total < 17) this.dealer.push(this.draw());
    this.finish();
  }

  double() {
    if (this.state !== 'player' || this.player.length !== 2) return;
    this.bet *= 2;
    this.doubled = true;
    this.player.push(this.draw());
    if (handValue(this.player).total > 21) this.finish();
    else this.stand();
  }

  // payout = jumlah chip yang dikembalikan ke pemain (termasuk taruhan bila menang/seri)
  finish() {
    this.state = 'done';
    const p = handValue(this.player).total, d = handValue(this.dealer).total;
    const pbj = isBlackjack(this.player), dbj = isBlackjack(this.dealer);
    let outcome;
    if (pbj && dbj) outcome = 'push';
    else if (pbj) outcome = 'blackjack';
    else if (dbj) outcome = 'lose';
    else if (p > 21) outcome = 'bust';
    else if (d > 21) outcome = 'win';
    else if (p > d) outcome = 'win';
    else if (p < d) outcome = 'lose';
    else outcome = 'push';
    const payout = outcome === 'blackjack' ? Math.floor(this.bet * 2.5) : outcome === 'win' ? this.bet * 2 : outcome === 'push' ? this.bet : 0;
    const label = { blackjack: 'BLACKJACK!', win: 'MENANG!', push: 'SERI', lose: 'KALAH', bust: 'LEWAT 21!' }[outcome];
    this.result = { outcome, payout, label };
  }
}

// Isi ulang harian: bila chip di bawah 1.000, diisi sampai 1.000 sekali per hari.
export function dailyRefill(profile, today) {
  if (profile.chipsDate === today) return 0;
  profile.chipsDate = today;
  const before = profile.chips ?? 0;
  if (before >= DAILY_CHIPS) return 0;
  profile.chips = DAILY_CHIPS;
  return DAILY_CHIPS - before;
}
