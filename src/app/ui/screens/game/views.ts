import { abilities, structure, type Piece } from '../../../../engine/catalog/abilities';
import { maxBuildingTier } from '../../../../engine/game/buildingCatalog';
import { blueprint, limit, price, roster, type Order } from '../../../../engine/game/orders';
import { gifts } from '../../../../engine/game/oaths';
import { difficulties, eclipse, type Vigil } from '../../../../engine/game/vigil';
import type { GameState, Team } from '../../../../engine/game/types';
import { getUpgradeAllSummary } from '../../../../engine/game/upgrades';
import { toRoman, xpRequiredForTier } from '../../../../engine/game/xp';
import { ranking, type Ledger } from '../../../../engine/game/chronicle';
import type { Actor } from '../../../../presentation/rendering/renderTheme';
import { icon, button, sound, portrait, nameOf, coin, divider, sigil } from '../../art';
import { shareButton } from '../../challenge';
import { actorStats, formatHp } from './gameText';
import type { Highlight } from '../../../../engine/game/highlights';

const disabled = (unavailable: boolean) => (unavailable ? 'disabled' : '');
const signed = (amount: number) => (amount > 0 ? '(−' + formatHp(amount) + ')' : '');

export function header(run: Vigil, s: GameState, mode: string) {
  const crest = (side: Team) => {
    const you = side === 'PLAYER';
    const race = you ? s.playerRace : s.enemyRace,
      hp = you ? s.playerHp : s.enemyHp;
    return `<div class="host ${side}">
      ${portrait(race === 'HUMAN' ? 'KNIGHT' : 'HOBGOBLIN')}
      <div class="vitals"><div><strong>${nameOf(race)}</strong><span>${icon('heart')} ${formatHp(hp)}<small> / ${s.maxHp}</small></span></div>
      <div class="lifebar"><i style="width:${(100 * hp) / s.maxHp}%"></i></div></div></div>`;
  };
  return `<div class="row">${button('menu', 'menu', 'Game menu')}${button('guide-rules', 'book', 'Field guide', 'wide')}</div>
    ${crest('PLAYER')}<div class="phase"><span class="eyebrow">${mode}</span>
    <strong>Round ${s.turn}</strong></div>${crest('ENEMY')}
    <div class="row">${button('history', 'flag', 'Campaign history', 'wide')}${sound()}</div>
    <span class="sr">${difficulties[run.rules.difficulty].name}</span>`;
}

export function deck(run: Vigil, order: Order | null, undo: boolean) {
  const s = run.state,
    slots = s.placementSlots - s.placementsUsedThisTurn;
  const promo = getUpgradeAllSummary(s);
  const cards = roster(s)
    .map((p, i) => {
      const cost = price(s, p),
        b = blueprint(p),
        full = limit(s, p);
      const locked = cost > b.placementCost;
      return `<button class="recruit ${cost > s.gold || full ? 'dim' : ''}" data-do="card-${i}" aria-pressed="${order?.piece === p && !order.move}" aria-label="${b.name}, ${cost} gold">
      ${portrait(p)}<span class="hotkey">${i + 1}</span><span class="tag">${full ? icon(structure(p) ? 'check' : 'lock') : coin(cost)}</span>
      <span class="cardname">${b.name}</span>
      ${locked && !full ? '<span class="first">' + icon('lock') + '</span>' : ''}</button>`;
    })
    .join('');
  return `<div class="economy">
    <div class="purse"><span>${coin(s.gold)}</span><span title="Troop slots remaining">${icon('flag')} ${slots}/${s.placementSlots}</span></div>
    <button class="plain" data-do="loan" title="Borrow 2 gold. Repay 3 next round." ${disabled(s.loanUsedThisTurn)}>${s.loanUsedThisTurn ? 'Due −3' : 'Loan ' + coin(2)}</button>
    <button class="plain" data-do="slot" title="One extra troop this round" ${disabled(s.gold < s.nextPlacementSlotCost)}>+ Slot ${coin(s.nextPlacementSlotCost)}</button>
    </div><div class="hand">${cards}</div>
    <div class="commands"><div class="row"><button data-do="auto" class="plain" ${disabled(!slots || !roster(s).some((p) => !structure(p) && price(s, p) <= s.gold))} title="Hire and place one suggested troop">${icon('bolt')} Recruit</button>
    <button class="square" data-do="undo" title="Undo last order (Z)" aria-label="Undo last order" ${disabled(!undo)}>${icon('undo')}</button></div>
    ${promo.readyCount ? `<button data-do="promote" class="plain promote" ${disabled(promo.cost > s.gold)}>${icon('promote')} All (${promo.readyCount}) ${coin(promo.cost)}</button>` : ''}
    <button class="primary" data-do="fight">${icon('swords')} Fight</button></div>`;
}
export function hint(run: Vigil, order: Order | null, actor: Actor | null) {
  const s = run.state;
  const close = button('cancel', 'close', 'Cancel selection');
  if (actor) {
    const b = blueprint(actor.type),
      own = actor.team === 'PLAYER';
    const ready =
      own && ('upgradeReady' in actor ? actor.upgradeReady : actor.xp >= xpRequiredForTier(actor.type, actor.tier));
    const capped = structure(actor.type) && actor.tier >= maxBuildingTier(actor.type);
    return `<div><b>${b.name} ${toRoman(actor.tier)}</b> · ${actorStats(actor)}<small>${!own ? 'Enemy · ' + abilities[actor.type].effect : order ? 'Tap a free tile to move.' : capped ? 'Maximum tier.' : ready ? 'Upgrade this building.' : 'Survive a round to upgrade.'}</small></div>
      ${ready ? `<button data-do="upgrade" class="plain promote" ${disabled(b.placementCost > s.gold)}>${icon('promote')} Promote ${coin(b.placementCost)}</button>` : ''}${close}`;
  }
  if (order) {
    const p = order.piece,
      b = blueprint(p);
    return `<div><b>${b.name}</b> · ${abilities[p].tip}<small>Tap a blue tile${s.turn > 1 && !structure(p) ? ' or a gold flank' : ''} to ${structure(p) ? 'build' : 'deploy'}. ${price(s, p) > b.placementCost ? 'Includes ' + b.unlockCost + ' gold to unlock.' : ''}</small></div>${button('details', 'book', 'Piece details')}${close}`;
  }
  const pressure = eclipse(s.turn);
  const text = pressure
    ? 'Eclipse burns both hearts for ' + pressure + ' after this battle.'
    : s.turn === 1
      ? 'Drag a card into the blue ranks, or tap a card and a tile.'
      : s.turn === 2
        ? 'Gold flanks are open. Troops placed there ambush after ' +
          (run.gifts.includes('blood') ? 'no delay.' : '5 seconds.')
        : s.turn === 7
          ? 'The eclipse begins next round. Both hearts will start losing health.'
          : getUpgradeAllSummary(s).readyCount
            ? 'Select a veteran marked ↑ to promote, or promote all.'
            : 'Inspect enemy troops and adjust your formation before the fight.';
  return `<div class="advice">${icon(pressure ? 'flame' : 'flag')}<span>${text}</span></div>`;
}
export function tooltip(s: GameState, p: Piece, a?: Actor) {
  const b = blueprint(p),
    ability = abilities[p];
  const locked = price(s, p) > b.placementCost;
  return `<strong>${b.name} ${a ? toRoman(a.tier) : ''}</strong> <em>${a ? (a.team === 'PLAYER' ? 'Allied' : 'Enemy') : ability.role}</em>
    <div>${a ? actorStats(a) : 'HP ' + b.maxHp + (b.attackDamage ? ' · ATK ' + b.attackDamage + ' · Range ' + b.attackRange : '')}</div>
    <p><b>${ability.skill}</b> · ${ability.effect}</p>
    ${a ? '' : `<small>${locked ? b.unlockCost + ' unlock + ' : ''}${b.placementCost} gold ${structure(p) ? 'to build · No slot' : 'to hire'}</small>`}`;
}
export function controls(speed: number, paused: boolean, replay: number, demo: boolean) {
  return `<div class="watch">
    ${button('pause', paused ? 'play' : 'pause', paused ? 'Resume battle' : 'Pause battle')}
    <div class="tabs">${[1, 2, 4].map((n) => `<button aria-pressed="${speed === n}" data-do="speed-${n}">${n}×</button>`).join('')}</div>
    <div class="timer" aria-label="Battle clock"></div>
    ${replay ? `<input type="range" aria-label="Replay position" min="0" max="${replay}" value="0">` : '<div class="census"></div>'}
    <button data-do="${demo ? 'home' : 'skip'}" class="plain">${demo ? 'Exit' : replay ? 'Report' : 'Skip'} ${icon('right')}</button>
    </div>`;
}
export function menu(saved: boolean, demo: boolean) {
  return `<h2>${demo ? 'Watch battle' : 'Game menu'}</h2>
  <button data-do="close" class="primary">${icon('play')} Return to field</button>
  <button data-do="guide-rules" class="plain">${icon('book')} Field guide</button>
  <button data-do="history" class="plain">${icon('flag')} Campaign history</button>
  <button data-do="home" class="plain">${icon('back')} Main menu</button>
  <p>${demo ? 'Spectating leaves your save untouched.' : saved ? 'Your formation is saved in this browser. Leaving mid-battle returns you to deployment.' : 'Local saves are unavailable in this browser. Leaving will end your run.'}</p>`;
}
export function historyView(run: Vigil) {
  return `<header><h2>${run.rules.daily ? 'Daily vigil' : 'Campaign'}</h2>${button('close', 'close', 'Close history')}</header>
    <p>${difficulties[run.rules.difficulty].name} · ${nameOf(run.rules.race)} · Seed ${run.rules.seed}</p>
    ${shareButton()}
    ${run.gifts.map((g) => `<div class="boon"><h3>${icon(gifts[g][2])} ${gifts[g][0]}</h3><p>${gifts[g][1]}</p></div>`).join('')}
    ${
      run.history.length
        ? `<div class="scroll"><table><thead><tr><th>Round</th><th>Dealt</th><th>Taken</th><th>Eclipse</th><th>Time</th></tr></thead><tbody>
    ${run.history.map((h, i) => `<tr><td class="${h.winner}">${i + 1} · ${h.winner === 'PLAYER' ? 'Won' : h.winner === 'ENEMY' ? 'Lost' : 'Draw'}</td><td>${formatHp(h.dealt)}</td><td>${formatHp(h.taken)}</td><td>${h.pressure}</td><td>${Math.round(h.seconds)}s</td></tr>`).join('')}</tbody></table></div>`
        : '<p>Each battle will appear here. Your first oath comes at round 2.</p>'
    }`;
}
export function oaths(run: Vigil) {
  return `<div class="center"><span class="eyebrow">Dawn of round ${run.state.turn}</span><h2>Swear an oath</h2>
  <p>Choose one blessing for the rest of this campaign.</p></div>
  ${run.choices.map((g) => `<button data-do="oath-${g}" class="gift">${icon(gifts[g][2])}<span><strong>${gifts[g][0]}</strong><small>${gifts[g][1]}</small></span>${icon('right')}</button>`).join('')}`;
}
export function report(run: Vigil, log: Ledger) {
  const h = run.history.at(-1)!,
    s = run.state;
  const winner = s.matchResult?.winner ?? h.winner;
  const title = s.matchResult
    ? winner === 'PLAYER'
      ? 'Victory'
      : winner === 'DRAW'
        ? 'Mutual ruin'
        : 'Defeat'
    : winner === 'PLAYER'
      ? 'The field is yours'
      : winner === 'DRAW'
        ? 'Stalemate'
        : 'The line fell';
  const rows = [...ranking(log, 'PLAYER'), ...ranking(log, 'ENEMY')].sort((a, b) => b.damage - a.damage);
  const peak = rows[0]?.damage || 1;
  return `<div class="center report ${winner}">
    ${s.matchResult ? sigil : ''}<span class="eyebrow">${s.matchResult ? 'Campaign ended' : 'Battle report'} · Round ${run.history.length} · ${h.seconds.toFixed(1)} s</span>
    <h2>${title}</h2>
    <div class="score"><span class="PLAYER">${icon('heart')} ${formatHp(s.playerHp)} <small>${signed(h.taken + h.pressure)}</small></span>
    ${icon('swords')}<span class="ENEMY">${icon('heart')} ${formatHp(s.enemyHp)} <small>${signed(h.dealt + h.pressure)}</small></span></div>
    ${h.pressure ? '<small>Eclipse burned ' + h.pressure + ' from each heart.</small>' : ''}
  </div>
  ${divider}
  <div class="row legend"><b>Strike damage</b><small>Damage / kills</small></div>
  <div class="scroll results">${rows.map((l) => `<div class="rank ${l.team}">${portrait(l.piece)}<span>${blueprint(l.piece).name}<i style="width:${(l.damage / peak) * 100}%"></i></span><b>${formatHp(l.damage)}</b> ${icon('skull')} ${l.kills}</div>`).join('') || 'No direct hits.'}</div>
  <div class="row"><button class="plain" data-do="replay">${icon('undo')} Replay</button>
    <button class="primary" data-do="${s.matchResult ? 'home' : 'next'}">${s.matchResult ? 'Main menu' : run.choices.length ? 'Choose oath' : 'Round ' + s.turn} ${icon('right')}</button></div>
    ${s.matchResult ? '<button class="plain" data-do="again">' + icon('swords') + ' Rematch this seed</button>' + shareButton() : ''}`;
}

export function forces(s: GameState) {
  return (['PLAYER', 'ENEMY'] as const)
    .map((side) => {
      const counts = new Map<Piece, number>();
      for (const a of s.units) if (a.team === side) counts.set(a.type, (counts.get(a.type) ?? 0) + 1);
      return (
        '<div class="side ' +
        side +
        '"><b>' +
        nameOf(side === 'PLAYER' ? s.playerRace : s.enemyRace) +
        '</b>' +
        Array.from(counts)
          .map(
            ([p, n]) =>
              '<div class="count">' +
              portrait(p) +
              '<span>' +
              blueprint(p).name +
              '</span><strong>' +
              n +
              '</strong></div>'
          )
          .join('') +
        '</div>'
      );
    })
    .join('');
}

export function describe(cut: Highlight) {
  const who = cut.from.team === 'PLAYER' ? 'Your' : 'Enemy';
  return who + ' ' + blueprint(cut.from.type).name + ' → ' + blueprint(cut.to.type).name +
    ' · ' + formatHp(cut.damage) + ' HP' + (cut.kill ? ' · Kill' : '');
}

export function shots(cuts: Highlight[]) {
  if (!cuts.length) return '';
  const buttons = cuts.map((cut, i) => {
    const time = (cut.ms/1000).toFixed(1) + 's';
    const label = cut.labels.join(' · ');
    return '<button data-do="cut-'+i+'" aria-label="'+label+', '+time+', '+describe(cut)+
      '" aria-pressed="false"><span>'+label+'</span><time>'+time+'</time></button>';
  });
  return '<nav class="shots" aria-label="Replay highlights">'+buttons.join('')+
    '</nav><span class="shot-detail" role="status">Jump to a strike</span>';
}
