/**
 * Controlled weapon bench: one weapon at a fixed level, an unkillable bearer drifting slowly, and a fixed
 * horde of tough foes closing in from every side (no director spawns). Reports the health the weapon
 * removed per second over 40 seconds, so melee, ranged and area weapons compare on even ground.
 *   npx tsx tests/tools/wbench.ts [level=5] [seeds=3] [hpMul=200] [horde|single]
 * 'single' pits the weapon against one huge brute instead (boss and elite damage).
 */
import { Sim } from '../../src/sim/sim';
import { WEAPON_IDS, type EnemyKind } from '../../src/sim/defs';
import type { InputState } from '../../src/sim/types';

const level = Number(process.argv[2] ?? 5);
const seeds = Number(process.argv[3] ?? 3);
const hpMul = Number(process.argv[4] ?? 200);
const single = process.argv[5] === 'single';
const SECS = 40;
const rows: { id: string; dps: number; kills: number }[] = [];
for (const id of WEAPON_IDS) {
  let dps = 0, kills = 0;
  for (let s = 0; s < seeds; s++) {
    const sim = new Sim({ seed: 900 + s * 31, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    sim.player.weapons = [{ id, level, t: 0.2, a: 0, b: 0, dealt: 0 }];
    sim.recalc();
    sim.spawnBoost = 0;
    const horde: { e: ReturnType<Sim['spawnEnemy']>; hp: number }[] = [];
    const kinds: EnemyKind[] = ['shade', 'shade', 'shade', 'skitter', 'brute', 'husk', 'wraith'];
    const N = single ? 1 : 140;
    for (let k = 0; k < N; k++) {
      const a = (k / 140) * Math.PI * 2 * 7, r = 8 + (k % 20) * 1.1;
      const e = sim.spawnEnemy(single ? 'brute' : kinds[k % kinds.length], sim.player.x + Math.cos(a) * r, sim.player.z + Math.sin(a) * r, false, 1);
      e.hp *= single ? hpMul * 50 : hpMul;
      e.maxHp = e.hp;
      horde.push({ e, hp: e.hp });
    }
    const inp: InputState = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    for (let i = 0; i < SECS * 60; i++) {
      sim.pending.length = 0;
      sim.player.hp = sim.player.st.maxHp;
      const a = sim.time * 0.2;
      inp.mx = Math.cos(a) * 0.3;
      inp.mz = Math.sin(a) * 0.3;
      sim.step(1 / 60, inp);
      sim.events.length = 0;
    }
    let removed = 0;
    for (const h of horde) removed += h.hp - Math.max(0, h.e.alive ? h.e.hp : 0);
    dps += removed / SECS;
    kills += horde.filter((h) => !h.e.alive).length;
  }
  rows.push({ id, dps: dps / seeds, kills: kills / seeds });
}
rows.sort((a, b) => b.dps - a.dps);
const med = [...rows].sort((a, b) => a.dps - b.dps)[rows.length >> 1].dps;
console.log(`${single ? 'single' : 'horde'} level ${level}, hp x${hpMul}, median removed/s ${med.toFixed(0)}`);
for (const r of rows) console.log(`${r.id.padEnd(10)} ${r.dps.toFixed(0).padStart(6)}  ${((r.dps / med) * 100).toFixed(0).padStart(4)}%  kills ${r.kills.toFixed(0)}`);
