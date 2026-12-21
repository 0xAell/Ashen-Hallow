# Ashen Hallow

[**Play in your browser**](https://0xaell.github.io/Ashen-Hallow/) · [Download v0.1.0](https://github.com/0xAell/Ashen-Hallow/releases/tag/v0.1.0) · [Try a seeded challenge](https://0xaell.github.io/Ashen-Hallow/#v1-ORC-veteran-413)

[![Ashen Hallow. A crowned knight beneath a red eclipse.](docs/images/title.jpg)](https://0xaell.github.io/Ashen-Hallow/)

The enemy has already taken the field. You have two orders and a handful of gold. Do you hold the line with knights, save for a sniper, or send a squad around the flank?

Ashen Hallow is a single-player fantasy autobattler. Choose Humans or Orcs, read the opposing formation, then commit your army. Your soldiers keep their experience between battles. Buildings keep their wounds. When the eclipse begins, both hearts burn.

## Your first battle

![The deployment screen shows the enemy above the sun and six recruitment cards below.](docs/images/deployment.jpg)

1. Pick **New game** and **Pilgrim**. The enemy occupies the red ranks. Your army starts in blue.
2. Drag a card onto the field or tap the card and a tile. Your first purchase includes the unlock. Use **Recruit** for a suggested hire. Drag troops to rearrange them for free.
3. Press **Fight**. Pause or change the speed to follow a duel. Choose **Replay** on the report to open a paused timeline. Use the highlighted moments or **[** and **]** to frame the first hit, first kill and biggest credited hit. The ring marks the attacker and the corners mark the target. Scrub for the lead-up. Replaying never spends gold or advances the campaign.
4. Promote survivors marked ↑. At rounds 2, 5 and 8, choose one of three oaths. Each lasts for the rest of the campaign.

![Knights hold the line while the Orc ambush approaches from the flank.](docs/images/battle.jpg)

| Warhost | Opening plan | What changes a fight |
| --- | --- | --- |
| Humans | Screen archers with knights and leave room for a mage to blink. | Archers slow the advance with oil and gain extra targets on kills. Snipers punish exposed back lines. |
| Orcs | Pair hobgoblins, then send a six-goblin squad around a flank. | Golems break into goblins. Blood mages raise explosive summons from nearby deaths. |

| Oaths | Battle report |
| --- | --- |
| ![Three blessings offered after a battle](docs/images/oaths.jpg) | ![Strike damage and kills by unit type](docs/images/report.jpg) |

### The stakes

- Each heart begins at 32. Surviving troops deal their hire value, with goblin squads split into sixths. Echoes, blood goblins and structures have no hire value. A battle win deals at least 2.
- After the first battle the gold lanes open. New flankers arrive after five seconds. Buildings stay in the home ranks.
- A mine adds income. A loan gives 2 gold now and costs 3 next round. Training slots refresh at dawn.
- Starting at round 8, the eclipse burns both hearts for 1, then 3, then 5 and so on. A campaign ends within 13 rounds.

### Play again

**Daily vigil** gives everyone the same starting faction, seed and oath choices for the UTC day. The enemy responds to your purchases and deployment. Use **Campaign history → Copy challenge link** to share the opening of any campaign. A link contains only the faction, difficulty and seed.

The game keeps one campaign and a local win record in your browser when storage is available. Returning during combat restores the last deployment. **Watch battle** leaves your save alone. The [standalone HTML](https://github.com/0xAell/Ashen-Hallow/releases/download/v0.1.0/Ashen-Hallow-0.1.0.html) includes the artwork, fonts, music and game engine. Open the downloaded file in a browser. Saves stay with the browser and origin you used.

| Action | Controls |
| --- | --- |
| Select a card | 1–6 or tap |
| Aim and place | Arrows and Enter, drag, or tap |
| Inspect | Hover or hold a piece |
| Cancel or undo | Escape or right-click to cancel, Z to undo |
| Fight or pause | Space |
| Adjust the camera | Wheel or + and −, drag empty ground to pan, target to follow |
| Diagnostics | D |

## Development

### Replay a turning point

![A replay pauses on the largest recorded hit with the source and target marked.](docs/images/replay-cues.jpg)

Use the source build for these replay controls. The linked v0.1.0 download preserves the earlier release. A strike can earn more than one label. The number beside the target’s name is health actually removed, after mitigation and capped by remaining health.

[Jillclimb experiments with opening tactics and replay highlights](tools/jillclimb/README.md)

Use Node 22.12 or later and npm.

```sh
npm ci
npm run dev
```

- `npm test` builds the site and runs gameplay, campaign and architecture checks.
- `npm run test:balance` plays 240 seeded campaigns and checks the simulation frame by frame.
- `npx playwright install chromium webkit` installs the browsers for local QA. After building, run `npm run test:browser` and `WEBKIT=1 npm run test:browser`.
- `npm run package` creates the offline HTML and SHA-256 checksum in `release/`.

[Release notes](docs/releases/v0.1.0.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Credits

Ashen Hallow grew from the [original formation prototype](https://github.com/0xAell/Mechabellum-prototype). The project retains its [Unlicense](LICENSE). The bundled [Cinzel](public/licenses/cinzel.txt) and [Figtree](public/licenses/figtree.txt) fonts carry their own licenses. Development of v0.1 used AI assistance for design, code, testing and original artwork.
