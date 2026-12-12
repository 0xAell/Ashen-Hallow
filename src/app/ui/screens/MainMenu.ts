import type { Screen } from '../Screen';
import type { Race } from '../../../engine/game/types';
import { dailyRules, difficulties, muster, type Difficulty, type Vigil } from '../../../engine/game/vigil';
import { CURRENT_VERSION } from '../../../engine/config/versionCatalog';
import { toggleSound } from '../audio';
import { divider, icon, listen, nameOf, portrait, sigil, sound } from '../art';
import { resume, fame } from '../save';
import { invited, challengeName } from '../challenge';
import { guide } from './game/guide';

export class MainMenu implements Screen {
  private el = document.createElement('div');
  private race: Race = 'HUMAN';
  private difficulty: Difficulty = fame().games ? 'veteran' : 'pilgrim';
  private old = resume();
  private invitation = invited(location.hash);
  private pending: Vigil | null = null;
  private start: (run: Vigil, demo?: boolean) => void;
  private page = 'title';
  constructor(start: (run: Vigil, demo?: boolean) => void) {
    this.start = start;
    this.el.className = 'title-screen';
    const glow = Array.from(
      { length: 44 },
      (_, i) =>
        '<i style="left:' +
        ((i * 31) % 99) +
        '%;animation-delay:-' +
        i * 0.53 +
        's;animation-duration:' +
        (6 + (i % 11)) +
        's"></i>'
    ).join('');
    this.el.innerHTML = `<div class="embers" aria-hidden="true">${glow}</div>
      <div class="corner">${sound()}</div><main></main>
      <footer><span>V${CURRENT_VERSION}</span><span class="stamp">Ashen Hallow &nbsp; ◆ &nbsp; ${new Date().getFullYear()}</span></footer>
      <dialog class="panel"></dialog>`;
    this.render();
    listen(this.el, (cmd, el) => this.act(cmd, el));
    this.el.querySelector('dialog')!.addEventListener('cancel', () => {
      this.pending = null;
    });
  }
  private render() {
    const f = fame(),
      saved = this.old;
    const day = dailyRules(new Date().toISOString().slice(0, 10));
    const main = this.el.querySelector('main')!;
    main.className = this.page;
    main.innerHTML =
      this.page === 'title'
        ? `
      <div class="brand">${sigil}<h1>Ashen<br><span>Hallow</span></h1>${divider}</div>
      <nav class="menu-list">
        ${this.invitation ? `<button class="primary" data-do="accept">${icon('flag')} Challenge <small>${challengeName(this.invitation)}</small></button>` : ''}
        ${saved ? `<button class="primary" data-do="resume">${icon('flag')} Continue <small>${nameOf(saved.state.playerRace)} · Round ${saved.state.turn}</small></button>` : ''}
        <button class="${saved ? 'item' : 'primary'}" data-do="new">${icon('swords')} New game ${!saved ? icon('right') : ''}</button>
        <button class="item" data-do="daily">${icon('sun')} Daily vigil <small>${f.daily === day.daily ? 'Cleared' : nameOf(day.race)}</small></button>
        <button class="item" data-do="guide-rules">${icon('book')} Field guide</button>
        <button class="item" data-do="watch">${icon('eye')} Watch battle</button>
      </nav>
      ${f.games ? `<div class="record">${f.wins} victories &nbsp; / &nbsp; ${f.games} campaigns &nbsp; · &nbsp; Best heart ${f.best}</div>` : ''}`
        : `<button class="back" data-do="back">${icon('back')} Main menu</button>
      <h2>Choose your warhost</h2>
      <div class="factions">${(['HUMAN', 'ORC'] as const)
        .map(
          (r) => `<button data-do="race-${r}" aria-pressed="${r === this.race}">
        ${portrait(r === 'HUMAN' ? 'KNIGHT' : 'HOBGOBLIN')}<span><b>${nameOf(r)}</b><small>${r === 'HUMAN' ? 'Hold with iron. Pick off foes at range.' : 'Overrun the line. Raise the fallen.'}</small></span>${r === this.race ? icon('check') : ''}
      </button>`
        )
        .join('')}</div>
      <p class="eyebrow">Difficulty</p><nav class="tabs">${Object.entries(difficulties)
        .map(
          ([id, d]) => `<button aria-pressed="${id === this.difficulty}" data-do="diff-${id}">${d.name}</button>`
        )
        .join('')}</nav>
      <p class="muted">${difficulties[this.difficulty].hint}</p>
      <button class="primary" data-do="start">${icon('flag')} Enter the Hallow ${icon('right')}</button>`;
  }
  private act(cmd: string, el: HTMLElement) {
    const panel = this.el.querySelector('dialog')!;
    const [action, value] = cmd.split('-');
    if (action === 'sound') {
      toggleSound();
      el.outerHTML = sound();
      return;
    }
    if (action === 'guide') {
      panel.innerHTML = guide(value);
      if (!panel.open) panel.showModal();
      return;
    }
    if (action === 'close') {
      panel.close();
      this.pending = null;
      return;
    }
    if (action === 'resume' && this.old) return this.start(this.old);
    if (action === 'replace' && this.pending) return this.start(this.pending);
    const day = dailyRules(new Date().toISOString().slice(0, 10));
    if (action === 'watch') return this.start(muster(day), true);
    if (action === 'daily' || action === 'start' || action === 'accept') {
      if (action === 'daily' && this.old && this.old.rules.daily === day.daily) return this.start(this.old);
      this.pending = muster(
        action === 'accept' && this.invitation
          ? this.invitation
          : action === 'daily'
            ? day
            : { race: this.race, difficulty: this.difficulty, seed: crypto.getRandomValues(new Uint32Array(1))[0] }
      );
      if (!this.old) return this.start(this.pending);
      panel.innerHTML =
        '<h2>Replace saved game?</h2><p>Your ' +
        nameOf(this.old.state.playerRace) +
        ' are on round ' +
        this.old.state.turn +
        '. Starting again replaces that campaign.</p><div class="row"><button class="plain" data-do="close">Keep save</button><button class="primary" data-do="replace">Start new game</button></div>';
      panel.showModal();
      return;
    }
    if (action === 'new' || action === 'back') this.page = action === 'new' ? 'choose' : 'title';
    if (action === 'race') this.race = value as Race;
    if (action === 'diff') this.difficulty = value as Difficulty;
    this.render();
    if (action === 'race' || action === 'diff')
      this.el.querySelector<HTMLElement>('[data-do="' + cmd + '"]')?.focus({ preventScroll: true });
  }
  public getElement() {
    return this.el;
  }
  public destroy() {
    this.el.querySelector('dialog')!.close();
  }
}
