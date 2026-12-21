import type { CellCoord, GameState } from '../../engine/game/types';
import { getPlacementFootprint } from '../../engine/game/unitCatalog';
import { getBuildingAttackStats, getBuildingFootprint } from '../../engine/game/buildingCatalog';
import { structure, type Piece } from '../../engine/catalog/abilities';
import { issue, blueprint, type Order } from '../../engine/game/orders';
import { xpRequiredForTier } from '../../engine/game/xp';
import { CanvasViewport } from './CanvasViewport';
import { center, colors, footprint, key, loadArt, miniature, size, type Actor } from './renderTheme';
import { Effects } from './Effects';

const board = loadArt('board');
const tau = 2 * Math.PI;
export interface Overlay {
  order: Order | null;
  hover: CellCoord | null;
  focus: Actor | null;
  fraction: number;
  strike?: {from: Actor; to: Actor} | null;
  now: number;
}
export class CanvasRenderer {
  readonly viewport = new CanvasViewport();
  readonly effects = new Effects();
  private ctx: CanvasRenderingContext2D;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }
  resize(width: number, height: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.viewport.resizeToCssPixels(width, height);
    this.ctx.canvas.width = Math.round(width * dpr);
    this.ctx.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingQuality = 'medium';
  }
  render(s: GameState, ui: Overlay) {
    const c = this.ctx,
      { width, height } = this.viewport.getSizeCssPx();
    if (!width || !height) return;
    const { cellSizePx: px, gridLeftPx: left, gridTopPx: top } = this.viewport.getLayout(s.grid);
    const t = s.battleTimeMs + ui.fraction * 120,
      planning = s.phase !== 'BATTLE';
    c.clearRect(0, 0, width, height);
    c.save();
    c.translate(left, top);
    c.scale(px, px);
    const { cols: w, rows: h } = s.grid;
    if (board.naturalWidth) c.drawImage(board, 0, 0, w, h);
    c.fillStyle = '#0e090c35';
    c.fillRect(0, 0, w, h);
    c.lineWidth = 1 / px;
    c.strokeStyle = '#bc956951';
    c.strokeRect(0, 0, w, h);
    if (planning) this.zones(s, px, !!ui.order, !ui.order || !structure(ui.order.piece));
    for (const u of s.units)
      if (u.oilFlaskX !== null && u.oilFlaskY !== null) {
        c.fillStyle = '#09051470';
        c.strokeStyle = '#c4a76c65';
        c.beginPath();
        c.rect(u.oilFlaskX - 4, u.oilFlaskY - 4, 8, 8);
        c.fill();
        c.stroke();
      }
    if (ui.focus) this.range(ui.focus.type, center(ui.focus), px, ui.focus.tier);
    const aim = ui.order,
      cell = ui.hover;
    const valid = aim && cell && !issue(s, aim, cell);
    if (cell && planning) {
      const dims = aim
        ? structure(aim.piece)
          ? getBuildingFootprint(aim.piece)
          : getPlacementFootprint(aim.piece)
        : { width: 1, height: 1 };
      const { width: a, height: b } = dims;
      const color = !aim ? '#f8db99' : valid ? '#96ffc4' : '#ff6c55';
      c.fillStyle = color + '48';
      c.strokeStyle = color;
      c.lineWidth = 2 / px;
      c.fillRect(cell.x, cell.y, a, b);
      c.strokeRect(cell.x, cell.y, a, b);
      if (aim && valid && !ui.focus) this.range(aim.piece, { x: cell.x + a / 2, y: cell.y + b / 2 }, px);
    }
    const actors: Actor[] = [...s.buildings, ...s.units].sort((a, b) => a.y - b.y);
    for (const a of actors) {
      const focus = ui.focus && key(ui.focus) === key(a);
      const pose = planning
        ? { ...center(a), flash: false }
        : this.effects.pose(a, t, this.reduced.matches ? 1 : ui.fraction);
      const { x, y } = pose;
      const width = footprint(a.type).width;
      const color = colors[a.team];
      const compact = a.type === 'GOBLIN' || a.type === 'BLOOD_GOBLIN';
      const crowded =
        width === 1 &&
        !compact &&
        (planning ? actors.some((b) => b !== a && Math.abs(b.x - a.x) <= 1 && Math.abs(b.y - a.y) <= 1) : true);
      const zoom = crowded ? (planning ? 1.31 : 1.42) : size(a.type);
      const sleep = 'inactiveMsRemaining' in a && a.inactiveMsRemaining > 0 ? a.inactiveMsRemaining : 0;
      const baseline = y + width * 0.39;
      c.save();
      c.beginPath();
      c.ellipse(x, baseline, zoom * 0.49, zoom * 0.205, 0, 0, tau);
      c.fillStyle = '#06040be0';
      c.fill();
      c.strokeStyle = focus ? '#ffe38a' : color;
      c.lineWidth = focus ? 0.125 : 0.07;
      c.stroke();
      if (focus) {
        c.fillStyle = '#ffda6f77';
        c.fill();
      }
      if (sleep || ('isMirrorImage' in a && a.isMirrorImage)) c.globalAlpha = 0.53;
      const idle = this.reduced.matches ? 0 : Math.sin((planning ? ui.now : t) / 330 + a.id) * 0.035;
      const spriteY = Math.max(zoom * 0.5, baseline - zoom * 0.45 + (width === 1 ? idle : 0));
      miniature(c, a.type, x, spriteY, zoom, a.team === 'ENEMY');
      if (pose.flash && !this.reduced.matches) {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.5;
        miniature(c, a.type, x, spriteY, zoom, a.team === 'ENEMY');
      }
      c.restore();
      const barW = compact || crowded ? 0.82 : width > 1 ? 1.74 : 1.08;
      const barY = Math.max(0.08, spriteY - zoom * 0.5 - 0.17);
      const barH = Math.max(2 / px, 0.105);
      c.fillStyle = '#07050a';
      c.fillRect(x - barW / 2 - 0.05, barY - 0.045, barW + 0.1, barH + 0.09);
      c.fillStyle = color;
      c.fillRect(x - barW / 2, barY, barW * Math.max(0, a.hp / a.maxHp), barH);
      c.fillStyle = '#ffdd79';
      for (let i = 1; i < a.tier; i++) c.fillRect(x - barW / 2 + (i - 1) * 0.23, barY + barH + 0.04, 0.17, 0.085);
      const ready =
        planning &&
        a.team === 'PLAYER' &&
        ('upgradeReady' in a ? a.upgradeReady : a.xp >= xpRequiredForTier(a.type, a.tier));
      if (ready || sleep) {
        c.save();
        c.font = 'bold ' + Math.max(0.5, 10 / px) + 'px sans-serif';
        c.textAlign = 'center';
        c.lineWidth = 0.12;
        const text = ready ? '↑' : Math.ceil(sleep / 1000) + 's';
        c.strokeStyle = '#09070c';
        c.strokeText(text, x, barY - 0.09);
        c.fillText(text, x, barY - 0.09);
        c.restore();
      }
    }
    if (aim && valid && cell) {
      const f = structure(aim.piece) ? getBuildingFootprint(aim.piece) : getPlacementFootprint(aim.piece);
      c.globalAlpha = 0.72;
      if (aim.piece === 'GOBLIN') {
        for (let i = 0; i < 6; i++)
          miniature(c, aim.piece, cell.x + 0.5 + (i % 3), cell.y + 0.5 + Math.floor(i / 3), 1, false);
      } else miniature(c, aim.piece, cell.x + f.width / 2, cell.y + f.height / 2, size(aim.piece), false);
    }
    if (!planning) this.effects.draw(c, t, px);
    if (ui.strike) this.markStrike(ui.strike.from, ui.strike.to, px);
    c.restore();
  }

  // A round origin, dashed path and four target corners also read in grayscale.
  private markStrike(from: Actor, to: Actor, px: number) {
    const c = this.ctx, a = center(from), b = center(to);
    c.save();
    c.lineWidth = Math.max(1.8 / px, 0.041);
    c.shadowColor = '#0b0808';
    c.shadowBlur = 4;
    c.strokeStyle = '#fff2bb';
    c.setLineDash([0.18, 0.13]);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = colors[from.team];
    c.beginPath();
    c.arc(a.x, a.y, Math.max(0.63, size(from.type)*0.62), 0, tau);
    c.stroke();
    const r = Math.max(0.65, size(to.type)*0.65);
    c.strokeStyle = colors[to.team];
    c.beginPath();
    for (const x of [-1,1]) for (const y of [-1,1]) {
      c.moveTo(b.x + x * r * 0.5, b.y + y * r);
      c.lineTo(b.x + x * r, b.y + y * r);
      c.lineTo(b.x + x * r, b.y + y * r * 0.5);
    }
    c.stroke();
    c.restore();
  }

  private range(p: Piece, pt: CellCoord, px: number, tier = 1) {
    const b = blueprint(p),
      r = p === 'ARCHER_TOWER' ? getBuildingAttackStats(p, tier)?.attackRange : b.attackRange;
    if (!r) return;
    const c = this.ctx;
    c.save();
    c.beginPath();
    c.rect(0, 0, 35, 20);
    c.clip();
    c.strokeStyle = '#efd08ec9';
    c.fillStyle = '#e4bd7d17';
    c.lineWidth = 1.5 / px;
    c.setLineDash([0.3, 0.2]);
    c.translate(pt.x, pt.y);
    if (b.attackDistance !== 'CHEBYSHEV') {
      c.rotate(Math.PI / 4);
      c.scale(Math.SQRT1_2, Math.SQRT1_2);
    }
    c.fillRect(-r, -r, r * 2, r * 2);
    c.strokeRect(-r, -r, r * 2, r * 2);
    c.restore();
  }
  private zones(s: GameState, px: number, placing: boolean, troops: boolean) {
    const c = this.ctx;
    c.save();
    const area = (x: number, y: number, w: number, tone: string, grid: boolean) => {
      c.fillStyle = tone + (placing && grid ? '35' : '14');
      c.fillRect(x, y, w, 8);
      c.strokeStyle = tone + (placing && grid ? 'df' : '7b');
      c.setLineDash([0.21, 0.22]);
      c.lineWidth = 1.4 / px;
      c.strokeRect(x, y, w, 8);
      c.setLineDash([]);
      if (!grid) return;
      c.fillStyle = tone + (placing ? 'aa' : '79');
      const dot = Math.max(0.075, 2 / px);
      for (let i = x + 1; i < x + w; i++)
        for (let j = y + 1; j < y + 8; j++) c.fillRect(i - dot / 2, j - dot / 2, dot, dot);
      if (placing) {
        c.strokeStyle = tone + '42';
        c.beginPath();
        c.lineWidth = 1 / px;
        for (let i = x + 1; i < x + w; i++) {
          c.moveTo(i, y);
          c.lineTo(i, y + 8);
        }
        for (let i = y + 1; i < y + 8; i++) {
          c.moveTo(x, i);
          c.lineTo(x + w, i);
        }
        c.stroke();
      }
    };
    area(4, 12, 27, colors.PLAYER, true);
    area(4, 0, 27, colors.ENEMY, false);

    if (s.turn > 1 && troops) for (const x of [0, 31]) area(x, 0, 4, '#f6c468', true);
    c.font = '700 ' + Math.min(0.68, Math.max(0.4, 12 / px)) + 'px "Figtree Variable",sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const label = (str: string, x: number, y: number, tone: string) => {
      c.fillStyle = '#09080bbd';
      c.fillRect(x - 1.84, y - 0.51, 3.68, 1.02);
      c.fillStyle = tone;
      c.fillText(str, x, y, 3.22);
    };
    label('ENEMY', 2, 8.7, colors.ENEMY);
    label('DEPLOY', 2, 11.3, colors.PLAYER);
    if (s.turn > 1 && troops) label('FLANK', 33, 8.7, '#ffdb85');
    c.restore();
  }
}
