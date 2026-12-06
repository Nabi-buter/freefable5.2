import { defaultSave } from '../src/core/save';
import { finishRun } from '../src/core/progress';
import { CHARS } from '../src/sim/defs';
import { describe, expect, it } from 'vitest';
import { runBot } from './simbot';
import { World } from '../src/sim/worldgen';
import { Sim } from '../src/sim/sim';
import { choose } from '../src/sim/choices';

describe('world generation', () => {
  it('is deterministic for a seed', () => {
    const a = new World(1234, 'ashwood');
    const b = new World(1234, 'ashwood');
    expect(a.obstacles.length).toBe(b.obstacles.length);
    expect(a.beacons).toEqual(b.beacons);
    expect(a.height(10, -20)).toBe(b.height(10, -20));
  });
  it('keeps the start clearing and beacons free of obstacles', () => {
    const w = new World(99, 'ashwood');
    expect(w.blocked(0, 2.5, 0.5)).toBe(false);
    for (const b of w.beacons) expect(w.blocked(b.x + 3, b.z, 0.5)).toBe(false);
  });
});

describe('simulation', () => {
  it('plays a run without errors and makes progress', () => {
    const r = runBot(4242, 0, 'kindler', 0.7, 240);
    expect(r.kills).toBeGreaterThan(50);
    expect(r.level).toBeGreaterThan(3);
    expect(Number.isFinite(r.time)).toBe(true);
  }, 60000);
  it('runs every region with its hazards', () => {
    for (const b of ['frostmere', 'emberwaste', 'gloommire', 'stormcrag', 'drowned'] as const) {
      const r = runBot(31, 0, 'kindler', 0.7, 120, false, b);
      expect(r.kills).toBeGreaterThan(20);
    }
  }, 60000);
  it('endless mode relights the island after the Eclipse falls', () => {
    const sim = new Sim({ seed: 5, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, endless: true });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    const hack = sim as unknown as { lightBeacon(i: number): void };
    for (let i = 0; i < sim.beacons.length; i++) hack.lightBeacon(i);
    const drain = () => {
      while (sim.pending.length) choose(sim, 0);
    };
    drain();
    for (let i = 0; i < 60 * 8 && !sim.boss; i++) {
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      drain();
    }
    expect(sim.boss).not.toBeNull();
    sim.boss!.hp = 1;
    sim.kill(sim.boss!);
    for (let i = 0; i < 60 * 7; i++) {
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      drain();
    }
    expect(sim.state).toBe('playing');
    expect(sim.stats.loops).toBe(1);
    expect(sim.stats.bossKilled).toBe(false);
    expect(sim.beacons.every((b) => !b.lit)).toBe(true);
  }, 60000);
  it('keeps spatial query results intact across nested queries', () => {
    const sim = new Sim({ seed: 9, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    for (let i = 0; i < 60 * 20; i++) {
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      while (sim.pending.length) choose(sim, 0);
    }
    const first = sim.near(sim.player.x, sim.player.z, 60);
    const snapshot = first.slice();
    expect(snapshot.length).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) sim.near(sim.player.x + 500, sim.player.z, 1);
    expect(first).toEqual(snapshot);
  }, 60000);
  it('every signature ability fires, goes on cooldown and comes back', () => {
    for (const c of ['kindler', 'stormcaller', 'warden', 'frostweaver', 'ashwalker', 'stargazer', 'tinker', 'moonknight', 'huntress'] as const) for (const alt of [false, true]) {
      const sim = new Sim({ seed: 21, char: c, difficulty: 0, biome: 'ashwood', meta: {}, skill: alt ? CHARS[c].alt : undefined });
      expect(sim.skill).toBe(alt ? CHARS[c].alt : CHARS[c].skill);
      const input = { mx: 1, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false, skill: false };
      const run = (secs: number) => {
        for (let i = 0; i < 60 * secs; i++) {
          sim.player.hp = sim.player.st.maxHp;
          sim.step(1 / 60, input);
          while (sim.pending.length) choose(sim, 0);
          sim.events.length = 0;
        }
      };
      run(25);
      expect(sim.player.skillCd).toBe(0);
      input.skill = true;
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      input.skill = false;
      expect(sim.events.some((e) => e.t === 'skill' && e.id === sim.skill)).toBe(true);
      expect(sim.player.skillCd).toBeGreaterThan(10);
      sim.events.length = 0;
      run(31);
      expect(sim.player.skillCd).toBe(0);
    }
  }, 60000);
  it('pacts make the night harder and the reward bigger', () => {
    const plain = new Sim({ seed: 3, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const sworn = new Sim({ seed: 3, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, pacts: ['bloodmoon', 'swarm', 'frailty', 'famine', 'haste'] });
    expect(sworn.diff.hp).toBeCloseTo(plain.diff.hp * 1.35);
    expect(sworn.diff.spawn).toBeCloseTo(plain.diff.spawn * 1.3);
    expect(sworn.diff.cinder).toBeCloseTo(plain.diff.cinder * 2.1);
    expect(sworn.player.st.maxHp).toBe(Math.round(plain.player.st.maxHp * 0.7));
    const a = plain.spawnEnemy('shade', 5, 5), b = sworn.spawnEnemy('shade', 5, 5);
    expect(b.hp / a.hp).toBeCloseTo(1.35);
    expect(b.speed / a.speed).toBeGreaterThan(1.05);
  });
  it('shrines offer a bargain once', () => {
    let total = 0;
    for (let seed = 1; seed <= 12; seed++) total += new Sim({ seed, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} }).shrines.length;
    expect(total).toBeGreaterThan(24);
    const sim = new Sim({ seed: 4, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const s = sim.shrines[0];
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    sim.player.x = s.x;
    sim.player.z = s.z;
    sim.step(1 / 60, input);
    expect(sim.pending[0]?.type).toBe('shrine');
    expect(sim.pending[0].choices).toHaveLength(3);
    const hp = sim.player.st.maxHp;
    sim.pending[0].choices[0] = { type: 'boon', id: 'ward' };
    choose(sim, 0);
    expect(sim.player.st.maxHp).toBe(hp + 25);
    expect(s.used).toBe(true);
    sim.step(1 / 60, input);
    expect(sim.pending.some((p) => p.type === 'shrine')).toBe(false);
  });
  it('two weapons at level 3 form a synergy', () => {
    const sim = new Sim({ seed: 8, char: 'frostweaver', difficulty: 0, biome: 'ashwood', meta: {} });
    sim.player.weapons = [{ id: 'frost', level: 3, t: 0, a: 0, b: 0, dealt: 0 }, { id: 'arc', level: 2, t: 0, a: 0, b: 0, dealt: 0 }];
    sim.recalc();
    expect(sim.synergies.has('superconduct')).toBe(false);
    sim.player.weapons[1].level = 3;
    sim.recalc();
    expect(sim.synergies.has('superconduct')).toBe(true);
    const e = sim.spawnEnemy('brute', 3, 3, false, 1);
    expect(sim.synergyMul('arc', e)).toBe(1);
    sim.chill(e, 2);
    expect(sim.synergyMul('arc', e)).toBeCloseTo(1.4);
  });
  it('omens come and go', () => {
    const sim = new Sim({ seed: 12, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0.3, mz: 0.2, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    let seen = false;
    for (let i = 0; i < 60 * 290; i++) {
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      while (sim.pending.length) choose(sim, 0);
      sim.events.length = 0;
      if (sim.omen) seen = true;
    }
    expect(seen).toBe(true);
    expect(sim.omen).toBeNull();
  }, 60000);
  it('the trial starts built up and the boss arrives quickly', () => {
    const sim = new Sim({ seed: 14, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, trial: true });
    expect(sim.player.weapons.length).toBe(4);
    expect(sim.beacons.every((b) => b.lit)).toBe(true);
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    for (let i = 0; i < 60 * 20 && !sim.boss; i++) {
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      while (sim.pending.length) choose(sim, 0);
      sim.events.length = 0;
    }
    expect(sim.boss?.kind).toBe('eclipse');
  }, 60000);
  it('the gauntlet sends three waves of heralds, a relic after each, then the eclipse', () => {
    const sim = new Sim({ seed: 16, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, gauntlet: true });
    expect(sim.player.weapons.length).toBe(3);
    expect(sim.challenge).toBe(true);
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    let relics = 0;
    let heralds = 0;
    for (let i = 0; i < 60 * 240 && !sim.boss; i++) {
      sim.player.hp = sim.player.st.maxHp;
      sim.step(1 / 60, input);
      for (const ev of sim.events) if (ev.t === 'bossSpawn' && ev.kind === 'herald') heralds++;
      while (sim.pending.length) {
        if (sim.pending[0].type === 'relic') relics++;
        choose(sim, 0);
      }
      sim.events.length = 0;
      // speed things up: heralds fall soon after they arrive
      for (const b of sim.bigs) if (b.alive && b.kind === 'herald' && b.hp > 1) b.hp = 1;
    }
    expect(heralds).toBe(4);
    expect(relics).toBeGreaterThanOrEqual(2);
    expect(sim.boss?.kind).toBe('eclipse');
  }, 60000);
  it('a wounded herald cages the bearer in strikes with one way out', () => {
    const sim = new Sim({ seed: 21, char: 'warden', difficulty: 0, biome: 'ashwood', meta: {} });
    const p = sim.player;
    const h = sim.spawnEnemy('herald', p.x + 9, p.z, false, 1);
    h.hp = h.maxHp * 0.6;
    h.n = 6;
    h.stT = 10;
    h.st = 0;
    const still = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: false, dash: false };
    sim.zones.length = 0;
    sim.step(1 / 60, still);
    const slams = sim.zones.filter((z) => z.kind === 'slam' && z.hostile);
    expect(slams.length).toBe(12);
    // the gap never opens toward the herald
    const ring = slams.filter((z) => Math.hypot(z.x - p.x, z.z - p.z) > 4);
    const angs = ring.map((z) => Math.atan2(z.z - p.z, z.x - p.x));
    const towardHerald = angs.some((a) => Math.abs(a) < 0.3);
    expect(towardHerald).toBe(true);
  });
  it('a wounded herald marks a lane, then charges down it', () => {
    const sim = new Sim({ seed: 22, char: 'warden', difficulty: 0, biome: 'ashwood', meta: {} });
    const p = sim.player;
    const h = sim.spawnEnemy('herald', p.x + 12, p.z, false, 1);
    h.hp = h.maxHp * 0.8;
    h.n = 1;
    h.stT = 10;
    h.st = 0;
    const still = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: false, dash: false };
    sim.zones.length = 0;
    sim.step(1 / 60, still);
    expect(h.st).toBe(2);
    const lane = sim.zones.filter((z) => z.kind === 'slam' && z.hostile);
    expect(lane.length).toBeGreaterThan(5);
    // every mark lies on the line from the herald through the bearer
    for (const z of lane) expect(Math.abs(z.z - p.z)).toBeLessThan(0.5);
    const x0 = h.x;
    for (let i = 0; i < 60 * 1.4; i++) {
      p.hp = p.st.maxHp;
      sim.step(1 / 60, still);
    }
    expect(x0 - h.x).toBeGreaterThan(6);
  });
  it('a badly hurt herald splits off two shadow copies that fade when it falls', () => {
    const sim = new Sim({ seed: 23, char: 'warden', difficulty: 0, biome: 'ashwood', meta: {} });
    const p = sim.player;
    const h = sim.spawnEnemy('herald', p.x + 10, p.z, false, 1);
    h.hp = h.maxHp * 0.4;
    h.n = 2;
    h.stT = 10;
    const still = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: false, dash: false };
    sim.step(1 / 60, still);
    const clones = sim.bigs.filter((b) => b.alive && b.clone === h.id);
    expect(clones.length).toBe(2);
    expect(clones[0].maxHp).toBeLessThan(h.maxHp * 0.1);
    // the copies strike on their own
    sim.zones.length = 0;
    for (let i = 0; i < 60 * 3; i++) {
      p.hp = p.st.maxHp;
      sim.step(1 / 60, still);
    }
    expect(sim.zones.some((z) => z.kind === 'slam' && z.hostile)).toBe(true);
    // the caster falls: its shadows go with it, and it alone pays out the herald's chest
    h.hp = 1;
    sim.damageEnemy(h, 10, null, 0, p.x, p.z);
    for (let i = 0; i < 3; i++) sim.step(1 / 60, still);
    expect(sim.bigs.filter((b) => b.alive && b.clone === h.id).length).toBe(0);
    expect(sim.pickups.filter((k) => k.kind === 'chest').length).toBe(1);
  });
  it('grave edge sharpens only the close weapons', () => {
    const mk = (relic: boolean) => {
      const sim = new Sim({ seed: 31, char: 'reaper', difficulty: 0, biome: 'ashwood', meta: {} });
      if (relic) sim.player.relics.push('graveedge');
      sim.recalc();
      sim.player.st.crit = 0;
      const e = sim.spawnEnemy('brute', sim.player.x + 2, sim.player.z, false, 1);
      e.hp = e.maxHp = 1e6;
      const a = sim.damageEnemy(e, 100, 'scythe', 0, 0, 0, true);
      const b = sim.damageEnemy(e, 100, 'ember', 0, 0, 0, true);
      return [a, b];
    };
    const [s0, e0] = mk(false);
    const [s1, e1] = mk(true);
    expect(s1 / s0).toBeCloseTo(1.35, 2);
    expect(e1).toBeCloseTo(e0, 5);
  });
  it('wildfire turns kills into chaining bursts', () => {
    const run = (wild: boolean) => {
      const sim = new Sim({ seed: 33, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
      if (wild) sim.omen = { id: 'wildfire', t: 20, acc: 0 };
      const p = sim.player;
      const pack = [];
      for (let i = 0; i < 40; i++) pack.push(sim.spawnEnemy('skitter', p.x + 12 + (i % 8) * 0.9, p.z + Math.floor(i / 8) * 0.9, false, 1));
      for (const e of pack) e.spawn = 1;
      (sim as unknown as { grid: { rebuild(l: unknown[]): void } }).grid.rebuild(sim.enemies);
      sim.events.length = 0;
      for (let i = 0; i < 8; i++) {
        sim.applyDamage(pack[i * 5], 1e6, null, false);
        sim.flushBlasts();
      }
      return { dead: pack.filter((e) => !e.alive).length, booms: sim.events.filter((e) => e.t === 'explode').length };
    };
    const calm = run(false), wild = run(true);
    expect(calm.booms).toBe(0);
    expect(calm.dead).toBe(8);
    expect(wild.booms).toBeGreaterThan(0);
    expect(wild.dead).toBeGreaterThan(8);
  });
  it('a warding elite halves the damage its pack takes until it falls', () => {
    const sim = new Sim({ seed: 32, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    sim.player.st.crit = 0;
    const p = sim.player;
    const w = sim.spawnEnemy('brute', p.x + 10, p.z, true, 1);
    w.affix = 7;
    const near = sim.spawnEnemy('brute', p.x + 12, p.z, false, 1);
    const far = sim.spawnEnemy('brute', p.x - 12, p.z, false, 1);
    near.hp = near.maxHp = far.hp = far.maxHp = 1e6;
    const still = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: false, dash: false };
    sim.player.weapons.length = 0;
    sim.step(1 / 60, still);
    const a = sim.damageEnemy(near, 100, null, 0, 0, 0, true);
    const b = sim.damageEnemy(far, 100, null, 0, 0, 0, true);
    expect(a / b).toBeCloseTo(0.5, 2);
    expect(sim.damageEnemy(w, 100, null, 0, 0, 0, true)).toBeCloseTo(b, 2);
    w.alive = false;
    sim.step(1 / 60, still);
    expect(sim.damageEnemy(near, 100, null, 0, 0, 0, true)).toBeCloseTo(b, 2);
  });
  it('offerings bought before the vigil take hold, but not in the Gauntlet', () => {
    const base = new Sim({ seed: 30, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const sim = new Sim({ seed: 30, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, offerings: ['kindle', 'tribute', 'ward', 'insight'] });
    expect(sim.player.level).toBe(base.player.level + 2);
    expect(sim.pending.filter((x) => x.type === 'levelup').length).toBe(2);
    expect(sim.pending.some((x) => x.type === 'relic')).toBe(true);
    expect(sim.player.revives).toBe(base.player.revives + 1);
    expect(sim.player.rerolls).toBe(base.player.rerolls + 2);
    const g = new Sim({ seed: 30, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, gauntlet: true, offerings: ['ward'] });
    expect(g.player.revives).toBe(0);
  });
  it('tailwind quickens the bearer and stillness slows the night', () => {
    const sim = new Sim({ seed: 18, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    expect(sim.hasteBoost()).toBe(1);
    sim.omen = { id: 'tailwind', t: 20, acc: 0 };
    expect(sim.hasteBoost()).toBeCloseTo(1.25);
    const input = { mx: 1, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    const x0 = sim.player.x;
    for (let i = 0; i < 30; i++) sim.step(1 / 60, input);
    const fast = sim.player.x - x0;
    const calm = new Sim({ seed: 18, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const x1 = calm.player.x;
    for (let i = 0; i < 30; i++) calm.step(1 / 60, input);
    expect(fast).toBeGreaterThan((calm.player.x - x1) * 1.1);
    calm.omen = { id: 'stillness', t: 20, acc: 0 };
    const e = calm.spawnEnemy('shade', calm.player.x + 8, calm.player.z, false, 1);
    const d0 = Math.hypot(e.x - calm.player.x, e.z - calm.player.z);
    const still = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: false, dash: false };
    for (let i = 0; i < 30; i++) calm.step(1 / 60, still);
    const moved = d0 - Math.hypot(e.x - calm.player.x, e.z - calm.player.z);
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(e.speed * 0.5 * 0.9);
  });
  it("an elite felled under the Hunter's Moon leaves an extra chest", () => {
    const chests = (hunt: boolean) => {
      const sim = new Sim({ seed: 24, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
      if (hunt) sim.omen = { id: 'hunt', t: 20, acc: 0 };
      const e = sim.spawnEnemy('brute', sim.player.x + 20, sim.player.z, true, 1);
      sim.kill(e);
      return sim.pickups.filter((k) => k.kind === 'chest').length;
    };
    expect(chests(true)).toBe(chests(false) + 1);
  });
  it('stormglass strikes foes when the bearer dashes', () => {
    const sim = new Sim({ seed: 19, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    sim.player.relics.push('stormglass');
    sim.player.weapons.length = 0;
    const e = sim.spawnEnemy('brute', sim.player.x + 4, sim.player.z, false, 1);
    const hp = e.hp;
    sim.step(1 / 60, { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: true });
    expect(e.hp).toBeLessThan(hp);
    expect(sim.events.some((ev) => ev.t === 'lightning')).toBe(true);
  });
  it('tidecharm opens a friendly whirlpool on a crowd and drags it in', () => {
    const sim = new Sim({ seed: 23, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    sim.player.relics.push('tidecharm');
    sim.player.weapons.length = 0;
    const foes = [0, 1, 2, 3].map((k) => sim.spawnEnemy('brute', sim.player.x + 9 + (k % 2) * 1.5, sim.player.z + Math.floor(k / 2) * 1.5, false, 1));
    for (const e of foes) e.speed = 0;
    const hp0 = foes.map((e) => e.hp);
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    let seen = false;
    for (let i = 0; i < 60 * 6; i++) {
      sim.player.iframe = 0;
      const before = sim.player.hp;
      sim.step(1 / 60, input);
      sim.events.length = 0;
      if (sim.zones.some((z) => z.kind === 'tide' && !z.hostile)) seen = true;
      expect(sim.player.hp).toBe(before);
    }
    expect(seen).toBe(true);
    expect(foes.some((e, k) => e.hp < hp0[k])).toBe(true);
  });
  it('the tidal surge rolls through and shoves foes, and maelstrom leaves a whirlpool', () => {
    const make = (level: number) => {
      const sim = new Sim({ seed: 25, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
      sim.spawnBoost = 0;
      sim.player.weapons = [{ id: 'surge', level, t: 0, a: 0, b: 0, dealt: 0 }];
      sim.recalc();
      const foes = [4, 6].map((d) => sim.spawnEnemy('husk', sim.player.x + d, sim.player.z, false, 1));
      for (const e of foes) e.speed = 0;
      const x0 = foes.map((e) => e.x);
      let tide = false;
      for (let i = 0; i < 90; i++) {
        sim.player.hp = sim.player.st.maxHp;
        sim.step(1 / 60, { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false });
        sim.events.length = 0;
        if (sim.zones.some((z) => z.kind === 'tide' && !z.hostile)) tide = true;
      }
      return { hit: foes.every((e) => e.hp < e.maxHp), pushed: foes.some((e, k) => e.x > x0[k] + 0.5), tide };
    };
    const one = make(1);
    expect(one.hit).toBe(true);
    expect(one.pushed).toBe(true);
    expect(one.tide).toBe(false);
    expect(make(7).tide).toBe(true);
  });
  it('the scythe reaps what is in front, and harvest moon reaps all around', () => {
    const make = (level: number) => {
      const sim = new Sim({ seed: 20, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
      sim.player.weapons = [{ id: 'scythe', level, t: 0, a: 0, b: 0, dealt: 0 }];
      sim.recalc();
      const front = sim.spawnEnemy('brute', sim.player.x + 2.5, sim.player.z, false, 1);
      const back = sim.spawnEnemy('brute', sim.player.x - 2.5, sim.player.z, false, 1);
      const hp = front.hp;
      sim.step(1 / 60, { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false });
      return { front: front.hp < hp, back: back.hp < hp, sweep: sim.events.some((e) => e.t === 'sweep') };
    };
    const one = make(1);
    expect(one.sweep).toBe(true);
    expect(one.front !== one.back).toBe(true);
    const evo = make(7);
    expect(evo.front && evo.back).toBe(true);
  });
  it('the reaper reaps all around and flings crescents', () => {
    for (const skill of ['reap', 'crescent'] as const) {
      const sim = new Sim({ seed: 21, char: 'reaper', difficulty: 0, biome: 'ashwood', meta: {}, skill });
      sim.player.weapons.length = 0;
      sim.player.skillCd = 0;
      sim.player.hp = 50;
      const foes = [0, 1, 2, 3].map((i) => sim.spawnEnemy('brute', sim.player.x + Math.cos(i * 1.57) * 3, sim.player.z + Math.sin(i * 1.57) * 3, false, 1));
      const hp = foes[0].maxHp;
      const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false, skill: true };
      for (let i = 0; i < 20; i++) sim.step(1 / 60, i === 0 ? input : { ...input, skill: false });
      expect(foes.every((f) => !f.alive || f.hp < hp)).toBe(true);
      if (skill === 'reap') expect(sim.player.hp).toBeGreaterThan(50);
    }
  });
  it('a trial win does not unlock regions or count as a dawn', () => {
    const save = defaultSave();
    const sim = new Sim({ seed: 15, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, trial: true });
    (sim as unknown as { state: string }).state = 'victory';
    sim.time = 150;
    const sum = finishRun(save, sim);
    expect(sum.win).toBe(true);
    expect(save.biomes).toEqual(['ashwood']);
    expect(save.stats.wins).toBe(0);
    expect(save.stats.bestTrial).toBeGreaterThan(0);
    const real = new Sim({ seed: 15, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    (real as unknown as { state: string }).state = 'victory';
    finishRun(save, real);
    expect(save.biomes).toContain('frostmere');
  });
  it('endless records are kept per region as well as overall', () => {
    const save = defaultSave();
    const run = (biome: 'ashwood' | 'stormcrag', loops: number, time: number) => {
      const sim = new Sim({ seed: 19, char: 'kindler', difficulty: 0, biome, meta: {}, endless: true });
      sim.stats.loops = loops;
      sim.time = time;
      (sim as unknown as { state: string }).state = 'defeat';
      finishRun(save, sim);
    };
    run('ashwood', 3, 2000);
    run('stormcrag', 1, 900);
    run('stormcrag', 0, 1500);
    expect(save.stats.bestLoops).toBe(3);
    expect(save.stats.endlessByBiome?.ashwood).toEqual([3, 2000]);
    expect(save.stats.endlessByBiome?.stormcrag).toEqual([1, 900]);
  });
  it('offerings count toward the votary and blessed-vigil achievements', () => {
    const save = defaultSave();
    save.stats.offerings = 10;
    const sim = new Sim({ seed: 15, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {}, offerings: ['kindle', 'insight'] });
    (sim as unknown as { state: string }).state = 'victory';
    sim.time = 900;
    sim.stats.bossKilled = true;
    finishRun(save, sim);
    expect(save.achievements.offerer).toBeTruthy();
    expect(save.achievements.blessed).toBeTruthy();
  });
  it('the daily island softens late regions but keeps early ones as they are', () => {
    const foe = (biome: 'stormcrag' | 'ashwood', daily: boolean) => {
      const sim = new Sim({ seed: 18, char: 'kindler', difficulty: 0, biome, meta: {}, daily });
      return sim.spawnEnemy('brute', sim.player.x + 10, sim.player.z, false, 1);
    };
    const full = foe('stormcrag', false), soft = foe('stormcrag', true);
    expect(soft.maxHp).toBeLessThan(full.maxHp);
    expect(soft.dmg).toBeLessThan(full.dmg);
    expect(foe('ashwood', true).maxHp).toBeCloseTo(foe('ashwood', false).maxHp, 5);
  });
  it('Lodestar draws every far ember in', () => {
    const sim = new Sim({ seed: 17, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const p = sim.player;
    sim.dropXp(p.x + 30, p.z, 5);
    const far = sim.pickups.filter((k) => k.alive && k.kind === 'xp');
    expect(far.length).toBeGreaterThan(0);
    sim.omen = { id: 'lodestar', t: 20, acc: 0 };
    sim.dir.graceT = 0;
    sim.step(0.05, { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false });
    expect(far.every((k) => k.pull || !k.alive)).toBe(true);
  });
  it('kills under Wildfire are counted for the spreading-flame achievement', () => {
    const sim = new Sim({ seed: 16, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const e = sim.spawnEnemy('skitter', sim.player.x + 10, sim.player.z, false, 1);
    sim.applyDamage(e, 1e6, null, false);
    expect(sim.stats.wildKills).toBe(0);
    sim.omen = { id: 'wildfire', t: 20, acc: 0 };
    const f = sim.spawnEnemy('skitter', sim.player.x + 10, sim.player.z, false, 1);
    sim.applyDamage(f, 1e6, null, false);
    expect(sim.stats.wildKills).toBe(1);
    const save = defaultSave();
    sim.stats.wildKills = 300;
    finishRun(save, sim);
    expect(save.achievements.wildfire).toBeTruthy();
  });
  it('lost runs tally their killer and the veil achievement unlocks', () => {
    const save = defaultSave();
    const sim = new Sim({ seed: 18, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    sim.lastHurtBy = 'wraith';
    sim.state = 'dead';
    sim.stats.veilBlocks = 25;
    const sum = finishRun(save, sim);
    expect(sum.killedBy).toBe('wraith');
    expect(save.stats.felledBy?.wraith).toBe(1);
    expect(save.history[0].by).toBe('wraith');
    expect(save.achievements.veil).toBeTruthy();
  });
  it('the merchant appears once and sells for this run\'s cinders', () => {
    const sim = new Sim({ seed: 16, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    sim.time = 335;
    sim.step(1 / 60, input);
    expect(sim.merchant).not.toBeNull();
    sim.player.x = sim.merchant!.x;
    sim.player.z = sim.merchant!.z;
    sim.stats.cinders = 500;
    while (sim.pending.length) sim.pending.shift();
    sim.step(1 / 60, input);
    const pend = sim.pending.find((p) => p.type === 'merchant');
    expect(pend).toBeTruthy();
    while (sim.pending[0] !== pend) sim.pending.shift();
    const before = sim.stats.cinders;
    const c = pend!.choices[0];
    choose(sim, 0);
    expect(sim.stats.cinders).toBe(before - (c.type === 'buy' ? c.cost : 0));
  });
  it('the bounty appears once and pays out when slain', () => {
    const sim = new Sim({ seed: 17, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    sim.time = 485;
    sim.step(1 / 60, input);
    expect(sim.bounty).not.toBeNull();
    const e = sim.enemies.find((x) => x.id === sim.bounty!.id)!;
    const chests = sim.pickups.filter((k) => k.kind === 'chest').length;
    sim.kill(e);
    expect(sim.bounty).toBeNull();
    // the usual elite chest plus two for the bounty
    expect(sim.pickups.filter((k) => k.kind === 'chest').length).toBe(chests + 3);
  });
  it('remembers what hurt the player last, for the defeat screen', () => {
    const sim = new Sim({ seed: 21, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    sim.dir.graceT = 99;
    const p = sim.player;
    sim.eprojs.push({ id: sim.id(), x: p.x, z: p.z, vx: 0, vz: 0, life: 1, r: 0.4, dmg: 5, kind: 0, alive: true, src: 'spitter' });
    sim.step(1 / 60, input);
    expect(sim.lastHurtBy).toBe('spitter');
    p.iframe = 0;
    const e = sim.spawnEnemy('brute', p.x + 0.3, p.z, false, 1);
    for (let i = 0; i < 120 && sim.lastHurtBy !== 'brute'; i++) { p.iframe = 0; e.x = p.x + 0.3; e.z = p.z; sim.step(1 / 60, input); }
    expect(sim.lastHurtBy).toBe('brute');
  });
  it('Ember Veil swallows one blow, then reforms', () => {
    const sim = new Sim({ seed: 23, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: true, dash: false };
    const p = sim.player;
    p.relics.push('veil');
    const hp = p.hp;
    expect(sim.hurtPlayer(20, p.x, p.z, 'shade')).toBe(true);
    expect(p.hp).toBe(hp);
    expect(sim.events.some((e) => e.t === 'veil')).toBe(true);
    expect(sim.stats.veilBlocks).toBe(1);
    p.iframe = 0;
    sim.hurtPlayer(20, p.x, p.z, 'shade');
    expect(p.hp).toBeLessThan(hp);
    p.veilT = 0.01;
    sim.step(1 / 30, input);
    p.iframe = 0;
    const hp2 = p.hp;
    sim.hurtPlayer(20, p.x, p.z, 'shade');
    expect(p.hp).toBe(hp2);
  });
  it('the Lantern Moth circles, shivers, then dives', () => {
    const sim = new Sim({ seed: 25, char: 'kindler', difficulty: 0, biome: 'ashwood', meta: {} });
    const input = { mx: 0, mz: 0, aimX: 1, aimZ: 0, autoAim: false, dash: false };
    sim.dir.graceT = 99;
    sim.player.weapons.length = 0;
    const p = sim.player;
    const m = sim.spawnEnemy('moth', p.x + 4.5, p.z, false, 1);
    const seen = new Set<number>();
    for (let i = 0; i < 400 && m.alive; i++) { p.iframe = 1; sim.step(1 / 60, input); seen.add(m.st); }
    expect(seen.has(1)).toBe(true);
    expect(seen.has(2)).toBe(true);
  });
  it('runs every character', () => {
    for (const c of ['stormcaller', 'warden', 'frostweaver', 'ashwalker', 'stargazer'] as const) {
      const r = runBot(77, 1, c, 0.6, 90);
      expect(r.kills).toBeGreaterThan(10);
    }
  }, 60000);
});
