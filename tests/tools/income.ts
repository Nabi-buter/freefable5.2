/**
 * Cinder income per run from bot play.
 *   npx tsx tests/tools/income.ts [runs] [difficulty] [meta] [biome]
 */
import { runBot } from '../simbot';
import { CHAR_IDS } from '../../src/sim/defs';
import type { BiomeId } from '../../src/sim/worldgen';

const runs = Number(process.argv[2] ?? 20);
const diff = Number(process.argv[3] ?? 0);
const meta = Number(process.argv[4] ?? 0);
const biome = (process.argv[5] ?? 'ashwood') as BiomeId;
const win: number[] = [], loss: number[] = [], lossT: number[] = [];
for (let i = 0; i < runs; i++) {
  const r = runBot(5000 + i * 7919, diff, CHAR_IDS[i % CHAR_IDS.length], 0.7, 1500, false, biome, meta);
  (r.win ? win : loss).push(r.cinders);
  if (!r.win) lossT.push(Math.round(r.time / 6) / 10);
}
const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
console.log(`diff ${diff} meta ${meta} ${biome}: wins ${win.length}/${runs} avg win ${avg(win)} avg loss ${avg(loss)} (loss at ${lossT.join(',')}m) overall ${avg([...win, ...loss])}`);
