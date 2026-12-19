import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const script = fileURLToPath(new URL('../clean-inventory.mjs', import.meta.url))
const DAY_MS = 86_400_000

const gitEnv = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

function git(cwd, ...args) {
  const out = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: { ...process.env, ...gitEnv } })
  assert.equal(out.status, 0, out.stderr)
  return out.stdout
}

function which(name) {
  const out = spawnSync('/bin/sh', ['-c', 'command -v "$0"', name], { encoding: 'utf8' })
  return out.stdout.trim()
}

// A sandbox with a repository, three linked worktrees, a folder of entries and fake lsof and docker programs.
function sandbox({ fakes = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'clean-inventory-test-')))
  const repo = join(root, 'repo')
  mkdirSync(repo)
  git(repo, 'init', '-q', '-b', 'main')
  writeFileSync(join(repo, 'a.txt'), 'a\n')
  git(repo, 'add', 'a.txt')
  git(repo, 'commit', '-q', '-m', 'init')
  const wt = name => join(root, 'worktrees', name)
  git(repo, 'worktree', 'add', '-q', '-b', 'clean-branch', wt('clean'))
  git(repo, 'worktree', 'add', '-q', '-b', 'dirty-branch', wt('dirty'))
  git(repo, 'worktree', 'add', '-q', '-b', 'locked-branch', wt('locked'))
  git(repo, 'worktree', 'lock', '--reason', 'kept', wt('locked'))
  git(repo, 'branch', 'loose-branch')
  writeFileSync(join(wt('dirty'), 'a.txt'), 'changed\n')
  mkdirSync(join(wt('dirty'), 'sub'))
  writeFileSync(join(wt('dirty'), 'sub', 'new.txt'), 'new\n')

  const temp = join(root, 'temp')
  mkdirSync(join(temp, 'old-task.Ab12Cd'), { recursive: true })
  mkdirSync(join(temp, 'busy-task.Ef34Gh'))
  writeFileSync(join(temp, 'note.txt'), 'x\n')
  const old = (Date.now() - 10.5 * DAY_MS) / 1000
  utimesSync(join(temp, 'old-task.Ab12Cd'), old, old)

  const bin = join(root, 'bin')
  mkdirSync(bin)
  const lsofOut = join(root, 'lsof.txt')
  writeFileSync(lsofOut, ['p42', 'fcwd', 'n' + join(wt('dirty'), 'sub'), 'p7', 'fcwd', 'n' + join(temp, 'busy-task.Ef34Gh'), 'p8', 'fcwd', 'n' + wt('clean') + '-other', ''].join('\n'))
  const images = [{ ID: 'sha256:img1', CreatedAt: '2026-01-01 10:00:00 +0100 CET', Size: '3.99GB', Containers: '1', Repository: '<none>', Tag: '<none>' }]
  const tagged = [{ ID: 'sha256:img2', CreatedAt: '2026-01-02 10:00:00 +0100 CET', Size: '120MB', Containers: '0', Repository: 'own-build', Tag: 'ci' }]
  const containers = [
    { ID: 'c-running', Names: 'up', State: 'running', CreatedAt: 'x', Image: 'img' },
    { ID: 'c-created', Names: 'never', State: 'created', CreatedAt: 'y', Image: 'sha256:img1' },
    { ID: 'c-exited', Names: 'done', State: 'exited', CreatedAt: 'z', Image: 'img' },
  ]
  const dockerImages = join(root, 'images.jsonl')
  const dockerTagged = join(root, 'tagged.jsonl')
  const dockerContainers = join(root, 'containers.jsonl')
  writeFileSync(dockerTagged, tagged.map(i => JSON.stringify(i)).join('\n') + '\n')
  writeFileSync(dockerImages, images.map(i => JSON.stringify(i)).join('\n') + '\n')
  writeFileSync(dockerContainers, containers.map(c => JSON.stringify(c)).join('\n') + '\n')
  const calls = join(root, 'calls.txt')
  if (fakes) {
    writeFileSync(join(bin, 'lsof'), '#!/bin/sh\necho "lsof $*" >> "$FAKE_CALLS"\n/bin/cat "$FAKE_LSOF"\n')
    writeFileSync(join(bin, 'docker'), '#!/bin/sh\necho "docker $*" >> "$FAKE_CALLS"\ncase "$*" in *dangling=true*) /bin/cat "$FAKE_IMAGES" ;; image*) /bin/cat "$FAKE_TAGGED" ;; *) /bin/cat "$FAKE_CONTAINERS" ;; esac\n')
    chmodSync(join(bin, 'lsof'), 0o755)
    chmodSync(join(bin, 'docker'), 0o755)
  }
  symlinkSync(process.execPath, join(bin, 'node'))
  // git runs for real in the throwaway repository, through a wrapper that records its arguments.
  writeFileSync(join(bin, 'git'), `#!/bin/sh\necho "git $*" >> "$FAKE_CALLS"\nexec '${which('git')}' "$@"\n`)
  chmodSync(join(bin, 'git'), 0o755)
  const env = { ...process.env, ...gitEnv, PATH: bin, FAKE_LSOF: lsofOut, FAKE_IMAGES: dockerImages, FAKE_TAGGED: dockerTagged, FAKE_CONTAINERS: dockerContainers, FAKE_CALLS: calls }
  const runInventory = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env })
  return { root, repo, wt, temp, calls, runInventory, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('help names every long option the script reads', () => {
  const out = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' })
  assert.equal(out.status, 0)
  const source = readFileSync(script, 'utf8')
  const options = new Set([...source.matchAll(/'(--[a-z-]+)'/g)].map(m => m[1]).filter(o => !o.startsWith('--no-') && !['--all', '--filter', '--format', '--porcelain', '--untracked-files=all'].includes(o)))
  for (const option of options) assert.match(out.stdout, new RegExp('\\s' + option + '\\s'), option)
})

test('usage errors exit 2', () => {
  for (const args of [[], ['--repo'], ['--dir', '--json'], ['--bogus'], ['extra']]) {
    const out = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })
    assert.equal(out.status, 2, args.join(' '))
    assert.match(out.stderr, /usage:/)
  }
})

test('lists linked worktrees with changes, lock and the processes working in them', t => {
  const box = sandbox()
  t.after(box.cleanup)
  const out = box.runInventory('--repo', box.repo, '--json')
  assert.equal(out.status, 0, out.stderr)
  const [report] = JSON.parse(out.stdout).repos
  const byPath = Object.fromEntries(report.worktrees.map(w => [w.path, w]))
  assert.deepEqual(Object.keys(byPath).sort(), [box.wt('clean'), box.wt('dirty'), box.wt('locked')].sort())
  assert.equal(byPath[box.wt('clean')].changes, 0)
  assert.deepEqual(byPath[box.wt('clean')].inUse, [], 'a sibling path with the same prefix is not inside')
  assert.equal(byPath[box.wt('dirty')].changes, 2)
  assert.deepEqual(byPath[box.wt('dirty')].inUse, [42])
  assert.equal(byPath[box.wt('dirty')].branch, 'dirty-branch')
  assert.equal(byPath[box.wt('locked')].locked, 'kept')
  const branches = Object.fromEntries(report.branches.map(b => [b.name, b.worktree]))
  assert.deepEqual(branches, { 'clean-branch': box.wt('clean'), 'dirty-branch': box.wt('dirty'), 'locked-branch': box.wt('locked'), 'loose-branch': null, main: box.repo })
})

test('lists folder entries with age and use, and a missing folder', t => {
  const box = sandbox()
  t.after(box.cleanup)
  const missing = join(box.root, 'nope')
  const out = box.runInventory('--dir', box.temp, '--dir', missing, '--json')
  assert.equal(out.status, 0, out.stderr)
  const [temp, gone] = JSON.parse(out.stdout).dirs
  const byName = Object.fromEntries(temp.entries.map(e => [e.path.slice(box.temp.length + 1), e]))
  assert.equal(byName['old-task.Ab12Cd'].ageDays, 10)
  assert.deepEqual(byName['old-task.Ab12Cd'].inUse, [])
  assert.deepEqual(byName['busy-task.Ef34Gh'].inUse, [7])
  assert.equal(byName['note.txt'].type, 'file')
  assert.equal(byName['note.txt'].inUse, null)
  assert.deepEqual(gone, { dir: missing, error: 'missing', entries: [] })
})

test('lists tagged and dangling images and only the containers that are not running', t => {
  const box = sandbox()
  t.after(box.cleanup)
  const out = box.runInventory('--docker', '--json')
  assert.equal(out.status, 0, out.stderr)
  const { docker } = JSON.parse(out.stdout)
  assert.equal(docker.available, true)
  assert.deepEqual(docker.images, [
    { id: 'sha256:img2', name: 'own-build:ci', dangling: false, created: '2026-01-02 10:00:00 +0100 CET', size: '120MB', containers: '0' },
    { id: 'sha256:img1', name: null, dangling: true, created: '2026-01-01 10:00:00 +0100 CET', size: '3.99GB', containers: '1' },
  ])
  assert.deepEqual(docker.containers.map(c => [c.id, c.state]), [['c-created', 'created'], ['c-exited', 'exited']])
  const calls = readFileSync(box.calls, 'utf8')
  assert.match(calls, /^docker image ls --no-trunc --format json$/m)
  assert.match(calls, /docker image ls --filter dangling=true --no-trunc --format json/)
  assert.match(calls, /docker container ls --all --no-trunc --format json/)
  assert.doesNotMatch(calls, /\b(rm|prune)\b/)
})

test('without lsof and docker the use is unknown and docker is unavailable', t => {
  const box = sandbox({ fakes: false })
  t.after(box.cleanup)
  const out = box.runInventory('--repo', box.repo, '--dir', box.temp, '--docker', '--json')
  assert.equal(out.status, 0, out.stderr)
  const report = JSON.parse(out.stdout)
  assert.ok(report.repos[0].worktrees.every(w => w.inUse === null))
  assert.equal(report.dirs[0].entries.find(e => e.type === 'dir').inUse, null)
  assert.equal(report.docker.available, false)
  const textOut = box.runInventory('--repo', box.repo, '--docker')
  assert.match(textOut.stdout, /inUse=unknown/)
  assert.match(textOut.stdout, /docker: unavailable/)
})

test('--before names what is gone and what is new, and the listing changes nothing', t => {
  const box = sandbox()
  t.after(box.cleanup)
  const args = ['--repo', box.repo, '--dir', box.temp, '--docker']
  const first = box.runInventory(...args, '--json')
  assert.equal(first.status, 0, first.stderr)
  assert.equal(box.runInventory(...args, '--json').stdout, first.stdout, 'a second listing sees the same objects')
  const before = join(box.root, 'before.json')
  writeFileSync(before, first.stdout)
  git(box.repo, 'worktree', 'remove', box.wt('clean'))
  git(box.repo, 'branch', '-d', 'clean-branch')
  rmSync(join(box.temp, 'old-task.Ab12Cd'), { recursive: true })
  mkdirSync(join(box.temp, 'fresh.Zz99Yy'))
  const out = box.runInventory(...args, '--before', before)
  assert.equal(out.status, 0, out.stderr)
  const gone = out.stdout.split('gone since --before')[1].split('new since --before')[0]
  const added = out.stdout.split('new since --before')[1]
  assert.match(gone, /\(3\)/)
  assert.ok(gone.includes('worktree ' + box.wt('clean')))
  assert.ok(gone.includes('branch ' + box.repo + ' clean-branch'))
  assert.ok(gone.includes('entry ' + join(box.temp, 'old-task.Ab12Cd')))
  assert.match(added, /\(1\)/)
  assert.ok(added.includes('entry ' + join(box.temp, 'fresh.Zz99Yy')))
})

test('git status runs without optional locks, so it never takes index.lock in a worktree another session uses', t => {
  const box = sandbox()
  t.after(box.cleanup)
  const out = box.runInventory('--repo', box.repo, '--json')
  assert.equal(out.status, 0, out.stderr)
  const statusCalls = readFileSync(box.calls, 'utf8').split('\n').filter(line => / status /.test(line))
  assert.equal(statusCalls.length, 3)
  for (const call of statusCalls) assert.match(call, /^git --no-optional-locks -C /)
})

test('an entry or folder that cannot be read is listed with its error', t => {
  const box = sandbox()
  const shut = join(box.root, 'shut')
  const sealed = join(box.root, 'sealed')
  mkdirSync(join(shut, 'inner'), { recursive: true })
  mkdirSync(sealed)
  chmodSync(shut, 0o444)
  chmodSync(sealed, 0o000)
  t.after(() => { chmodSync(shut, 0o755); chmodSync(sealed, 0o755); box.cleanup() })
  const out = box.runInventory('--dir', shut, '--dir', sealed, '--json')
  assert.equal(out.status, 0, out.stderr)
  const [a, b] = JSON.parse(out.stdout).dirs
  assert.deepEqual(a, { dir: shut, entries: [{ path: join(shut, 'inner'), error: 'EACCES' }] })
  assert.deepEqual(b, { dir: sealed, error: 'EACCES', entries: [] })
  assert.match(box.runInventory('--dir', shut).stdout, /inner {2}error=EACCES/)
})

test('a listing that fails exits 1 with its message and no stack trace', t => {
  const box = sandbox()
  t.after(box.cleanup)
  for (const args of [['--repo', join(box.root, 'no-repo')], ['--dir', box.temp, '--before', join(box.root, 'no-before.json')]]) {
    const out = box.runInventory(...args)
    assert.equal(out.status, 1, args.join(' '))
    assert.doesNotMatch(out.stderr, /\n\s+at /)
    assert.notEqual(out.stderr.trim(), '')
  }
})
