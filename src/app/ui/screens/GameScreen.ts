import type { Screen } from '../Screen';
import { CanvasRenderer } from '../../../presentation/rendering/CanvasRenderer';
import { highlights, type Highlight } from '../../../engine/game/highlights';
import { center, type Actor } from '../../../presentation/rendering/renderTheme';
import { bindRecruitDrag } from '../../../presentation/input/RecruitInput';
import { bindCanvas } from '../../../presentation/input/CanvasInput';
import { pieceAt } from '../../../presentation/input/GameCanvasInteractor';
import type { GameState, CellCoord } from '../../../engine/game/types';
import { GAME_CONFIG } from '../../../engine/config/gameConfig';
import { gameReducer } from '../../../engine/game/reducer';
import { Recording } from '../../../engine/game/recording';
import { muster, resolve, swear, type Vigil } from '../../../engine/game/vigil';
import type { Gift } from '../../../engine/game/oaths';
import { blueprint, limit, orderAt, price, reinforce, roster, type Order } from '../../../engine/game/orders';
import { share } from '../challenge';
import { save } from '../save';
import { icon, button, sound, listen } from '../art';
import { playSfx, toggleSound, setMatchActive } from '../audio';
import { entry, guide } from './game/guide';
import * as views from './game/views';

type Mode = 'plan' | 'combat' | 'report' | 'replay';
export class GameScreen implements Screen {
  private el = document.createElement('div');
  private panel: HTMLDialogElement;
  private canvas: HTMLCanvasElement;
  private renderer: CanvasRenderer;
  private resize: ResizeObserver;
  private unbind: () => void;
  private home: () => void;
  private play: (run: Vigil, demo?: boolean) => void;
  private run: Vigil;
  private demo: boolean;
  private mode: Mode = 'plan';
  private order: Order | null = null;
  private actor: Actor | null = null;
  private hover: CellCoord | null = null;
  private point: CellCoord | null = null;
  private undo: GameState[] = [];
  private saved = false;
  private record?: Recording;
  private cursor = 0;
  private cuts: Highlight[] = [];
  private shot: Highlight | null = null;
  private last = 0;
  private painted = 0;
  private frame = 0;
  private accumulator = 0;
  private speed = 1;
  private paused = false;
  private tracking = false;
  private cameraTime = 0;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private debugCollapsed = true;
  private toast = 0;
  private locked = false;
  private demoWait = 0;
  private step = GAME_CONFIG.simulationStepMs;
  private get state() {
    return this.mode === 'plan' ? this.run.state : this.record!.frames[this.cursor];
  }
  private get viewport() {
    return this.renderer.viewport;
  }
  private node(selector: string) {
    return this.el.querySelector<HTMLElement>(selector)!;
  }
  constructor(run: Vigil, home: () => void, play: (run: Vigil, demo?: boolean) => void, demo = false) {
    this.run = run;
    this.home = home;
    this.play = play;
    this.demo = demo;
    this.el.className = 'arena';
    this.el.innerHTML = `<header class="hud"></header>
      <main class="field"><canvas tabindex="0" aria-label="Battlefield. Use arrows and Enter to inspect or place."></canvas>
        <div class="live"></div><div class="zoom">${button('track', 'target', 'Follow the fight')}${button('in', 'plus', 'Zoom in')}${button('fit', 'expand', 'Fit battlefield')}${button('out', 'minus', 'Zoom out')}</div>
        <output class="notice" aria-live="polite"></output>
        <div class="tip" hidden></div>
        <div class="paused" hidden>Paused</div>
        <pre hidden></pre>
      </main><div class="status" aria-live="polite"></div>
      <footer class="deck"></footer><dialog class="panel"></dialog>`;
    this.panel = this.el.querySelector('dialog')!;
    this.canvas = this.el.querySelector('canvas')!;
    this.renderer = new CanvasRenderer(this.canvas);
    this.resize = new ResizeObserver(() => {
      const { width, height } = this.canvas.getBoundingClientRect();
      this.renderer.resize(width, height);
      this.paint(performance.now());
    });
    this.resize.observe(this.canvas);
    this.unbind = bindCanvas({
      canvas: this.canvas,
      viewport: this.viewport,
      state: () => this.state,
      hover: (cell, point) => {
        this.hover = cell;
        this.point = point ?? null;
        this.showPiece();
      },
      manual: () => this.track(false),
      cancel: () => this.cancel(),
      pick: (cell, inspect) => this.pick(cell, inspect),
      beginMove: (cell) => {
        const unit = pieceAt(this.state, cell);
        if (this.mode !== 'plan' || unit?.team !== 'PLAYER' || !('xp' in unit)) return false;
        this.select(unit);
        return true;
      },
    });
    bindRecruitDrag(this.node('.deck'), {
      start: (index) => {
        if (this.mode !== 'plan' || this.panel.open) return false;
        this.clearSelection();
        this.order = { piece: roster(this.state)[index] };
        this.renderPlan();
        return true;
      },
      aim: (e) => {
        const { left, top } = this.canvas.getBoundingClientRect();
        this.hover = this.viewport.canvasToCell(this.state.grid, e.clientX - left, e.clientY - top);
        return this.hover;
      },
      drop: (cell) => {
        if (this.mode !== 'plan' || !this.order) return;
        if (cell) this.commit(orderAt(this.state, this.order, cell));
        else this.cancel();
      },
    });
    listen(this.el, (cmd, el) => this.act(cmd, el));
    this.node('.deck').addEventListener('pointerover', (e) => {
      if (
        window.innerWidth < 761 ||
        e.pointerType === 'touch' ||
        this.mode !== 'plan' ||
        this.order ||
        this.actor ||
        !matchMedia('(hover:hover)').matches
      )
        return;
      const card = (e.target as Element).closest<HTMLElement>('.recruit');
      if (!card) {
        this.hideTip();
        return;
      }
      const p = roster(this.state)[Number(card.dataset.do!.split('-')[1])];
      const bounds = card.getBoundingClientRect(),
        box = this.canvas.getBoundingClientRect();
      this.tip(views.tooltip(this.state, p), bounds.x + bounds.width / 2 - box.x, box.height - 12, true);
    });
    this.node('.deck').addEventListener('pointerleave', () => this.hideTip());
    this.el.addEventListener('input', (e) => {
      if (this.mode !== 'replay' || !(e.target instanceof HTMLInputElement)) return;
      this.seek(e.target.valueAsNumber);
    });
    this.panel.addEventListener('cancel', (e) => {
      if (this.locked) e.preventDefault();
    });
    window.addEventListener('keydown', this.key);
    document.addEventListener('visibilitychange', this.visibility);
    setMatchActive(true);
    if (demo) this.demonstrate();
    else this.plan();
    this.frame = requestAnimationFrame(this.loop);
  }
  private visibility = () => {
    this.last = 0;
    setMatchActive(!document.hidden);
  };
  private track(enable: boolean) {
    this.tracking = enable;
    this.cameraTime = 0;
    this.node('[data-do=track]').setAttribute('aria-pressed', String(enable));
  }
  private fit() {
    this.track(false);
    this.viewport.setZoom(this.state.grid, 0.5);
    this.viewport.setPan(this.state.grid, 0, 0);
  }
  private paint(now: number) {
    if (this.tracking && !this.paused && this.mode !== 'report') {
      const dt = this.cameraTime ? Math.min(50, now - this.cameraTime) : 0;
      this.viewport.follow(this.state, dt);
      this.cameraTime = now;
    }
    const s = this.state;
    const focus = this.actor ?? (!this.order ? pieceAt(s, this.hover) : null);
    this.renderer.render(s, {
      fraction: this.shot ? 0.65 : Math.min(this.accumulator / this.step, 1),
      strike: this.shot,
      now,
      order: this.order,
      focus,
      hover: this.hover,
    });
    if (!this.debugCollapsed)
      this.node('pre').textContent =
        `${this.mode} · seed ${this.run.rules.seed}\n${s.units.length} units · ${s.buildings.length} structures\n${s.battleTimeMs} ms · tick ${this.cursor} · ${Math.round(this.viewport.getZoom() * 200)}%`;
  }
  private loop = (now: number) => {
    const dt = this.last ? Math.min(150, now - this.last) : 0;
    this.last = now;
    this.frame = requestAnimationFrame(this.loop);
    if (this.panel.open || document.hidden) return;
    if (this.mode === 'report' && this.demo) {
      if ((this.demoWait -= dt) <= 0) this.demonstrate();
    } else if ((this.mode === 'combat' || this.mode === 'replay') && !this.paused) {
      this.accumulator += dt * this.speed;
      while (this.accumulator >= this.step) {
        this.accumulator -= this.step;
        if (!this.advance()) break;
      }
    }
    if ((this.mode === 'plan' || this.paused) && now - this.painted < 32) return;
    this.painted = now;
    this.paint(now);
  };
  private advance() {
    const record = this.record!;
    if (!record.end) record.advance();
    if (this.cursor + 1 >= record.frames.length) {
      if ((this.accumulator += this.step) < this.step * 4) return false;
      this.finish();
      return false;
    }
    const prev = this.state;
    this.cursor++;
    const next = this.state;
    this.renderer.effects.record(prev, next);
    if (this.speed < 4) {
      this.audio(prev, next);
      const sound = next.strikes?.find((hit) => hit.credit);
      if (sound && this.cursor % 2 === 0) {
        const p = sound.credit?.piece;
        playSfx(
          p === 'MAGE' || p === 'BLOOD_MAGE'
            ? 'KNIGHT_HIT_MAGE'
            : p === 'ARCHER' || p === 'SNIPER'
              ? 'KNIGHT_HIT_ARCHER'
              : 'KNIGHT_HIT_KNIGHT',
          1,
          0.55
        );
      }
    }
    this.renderClock();
    if (this.point) this.showPiece();
    return true;
  }
  private finish() {
    const record = this.record!;
    const end = record.finish();
    const replay = this.mode === 'replay';
    this.cursor = record.frames.length - 1;
    this.accumulator = 0;
    this.paused = false;
    this.hideTip();
    this.node('.paused').hidden = true;
    if (!replay) {
      this.run = resolve(this.run, end);
      if (this.run.state.matchResult?.winner === 'PLAYER' && !this.demo) playSfx('VICTORY', 1);
      if (!this.demo) this.saved = save(this.run);
    }
    this.showShot(null);
    this.cuts = [];
    this.el.classList.remove('has-cuts');
    this.node('.status').innerHTML = '';
    this.mode = 'report';
    this.renderer.effects.clear();
    this.paint(performance.now());
    if (this.demo) {
      this.demoWait = 1700;
      this.node('.timer').textContent =
        end.result?.winner === 'DRAW' ? 'Draw' : end.result?.winner === 'PLAYER' ? 'Blue wins' : 'Red wins';
      return;
    }
    this.modal(views.report(this.run, record.log), true);
  }
  private demonstrate() {
    if (this.run.state.matchResult) this.run = muster(this.run.rules);
    if (this.run.choices.length) this.run = swear(this.run, this.run.choices[0]);
    let s = gameReducer(this.run.state, { type: 'UPGRADE_ALL_UNITS' });
    for (let i = 0; i < s.placementSlots; i++) s = reinforce(s);
    this.run = { ...this.run, state: s };
    this.fight(false);
  }
  private fight(replay: boolean) {
    this.panel.close();
    this.clearSelection();
    this.undo = [];
    this.accumulator = 0;
    this.paused = replay;
    this.node('.paused').hidden = !replay;
    this.mode = replay ? 'replay' : 'combat';
    this.track(!this.reduced.matches);
    if (!replay) this.record = new Recording(this.run);
    this.cursor = 0;
    this.last = 0;
    this.renderer.effects.clear();
    this.el.classList.add('fighting');
    this.node('.hud').innerHTML = views.header(
      this.run,
      this.state,
      this.demo ? 'Spectating' : replay ? 'Replay' : 'Battle'
    );
    this.node('.deck').innerHTML = views.controls(
      this.speed,
      this.paused,
      replay ? this.record!.frames.length - 1 : 0,
      this.demo
    );
    if (replay && this.tracking) this.viewport.follow(this.state, 0);
    this.cuts = replay ? highlights(this.record!.frames) : [];
    this.el.classList.toggle('has-cuts', this.cuts.length > 0);
    this.node('.status').innerHTML = views.shots(this.cuts);
    this.renderClock();
    this.canvas.focus({ preventScroll: true });
  }
  private showShot(shot: Highlight | null) {
    this.shot = shot;
    const detail = this.el.querySelector<HTMLElement>('.shot-detail');
    if (!detail) return;
    for (const [i,b] of this.el.querySelectorAll('.shots button').entries()) {
      b.setAttribute('aria-pressed', String(this.cuts[i] === shot));
    }
    detail.textContent = shot ? views.describe(shot) : 'Jump to a strike';
  }

  private seek(index: number, shot: Highlight | null = null) {
    if (this.mode !== 'replay' || !this.record || !this.record.frames[index]) return;
    this.clearSelection();
    this.cursor = index;
    this.accumulator = 0;
    this.paused = true;
    this.renderer.effects.clear();
    // Rebuild transient battlefield state silently from the last second.
    const frames = this.record.frames;
    for (let i = Math.max(1, index - Math.ceil(1000 / this.step)); i <= index; i++) {
      this.renderer.effects.record(frames[i-1], frames[i]);
    }
    this.showShot(shot);
    if (shot) this.viewport.frameStrike(this.state.grid, center(shot.from), center(shot.to));
    else if (this.tracking) this.viewport.follow(this.state, 0);
    this.renderClock();
    this.updatePause();
  }

  private renderClock() {
    const s = this.state;
    if (window.innerWidth <= 600) this.node('.live').innerHTML = views.forces(s);
    this.node('.timer').textContent = (s.battleTimeMs / 1000).toFixed(1) + 's';
    const slider = this.el.querySelector('input');
    if (slider) slider.valueAsNumber = this.cursor;
    else {
      const n = s.units.filter((u) => u.team === 'PLAYER').length;
      this.node('.census').innerHTML =
        `<span class="PLAYER">${n}</span> ${icon('swords')} <span class="ENEMY">${s.units.length - n}</span>`;
    }
  }
  private updatePause() {
    this.node('[data-do=pause]').outerHTML = button(
      'pause',
      this.paused ? 'play' : 'pause',
      this.paused ? 'Resume battle' : 'Pause battle'
    );
    this.node('.paused').hidden = !this.paused;
  }
  private plan() {
    this.mode = 'plan';
    this.record = undefined;
    this.accumulator = 0;
    this.cursor = 0;
    this.clearSelection();
    this.renderer.effects.clear();
    this.el.classList.remove('fighting');
    this.fit();
    this.node('.hud').innerHTML = views.header(
      this.run,
      this.state,
      this.run.rules.daily ? 'Daily vigil' : 'Deploy'
    );
    this.renderPlan();
    this.saved = save(this.run);
    if (this.run.choices.length) this.modal(views.oaths(this.run), true);
    else if (!this.saved) this.say('Storage unavailable. This campaign will not be saved.');
  }
  private renderPlan() {
    this.node('.status').innerHTML = views.hint(this.run, this.order, this.actor);
    this.node('.deck').innerHTML = views.deck(this.run, this.order, !!this.undo.length);
  }
  private clearSelection() {
    this.order = null;
    this.actor = null;
    this.hover = null;
    this.point = null;
    this.hideTip();
    this.node('.notice').textContent = '';
  }
  private cancel() {
    this.clearSelection();
    if (this.mode === 'plan') this.renderPlan();
  }
  private audio(prev: GameState, next: GameState) {
    if (prev.sfxEventId !== next.sfxEventId)
      for (const e of next.sfxEvents) if (e.kind !== 'VICTORY') playSfx(e.kind, e.count);
  }
  private commit(s: GameState, undo = false) {
    if (s.message?.kind === 'error') {
      this.say(s.message.text);
      return;
    }
    if (!undo) {
      this.undo.push(this.state);
      this.audio(this.state, s);
    }
    const feedback = undo ? 'Order undone' : s.message?.text;
    this.run = { ...this.run, state: { ...s, message: null, sfxEvents: [] } };
    this.saved = save(this.run);
    this.cancel();
    if (feedback) this.say(feedback);
  }
  private say(text: string) {
    const n = this.node('.notice');
    n.textContent = text;
    window.clearTimeout(this.toast);
    this.toast = window.setTimeout(() => {
      n.textContent = '';
    }, 2900);
  }
  private select(a: Actor) {
    this.clearSelection();
    this.actor = a;
    if (a.team === 'PLAYER' && 'xp' in a) this.order = { piece: a.type, move: a.id };
    this.renderPlan();
  }
  private pick(cell: CellCoord, inspect = false) {
    const a = pieceAt(this.state, cell);
    if (inspect || this.mode !== 'plan') {
      if (a) this.modal(views.tooltip(this.state, a.type, a) + closeButton);
      return;
    }
    if (this.order && !inspect) {
      if (this.order.move && a && 'xp' in a && a.id === this.order.move) {
        this.cancel();
        return;
      }
      if (this.order.move && a && 'xp' in a && a.team === 'PLAYER' && this.order.move !== a.id) {
        this.select(a);
        return;
      }
      this.commit(orderAt(this.state, this.order, cell));
      return;
    }
    if (a) this.select(a);
    else this.cancel();
  }
  private hideTip() {
    this.node('.tip').hidden = true;
  }
  private tip(html: string, x: number, y: number, above = false) {
    const tip = this.node('.tip');
    tip.innerHTML = html;
    tip.hidden = false;
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    tip.style.left = Math.max(4, Math.min(w - tip.offsetWidth - 4, x + (above ? -tip.offsetWidth / 2 : 16))) + 'px';
    tip.style.top = Math.max(4, Math.min(h - tip.offsetHeight - 4, above ? y - tip.offsetHeight : y + 14)) + 'px';
  }
  private showPiece() {
    const a = pieceAt(this.state, this.hover);
    if (a && this.point && !this.order) this.tip(views.tooltip(this.state, a.type, a), this.point.x, this.point.y);
    else this.hideTip();
  }
  private modal(html: string, locked = false) {
    this.hideTip();
    this.locked = locked;
    this.panel.innerHTML = html;
    if (!this.panel.open) {
      if (!this.el.isConnected)
        queueMicrotask(() => {
          if (this.el.isConnected) this.panel.showModal();
        });
      else this.panel.showModal();
    }
    this.panel.scrollTop = 0;
  }
  private act(cmd: string, el: HTMLElement) {
    const [action, value] = cmd.split('-');
    const s = this.state;
    if (action === 'home') return this.home();
    if (action === 'challenge') {
      void share(this.run.rules, el);
      return;
    }
    if (action === 'again') return this.play(muster(this.run.rules));
    if (action === 'menu') return this.modal(views.menu(this.saved, this.demo));
    if (action === 'guide') return this.modal(guide(value));
    if (action === 'history') return this.modal(views.historyView(this.run));
    if (action === 'close') {
      this.panel.close();
      return;
    }
    if (action === 'sound') {
      toggleSound();
      el.outerHTML = sound();
      return;
    }
    if (action === 'track') {
      this.track(!this.tracking);
      return;
    }
    if (action === 'in' || action === 'out' || action === 'fit') {
      this.track(false);
      this.viewport.setZoom(
        s.grid,
        action === 'fit' ? 0.5 : this.viewport.getZoom() * (action === 'in' ? 1.35 : 1 / 1.35)
      );
      if (action === 'fit') this.viewport.setPan(s.grid, 0, 0);
      this.hover = null;
      this.hideTip();
      return;
    }
    if (this.mode === 'report') {
      if (action === 'replay') this.fight(true);
      if (action === 'next') {
        this.panel.close();
        this.plan();
      }
      return;
    }
    if (this.mode !== 'plan') {
      if (action === 'cut') {
        const shot = this.cuts[Number(value)];
        if (shot) this.seek(shot.index, shot);
      }
      if (action === 'pause') {
        this.paused = !this.paused;
        if (!this.paused) {
          if (this.shot) this.accumulator = this.step * 0.65;
          this.showShot(null);
        }
        this.updatePause();
      }
      if (action === 'speed') {
        this.speed = Number(value);
        for (const b of this.el.querySelectorAll('.watch .tabs button'))
          b.setAttribute('aria-pressed', String(el === b));
      }
      if (action === 'skip') this.finish();
      return;
    }
    if (action === 'oath') {
      this.run = swear(this.run, value as Gift);
      this.panel.close();
      this.plan();
      return;
    }
    if (this.run.choices.length) return;
    switch (action) {
      case 'fight':
        this.fight(false);
        break;
      case 'card': {
        const p = roster(s)[Number(value)];
        if (!p) return;
        if (this.order?.piece === p && !this.order.move) {
          this.cancel();
          return;
        }
        if (limit(s, p) || price(s, p) > s.gold) {
          const reason = limit(s, p)
            ? 'aggroRange' in blueprint(p)
              ? 'Building limit reached.'
              : 'No troop slots left this round.'
            : 'Requires ' + (price(s, p) - s.gold) + ' more gold.';
          this.modal(entry(p) + '<p>' + reason + '</p>' + closeButton);
          return;
        }
        this.clearSelection();
        this.order = { piece: p };
        this.renderPlan();
        break;
      }
      case 'details':
        if (this.order) this.modal(entry(this.order.piece) + closeButton);
        break;
      case 'auto':
        this.commit(reinforce(s));
        break;
      case 'loan':
        this.commit(gameReducer(s, { type: 'TAKE_LOAN' }));
        break;
      case 'slot':
        this.commit(gameReducer(s, { type: 'BUY_PLACEMENT_SLOT' }));
        break;
      case 'cancel':
        this.cancel();
        break;
      case 'undo':
        if (this.undo.length) this.commit(this.undo.pop()!, true);
        break;
      case 'promote':
        this.commit(gameReducer(s, { type: 'UPGRADE_ALL_UNITS' }));
        break;
      case 'upgrade':
        if (this.actor) {
          const a = this.actor;
          this.commit(
            gameReducer(
              s,
              'xp' in a
                ? { type: 'UPGRADE_UNIT', unitId: a.id }
                : { type: 'UPGRADE_BUILDING', buildingId: a.id, buildingType: a.type }
            )
          );
        }
        break;
    }
  }
  private key = (e: KeyboardEvent) => {
    if (this.panel.open || e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    if (e.repeat && !k.startsWith('arrow')) return;
    if (k === 'escape') {
      if (this.order || this.actor) this.cancel();
      else this.modal(views.menu(this.saved, this.demo));
      return;
    }
    if (k === 'd') {
      this.debugCollapsed = !this.debugCollapsed;
      this.node('pre').hidden = this.debugCollapsed;
      return;
    }
    if (this.mode === 'replay' && this.cuts.length && (k === '[' || k === ']')) {
      e.preventDefault();
      const current = this.shot ? this.cuts.indexOf(this.shot) : -1;
      const forward = k === ']';
      const i = current >= 0 ? (current + (forward ? 1 : -1) + this.cuts.length) % this.cuts.length :
        forward ? 0 : this.cuts.length - 1;
      this.seek(this.cuts[i].index, this.cuts[i]);
      return;
    }
    if (k === ' ') {
      if (e.target instanceof HTMLButtonElement && e.target.closest('.shots')) return;
      e.preventDefault();
      if (this.mode === 'plan') this.fight(false);
      else this.el.querySelector<HTMLElement>('[data-do=pause]')?.click();
      return;
    }
    if (this.mode !== 'plan') return;
    if (k === 'z' && this.undo.length) {
      this.commit(this.undo.pop()!, true);
      return;
    }
    if (/^[1-6]$/.test(k)) {
      this.act('card-' + (Number(k) - 1), this.canvas);
      this.canvas.focus({ preventScroll: true });
      return;
    }
    if (k.startsWith('arrow')) {
      e.preventDefault();
      this.canvas.focus({ preventScroll: true });
      const { x, y } = this.hover ?? { x: 17, y: 14 };
      this.hover = {
        x: Math.max(0, Math.min(34, x + Number(k === 'arrowright') - Number(k === 'arrowleft'))),
        y: Math.max(0, Math.min(19, y + Number(k === 'arrowdown') - Number(k === 'arrowup'))),
      };
    }
    if (k === 'enter' && this.hover && document.activeElement === this.canvas) {
      e.preventDefault();
      const cell = this.hover;
      this.pick(cell);
      this.hover = cell;
    }
  };
  public getElement() {
    return this.el;
  }
  public destroy() {
    window.cancelAnimationFrame(this.frame);
    window.clearTimeout(this.toast);
    window.removeEventListener('keydown', this.key);
    document.removeEventListener('visibilitychange', this.visibility);
    this.unbind();
    this.resize.disconnect();
    this.panel.close();
    setMatchActive(false);
  }
}
const closeButton = '<button data-do="close" class="plain">Close</button>';
