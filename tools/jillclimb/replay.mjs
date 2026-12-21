// Use the same CommonJS simulator as test:sim, compiled afresh into a
// disposable directory so a stale campaign build can never supply outcomes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { comparePolicy } from './engine.mjs'

const require = createRequire(import.meta.url)
function compile() {
  const out = mkdtempSync(join(tmpdir(), 'vigil-replay-'))
  try {
    execFileSync(
      process.execPath,
      [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.sim.json', '--outDir', out],
      { cwd: new URL('../../', import.meta.url), timeout: 90000 },
    )
    writeFileSync(join(out, 'package.json'), '{"type":"commonjs"}')
    const load = (name) => require(join(out, 'src/engine/game/' + name + '.js'))
    return { ...load('vigil'), ...load('orders'), ...load('reducer'), ...load('recording') }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}
const { muster, resolve, Recording, difficulties, reinforce, gameReducer } = compile()
const inputs = []
for (const race of ['HUMAN', 'ORC'])
  for (const difficulty of Object.keys(difficulties))
    for (const seed of [27, 551]) {
      const { state } = muster({ race, difficulty, seed })
      inputs.push({
        race,
        difficulty,
        seed,
        gold: state.gold,
        slots: state.placementSlots,
        enemies: state.units.filter((u) => u.team === 'ENEMY').map((u) => u.type),
      })
    }
function baseline({ difficulty }) {
  return difficulty === 'forsaken' ? 'borrow' : 'reinforce'
}
const actions = ['reserve', 'reinforce', 'borrow']
const policy = comparePolicy(inputs, actions, baseline)
function opening({ race, difficulty, seed }, action, step) {
  const run = muster({ race, difficulty, seed })
  let s = run.state
  if (action === 'borrow') {
    const before = s.gold
    s = gameReducer(s, { type: 'TAKE_LOAN' })
    assert.equal(s.gold, before + 2)
    assert.equal(gameReducer(s, { type: 'TAKE_LOAN' }).gold, s.gold)
  }
  if (action !== 'reserve') for (let i = 0; i < s.placementSlots; i++) s = reinforce(s)
  assert.ok(Number.isInteger(s.gold) && s.gold >= 0)
  const attempt = { ...run, state: s }
  const rec = new Recording(attempt)
  if (step) {
    rec.advance()
    rec.advance()
  }
  const end = rec.finish(),
    next = resolve(attempt, end)
  assert.equal(rec.finish(), end)
  assert.ok(rec.frames.length <= 501)
  assert.equal(next.history.length, 1)
  assert.equal(resolve(next, end), next)
  return { ...next.history[0], remaining: s.gold, nextGold: next.state.gold, frames: rec.frames.length }
}
const games = inputs.map((input, i) => {
  const options = Object.fromEntries(
    actions.map((action) => {
      const result = opening(input, action, false)
      assert.deepEqual(result, opening(input, action, true))
      return [action, result]
    }),
  )
  return {
    race: input.race,
    difficulty: input.difficulty,
    seed: input.seed,
    reference: baseline(input),
    chosen: policy.actions[i],
    options,
  }
})
const wins = (select) => games.filter((g) => g.options[select(g)].winner === 'PLAYER').length
console.log(
  JSON.stringify(
    {
      project: 'Ashen Hallow',
      openings: games.length * actions.length,
      policy,
      baselineWins: wins((g) => g.reference),
      chosenWins: wins((g) => g.chosen),
      games,
    },
    null,
    2,
  ),
)
