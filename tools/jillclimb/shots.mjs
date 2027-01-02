// Compare the compiled playback selector on each native recording, then
// mask just the peak strike and re-cut the remaining timeline after restore.
import assert from "node:assert/strict";
import { compile } from "./native.mjs";
import { replay } from "./engine.mjs";

const {
  muster,
  Recording,
  difficulties,
  reinforce,
  gameReducer,
  scoreStrikes,
  chooseHighlights,
  highlights,
} = compile();
const branches = [],
  expected = [];
let strikes = 0,
  frames = 0;
for (const race of ["HUMAN", "ORC"])
  for (const difficulty of Object.keys(difficulties))
    for (const seed of [27, 551])
      for (const strategy of ["save", "hire", "borrow"]) {
        const run = muster({ race, difficulty, seed });
        let s = run.state;
        if (strategy === "borrow") s = gameReducer(s, { type: "TAKE_LOAN" });
        if (strategy !== "save")
          for (let i = 0; i < s.placementSlots; i++) s = reinforce(s);
        const rec = new Recording({ ...run, state: s });
        const final = rec.finish();
        const marks = scoreStrikes(rec.frames);
        const picks = chooseHighlights(marks);
        const filtered = marks.filter((_, i) => i !== picks[2]);
        const shots = highlights(rec.frames);
        assert.deepEqual(
          shots.map((c) => [c.index, c.strike]),
          [...new Set(picks.filter((i) => i >= 0))]
            .sort((a, b) => a - b)
            .map((i) => marks[i].slice(0, 2)),
        );
        assert.equal(rec.finish(), final);
        frames += rec.frames.length;
        strikes += marks.length;
        expected.push([picks, chooseHighlights(filtered)]);
        branches.push({
          name: [race, difficulty, seed, strategy].join("/"),
          expr: "load(" + JSON.stringify(marks) + ")",
          then: "withoutPeak()",
        });
      }
const plan = {
  setup: [
    String(chooseHighlights),
    "let track=[];function load(rows){track=rows;return chooseHighlights(track)} function withoutPeak(){const peak=chooseHighlights(track)[2];return chooseHighlights(track.filter((_,i)=>i!==peak))}",
  ],
  branches,
};
const result = replay(plan);
assert.deepEqual(result, replay(plan));
result.rows.forEach(({ value, next, name }, i) =>
  assert.deepEqual([value, next], expected[i], name),
);
console.log(
  JSON.stringify({
    battles: branches.length,
    frames,
    strikes,
    plan: result.planHash,
    engine: result.engineHash,
    fuel: result.totalFuel,
  }),
);
