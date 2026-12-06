import { CHARS, CHAR_IDS, MAX_OFFERINGS, META, OFFERING_IDS, PACT_IDS, type CharId, type MetaId, type OfferingId, type PactId, type SkillId } from '../sim/defs';
import type { BiomeId } from '../sim/worldgen';
import { BIND_ACTIONS, DEFAULT_BINDS, DEFAULT_PAD, PAD_ACTIONS, type KeyBinds, type PadBinds } from './input';

export type Lang = 'ko' | 'en';
export type QualitySetting = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  lang: Lang;
  quality: QualitySetting;
  master: number;
  music: number;
  sfx: number;
  shake: number;
  damageNumbers: boolean;
  autoAim: boolean;
  zoom: number;
  showFps: boolean;
  /** lower the quality automatically when the frame rate stays low */
  autoQuality: boolean;
  /** tone down full-screen flashes, chromatic aberration and bright light bursts */
  reduceFlash: boolean;
  /** high-contrast colours for enemy attacks */
  colorAssist: boolean;
  /** small off-screen pointers to nearby elites */
  eliteArrows: boolean;
  /** controller rumble and touch haptics */
  rumble: boolean;
  /** keyboard bindings (KeyboardEvent.code) */
  keys: KeyBinds;
  /** gamepad face-button bindings */
  pad: PadBinds;
  /** interface size multiplier */
  uiScale: number;
  /** overall picture brightness (tone-mapping exposure multiplier) */
  brightness: number;
  /** strength of the glow (bloom) at Medium quality and above */
  glow: number;
}

export interface LifetimeStats {
  runs: number;
  wins: number;
  kills: number;
  eliteKills: number;
  beacons: number;
  time: number;
  maxLevel: number;
  maxCombo: number;
  cindersEarned: number;
  evolutions: number;
  /** best win time per difficulty, seconds (0 = none) */
  bestTime: number[];
  winsByChar: Partial<Record<CharId, number>>;
  winsByBiome: Partial<Record<BiomeId, number>>;
  /** highest difficulty beaten + 1 */
  cleared: number;
  /** endless night records */
  bestLoops: number;
  /** wins per signature ability */
  winsBySkill?: Partial<Record<SkillId, number>>;
  /** Gauntlet wins per lightbearer (unlocks the herald's mantle) */
  gauntletByChar?: Partial<Record<CharId, number>>;
  /** offerings made before vigils, all time */
  offerings?: number;
  bestEndlessTime: number;
  /** fastest Trial of the Eclipse, seconds (0 = none) */
  bestTrial?: number;
  bestGauntlet?: number;
  /** best endless run per region: [loops, seconds] — late regions bite harder, so each keeps its own record */
  endlessByBiome?: Partial<Record<BiomeId, [number, number]>>;
  /** lost runs by what landed the final blow (enemy kind or `hz.<zone>`) */
  felledBy?: Record<string, number>;
}

export interface RunRecord {
  /** unix ms */
  at: number;
  char: CharId;
  skill: SkillId;
  biome: BiomeId;
  difficulty: number;
  win: boolean;
  time: number;
  level: number;
  kills: number;
  loops: number;
  endless: boolean;
  daily: boolean;
  pacts: number;
  /** top weapons by damage */
  weapons: string[];
  /** what landed the final blow on a loss (enemy kind or `hz.<zone>`) */
  by?: string;
}

export interface SaveData {
  v: number;
  cinders: number;
  meta: Partial<Record<MetaId, number>>;
  chars: CharId[];
  biomes: BiomeId[];
  achievements: Record<string, number>;
  stats: LifetimeStats;
  settings: Settings;
  last: { char: CharId; biome: BiomeId; difficulty: number; endless: boolean; skills: Partial<Record<CharId, SkillId>>; pacts: PactId[]; skins: Partial<Record<CharId, number>>; seed: string; trial: boolean; gauntlet: boolean; offerings: OfferingId[] };
  tutorial: boolean;
  /** daily vigil record for `date` (UTC) */
  daily: { date: string; done: boolean; best: number; streak: number };
  /** the most recent runs, newest first (at most 12) */
  history: RunRecord[];
  /** story lines seen at beacons (keys like 'ashwood.3') */
  lore: string[];
}

const KEY = 'cinderwake.save.v1';

function defaultLang(): Lang {
  try {
    return (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en';
  } catch {
    return 'en';
  }
}

export function defaultSave(): SaveData {
  return {
    v: 1,
    cinders: 0,
    meta: {},
    chars: ['kindler'],
    biomes: ['ashwood'],
    achievements: {},
    stats: {
      runs: 0, wins: 0, kills: 0, eliteKills: 0, beacons: 0, time: 0, maxLevel: 0, maxCombo: 0, cindersEarned: 0, evolutions: 0,
      bestTime: [0, 0, 0], winsByChar: {}, winsByBiome: {}, cleared: 0, bestLoops: 0, bestEndlessTime: 0,
    },
    settings: { lang: defaultLang(), quality: defaultQuality(), master: 0.8, music: 0.6, sfx: 0.8, shake: 1, damageNumbers: true, autoAim: false, zoom: 1, showFps: false, autoQuality: true, reduceFlash: false, colorAssist: false, eliteArrows: true, rumble: true, keys: { ...DEFAULT_BINDS }, pad: { ...DEFAULT_PAD }, uiScale: 1, brightness: 1, glow: 1 },
    last: { char: 'kindler', biome: 'ashwood', difficulty: 0, endless: false, skills: {}, pacts: [], skins: {}, seed: '', trial: false, gauntlet: false, offerings: [] },
    tutorial: false,
    daily: { date: '', done: false, best: 0, streak: 0 },
    history: [],
    lore: [],
  };
}

/** phones and tablets start one step lower: their GPUs and batteries thank us, auto-quality can still go further down */
function defaultQuality(): QualitySetting {
  try {
    if (navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches) return 'medium';
  } catch {
    /* not in a browser (tests) */
  }
  return 'high';
}

/** merge loaded data over defaults so new fields survive old saves */
function merge<T>(base: T, over: unknown): T {
  if (over === null || typeof over !== 'object' || Array.isArray(over)) return (over === undefined ? base : (over as T));
  const out = { ...(base as object) } as Record<string, unknown>;
  for (const k of Object.keys(over as object)) {
    const b = (base as Record<string, unknown>)[k];
    const o = (over as Record<string, unknown>)[k];
    out[k] = b !== null && typeof b === 'object' && !Array.isArray(b) ? merge(b, o) : o;
  }
  return out as T;
}

export class SaveStore {
  data: SaveData;
  private mem = false;

  constructor() {
    this.data = defaultSave();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = merge(defaultSave(), JSON.parse(raw));
    } catch {
      this.mem = true;
    }
    this.sanitize();
  }

  private sanitize() {
    const d = this.data;
    if (!Array.isArray(d.chars) || d.chars.length === 0) d.chars = ['kindler'];
    d.chars = d.chars.filter((c) => CHAR_IDS.includes(c));
    if (!d.chars.includes('kindler')) d.chars.unshift('kindler');
    if (!Array.isArray(d.biomes) || !d.biomes.includes('ashwood')) d.biomes = ['ashwood', ...(Array.isArray(d.biomes) ? d.biomes : [])];
    d.cinders = Math.max(0, Math.floor(Number(d.cinders) || 0));
    for (const m of META) {
      const v = d.meta[m.id] ?? 0;
      d.meta[m.id] = Math.max(0, Math.min(m.max, Math.floor(Number(v) || 0)));
    }
    if (!d.chars.includes(d.last.char)) d.last.char = 'kindler';
    if (!d.biomes.includes(d.last.biome)) d.last.biome = 'ashwood';
    d.last.difficulty = Math.max(0, Math.min(d.stats.cleared, 2, Math.floor(d.last.difficulty) || 0));
    d.last.endless = !!d.last.endless && d.stats.wins > 0;
    d.last.trial = !!d.last.trial && d.stats.wins > 0 && !d.last.endless;
    d.last.gauntlet = !!d.last.gauntlet && d.stats.wins > 0 && !d.last.endless && !d.last.trial;
    const picks: Partial<Record<CharId, SkillId>> = {};
    if (d.last.skills && typeof d.last.skills === 'object') {
      for (const c of CHAR_IDS) {
        const v = (d.last.skills as Record<string, unknown>)[c];
        if (v === CHARS[c].skill || v === CHARS[c].alt) picks[c] = v as SkillId;
      }
    }
    if (!Array.isArray(d.history)) d.history = [];
    d.lore = Array.isArray(d.lore) ? d.lore.filter((x) => typeof x === 'string').slice(0, 100) : [];
    d.history = d.history.filter((r) => r && typeof r === 'object' && CHAR_IDS.includes(r.char)).slice(0, 12);
    d.last.skills = picks;
    const skins: Partial<Record<CharId, number>> = {};
    if (d.last.skins && typeof d.last.skins === 'object') for (const c of CHAR_IDS) {
      const k = (d.last.skins as Record<string, unknown>)[c];
      if (k === 1 && (d.stats.winsByChar[c] ?? 0) > 0) skins[c] = 1;
      if (k === 2 && (d.stats.gauntletByChar?.[c] ?? 0) > 0) skins[c] = 2;
    }
    d.last.skins = skins;
    d.last.seed = typeof d.last.seed === 'string' ? d.last.seed.replace(/[^0-9]/g, '').slice(0, 10) : '';
    d.last.pacts = Array.isArray(d.last.pacts) && d.stats.wins > 0 ? [...new Set(d.last.pacts.filter((x) => PACT_IDS.includes(x)))] : [];
    d.last.offerings = Array.isArray(d.last.offerings) ? [...new Set(d.last.offerings.filter((x) => OFFERING_IDS.includes(x)))].slice(0, MAX_OFFERINGS) : [];
    const s = d.settings;
    const c01 = (v: number, def: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : def);
    s.master = c01(s.master, 0.8);
    s.music = c01(s.music, 0.6);
    s.sfx = c01(s.sfx, 0.8);
    s.shake = Number.isFinite(s.shake) ? Math.max(0, Math.min(1.5, s.shake)) : 1;
    s.zoom = Number.isFinite(s.zoom) ? Math.max(0.75, Math.min(1.3, s.zoom)) : 1;
    s.uiScale = Number.isFinite(s.uiScale) ? Math.max(0.8, Math.min(1.3, s.uiScale)) : 1;
    s.brightness = Number.isFinite(s.brightness) ? Math.max(0.6, Math.min(1.2, s.brightness)) : 1;
    s.glow = c01(s.glow, 1);
    if (s.lang !== 'ko' && s.lang !== 'en') s.lang = defaultLang();
    if (!['low', 'medium', 'high', 'ultra'].includes(s.quality)) s.quality = 'high';
    s.reduceFlash = !!s.reduceFlash;
    s.colorAssist = !!s.colorAssist;
    s.rumble = s.rumble !== false;
    s.eliteArrows = s.eliteArrows !== false;
    const keys = { ...DEFAULT_BINDS };
    if (s.keys && typeof s.keys === 'object') {
      for (const a of BIND_ACTIONS) {
        const v = (s.keys as Partial<KeyBinds>)[a];
        if (typeof v === 'string' && v.length > 0 && v.length < 24) keys[a] = v;
      }
    }
    s.keys = keys;
    const pad = { ...DEFAULT_PAD };
    if (s.pad && typeof s.pad === 'object') {
      for (const a of PAD_ACTIONS) {
        const v = Number((s.pad as Partial<PadBinds>)[a]);
        if (Number.isInteger(v) && v >= 0 && v <= 7) pad[a] = v;
      }
    }
    if (pad.dash === pad.skill) Object.assign(pad, DEFAULT_PAD);
    s.pad = pad;
  }

  save() {
    if (this.mem) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      this.mem = true;
    }
  }

  reset() {
    const settings = this.data.settings;
    this.data = defaultSave();
    this.data.settings = settings;
    this.save();
  }

  export(): string {
    return btoa(unescape(encodeURIComponent(JSON.stringify(this.data))));
  }

  import(code: string): boolean {
    try {
      const obj = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
      if (!obj || typeof obj !== 'object' || typeof obj.v !== 'number') return false;
      this.data = merge(defaultSave(), obj);
      this.sanitize();
      this.save();
      return true;
    } catch {
      return false;
    }
  }
}
