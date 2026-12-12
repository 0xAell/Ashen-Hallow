import { difficulties, type Rules, type Difficulty } from '../../engine/game/vigil';
import { icon } from './art';

export function invited(hash: string): Rules | null {
  const match = /^#v1-(HUMAN|ORC)-(pilgrim|veteran|forsaken)-(\d{1,10})$/.exec(hash);
  if (!match || Number(match[3]) > 0xffffffff) return null;
  return { race: match[1] === 'ORC' ? 'ORC' : 'HUMAN', difficulty: match[2] as Difficulty, seed: Number(match[3]) };
}
export const challengeName = (r: Rules) =>
  difficulties[r.difficulty].name + ' · ' + (r.race === 'ORC' ? 'Orcs' : 'Humans');
export const shareButton = () =>
  '<button data-do="challenge" class="plain">' + icon('flag') + ' Copy challenge link</button>';

export async function share(r: Rules, el: HTMLElement) {
  const url = new URL(location.protocol === 'file:' ? 'https://0xaell.github.io/Ashen-Hallow/' : location.href);
  url.search = '';
  url.hash = `v1-${r.race}-${r.difficulty}-${r.seed}`;
  try {
    await navigator.clipboard.writeText(url.href);
    el.innerHTML = icon('check') + ' Challenge link copied';
  } catch {
    const fallback = document.createElement('input');
    fallback.value = url.href;
    fallback.setAttribute('aria-label', 'Copy challenge link');
    fallback.readOnly = true;
    el.replaceWith(fallback);
    fallback.select();
  }
}
