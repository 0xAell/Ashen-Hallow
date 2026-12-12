import type { GameState } from '../../engine/game/types';
import { key, center, colors, size, miniature, type Actor } from './renderTheme';
interface Impact {
  from: Actor;
  to: Actor;
  born: number;
  power: number;
}
interface Remnant {
  unit: Actor;
  born: number;
}

export class Effects {
  private hits: Impact[] = [];
  private fallen: Remnant[] = [];
  private cues: { x: number; y: number; label: string; color: string; born: number }[] = [];
  private old = new Map<string, Actor>();
  private wounds = new Map<string, number>();
  private lunges = new Map<string, Impact>();

  clear() {
    this.cues = [];
    this.hits = [];
    this.fallen = [];
    this.old.clear();
    this.wounds.clear();
    this.lunges.clear();
  }
  record(before: GameState, after: GameState) {
    const born = after.battleTimeMs;
    this.old = new Map([...before.units, ...before.buildings].map((u) => [key(u), u]));
    this.hits = this.hits.filter((x) => x.born > born - 650);
    this.fallen = this.fallen.filter((x) => x.born > born - 470);
    this.lunges.clear();
    this.wounds.clear();
    for (const hit of after.strikes ?? []) {
      const from = this.old.get(hit.attackerKind[0] + hit.attackerId);
      const to = this.old.get(hit.defenderKind[0] + hit.defenderId);
      if (!from || !to) continue;
      const spark = { from, to, born, power: hit.damage };
      this.hits.push(spark);
      this.lunges.set(key(from), spark);
      this.wounds.set(key(to), born);
    }
    this.cues = this.cues.filter((c) => born - c.born < 1000);
    const cue = (u: Actor, label: string, color: string) => {
      if (this.cues.some((x) => x.label === label)) return;
      this.cues.push({ ...center(u), label, color, born });
    };
    for (const unit of after.units) {
      const prev = this.old.get(key(unit));
      if (!prev || !('xp' in prev)) continue;
      if (!prev.mageBlinkUsed && unit.mageBlinkUsed) cue(unit, 'Blink', '#d69afa');
      if (!prev.oilFlaskUsed && unit.oilFlaskUsed) cue(unit, 'Pitch rain', '#f7cf86');
      if (!prev.bloodMageSpawnsCreated && unit.bloodMageSpawnsCreated) cue(unit, 'Blood rite', '#ff8167');
      if (prev.inactiveMsRemaining && !unit.inactiveMsRemaining) cue(unit, 'Ambush', '#f5d17e');
    }
    const alive = new Set([...after.units, ...after.buildings].map(key));
    for (const [id, unit] of this.old) if (!alive.has(id)) this.fallen.push({ unit, born });
  }
  pose(a: Actor, t: number, f: number) {
    const id = key(a);
    const { x, y } = center(a),
      last = this.old.get(id);
    const hit = this.lunges.get(id);
    const dx = last ? last.x - a.x : 0,
      dy = last ? last.y - a.y : 0;
    const slide = Math.abs(dx) + Math.abs(dy) > 3 ? 0 : 1 - f;
    const lunge = hit ? Math.sin(Math.PI * f) * 0.24 : 0;
    return {
      x: x + dx * slide + lunge * Math.sign((hit?.to.x ?? a.x) - a.x),
      y:
        y + dy * slide + lunge * Math.sign((hit?.to.y ?? a.y) - a.y) - (dx || dy ? 0.1 * Math.sin(Math.PI * f) : 0),
      flash: t - (this.wounds.get(id) ?? -500) < 100,
    };
  }
  draw(c: CanvasRenderingContext2D, t: number, unit: number) {
    c.save();
    for (const { born, unit: a } of this.fallen) {
      const f = (t - born) / 460;
      if (f > 1) continue;
      const p = center(a);
      c.globalAlpha = (1 - f) * 0.72;
      miniature(c, a.type, p.x, p.y - f * 0.45, size(a.type) * (1 - f * 0.45), a.team === 'ENEMY');
    }
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    const aoe = new Set<string>(),
      numbers = new Set<string>();
    for (const { born, from, to, power } of this.hits.slice(-90)) {
      const f = (t - born) / 550;
      if (f > 1 || f < 0) continue;
      const a = center(from),
        b = center(to);
      const tint =
        from.type === 'MAGE'
          ? '#d894ff'
          : from.type === 'BLOOD_MAGE'
            ? '#ff3a44'
            : from.type === 'SNIPER'
              ? '#ffde88'
              : colors[from.team];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      c.globalAlpha = (1 - f) * 0.72;
      c.strokeStyle = tint;
      c.fillStyle = tint;
      if (f < 0.31 && Math.hypot(dx, dy) > 2) {
        const p = Math.min(1, f / 0.25);
        c.lineWidth = Math.max(0.065, 1 / unit);
        c.beginPath();
        c.moveTo(a.x + dx * Math.max(0, p - 0.35), a.y + dy * Math.max(0, p - 0.35));
        c.lineTo(a.x + dx * p, a.y + dy * p);
        c.stroke();
        c.beginPath();
        c.arc(a.x + dx * p, a.y + dy * p, 0.12, 0, Math.PI * 2);
        c.fill();
      } else {
        const radius = 0.3 + f * (power > 3 ? 1.4 : 0.8);
        c.lineWidth = 0.06;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const angle = (i * Math.PI) / 3 + from.id;
          const ox = radius * Math.cos(angle),
            oy = radius * Math.sin(angle);
          c.moveTo(b.x + ox * 0.45, b.y + oy * 0.45);
          c.lineTo(b.x + ox, b.y + oy);
        }
        c.stroke();
        const cast = key(from) + '-' + born;
        if (!aoe.has(cast) && (from.type === 'MAGE' || from.type === 'GOLEM')) {
          aoe.add(cast);
          c.save();
          c.globalAlpha *= 0.58;
          c.beginPath();
          c.arc(b.x, b.y, radius * 1.2, 0, Math.PI * 2);
          c.stroke();
          c.globalAlpha *= 0.21;
          c.fill();
          c.restore();
        }
        if (power >= 4 && unit >= 16 && !numbers.has(key(to))) {
          numbers.add(key(to));
          c.save();
          c.globalCompositeOperation = 'source-over';
          c.font = 'bold ' + Math.max(0.44, 11 / unit) + 'px sans-serif';
          c.textAlign = 'center';
          c.strokeStyle = '#170e0c';
          c.lineWidth = 0.12;
          c.strokeText('−' + Math.round(power), b.x, b.y - 0.86 - f);
          c.fillStyle = '#ffe3af';
          c.fillText('−' + Math.round(power), b.x, b.y - 0.86 - f);
          c.restore();
        }
      }
    }
    c.globalCompositeOperation = 'source-over';
    for (const cue of this.cues) {
      const elapsed = (t - cue.born) / 1000;
      if (elapsed >= 1) continue;
      const y = cue.y - 1.45 - 0.9 * elapsed;
      c.globalAlpha = Math.min(1, 2 - 2 * elapsed);
      c.strokeStyle = '#1c1311';
      c.fillStyle = cue.color;
      c.lineWidth = 0.13;
      c.font = 'bold ' + Math.max(12 / unit, 0.44) + 'px "Figtree Variable",sans-serif';
      c.textAlign = 'center';
      c.strokeText(cue.label, cue.x, y);
      c.fillText(cue.label, cue.x, y);
    }
    c.restore();
  }
}
