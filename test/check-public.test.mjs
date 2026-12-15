import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

// On Windows `python3` is often a Store stub that starts and exits 9009, so only a command that runs code counts.
const python = ['python3', 'python'].find(cmd => spawnSync(cmd, ['-c', 'import re'], { stdio: 'ignore' }).status === 0)
const script = fileURLToPath(new URL('../tools/check-public.py', import.meta.url))

// The classes check-public.py finds in each line. Samples are assembled from pieces so this
// file passes the check it tests.
function kinds(lines) {
  const code = 'import importlib.util,json,sys\n' +
    's=importlib.util.spec_from_file_location("cp",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)\n' +
    'print(json.dumps([[k for k,_ in m.shape_hits(t)] for t in json.load(sys.stdin)]))'
  const r = spawnSync(python, ['-I', '-c', code, script], { input: JSON.stringify(lines), encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

const H = 'H' + 'z'

test('check-public: a number assigned to a frequency-named key is a frequency', { skip: !python && 'no Python' }, () => {
  const flagged = [
    `{ lo${H}: 2` + '0000, hi' + H + ': 23000 }',
    `const band = { lo${H}: 1` + '50 }',
    `cutoff${H} = 1` + '800',
    'low' + `_${H.toLowerCase()} = 3` + '000',
    'hi' + 'Freq: 4' + '40',
    'low' + 'Band = 2',
  ]
  for (const [i, k] of kinds(flagged).entries()) assert.ok(k.length > 0 && k.every(x => x === 'frequency'), flagged[i])
})

test('check-public: the published facts, sample-rate keys and ordinary lo/hi names pass', { skip: !python && 'no Python' }, () => {
  const clean = [
    `ceiling${H}: 16` + '000,',
    `x ? AUDIO.ceiling${H} : 16` + '000',
    `sample${H} = 48` + '000',
    'force/max_rate_' + H.toLowerCase() + '=44' + '100',
    'lo' + 'ck = 0; lo' + 'okY: 1; hi' + 'story = 2; lo' + 'op_begin=0; hi=1; low = 0; high = 0',
  ]
  for (const [i, k] of kinds(clean).entries()) assert.deepEqual(k, [], clean[i])
})
