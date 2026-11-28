import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * What the client plays for a spell, from its own tables (the wow.export's CSV in local/client): SpellXSpellVisual → SpellVisual
 * → its missile (SpellVisualMissile) and its events (SpellVisualEvent: precast, cast, impact, aura, channel, area…) → each
 * event's kit (SpellVisualKit) → the kit's effects (SpellVisualKitEffect): a model at an attach point (SpellVisualKitModelAttach
 * → SpellVisualEffectName → the model file, named by wow.export's listfile), the caster's animation (SpellVisualAnim), a beam,
 * a procedural effect (type 1: the body tinted, its colour an RGB number). A spell that triggers others (Arcane Missiles' missiles,
 * Frost Armor's chill) shows theirs too. The enum names below are the client's as far as they are known; a number is printed
 * where one isn't.
 */

type Row = Record<string, string>;

const EVENT: Record<string, string> = { 0: 'none', 1: 'precast', 2: 'precast-end', 3: 'cast', 4: 'travel', 5: 'travel-end', 6: 'impact', 7: 'aura', 8: 'aura-end', 9: 'area', 10: 'area-end', 11: 'channel', 12: 'channel-end', 13: 'one-shot' };
const TARGET: Record<string, string> = { 1: 'caster', 2: 'target', 3: 'dest' };
/** The attach points (M2 attachment ids) a spell's models use. */
export const ATTACH: Record<string, string> = {
  '-1': 'origin', 0: 'shield', 1: 'hand R', 2: 'hand L', 11: 'helm', 12: 'back', 15: 'chest front', 17: 'breath', 18: 'above name', 19: 'base',
  20: 'head', 21: 'spell hand L', 22: 'spell hand R', 34: 'chest', 37: 'spell hand omni', 38: 'spell hand directed',
};
const KIT_EFFECT: Record<string, string> = { 1: 'procedural', 2: 'model', 3: 'camera', 4: 'camera2', 5: 'sound', 6: 'anim', 7: 'shadowy', 8: 'emission', 9: 'outline', 10: 'unitsound', 11: 'dissolve', 12: 'edgeglow', 13: 'beam', 14: 'clientscene', 15: 'clone', 16: 'gradient', 17: 'barrage', 18: 'rope', 19: 'screen' };
/** The body's animations a spell plays (AnimationData ids). */
const ANIM: Record<string, string> = { 0: 'Stand', 9: 'CombatWound (flinch)', 10: 'CombatCritical', 51: 'ReadySpellDirected', 52: 'ReadySpellOmni', 53: 'SpellCastDirected', 54: 'SpellCastOmni', 76: 'Stun', 123: 'ChannelCastDirected?', 124: 'ChannelCastDirected', 125: 'ChannelCastOmni' };

/** One thing a spell's visual shows, at one moment, on one body. */
export interface Cue {
  /** precast, cast, impact, aura, channel, area… (`a .. b` for a span), or `missile`. */
  when: string;
  on: string;
  kind: string;
  /** A model's client path under spells/ (`fireball_missile_low.m2`). */
  model?: string;
  at?: string;
  /** Scale, offset, delay, the model's own animations. */
  extra?: string;
  text: string;
}

export interface SpellVisuals {
  line: string;
  fr?: string;
  /** The first and the last rank's ids. */
  ids: number[];
  /** Per rank id: its missile speed (yd/s) and its cues; a triggered spell's cues are under its own id. */
  ranks: Array<{ id: number; name: string; rank: number; speed?: number; cues: Cue[]; triggers: Array<{ id: number; name: string; everyMs?: number; speed?: number; cues: Cue[] }> }>;
}

export class ClientTables {
  private readonly dir: string;
  private readonly names: ReadonlyMap<number, string>;
  private readonly cache = new Map<string, Row[]>();
  constructor(dir: string, names: ReadonlyMap<number, string>) {
    this.dir = dir;
    this.names = names;
  }

  private rows(name: string): Row[] {
    let r = this.cache.get(name);
    if (!r) {
      const [head, ...lines] = readFileSync(join(this.dir, `${name}.csv`), 'utf8').split(/\r?\n/).filter(Boolean);
      const keys = head.split(';');
      r = lines.map((l) => {
        const v = l.split(';');
        const o: Row = {};
        keys.forEach((k, i) => (o[k] = v[i]));
        return o;
      });
      this.cache.set(name, r);
    }
    return r;
  }
  private by(name: string, key: string): Map<string, Row[]> {
    const m = new Map<string, Row[]>();
    for (const r of this.rows(name)) {
      const a = m.get(r[key]) ?? [];
      a.push(r);
      m.set(r[key], a);
    }
    return m;
  }
  private idx(name: string): Map<string, Row> {
    return new Map(this.rows(name).map((r) => [r.ID, r]));
  }
  private lazy = <T>(f: () => T): (() => T) => {
    let v: T | undefined;
    return () => (v ??= f());
  };
  private readonly SXV = this.lazy(() => this.by('SpellXSpellVisual', 'SpellID'));
  private readonly SV = this.lazy(() => this.idx('SpellVisual'));
  private readonly EV = this.lazy(() => this.by('SpellVisualEvent', 'SpellVisualID'));
  private readonly KIT = this.lazy(() => this.idx('SpellVisualKit'));
  private readonly KE = this.lazy(() => this.by('SpellVisualKitEffect', 'ParentSpellVisualKitID'));
  private readonly MA = this.lazy(() => this.idx('SpellVisualKitModelAttach'));
  private readonly EN = this.lazy(() => this.idx('SpellVisualEffectName'));
  private readonly MIS = this.lazy(() => this.by('SpellVisualMissile', 'SpellVisualMissileSetID'));
  private readonly AREA = this.lazy(() => this.idx('SpellVisualKitAreaModel'));
  private readonly ANIMS = this.lazy(() => this.idx('SpellVisualAnim'));
  private readonly BEAM = this.lazy(() => this.idx('BeamEffect'));
  private readonly PROC = this.lazy(() => this.idx('SpellProceduralEffect'));
  private readonly SE = this.lazy(() => this.by('SpellEffect', 'SpellID'));
  private readonly MISC = this.lazy(() => this.by('SpellMisc', 'SpellID'));
  private readonly SN = this.lazy(() => this.idx('SpellName'));

  /** A client file's path (models and textures under spells/ lose that prefix), or `#id`. */
  file(id: string | undefined): string | undefined {
    if (!id || id === '0') return undefined;
    return (this.names.get(Number(id)) ?? `#${id}`).replace(/^spells\//, '');
  }
  spellName(id: number): string {
    return this.SN().get(String(id))?.Name_lang ?? '';
  }
  speed(id: number): number | undefined {
    const s = Number(this.MISC().get(String(id))?.[0]?.Speed ?? 0);
    return s > 0 ? s : undefined;
  }

  private anim(id: string | undefined): string | null {
    return id && id !== '-1' ? (ANIM[id] ?? `anim ${id}`) : null;
  }

  /** A kit's effects, each as what it shows. */
  private kit(id: string): Array<Omit<Cue, 'when' | 'on'>> {
    const out: Array<Omit<Cue, 'when' | 'on'>> = [];
    const k = this.KIT().get(id);
    const delay = k && (k.DelayMin !== '0' || k.DelayMax !== '0') ? `kit delay ${k.DelayMin}-${k.DelayMax} ms` : '';
    for (const e of this.KE().get(id) ?? []) {
      const kind = KIT_EFFECT[e.EffectType] ?? `type${e.EffectType}`;
      if (kind === 'sound' || kind === 'unitsound') continue;
      if (kind === 'model') {
        const m = this.MA().get(e.Effect);
        if (!m) continue;
        const n = this.EN().get(m.SpellVisualEffectNameID);
        const extra: string[] = [];
        if (m.Scale && m.Scale !== '1') extra.push(`×${(+m.Scale).toFixed(2)}`);
        if (n?.Scale && n.Scale !== '1') extra.push(`name scale ${(+n.Scale).toFixed(2)}`);
        if (n?.Alpha && n.Alpha !== '1') extra.push(`alpha ${(+n.Alpha).toFixed(2)}`);
        if (m.Offset && m.Offset !== '0,0,0') extra.push(`offset ${m.Offset}`);
        if (m.StartDelay && m.StartDelay !== '0') extra.push(`delay ${m.StartDelay}`);
        const anims = [this.anim(m.StartAnimID), this.anim(m.AnimID), this.anim(m.EndAnimID)].filter(Boolean);
        if (anims.length) extra.push(`model anims ${anims.join('/')}`);
        if (delay) extra.push(delay);
        const model = this.file(n?.ModelFileDataID);
        const at = ATTACH[m.AttachmentID] ?? `attach ${m.AttachmentID}`;
        out.push({ kind, model, at, extra: extra.join(', ') || undefined, text: `${model ?? '?'} @ ${at}${extra.length ? ` (${extra.join(', ')})` : ''}` });
      } else if (kind === 'anim') {
        const a = this.ANIMS().get(e.Effect);
        out.push({ kind, text: `caster anim ${[this.anim(a?.InitialAnimID), this.anim(a?.LoopAnimID)].filter(Boolean).join(' → ') || `animkit ${a?.AnimKitID}`}` });
      } else if (kind === 'beam') {
        const b = this.BEAM().get(e.Effect);
        out.push({ kind, text: `beam #${b?.BeamID} ${ATTACH[b?.SourceAttachID ?? ''] ?? b?.SourceAttachID} → ${ATTACH[b?.DestAttachID ?? ''] ?? b?.DestAttachID}` });
      } else if (kind === 'procedural') {
        const p = this.PROC().get(e.Effect);
        const v = p?.Value.split(',') ?? [];
        // Type 1 tints the body: its first value the colour (0xRRGGBB).
        const tint = p?.Type === '1' ? ` body tint #${Number(v[0]).toString(16).padStart(6, '0')}` : '';
        out.push({ kind, text: `procedural type ${p?.Type} (${p?.Value})${tint}` });
      } else out.push({ kind, text: `${kind} #${e.Effect}` });
    }
    return out;
  }

  /** A visual's cues: its missile, its area model, its events' kits, its hostile and caster variants. */
  private visual(svId: string, seen = new Set<string>()): Cue[] {
    if (seen.has(svId)) return [];
    seen.add(svId);
    const sv = this.SV().get(svId);
    if (!sv) return [];
    const cues: Cue[] = [];
    for (const m of this.MIS().get(sv.SpellVisualMissileSetID) ?? []) {
      const model = this.file(this.EN().get(m.SpellVisualEffectNameID)?.ModelFileDataID);
      const from = ATTACH[m.Attachment] ?? m.Attachment;
      const to = ATTACH[m.DestinationAttachment] ?? m.DestinationAttachment;
      cues.push({ when: 'missile', on: 'flight', kind: 'model', model, at: `${from} → ${to}`, text: `missile ${model} from ${from} to ${to}${m.SpellMissileMotionID !== '0' ? `, motion ${m.SpellMissileMotionID}` : ''}` });
    }
    const area = sv.AreaModel && sv.AreaModel !== '0' ? this.AREA().get(sv.AreaModel) : undefined;
    if (area) {
      const model = this.file(area.ModelFileDataID);
      cues.push({ when: 'area', on: 'dest', kind: 'model', model, at: 'ground', text: `area model ${model}` });
    }
    const evs = [...(this.EV().get(svId) ?? [])].sort((a, b) => +a.StartEvent - +b.StartEvent);
    for (const e of evs) {
      const when = `${EVENT[e.StartEvent] ?? e.StartEvent}${e.EndEvent !== '0' ? ` .. ${EVENT[e.EndEvent] ?? e.EndEvent}` : ''}${e.StartMinOffsetMs !== '0' || e.StartMaxOffsetMs !== '0' ? ` +${e.StartMinOffsetMs}-${e.StartMaxOffsetMs} ms` : ''}`;
      const on = TARGET[e.TargetType] ?? `target ${e.TargetType}`;
      for (const k of this.kit(e.SpellVisualKitID)) cues.push({ when, on, ...k });
    }
    for (const [label, v] of [['hostile variant', sv.HostileSpellVisualID], ['caster variant', sv.CasterSpellVisualID]] as const)
      if (v && v !== '0') for (const c of this.visual(v, seen)) cues.push({ ...c, when: `${label}: ${c.when}` });
    return cues;
  }

  /** A spell's own cues, all its visuals (a difficulty's are marked). */
  cuesOf(id: number): Cue[] {
    return (this.SXV().get(String(id)) ?? []).flatMap((x) => this.visual(x.SpellVisualID).map((c) => (x.DifficultyID !== '0' ? { ...c, when: `difficulty ${x.DifficultyID}: ${c.when}` } : c)));
  }

  /** A spell and what it triggers (one level down), each with its speed and cues. */
  rank(id: number, rank: number): SpellVisuals['ranks'][number] {
    const triggers = (this.SE().get(String(id)) ?? [])
      .filter((e) => e.EffectTriggerSpell && e.EffectTriggerSpell !== '0')
      .map((e) => {
        const t = Number(e.EffectTriggerSpell);
        return { id: t, name: this.spellName(t), everyMs: e.EffectAuraPeriod !== '0' ? Number(e.EffectAuraPeriod) : undefined, speed: this.speed(t), cues: this.cuesOf(t) };
      });
    return { id, name: this.spellName(id), rank, speed: this.speed(id), cues: this.cuesOf(id), triggers };
  }
}

/** Every model a list of spells' cues names (their triggered spells' too). */
export function modelsOf(spells: readonly SpellVisuals[]): string[] {
  const out = new Set<string>();
  for (const s of spells) for (const r of s.ranks) for (const c of [...r.cues, ...r.triggers.flatMap((t) => t.cues)]) if (c.model && c.model.endsWith('.m2')) out.add(c.model);
  return [...out].sort();
}

/** A spell's visuals as text: one line per cue, the first rank, and the last when it differs. */
export function visualsText(s: SpellVisuals): string {
  const lines: string[] = [`## ${s.line}${s.fr ? ` (${s.fr})` : ''}`];
  let prev = '';
  for (const r of s.ranks) {
    const body = [
      ...(r.speed ? [`- missile speed ${r.speed} yd/s`] : []),
      ...r.cues.map((c) => `- ${c.when} on ${c.on}: ${c.text}`),
      ...r.triggers.flatMap((t) => [`- triggers ${t.id} ${t.name}${t.everyMs ? ` every ${t.everyMs} ms` : ''}${t.speed ? `, missile speed ${t.speed} yd/s` : ''}:`, ...t.cues.map((c) => `  - ${c.when} on ${c.on}: ${c.text}`)]),
    ].join('\n');
    if (body === prev) continue;
    lines.push(`### spell ${r.id} ${r.name} (rank ${r.rank})`, body || '- (no visual)');
    prev = body;
  }
  return lines.join('\n');
}
