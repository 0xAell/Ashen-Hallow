import { Recording } from "../src/engine/game/recording";
import { muster } from "../src/engine/game/vigil";
import { chooseHighlights, scoreStrikes, highlights, type StrikeMark } from "../src/engine/game/highlights";

function expect(value: unknown, what: string) {
  if (!value) throw Error(what);
}

const marks: StrikeMark[] = [
  [4, 0, 2, false],
  [5, 3, 1, true],
  [5, 4, 12, false],
  [8, 0, 12, true],
];
expect(!chooseHighlights([]).length, "No invented moments in a stalemate");
expect(
  JSON.stringify(chooseHighlights(marks)) === JSON.stringify([0, 1, 2]),
  "First hit, first kill, earliest peak"
);
expect(JSON.stringify(chooseHighlights([marks[0]])) === JSON.stringify([0, -1, 0]), "No kill in the log");
let player = false,
  enemy = false;
for (const race of ["HUMAN", "ORC"] as const) {
  for (const seed of [27, 551, 2002]) {
    const run = muster({ race, seed, difficulty: "forsaken" });
    const recording = new Recording(run);
    const final = recording.finish();
    const snapshot = JSON.stringify(recording.frames);
    const scored = scoreStrikes(recording.frames);
    const cuts = highlights(recording.frames);
    expect(cuts.length > 0 && cuts.length <= 3, "One to three real highlights");
    expect(
      cuts.some((x) => x.damage === Math.max(...scored.map((r) => r[2]))),
      "Highest credit"
    );
    expect(
      cuts.some((x) => x.index === scored[0][0]),
      "First hit"
    );
    for (const c of cuts) {
      const hit = recording.frames[c.index].strikes![c.strike];
      expect(c.from.id === hit.attackerId && c.to.id === hit.defenderId, "Actors agree");
      expect(c.damage === hit.credit!.damage && c.damage <= hit.damage, "Overkill excluded");
      expect(c.kill === hit.credit!.kill, "Credit agrees");
      player ||= c.from.team === "PLAYER";
      enemy ||= c.from.team === "ENEMY";
    }
    expect(JSON.stringify(highlights(recording.frames)) === JSON.stringify(cuts), "Stable after seeking");
    expect(
      JSON.stringify(recording.frames) === snapshot && final === recording.finish(),
      "Playback cannot settle again"
    );
  }
}
expect(player && enemy, "Check both team perspectives");
console.log("[pass] Replay marks, ties, credit and six intact recordings");
