# Opening-round tactics

Compare reserving gold, reinforcing and borrowing to reinforce across both races, three difficulties and two seeds. Recompile the TypeScript simulator in a temporary directory. Check all 36 openings twice, with and without stepping playback first.

The existing battle engine settles the round. The replay verifies bounded rounds, spending, loan limits, repeat settlement and identical summaries with both playback paths. Score wins only across the twelve sampled first rounds.

## Run the check

Use Node 24 from the repository root. Install the locked development tools with `npm ci` first.

```sh
node tools/jillclimb/engine.mjs --setup
npm run replay:jillclimb
```

Setup verifies the JavaScript wrapper and Wasm from [OpenAI’s Jillclimb demo](https://jillclimb.openai.chatgpt.site/) by SHA-256. Replays use the verified cache offline. Set `JILLCLIMB_DIR` to use a directory containing the exact pinned pair. If either hash changes, stop and review both artifacts. Never commit the binaries or session snapshots.

## Try another decision

Each input gives `race`, `difficulty`, `seed`, `gold`, available `slots` and scouted `enemies`. Return `reserve`, `reinforce` or `borrow`. The actual purchase logic and combat results stay in the native engine.

Save one JavaScript function expression in a separate file such as `../trial.js`.

```js
({gold}) => gold > 6 ? 'reinforce' : 'reserve'
```

Run `npm run replay:jillclimb -- --candidate ../trial.js`. Keep the policy hash and plan hash with the tested Git revision. Changed decisions are reported as differences. A bad action, a mismatched reference result or a resource failure exits nonzero.

Each decision starts from a fresh [Jillclimb](https://github.com/openai/jillclimb) checkpoint. The policy has no host callbacks. Only the trusted adapter and rule sources run in Node. The child process has a 20-second timeout per job and bounded output. The demo reports fuel on return, so the fuel check cannot interrupt a running instruction. Use reviewed local experiments only.

## Does a replay explain the hit that actually happened?

With the same setup, `npm run test:jillclimb` also compiles the shipped highlight selector into a temporary directory. It builds 36 native recordings and hands each branch a short table of frame numbers, strike indices, credited damage and kill flags. The guest chooses the first hit, first kill when present, and highest credited hit. Equal peaks favor the earliest strike. A restored branch hides that peak from the table and chooses again. This changes the selection alone. No damage is undone or awarded twice.

Only a mark with a source and target in the previous frame can become a camera shot. A single strike can earn several labels. Unit and building IDs are checked separately. The result excludes overkill and does not attempt to explain changes outside the combat ledger. The battle result, campaign progression and saved game remain with the native simulation.

`npm test` checks ties, both sides, six unaltered recordings and the campaign suite. Use `npm run test:browser` after building or set `GAME_URL` to the packaged file URL. Add `WEBKIT=1 STILL=1` for a phone viewport and reduced motion. Set `REPLAY_CAPTURE` to an existing local directory for a screenshot from each faction. The interpreter stays out of the playable build.
