import type { Screen } from './Screen';
import { GameScreen } from './screens/GameScreen';
import { MainMenu } from './screens/MainMenu';
import type { Vigil } from '../../engine/game/vigil';

export class App {
  private root: HTMLElement;
  private current: Screen | null = null;
  constructor(root: HTMLElement) {
    this.root = root;
  }
  private mount(create: () => Screen) {
    this.current?.destroy();
    this.current = create();
    this.root.replaceChildren(this.current.getElement());
  }
  public start = () => this.mount(() => new MainMenu(this.play));
  private play = (run: Vigil, demo = false) => this.mount(() => new GameScreen(run, this.start, this.play, demo));
}
