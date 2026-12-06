/**
 * Headless balance bot. Plays full runs against the pure simulation and prints a timeline.
 *   npx tsx tests/simbot.ts [runs] [difficulty] [char] [skill] [biome] [metaLevel] [endless]
 */
import { Sim } from '../src/sim/sim';
import { choose } from '../src/sim/choices';
import type { InputState } from '../src/sim/types';
import { CHARS, CHAR_IDS, META, type CharId, type MetaId } from '../src/sim/defs';
import type { BiomeId } from '../src/sim/worldgen';

export interface BotResult {
  win: boolean;
  wildKills: number;
  killedBy: string;
  hurtBy: Record<string, number>;
  time: number;
  level: number;
  kills: number;
  beacons: number;
  hpLow: number;
  /** lowest health fraction in the late game (minute 9+, fourth beacon or the boss fight) */
  hpLowLate: number;
  weapons: string;
  log: string[];
  stepMs: number;
  maxEnemies: number;
  loops: number;
  /** cinders banked at the end of the run */
  cinders: number;
  cinderParts?: { picked: number; kills: number; mul: number; elites: number };
  /** per weapon: damage dealt, seconds owned, final level */
  wstats: { id: string; dealt: number; owned: number; level: number }[];
}

/** skill 0..1: how well the bot dodges */
export function runBot(seed: number, difficulty = 0, char: CharId = 'kindler', skill = 0.7, maxTime = 1500, verbose = false, biome: BiomeId = 'ashwood', metaLevel = 0, endless = false, alt = false, trial = false, gauntlet = false): BotResult {
  // metaLevel: how many ranks of every permanent upgrade the bot has bought
  const meta: Partial<Record<MetaId, number>> = {};
  for (const m of META) meta[m.id] = Math.min(m.max, metaLevel);
  const sim = new Sim({ seed, char, difficulty, biome, meta, endless, skill: alt ? CHARS[char].alt : undefined, trial, gauntlet });
  const input: InputState = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
  const dt = 1 / 60;
  const log: string[] = [];
  let nextLog = 60;
  let hpLow = 1;
  let hpLowLate = 1;
  let maxEnemies = 0;
  const t0 = performance.now();
  let steps = 0;
  let wander = 0;
  const got: Record<string, number> = {};
  while (sim.state === 'playing' && sim.time < maxTime) {
    while (sim.pending.length > 0) {
      const pend = sim.pending[0];
      // prefer evolutions, then upgrades for owned weapons, then anything
      let best = 0, bs = -1;
      pend.choices.forEach((c, i) => {
        let s = Math.random();
        if (c.type === 'evolve') s += 10;
        else if (c.type === 'weapon') s += c.isNew ? (sim.player.weapons.length < 4 ? 3 : 1.5) : 2.2;
        else if (c.type === 'passive') s += 1;
        if (s > bs) {
          bs = s;
          best = i;
        }
      });
      choose(sim, best);
    }
    const p = sim.player;
    // --- steering: flee from nearby threats, otherwise go to the nearest unlit beacon
    let fx = 0, fz = 0, threat = 0;
    // melee-only builds must let enemies come close
    // and mixed builds let them a little closer, the way a player leans in to use a close-range weapon
    const isMelee = (id: string) => id === 'wisps' || id === 'aura' || id === 'nova' || id === 'scythe';
    const meleeShare = p.weapons.filter((w) => isMelee(w.id)).length / Math.max(1, p.weapons.length);
    const melee = meleeShare === 1;
    const fear = 5.5 - 3.1 * meleeShare;
    const consider = (x: number, z: number, r: number, weight: number) => {
      const dx = p.x - x, dz = p.z - z;
      const d = Math.hypot(dx, dz) || 0.01;
      const reach = r + fear;
      if (d < reach) {
        const w = (weight * (reach - d)) / reach;
        fx += (dx / d) * w;
        fz += (dz / d) * w;
        threat += w;
      }
    };
    for (const e of sim.enemies) consider(e.x, e.z, e.r, e.def.ai === 'bomber' ? 2 : 1);
    for (const e of sim.bigs) consider(e.x, e.z, e.r + 2, 4);
    for (const b of sim.eprojs) consider(b.x + b.vx * 0.2, b.z + b.vz * 0.2, 0.5, 2.5);
    for (const z of sim.zones) if (z.hostile && (z.kind === 'slam' || z.kind === 'vent' || z.kind === 'frost' || z.kind === 'spore' || z.kind === 'storm' || (z.kind === 'tide' && z.len <= 0))) consider(z.x, z.z, z.r - 3, 6);
    let gx = 0, gz = 0;
    let target = null as null | { x: number; z: number };
    let bd = 1e9;
    for (const b of sim.beacons) {
      if (b.lit) continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < bd) {
        bd = d;
        target = b;
      }
    }
    // only push for beacons when strong enough for the current count
    const ready = p.level >= 4 + sim.stats.beacons * 5;
    // embers nearby always tug at the bot, like they do at a human player
    let px = 0, pz = 0, pn = 0;
    for (const k of sim.pickups) {
      if (k.kind !== 'xp' && k.kind !== 'chest' && k.kind !== 'heal') continue;
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      if (d < 13 && d > 0.5) {
        const w = k.kind === 'chest' ? 6 : 1;
        px += ((k.x - p.x) / d) * w;
        pz += ((k.z - p.z) / d) * w;
        pn += w;
      }
    }
    const pl = Math.hypot(px, pz) || 1;
    if (target && ready) {
      const d = Math.hypot(target.x - p.x, target.z - p.z) || 1;
      if (d > 3) {
        gx = (target.x - p.x) / d;
        gz = (target.z - p.z) / d;
      }
      // detour for embers while travelling, but hold the ring once channeling
      if (pn > 0 && d > 7) {
        gx = gx * 0.55 + (px / pl) * 0.45;
        gz = gz * 0.55 + (pz / pl) * 0.45;
      }
    } else if (pn > 0) {
      gx = px / pl;
      gz = pz / pl;
    } else {
      wander += dt * 0.25;
      gx = Math.cos(wander);
      gz = Math.sin(wander);
    }
    const tw = Math.min(1, threat * (0.6 + skill));
    let mx = gx * (1 - tw * 0.85) + fx * skill * 1.6;
    let mz = gz * (1 - tw * 0.85) + fz * skill * 1.6;
    const ml = Math.hypot(mx, mz);
    if (ml > 0.01) {
      mx /= ml;
      mz /= ml;
    }
    input.mx = mx;
    input.mz = mz;
    input.dash = threat > 2.2 && Math.random() < skill * 0.2;
    // signature ability: a decent player saves it for a crowd, a boss or a bad moment
    input.skill = p.skillCd <= 0 && (threat > 1.6 || sim.bigs.length > 0 || p.hp < p.st.maxHp * 0.4) && Math.random() < 0.05 + skill * 0.2;
    sim.step(dt, input);
    sim.events.length = 0;
    for (const w of p.weapons) if (got[w.id] === undefined) got[w.id] = sim.time;
    steps++;
    hpLow = Math.min(hpLow, p.hp / p.st.maxHp);
    if (sim.time > 540 || sim.stats.beacons >= 4 || sim.boss) hpLowLate = Math.min(hpLowLate, p.hp / p.st.maxHp);
    maxEnemies = Math.max(maxEnemies, sim.enemies.length);
    if (sim.time >= nextLog) {
      nextLog += 60;
      const ws = p.weapons.map((w) => `${w.id}${w.level}`).join(',');
      const line = `  t=${(sim.time / 60).toFixed(0)}m lvl=${p.level} hp=${Math.round(p.hp)}/${p.st.maxHp} en=${sim.enemies.length} kills=${sim.stats.kills} beacons=${sim.stats.beacons} dps=${Math.round(sim.stats.dmgDealt / sim.time)} [${ws}] boss=${sim.boss ? Math.round((sim.boss.hp / sim.boss.maxHp) * 100) + '%' : '-'}`;
      log.push(line);
      if (verbose) console.log(line);
    }
  }
  const p = sim.player;
  return {
    win: sim.state === 'victory',
    cinders: sim.cinderTotal(),
    cinderParts: { picked: Math.round(sim.stats.cinders), kills: Math.round(sim.stats.kills / 50), mul: Math.round(sim.diff.cinder * sim.player.st.cinder * 100) / 100, elites: sim.stats.eliteKills },
    time: sim.time,
    level: p.level,
    kills: sim.stats.kills,
    beacons: sim.stats.beacons,
    hpLow,
    hpLowLate,
    weapons: p.weapons.map((w) => `${w.id}${w.level}`).join(',') + ' | ' + p.passives.map((w) => `${w.id}${w.level}`).join(',') + ' | ' + p.relics.join(','),
    log,
    stepMs: (performance.now() - t0) / steps,
    maxEnemies,
    loops: sim.stats.loops,
    wildKills: sim.stats.wildKills,
    killedBy: sim.state === 'dead' ? sim.lastHurtBy : '',
    hurtBy: sim.hurtBy,
    wstats: p.weapons.map((w) => ({ id: w.id, dealt: w.dealt, owned: sim.time - (got[w.id] ?? 0), level: w.level })),
  };
}

const isMain = process.argv[1] && process.argv[1].endsWith('simbot.ts');
if (isMain) {
  const runs = Number(process.argv[2] ?? 4);
  const diff = Number(process.argv[3] ?? 0);
  const charArg = process.argv[4] ?? 'kindler';
  const skill = Number(process.argv[5] ?? 0.7);
  const biome = (process.argv[6] ?? 'ashwood') as BiomeId;
  const metaLevel = Number(process.argv[7] ?? 0);
  const endless = process.argv[8] === 'endless';
  const trial = process.argv[8] === 'trial';
  const gauntlet = process.argv[8] === 'gauntlet';
  const alt = process.argv[9] === 'alt';
  let wins = 0;
  let loops = 0;
  let total = 0;
  const killers: Record<string, number> = {};
  const hurt: Record<string, number> = {};
  for (let i = 0; i < runs; i++) {
    const char = (charArg === 'all' ? CHAR_IDS[i % CHAR_IDS.length] : charArg) as CharId;
    const r = runBot(1000 + i * 7919, diff, char, skill, endless ? 3600 : 1500, runs === 1, biome, metaLevel, endless, alt, trial, gauntlet);
    if (r.win) wins++;
    loops += r.loops;
    total += r.time;
    if (r.killedBy) killers[r.killedBy] = (killers[r.killedBy] ?? 0) + 1;
    for (const [k, v] of Object.entries(r.hurtBy)) hurt[k] = (hurt[k] ?? 0) + v;
    console.log(`#${i} ${char} ${r.win ? 'WIN ' : 'LOSS'}${r.killedBy ? ` by=${r.killedBy}` : ''} t=${(r.time / 60).toFixed(1)}m lvl=${r.level} kills=${r.kills} beacons=${r.beacons} minHp=${(r.hpLow * 100).toFixed(0)}% lateHp=${(r.hpLowLate * 100).toFixed(0)}% loops=${r.loops} maxEn=${r.maxEnemies} step=${r.stepMs.toFixed(3)}ms`);
    console.log('   ' + r.weapons);
    if (runs <= 3 && runs !== 1) r.log.forEach((l) => console.log(l));
  }
  const ks = Object.entries(killers).sort((a, b) => b[1] - a[1]);
  if (process.env.HURT) {
    const tot = Object.values(hurt).reduce((a, b) => a + b, 0) || 1;
    console.log('damage taken: ' + Object.entries(hurt).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${(v / tot * 100).toFixed(1)}%`).join(', '));
  }
  if (ks.length) console.log('felled by: ' + ks.map(([k, n]) => `${k} ${n}`).join(', '));
  console.log(`wins ${wins}/${runs}  avg ${(total / runs / 60).toFixed(1)}m${endless ? `  avg loops ${(loops / runs).toFixed(2)}` : ''}`);
}
