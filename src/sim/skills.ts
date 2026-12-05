/**
 * Signature abilities: one active skill per lightbearer on a long cooldown.
 * Their damage is partly a share of the target's health so they clear the horde at any point of a run
 * without deleting elites or bosses.
 */
import type { SkillId } from './defs';
import type { Enemy } from './types';
import type { Sim } from './sim';
import { zone } from './weapons';

/** flat damage plus a share of max health (much smaller against elites, tiny against bosses) */
function strike(sim: Sim, e: Enemy, flat: number, frac: number, kb: number) {
  const p = sim.player;
  const share = e.boss ? 0.012 : e.elite ? frac * 0.3 : frac;
  const aw = sim.awDamage();
  sim.applyDamage(e, (flat * p.st.might + e.maxHp * share) * aw, null, false, kb, p.x, p.z);
}

function crescentRing(sim: Sim, off: number, area: number) {
  const p = sim.player;
  const dmg = (34 + 7.5 * p.level) * sim.awDamage();
  for (let i = 0; i < 12; i++) {
    const a = off + (i / 12) * Math.PI * 2;
    sim.projs.push({ id: sim.id(), kind: 'ember', weapon: 'scythe', x: p.x, z: p.z, vx: Math.cos(a) * 15, vz: Math.sin(a) * 15, life: 1.1, maxLife: 1.1, r: 0.8 * area, dmg, pierce: 99, hits: [], target: null, evolved: false, phase: 0, spin: 0, alive: true });
  }
}

export function skillReady(sim: Sim): boolean {
  return sim.player.alive && sim.player.skillCd <= 0;
}

export function castSkill(sim: Sim): boolean {
  const p = sim.player;
  if (!skillReady(sim)) return false;
  const id: SkillId = sim.skill;
  const L = p.level;
  const area = p.st.area * sim.awArea();
  p.skillCd = sim.skillCooldown();
  let radius = 0;
  switch (id) {
    case 'flare': {
      radius = 9.5 * area;
      const list = sim.near(p.x, p.z, radius);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        strike(sim, e, 40 + 8 * L, 0.5, 16);
        if (e.alive) sim.burn(e, 6 + 2 * L, 4);
      }
      break;
    }
    case 'tempest': {
      radius = 17;
      const list = sim.near(p.x, p.z, radius).slice();
      // nearest first, elites and bosses always included
      list.sort((a, b) => (b.elite || b.boss ? 1e6 : 0) - (a.elite || a.boss ? 1e6 : 0) + ((a.x - p.x) ** 2 + (a.z - p.z) ** 2) - ((b.x - p.x) ** 2 + (b.z - p.z) ** 2));
      const n = Math.min(list.length, 8 + Math.floor(L / 8));
      for (let i = 0; i < n; i++) {
        const e = list[i];
        if (!e.alive) continue;
        sim.events.push({ t: 'lightning', pts: [p.x, p.z, e.x, e.z] });
        strike(sim, e, 50 + 9 * L, 0.6, 4);
        if (e.alive) sim.chill(e, 2.5);
        // each bolt splashes
        const nb = sim.near(e.x, e.z, 2.6);
        for (let k = 0; k < nb.length; k++) if (nb[k] !== e) strike(sim, nb[k], 18 + 4 * L, 0.25, 3);
      }
      break;
    }
    case 'bulwark': {
      radius = 7.5 * area;
      p.skillT = 3;
      p.iframe = Math.max(p.iframe, 3);
      sim.heal(p.st.maxHp * 0.25);
      const list = sim.near(p.x, p.z, radius);
      for (let i = 0; i < list.length; i++) strike(sim, list[i], 25 + 5 * L, 0.3, 24);
      // hostile shots in the air are swatted away
      for (const b of sim.eprojs) {
        const dx = b.x - p.x, dz = b.z - p.z;
        if (dx * dx + dz * dz < radius * radius) b.alive = false;
      }
      break;
    }
    case 'deepfreeze': {
      radius = 13 * area;
      const list = sim.near(p.x, p.z, radius);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        strike(sim, e, 15 + 4 * L, 0.2, 0);
        if (!e.alive) continue;
        if (e.boss) sim.chill(e, 7);
        else {
          sim.freeze(e, 3.5);
          sim.chill(e, 6);
        }
      }
      break;
    }
    case 'starcall': {
      // a rain of stars: elites and bosses are marked first, the rest fall on the crowd
      radius = 15;
      const list = sim.near(p.x, p.z, radius).slice();
      list.sort((a, b) => (b.elite || b.boss ? 1 : 0) - (a.elite || a.boss ? 1 : 0));
      const n = 8 + Math.floor(L / 7);
      const dmg = 50 + 10 * L;
      for (let i = 0; i < n; i++) {
        let x: number, z: number;
        const e = i < list.length ? list[i] : list.length > 0 ? list[Math.floor(sim.rng.next() * list.length)] : null;
        if (e) {
          x = e.x + sim.rng.range(-0.6, 0.6);
          z = e.z + sim.rng.range(-0.6, 0.6);
        } else {
          const a = sim.rng.angle(), d = sim.rng.range(2, 10);
          x = p.x + Math.cos(a) * d;
          z = p.z + Math.sin(a) * d;
        }
        zone(sim, 'meteor', x, z, 3.3 * area, 0.45 + i * 0.14, dmg, null, false);
      }
      break;
    }
    case 'pyre': {
      // a ring of fire that travels with you
      radius = 5.5 * area;
      p.skillT = 6;
      p.skillAcc = 0;
      sim.heal(p.st.maxHp * 0.08);
      break;
    }
    case 'blink': {
      // vanish in a thunderclap and strike where you land
      const ad = sim.aimDir({ mx: 0, mz: 0, aimX: Math.cos(p.aim), aimZ: Math.sin(p.aim), autoAim: false, dash: false });
      const ml = Math.hypot(p.vx, p.vz);
      const dx = ml > 0.5 ? p.vx / ml : ad.x, dz = ml > 0.5 ? p.vz / ml : ad.z;
      const ox = p.x, oz = p.z;
      radius = 4.2 * area;
      const burst = (x: number, z: number) => {
        const list = sim.near(x, z, radius);
        for (let i = 0; i < list.length; i++) {
          strike(sim, list[i], 55 + 11 * L, 0.5, 9);
          if (list[i].alive) sim.chill(list[i], 2);
        }
      };
      burst(ox, oz);
      p.x += dx * 9.5;
      p.z += dz * 9.5;
      sim.world.resolve(p, 0.5);
      const d = Math.hypot(p.x, p.z);
      if (d > sim.world.playRadius) {
        p.x *= sim.world.playRadius / d;
        p.z *= sim.world.playRadius / d;
      }
      burst(p.x, p.z);
      p.iframe = Math.max(p.iframe, 0.6);
      sim.events.push({ t: 'lightning', pts: [ox, oz, p.x, p.z] });
      sim.events.push({ t: 'skill', id, x: ox, z: oz, r: radius });
      break;
    }
    case 'sanctuary': {
      // holy ground: heals you while you stand in it and bogs the horde down
      radius = 6.5 * area;
      p.skillT = 7;
      p.skillAcc = 0;
      p.skillX = p.x;
      p.skillZ = p.z;
      break;
    }
    case 'vortex': {
      // a whirlpool of frost ahead of you that drags the horde in, then bursts
      radius = 11 * area;
      const a = p.aim;
      p.skillX = p.x + Math.cos(a) * 6;
      p.skillZ = p.z + Math.sin(a) * 6;
      p.skillT = 1.3;
      break;
    }
    case 'effigy': {
      // a burning effigy the horde cannot ignore; it bursts when its time is up
      radius = 4.5 * area;
      p.skillX = p.x;
      p.skillZ = p.z;
      p.skillT = 5;
      p.skillAcc = 0;
      // slip away: a moment of cover and every dash back
      p.iframe = Math.max(p.iframe, 1.0);
      p.dashCharges = p.st.dashMax;
      break;
    }
    case 'stasis': {
      // the stars stop: every foe in sight is held fast
      radius = 22;
      const list = sim.near(p.x, p.z, radius);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.boss) sim.chill(e, 6);
        else sim.freeze(e, 3.6);
      }
      for (const b of sim.eprojs) b.alive = false;
      // when time resumes, everything that was held is struck at once
      p.skillT = 3.6;
      break;
    }
    case 'overclock': {
      // every weapon runs hot for a while; totems and sprites included
      radius = 3;
      p.skillT = 7;
      for (const w of p.weapons) w.t = Math.min(w.t, 0.05);
      break;
    }
    case 'barrage': {
      // a spiral of bolts thrown out over a second and a half
      radius = 12;
      p.skillT = 1.5;
      p.skillAcc = 0;
      p.skillX = 0;
      break;
    }
    case 'reflect': {
      // a mirror of moonlight: hostile shots turn back on their makers, and blows land at half strength
      radius = 3.6 * area;
      p.skillT = 4;
      break;
    }
    case 'whirl': {
      // spin through the horde with the moon on your blade
      radius = 3.8 * area;
      p.skillT = 3;
      p.skillAcc = 0;
      break;
    }
    case 'decoy': {
      // step away and leave a shadow double that draws the horde and fires darts of its own
      radius = 3;
      p.skillX = p.x;
      p.skillZ = p.z;
      p.skillT = 6;
      p.skillAcc = 0;
      p.iframe = Math.max(p.iframe, 0.8);
      p.dashCharges = p.st.dashMax;
      break;
    }
    case 'mark': {
      // mark every foe nearby: marked foes take 60% more damage for 6 seconds
      radius = 13 * area;
      const list = sim.near(p.x, p.z, radius);
      for (let i = 0; i < list.length; i++) {
        list[i].markT = list[i].boss ? 4 : 6;
        strike(sim, list[i], 10 + 2 * L, 0.05, 0);
      }
      break;
    }
    case 'reap': {
      // one great sweep of the scythe: everything in reach is cut, and the bearer drinks a little of it back
      radius = 6.5 * area;
      const list = sim.near(p.x, p.z, radius);
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        strike(sim, list[i], 40 + 9 * L, 0.4, 9);
        n++;
      }
      if (n) sim.heal(Math.min(40, n * 2));
      break;
    }
    case 'crescent': {
      // a ring of piercing crescent blades flung outward
      radius = 10;
      crescentRing(sim, p.aim, area);
      // a second wave follows, offset to fill the gaps
      p.skillT = 0.35;
      break;
    }
    case 'cinderstep': {
      radius = 3;
      p.skillT = 4.5;
      p.skillAcc = 99;
      p.dashCharges = p.st.dashMax;
      p.iframe = Math.max(p.iframe, 0.6);
      p.slowT = 0;
      break;
    }
  }
  if (sim.hasRelic('afterglow')) p.glowT = 6;
  if (id !== 'blink') sim.events.push({ t: 'skill', id, x: p.x, z: p.z, r: radius });
  return true;
}

/** cooldown and lingering effects. Called every substep. */
export function updateSkill(sim: Sim, dt: number) {
  const p = sim.player;
  if (p.skillCd > 0) {
    p.skillCd -= dt;
    if (p.skillCd <= 0) {
      p.skillCd = 0;
      sim.events.push({ t: 'skillReady' });
    }
  }
  if (p.glowT > 0) p.glowT -= dt;
  if (p.veilT > 0) p.veilT -= dt;
  if (p.skillT > 0) {
    p.skillT -= dt;
    const L = p.level, area = p.st.area * sim.awArea();
    const id = sim.skill;
    if (id === 'crescent') {
      if (p.skillT <= 0) crescentRing(sim, p.aim + Math.PI / 12, area);
    } else if (id === 'stasis') {
      if (p.skillT <= 0) {
        const list = sim.near(p.x, p.z, 22);
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (e.freezeT > 0 || e.boss) strike(sim, e, 36 + 7 * L, 0.18, 6);
        }
        sim.events.push({ t: 'nova', x: p.x, z: p.z, r: 12, c: 0xe0d0ff });
      }
    } else if (id === 'pyre') {
      p.skillAcc -= dt;
      if (p.skillAcc <= 0) {
        p.skillAcc = 0.45;
        const list = sim.near(p.x, p.z, 5.5 * area);
        for (let i = 0; i < list.length; i++) {
          strike(sim, list[i], 9 + 2.2 * L, 0.06, 2);
          if (list[i].alive) sim.burn(list[i], 3 + L, 2);
        }
      }
    } else if (id === 'sanctuary') {
      const R = 6.5 * area;
      const inside = (p.x - p.skillX) ** 2 + (p.z - p.skillZ) ** 2 < R * R;
      if (inside) {
        p.hp = Math.min(p.st.maxHp, p.hp + p.st.maxHp * 0.03 * dt);
      }
      p.skillAcc -= dt;
      if (p.skillAcc <= 0) {
        p.skillAcc = 0.5;
        const list = sim.near(p.skillX, p.skillZ, R);
        for (let i = 0; i < list.length; i++) {
          sim.chill(list[i], 0.7);
          strike(sim, list[i], 4 + L, 0.02, 0);
        }
        for (const b of sim.eprojs) if ((b.x - p.skillX) ** 2 + (b.z - p.skillZ) ** 2 < R * R) b.alive = false;
      }
    } else if (id === 'vortex') {
      const R = 11 * area;
      const list = sim.near(p.skillX, p.skillZ, R);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.boss) continue;
        const dx = p.skillX - e.x, dz = p.skillZ - e.z;
        const d = Math.hypot(dx, dz) || 1;
        const pull = (14 / e.def.mass) * Math.min(1, d / 2);
        e.kx += (dx / d) * pull * dt * 6;
        e.kz += (dz / d) * pull * dt * 6;
        sim.chill(e, 0.5);
      }
      if (p.skillT <= 0) {
        const hit = sim.near(p.skillX, p.skillZ, 4.8 * area);
        for (let i = 0; i < hit.length; i++) {
          strike(sim, hit[i], 60 + 12 * L, 0.55, 6);
          if (hit[i].alive) sim.freeze(hit[i], 1.6);
        }
        sim.events.push({ t: 'explode', x: p.skillX, z: p.skillZ, r: 4.8 * area, c: 0x9fd8ff, hostile: false });
      }
    } else if (id === 'reflect') {
      const R = 3.6 * area;
      for (const b of sim.eprojs) {
        if (!b.alive) continue;
        if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 > R * R) continue;
        b.alive = false;
        const e = sim.nearest(b.x, b.z, 16);
        const dx = e ? e.x - b.x : -b.vx, dz = e ? e.z - b.z : -b.vz;
        const d = Math.hypot(dx, dz) || 1;
        const dmg = (30 + 6 * L) * sim.awDamage();
        sim.projs.push({ id: sim.id(), kind: 'ember', weapon: 'glaive', x: b.x, z: b.z, vx: (dx / d) * 20, vz: (dz / d) * 20, life: 1.2, maxLife: 1.2, r: 0.5, dmg, pierce: 1, hits: [], target: null, evolved: false, phase: 0, spin: 0, alive: true });
      }
    } else if (id === 'whirl') {
      p.skillAcc -= dt;
      if (p.skillAcc <= 0) {
        p.skillAcc = 0.25;
        const list = sim.near(p.x, p.z, 3.8 * area);
        for (let i = 0; i < list.length; i++) strike(sim, list[i], 16 + 3.2 * L, 0.07, 7);
      }
    } else if (id === 'barrage') {
      p.skillAcc -= dt;
      while (p.skillAcc <= 0) {
        p.skillAcc += 0.05;
        p.skillX += 1;
        const a = p.skillX * 0.7;
        const sp = 18;
        const dmg = (24 + 5 * L) * sim.awDamage();
        sim.projs.push({ id: sim.id(), kind: 'ember', weapon: 'totem', x: p.x, z: p.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, life: 0.9, maxLife: 0.9, r: 0.45 * area, dmg, pierce: 2, hits: [], target: null, evolved: false, phase: 0, spin: 0, alive: true });
      }
    } else if (id === 'decoy') {
      p.skillAcc -= dt;
      if (p.skillAcc <= 0) {
        p.skillAcc = 0.3;
        const e = sim.nearest(p.skillX, p.skillZ, 12);
        if (e) {
          const dx = e.x - p.skillX, dz = e.z - p.skillZ, d = Math.hypot(dx, dz) || 1;
          sim.projs.push({ id: sim.id(), kind: 'ember', weapon: 'darts', x: p.skillX, z: p.skillZ, vx: (dx / d) * 22, vz: (dz / d) * 22, life: 0.8, maxLife: 0.8, r: 0.4, dmg: (16 + 3.5 * L) * sim.awDamage(), pierce: 1, hits: [], target: null, evolved: false, phase: 0, spin: 0, alive: true });
        }
      }
    } else if (id === 'effigy') {
      p.skillAcc -= dt;
      if (p.skillAcc <= 0) {
        p.skillAcc = 0.5;
        const list = sim.near(p.skillX, p.skillZ, 2.6);
        for (let i = 0; i < list.length; i++) {
          strike(sim, list[i], 6 + 1.5 * L, 0.04, 3);
          if (list[i].alive) sim.burn(list[i], 2 + L * 0.6, 2);
        }
      }
      if (p.skillT <= 0) {
        const R = 4.5 * area;
        const hit = sim.near(p.skillX, p.skillZ, R);
        for (let i = 0; i < hit.length; i++) {
          strike(sim, hit[i], 70 + 13 * L, 0.6, 14);
          if (hit[i].alive) sim.burn(hit[i], 5 + L, 3);
        }
        sim.events.push({ t: 'explode', x: p.skillX, z: p.skillZ, r: R, c: 0xff6a3a, hostile: false });
      }
    }
    if (id === 'cinderstep') {
      // a blazing wake behind every step
      p.skillAcc += Math.hypot(p.vx, p.vz) * dt;
      if (p.skillAcc > 1.7) {
        p.skillAcc = 0;
        zone(sim, 'fire', p.x, p.z, 2.5 * p.st.area, 3.2, 9 + 2.4 * p.level + sim.intensity() * 3, null, false);
      }
    }
  }
}
