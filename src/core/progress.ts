import { CHAR_IDS, EVOLVED_LEVEL, SKILLS, type CharId, type SkillId } from '../sim/defs';
import type { Sim } from '../sim/sim';
import type { BiomeId } from '../sim/worldgen';
import type { SaveData } from './save';
import { DAILY_BONUS, dailyInfo } from './daily';

export interface AchDef {
  id: string;
  reward: number;
}

export const ACHIEVEMENTS: AchDef[] = [
  { id: 'first_light', reward: 20 },
  { id: 'dawn', reward: 100 },
  { id: 'midnight', reward: 200 },
  { id: 'eclipse', reward: 400 },
  { id: 'kills1', reward: 30 },
  { id: 'kills2', reward: 120 },
  { id: 'kills3', reward: 300 },
  { id: 'level30', reward: 60 },
  { id: 'evolve', reward: 50 },
  { id: 'evolve3', reward: 150 },
  { id: 'combo', reward: 60 },
  { id: 'swift', reward: 150 },
  { id: 'untouched', reward: 200 },
  { id: 'elites', reward: 80 },
  { id: 'beacons25', reward: 80 },
  { id: 'relics', reward: 60 },
  { id: 'rich', reward: 150 },
  { id: 'allchars', reward: 150 },
  { id: 'winall', reward: 400 },
  { id: 'allbiomes', reward: 250 },
  { id: 'endless2', reward: 250 },
  { id: 'pact3', reward: 300 },
  { id: 'shrines', reward: 120 },
  { id: 'storm', reward: 250 },
  { id: 'sanctum', reward: 300 },
  { id: 'trial', reward: 200 },
  { id: 'gauntlet', reward: 250 },
  { id: 'harvest', reward: 150 },
  { id: 'maelstrom', reward: 150 },
  { id: 'mantles', reward: 300 },
  { id: 'lore', reward: 300 },
  { id: 'skills12', reward: 250 },
  { id: 'gloom', reward: 200 },
  { id: 'evolve5', reward: 300 },
  { id: 'relics10', reward: 150 },
  { id: 'offerer', reward: 100 },
  { id: 'blessed', reward: 80 },
  { id: 'wildfire', reward: 60 },
  { id: 'veil', reward: 40 },
];

export interface RunSummary {
  win: boolean;
  time: number;
  level: number;
  kills: number;
  beacons: number;
  maxCombo: number;
  dmgDealt: number;
  cinders: number;
  /** cinders from achievements, on top of `cinders` */
  bonus: number;
  weapons: { id: string; level: number; dealt: number }[];
  unlockedChars: CharId[];
  unlockedBiomes: BiomeId[];
  unlockedDiff: number;
  achievements: string[];
  newBest: boolean;
  endless: boolean;
  loops: number;
  daily: boolean;
  biome: BiomeId;
  seed: number;
  skill: SkillId;
  awakening: string | null;
  synergies: string[];
  /** cinders for the first daily clear of the day (0 otherwise) */
  dailyBonus: number;
  /** the parts `cinders` is made of */
  cinderParts: { picked: number; kills: number; boss: number; loops: number; mul: number };
  /** what landed the final blow on a defeat: an enemy kind or `hz.<zone>` ('' on a win) */
  killedBy: string;
}

/** Bank a finished (or abandoned) run into the save and report what changed. */
export function finishRun(save: SaveData, sim: Sim, daily = false): RunSummary {
  const st = save.stats;
  const p = sim.player;
  const win = sim.state === 'victory';
  // a Trial win is its own record: it does not unlock regions, lightbearers or count toward mastery
  const fullWin = win && !sim.challenge;
  const diff = sim.diff.id;
  const char = sim.cfg.char;
  const biome = sim.cfg.biome;
  const cinders = sim.cinderTotal();
  const evolved = p.weapons.filter((w) => w.level >= EVOLVED_LEVEL).length;

  st.runs++;
  st.kills += sim.stats.kills;
  st.eliteKills += sim.stats.eliteKills;
  st.beacons += sim.stats.beacons;
  st.time += sim.time;
  st.maxLevel = Math.max(st.maxLevel, p.level);
  st.maxCombo = Math.max(st.maxCombo, sim.stats.maxCombo);
  st.cindersEarned += cinders;
  st.evolutions += evolved;
  const endless = !!sim.cfg.endless;
  if (endless) {
    if (sim.stats.loops > st.bestLoops || (sim.stats.loops === st.bestLoops && sim.time > st.bestEndlessTime)) {
      st.bestLoops = sim.stats.loops;
      st.bestEndlessTime = sim.time;
    }
    const b = sim.cfg.biome;
    const rec = (st.endlessByBiome ??= {});
    const cur = rec[b];
    const ok = Array.isArray(cur) && cur.length === 2;
    if (!ok || sim.stats.loops > cur[0] || (sim.stats.loops === cur[0] && sim.time > cur[1])) rec[b] = [sim.stats.loops, Math.round(sim.time)];
  }
  if (!win && sim.lastHurtBy) {
    const fb = st.felledBy && typeof st.felledBy === 'object' ? st.felledBy : (st.felledBy = {});
    fb[sim.lastHurtBy] = (Number(fb[sim.lastHurtBy]) || 0) + 1;
  }
  let newBest = false;
  let unlockedDiff = -1;
  if (sim.cfg.trial && win && (!st.bestTrial || sim.time < st.bestTrial)) {
    st.bestTrial = sim.time;
    newBest = true;
  }
  if (sim.cfg.gauntlet && win && (!st.bestGauntlet || sim.time < st.bestGauntlet)) {
    st.bestGauntlet = sim.time;
    newBest = true;
  }
  if (sim.cfg.gauntlet && win) {
    st.gauntletByChar = st.gauntletByChar ?? {};
    st.gauntletByChar[char] = (st.gauntletByChar[char] ?? 0) + 1;
  }
  if (fullWin) {
    st.wins++;
    st.winsByChar[char] = (st.winsByChar[char] ?? 0) + 1;
    st.winsByBiome[biome] = (st.winsByBiome[biome] ?? 0) + 1;
    if (!st.bestTime[diff] || sim.time < st.bestTime[diff]) {
      newBest = st.bestTime[diff] > 0;
      st.bestTime[diff] = sim.time;
    }
    if (st.cleared < diff + 1) {
      st.cleared = diff + 1;
      if (diff + 1 <= 2) unlockedDiff = diff + 1;
    }
  }
  save.cinders += cinders;

  // ---- unlocks
  const unlockedChars: CharId[] = [];
  const giveChar = (c: CharId, cond: boolean) => {
    if (cond && !save.chars.includes(c)) {
      save.chars.push(c);
      unlockedChars.push(c);
    }
  };
  giveChar('stormcaller', sim.stats.beacons >= 3);
  giveChar('warden', p.level >= 20);
  giveChar('frostweaver', fullWin);
  giveChar('ashwalker', fullWin && diff >= 1);
  giveChar('tinker', p.level >= 30);
  giveChar('huntress', sim.stats.eliteKills >= 6);
  giveChar('moonknight', Object.values(st.winsByChar).filter((n) => (n ?? 0) > 0).length >= 3);
  giveChar('reaper', p.weapons.some((w) => w.id === 'scythe' && w.level >= EVOLVED_LEVEL) || sim.stats.kills >= 2500);
  giveChar('stargazer', p.weapons.filter((w) => w.level >= EVOLVED_LEVEL).length >= 2);
  const unlockedBiomes: BiomeId[] = [];
  const giveBiome = (b: BiomeId, cond: boolean) => {
    if (cond && !save.biomes.includes(b)) {
      save.biomes.push(b);
      unlockedBiomes.push(b);
    }
  };
  giveBiome('frostmere', fullWin && biome === 'ashwood');
  giveBiome('emberwaste', fullWin && biome === 'frostmere');
  giveBiome('gloommire', fullWin && biome === 'emberwaste');
  giveBiome('stormcrag', fullWin && biome === 'gloommire');
  giveBiome('drowned', fullWin && biome === 'stormcrag');

  // ---- achievements
  const got: string[] = [];
  let bonus = 0;
  const ach = (id: string, cond: boolean) => {
    if (!cond || save.achievements[id]) return;
    save.achievements[id] = Date.now();
    got.push(id);
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (def) bonus += def.reward;
  };
  ach('first_light', sim.stats.beacons >= 1);
  ach('dawn', fullWin);
  ach('midnight', fullWin && diff >= 1);
  ach('eclipse', fullWin && diff >= 2);
  ach('kills1', st.kills >= 1000);
  ach('kills2', st.kills >= 10000);
  ach('kills3', st.kills >= 50000);
  ach('level30', p.level >= 30);
  ach('evolve', evolved >= 1);
  ach('evolve3', evolved >= 3);
  ach('combo', sim.stats.maxCombo >= 1000);
  ach('swift', fullWin && sim.time < 12 * 60);
  ach('untouched', fullWin && sim.stats.dmgTaken <= 150);
  ach('elites', st.eliteKills >= 50);
  ach('beacons25', st.beacons >= 25);
  ach('relics', p.relics.length >= 5);
  ach('rich', st.cindersEarned >= 5000);
  ach('allchars', CHAR_IDS.every((c) => save.chars.includes(c)));
  ach('winall', CHAR_IDS.every((c) => (st.winsByChar[c] ?? 0) > 0));
  ach('endless2', sim.stats.loops >= 2);
  ach('pact3', fullWin && sim.pacts.size >= 3);
  ach('shrines', sim.shrines.length > 0 && sim.shrines.every((s) => s.used));
  if (fullWin) {
    st.winsBySkill = st.winsBySkill ?? {};
    st.winsBySkill[sim.skill] = (st.winsBySkill[sim.skill] ?? 0) + 1;
  }
  ach('skills12', (Object.keys(SKILLS) as SkillId[]).every((k) => (st.winsBySkill?.[k] ?? 0) > 0));
  ach('gloom', fullWin && biome === 'gloommire');
  ach('storm', fullWin && biome === 'stormcrag');
  ach('sanctum', fullWin && biome === 'drowned');
  ach('trial', win && !!sim.cfg.trial && sim.time < 180);
  ach('gauntlet', win && !!sim.cfg.gauntlet);
  ach('harvest', p.weapons.some((w) => w.id === 'scythe' && w.level >= EVOLVED_LEVEL));
  ach('maelstrom', p.weapons.some((w) => w.id === 'surge' && w.level >= EVOLVED_LEVEL));
  ach('mantles', Object.values(st.gauntletByChar ?? {}).filter((n) => (n ?? 0) > 0).length >= 3);
  ach('lore', save.lore.length >= 25);
  ach('evolve5', evolved >= 5);
  ach('relics10', p.relics.length >= 10);
  ach('offerer', (st.offerings ?? 0) >= 10);
  ach('wildfire', sim.stats.wildKills >= 300);
  ach('veil', sim.stats.veilBlocks >= 25);
  ach('blessed', fullWin && (sim.cfg.offerings?.length ?? 0) >= 2);
  ach('allbiomes', (['ashwood', 'frostmere', 'emberwaste', 'gloommire', 'stormcrag', 'drowned'] as BiomeId[]).every((b) => (st.winsByBiome[b] ?? 0) > 0));
  save.cinders += bonus;

  // ---- daily vigil
  let dailyBonus = 0;
  if (daily) {
    const today = dailyInfo().date;
    if (save.daily.date !== today) {
      // keep the streak only if yesterday's vigil was cleared
      const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const keep = save.daily.date === y && save.daily.done;
      save.daily = { date: today, done: false, best: 0, streak: keep ? save.daily.streak : 0 };
    }
    if (win) {
      if (!save.daily.done) {
        save.daily.done = true;
        save.daily.streak++;
        dailyBonus = DAILY_BONUS + Math.min(5, save.daily.streak - 1) * 20;
        save.cinders += dailyBonus;
      }
      if (!save.daily.best || sim.time < save.daily.best) save.daily.best = sim.time;
    }
  }

  save.history.unshift({
    at: Date.now(), char, skill: sim.skill, biome, difficulty: diff, win, time: sim.time, level: p.level, kills: sim.stats.kills,
    loops: sim.stats.loops, endless, daily, pacts: sim.pacts.size, by: win ? undefined : sim.lastHurtBy || undefined,
    weapons: [...p.weapons].sort((a, b) => b.dealt - a.dealt).slice(0, 3).map((w) => w.id + (w.level >= EVOLVED_LEVEL ? '*' : '')),
  });
  if (save.history.length > 12) save.history.length = 12;

  return {
    win, time: sim.time, level: p.level, kills: sim.stats.kills, beacons: sim.stats.beacons, maxCombo: sim.stats.maxCombo,
    dmgDealt: sim.stats.dmgDealt, cinders, bonus,
    weapons: p.weapons.map((w) => ({ id: w.id, level: w.level, dealt: w.dealt })).sort((a, b) => b.dealt - a.dealt),
    unlockedChars, unlockedBiomes, unlockedDiff, achievements: got, newBest, endless, loops: sim.stats.loops, daily, dailyBonus, biome, seed: sim.cfg.seed, skill: sim.skill, awakening: sim.awakening, synergies: [...sim.synergies], cinderParts: sim.cinderParts(), killedBy: win ? '' : sim.lastHurtBy,
  };
}
