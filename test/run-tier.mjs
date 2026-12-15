// Runs one tier of the suite: `node test/run-tier.mjs fast` (what `npm run test:fast` does).
// `npm test` is the full tier and does not go through here.
import { spawnSync } from 'node:child_process'
import { FAST } from './tiers.mjs'

const tier = process.argv[2]
if (tier !== 'fast') {
  console.error('usage: node test/run-tier.mjs fast')
  process.exit(2)
}
// A CI runner sets CI, and Studio then refuses every page that waits for a person; the tests of
// those pages run without it, and the tests of the refusal set it themselves.
const env = { ...process.env }
delete env.CI
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...FAST.map(f => `test/${f}`)], { stdio: 'inherit', env })
process.exit(r.status ?? 1)
