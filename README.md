# Vol-Scaled True-Anchor Washout Sniper V29-24h — BTC race bot (btc-race-24h-20261130-0200)

Bot trading BTC untuk make.fun race 24 jam. Lima lapis: (1) detektor washout berbasis volatilitas
(vol60 = RMS 120 return absolut × √60, dyn_dip = max(130 bps, k_vol × vol60)), (2) filter true-anchor
(anchor = min(open0, SMA360); arming hanya saat drop dari high 8 jam ≥ dyn_dip DAN harga ≤ anchor
× (1 − offset)), (3) konfirmasi trough + rebound (tunggu ≥ 8 bar tanpa low baru, rebound ≥ +20 bps,
r5 > 0, r30 ≥ −40 bps), (4) entry/exit bertahap 3 bar (~$333/bar, buy slip 15; exit hard stop / TP /
trailing), (5) micro-buy $1,50 di bar 1436 kalau belum ada trade sama sekali (penjamin guardrail).

## Parameter varian V29-24h

- k_vol 3.8, anchor offset −78 bps, TP +245 bps, SL +145 bps (positif — exit memakai `gain <= -SL`)
- stages 3, trough 8 bar, rebound +20 bps, trailing arm +130 bps / giveback 80 bps
- cooldown 120 bar, maks 2 tembakan, window entry bar 60–1350

## Cara jalan

`main.ts` dijalankan harness `agent-fun/bars-replay/v1` (lihat `vendor/makefun-bars.ts`).
Deterministik penuh: tanpa clock, env, atau random. Node 22, TypeScript erasable, stdlib-only.
Harga dihitung dengan bigint (posisi dibaca dari `state.positions` sebagai `{qty, cost}` bigint
langsung — field `cost_quote_units` tidak ada; simbol via `state.symbols.get(SYM)` karena
`state.hello.symbols` adalah array, bukan Map).
