/**
 * Weapon audit: plays bot runs and reports how much damage each weapon dealt per second owned.
 *   npx tsx tests/tools/weapons.ts [runs=40] [biome=ashwood] [meta=0]
 * dps/s is damage per second owned; "share" is the weapon's part of its run's total.
 */
import { runBot } from '../simbot';
import { CHAR_IDS, type CharId } from '../../src/sim/defs';
import type { BiomeId } from '../../src/sim/worldgen';

const runs = Number(process.argv[2] ?? 40);
const biome = (process.argv[3] ?? 'ashwood') as BiomeId;
const meta = Number(process.argv[4] ?? 0);
const agg: Record<string, { n: number; dealt: number; owned: number; share: number; lvl: number; evo: number }> = {};
for (let i = 0; i < runs; i++) {
  const char = CHAR_IDS[i % CHAR_IDS.length] as CharId;
  const r = runBot(5000 + i * 7919, 0, char, 0.7, 1500, false, biome, meta);
  const tot = r.wstats.reduce((a, w) => a + w.dealt, 0) || 1;
  for (const w of r.wstats) {
    if (w.owned < 60) continue;
    const a = (agg[w.id] ??= { n: 0, dealt: 0, owned: 0, share: 0, lvl: 0, evo: 0 });
    a.n++;
    a.dealt += w.dealt;
    a.owned += w.owned;
    a.share += w.dealt / tot;
    a.lvl += w.level;
    if (w.level >= 7) a.evo++;
  }
}
const rows = Object.entries(agg).map(([id, a]) => ({ id, n: a.n, dps: a.dealt / a.owned, share: a.share / a.n, lvl: a.lvl / a.n, evo: a.evo / a.n }));
rows.sort((x, y) => y.dps - x.dps);
console.log('weapon     picks  dmg/s   share  avgLvl  evolved');
for (const r of rows) console.log(`${r.id.padEnd(10)} ${String(r.n).padStart(5)}  ${r.dps.toFixed(0).padStart(5)}  ${(r.share * 100).toFixed(0).padStart(5)}%  ${r.lvl.toFixed(1).padStart(6)}  ${(r.evo * 100).toFixed(0).padStart(6)}%`);
