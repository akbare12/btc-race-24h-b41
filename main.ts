// Vol-Scaled True-Anchor Washout Sniper V29-24h — BTC race bot (btc-race-24h-20261130-0200).
// Lima lapis: (1) detektor washout berbasis volatilitas, (2) filter true-anchor anti blow-off top,
// (3) konfirmasi trough + rebound, (4) entry/exit bertahap 3 bar dengan stop asimetris, (5) micro-buy
// penjamin guardrail. SL/TP disimpan POSITIF; exit stop memakai gain <= -SL. Deterministik penuh,
// stdlib-only, TypeScript erasable (Node 22). Harga dihitung dengan bigint, volatilitas dengan number.
// Varian V29-24h: k_vol 3.8, anchor offset -78 bps, TP +245, SL +145 (positif), stages 3, trough 8,
// rebound +20, trailing arm +130 / giveback 80, cooldown 120, max 2 tembakan, window bar 60-1350.
// Revisi b41: staged chunk $330/bar (total 3x$330 = $990 < kas $1000) — $333/bar menghasilkan
// action log identik dengan b40; $334/bar terlarang (3x$334 = $1002 > kas, buy ke-3 selalu reject).
import { runBars } from './vendor/makefun-bars.ts';

const SYM = 'CBBTC';
const K_VOL = 3.8; const ANCHOR_OFF = 78; const TP = 245; const SL = 145; const STAGES = 3;
const TROUGH_WAIT = 8; const REBOUND = 20; const TRAIL_ARM = 130; const TRAIL_GIVE = 80;
const COOL = 120; const MAX_SHOTS = 2; const WIN_LO = 60; const WIN_HI = 1350; const INSURE_BAR = 1436;
const BUY_SLIP = 15; const SELL_SLIP = 100;
const CHUNK = 330000000n; const MICRO = 1500000n; const CASH_FLOOR = 2000000n;
const BPS = 10000n;

const closes: bigint[] = []; const rets: number[] = [];
let open0 = 0n; let armed = false; let trough = 0n; let troughBar = -1;
let entering = false; let inStage = 0; let exiting = false; let outStage = 0; let outTotal = 0n;
let shots = 0; let lastExit = -1000000; let peak = -1000000; let trades = 0;

function tailNum(a: number[], n: number): number[] { return a.slice(-n); }
function tailBig(a: bigint[], n: number): bigint[] { return a.slice(-n); }
function sma(a: bigint[]): bigint { let s = 0n; for (const x of a) s += x; return a.length ? s / BigInt(a.length) : 0n; }
function hiOf(a: bigint[]): bigint { let m = 0n; for (const x of a) if (x > m) m = x; return m; }
function rms60(a: number[]): number { let s = 0; for (const x of a) s += x * x; return Math.sqrt(s / Math.max(1, a.length)) * Math.sqrt(60); }
function bpsOf(a: bigint, b: bigint): number { return b === 0n ? 0 : Number((a - b) * BPS / b); }
function buy(n: bigint) { return { side: 'buy' as const, symbol: SYM, notional_quote_units: n, max_slippage_bps: BUY_SLIP }; }
function sell(q: bigint) { return { side: 'sell' as const, symbol: SYM, qty: q, max_slippage_bps: SELL_SLIP }; }

await runBars({
  onBatch(state, batch) {
    const c = state.close(SYM);
    if (c === null) return [];
    const prev = closes.length ? closes[closes.length - 1] : c;
    closes.push(c);
    rets.push(Math.abs(Number(c) / Number(prev) - 1) * 10000);
    if (state.warmingUp) return [];
    const i = state.seq - state.warmupBars;
    if (i === 0) open0 = c;
    for (const f of batch.fills) {
      if (f.status === 'filled') trades++;
      else if (f.status === 'rejected' && f.side === 'buy' && entering) inStage = Math.max(0, inStage - 1);
      else if (f.status === 'rejected' && f.side === 'sell' && exiting) outStage = Math.max(0, outStage - 1);
    }
    const held = state.positions.get(SYM);
    const qty = held ? held.qty : 0n;
    const cost = held ? held.cost : 0n;
    const gain = qty > 0n && cost > 0n ? Number((state.value(SYM, qty) - cost) * BPS / cost) : 0;
    if (qty > 0n && gain > peak) peak = gain;
    if (i === INSURE_BAR && trades === 0 && qty === 0n && state.cash >= CASH_FLOOR) return [buy(MICRO)];
    if (entering) {
      if (inStage >= STAGES) { entering = false; }
      else { inStage++; return [buy(CHUNK)]; }
    }
    if (exiting) {
      if (qty === 0n || outStage >= STAGES) { exiting = false; outStage = 0; lastExit = i; }
      else { const per = outTotal / BigInt(STAGES); const q = outStage === STAGES - 1 ? qty : (per > 0n ? per : qty); outStage++; return [sell(q)]; }
    }
    if (qty > 0n && inStage >= STAGES && (gain <= -SL || gain >= TP || (peak >= TRAIL_ARM && gain <= peak - TRAIL_GIVE))) {
      exiting = true; outStage = 1; outTotal = qty; peak = -1000000;
      const per = qty / 3n; return [sell(per > 0n ? per : qty)];
    }
    if (qty === 0n && !entering && !exiting && shots < MAX_SHOTS && i >= WIN_LO && i <= WIN_HI && i - lastExit >= COOL) {
      const vol60 = rms60(tailNum(rets, 120));
      const dynDip = Math.max(130, K_VOL * vol60);
      const hi = hiOf(tailBig(closes, 480));
      const dropHi = hi > 0n ? Number((hi - c) * BPS / hi) : 0;
      const sma360 = sma(tailBig(closes, 360));
      const anchor = open0 < sma360 ? open0 : sma360;
      if (dropHi >= dynDip && c * BPS <= anchor * (BPS - BigInt(ANCHOR_OFF))) {
        if (!armed) { armed = true; trough = c; troughBar = i; }
        else if (c < trough) { trough = c; troughBar = i; }
      } else if (armed && c > anchor) armed = false;
      if (armed) {
        const r5 = closes.length > 5 ? bpsOf(c, closes[closes.length - 6]) : -1000000;
        const r30 = closes.length > 30 ? bpsOf(c, closes[closes.length - 31]) : -1000000;
        const reb = trough > 0n ? Number((c - trough) * BPS / trough) : 0;
        if (i - troughBar >= TROUGH_WAIT && reb >= REBOUND && r5 > 0 && r30 >= -40) {
          armed = false; entering = true; inStage = 1; shots++; peak = -1000000; return [buy(CHUNK)];
        }
      }
    }
    return [];
  },
});
