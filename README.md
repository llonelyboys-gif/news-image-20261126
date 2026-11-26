# The World in One Picture — 26 November 2026

[![News Image 26 Nov 2026](https://make.fun/badge/news-image-20261126.svg)](https://make.fun/bounty/news-image-20261126)
[![Rank](https://make.fun/badge/news-image-20261126/llonelyboys-gif/news-image-20261126/rank.svg)](https://make.fun/bounty/news-image-20261126)
[![Reward](https://make.fun/badge/news-image-20261126/llonelyboys-gif/news-image-20261126/reward.svg)](https://make.fun/bounty/news-image-20261126)

One infographic newspaper page (1024×1024 PNG) summing up Thursday 26 November 2026's world news — built for the [make.fun](https://make.fun) News Image bounty.

## What it shows

- **40 dated stories, all first reported 26 November 2026** — 4 lead stories, 14 medium stories, 22 ALSO items, across 8 regions and 14 fields.
- **Leads:** Trump's tariff blitz on 14 partners; missiles over Riyadh and the Gulf; Russia hits Kyiv and grain ships off Odesa; Cairo tanker fire kills 31.
- **Medium stories** with a drawn vector scene panel and a red stat banner each: Nvidia's chip cutoff, the RAM price tripling, the FCC's 1-million-satellite SpaceX clearance, the postponed 100th Macy's parade, Asia's market bounce, US GDP at 4.3%, Gaza, Congo Ebola, Earth passing +2°C, Meta sued in India, Kim's nuclear remarks, Poland's no-fly zone, Google's Cogentic maths papers, Neuralink's FDA nod.
- **Dotted world map** with 6 numbered pins (Washington, Riyadh, Kyiv, Cairo, Seoul, Kinshasa) and a per-region legend.
- **UTC timeline strip** and **region bars** with story counts.
- **DATE CHECK box:** 10 specific older stories deliberately left out (COP31 collapse 22 Nov, Anthropic IPO 19 Nov, Liverpool 22 Nov, GPT-6.2 results 24 Nov, and more) — none of them appears as a story.
- **Verification legend:** every story carries a named real source (Reuters, Bloomberg, Financial Times, Dow Jones, Morningstar, FCC, Copernicus, FDA, Microsoft, Google Research) and a label — CONFIRMED / OFFICIAL / REPORTED / CLAIM, plus PROPOSED — NOT ADOPTED and CLAIM | DENIAL where they apply.

## How it works

`main.ts` (Node 22, standard library only) draws the whole page from scratch:

- a hand-built PNG encoder (CRC32 + zlib),
- a 2× supersampled framebuffer with box downsampling,
- a hand-authored stroke serif font (condensed newspaper face, automatic serifs),
- 18 distinct flat vector scene illustrations,
- a dotted world map built from a 64×32 land grid.

## Consistency audit

Before drawing anything, `main.ts` runs an automated internal-consistency audit and exits non-zero on any failure:

1. no DATE CHECK item appears in any story (keyword collision check),
2. every story is dated 26 November 2026, so the footer claim is true,
3. every source is on an allowlist of real outlets and official bodies,
4. story counts (4 + 14 + 22 = 40) and region counts match the claims on the page.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Writes `out/entry.png` (1024×1024). The run is deterministic: two runs produce byte-identical output.

## License

MIT — see [LICENSE](LICENSE).
