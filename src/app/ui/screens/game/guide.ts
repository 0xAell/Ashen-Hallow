import { abilities, pieces, structure, type Piece } from '../../../../engine/catalog/abilities';
import { blueprint } from '../../../../engine/game/orders';
import { icon, portrait } from '../../art';

export function entry(p: Piece) {
  const a = abilities[p],
    b = blueprint(p);
  return (
    '<div class="entry">' +
    portrait(p) +
    '<div><h3>' +
    b.name +
    '</h3><small>' +
    a.role +
    ' · ' +
    b.maxHp +
    ' HP' +
    (b.attackDamage ? ' · ' + b.attackDamage + ' ATK · ' + b.attackRange + ' range' : '') +
    '</small><p>' +
    a.effect +
    '</p>' +
    (p === 'BLOOD_GOBLIN'
      ? ''
      : '<em>' +
        b.unlockCost +
        ' to unlock · ' +
        b.placementCost +
        (structure(p) ? ' to build' : ' to hire') +
        '</em>') +
    '</div></div>'
  );
}
export function guide(page = 'rules') {
  return `<header><h2>Field guide</h2><button aria-label="Close guide" data-do="close" class="square">${icon('close')}</button></header>
  <nav class="tabs">${['rules', 'humans', 'orcs', 'buildings'].map((key) => '<button data-do="guide-' + key + '" aria-pressed="' + (page === key) + '">' + key + '</button>').join('')}</nav>
  <div class="scroll guide">${
    page === 'rules'
      ? `
  <h3>Break the enemy heart</h3><p>Both sides begin with 32 health. Reduce the enemy heart to zero. Each survivor strikes the other heart for its hire cost. Each goblin counts for one sixth of a squad. Echoes, blood goblins and buildings have no hire value. Winning a battle always deals at least 2 damage. From round 8, the eclipse also burns both hearts for 1, then 3, 5 and more.</p>
  <h3>Read the field</h3><p>The red force above has committed. Drag a card onto the blue ranks below, or select a card and tap a tile. The price includes any one-time unlock. Two troop slots refresh each round. Structures use no slots and must stay in your blue ranks. A loan gives 2 gold now and costs 3 next round. Press Undo to reverse a plan, including a loan.</p>
  <h3>Formation wins battles</h3><p>Drag troops to move them, or tap a friendly unit and then its destination. Keep ranged troops behind your line. From round 2, the outer lanes above open for ambushes. New flankers wait five seconds. Buildings stay fixed.</p>
  <h3>Hold the line</h3><p>Troops return after battle, even if killed. Kills award XP. Human troops gain 1% attack per killing blow for the rest of that battle. Select a veteran to promote it with gold. Squads promote together. Surviving buildings keep their wounds. Upgrade towers to tier II and other buildings to tier III. Destroyed structures must be rebuilt.</p>
  <h3>Choose an oath</h3><p>On rounds 2, 5 and 8 choose a lasting boon. Daily challenges give everyone the same faction, enemy seed and oaths for the UTC date. Your progress saves locally at deployment. The campaign history has a challenge link to the same opening.</p>
  <h3>Controls</h3><p>1–6 select a card. Arrow keys aim, Enter places, Z undoes. Space starts or pauses combat. Escape cancels. Scroll to zoom, drag to pan, or use the map controls. Hold a piece to inspect it. The target button follows combat automatically. From the report, open Replay and choose a strike with the buttons or [ and ] to pause on its attacker and target. The circle marks the attacker. Corners mark the target. Press D for diagnostics.</p>`
      : (page === 'humans'
          ? pieces.slice(0, 4)
          : page === 'orcs'
            ? [...pieces.slice(4, 8), pieces[11]]
            : pieces.slice(8, 11)
        )
          .map(entry)
          .join('')
  }</div>`;
}
