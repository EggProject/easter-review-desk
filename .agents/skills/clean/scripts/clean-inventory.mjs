#!/usr/bin/env node
// Read-only inventory of the leftovers an agent may have to clean up: linked
// worktrees and local branches of the given repositories, the entries of the
// given folders, and the Docker objects that are not in use. It never deletes
// anything: the agent decides what is its own and removes it by exact name.
import { spawnSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const usage = `usage: node scripts/clean-inventory.mjs [options]
  --repo <checkout>   list the linked worktrees and local branches of this repository, repeatable
  --dir <folder>      list the entries of this folder (temp folder, scratchpad), repeatable
  --docker            list Docker images, dangling ones marked, and containers that are not running
  --before <file>     compare with an earlier --json output: print what is gone and what is new
  --json              print structured output
  --help              show this help
A leading ~ in a path means the home directory. Exit codes: 0 listed, 1 a listing failed, 2 usage error.
`

const DAY_MS = 86_400_000

function parseArgs(args) {
  const opt = { repos: [], dirs: [], docker: false, json: false, help: false }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--help' || a === '-h') opt.help = true
    else if (a === '--docker') opt.docker = true
    else if (a === '--json') opt.json = true
    else if (a === '--repo' || a === '--dir' || a === '--before') {
      const value = args[++i]
      if (!value || value.startsWith('--')) throw new Error(`${a} requires a value`)
      if (a === '--repo') opt.repos.push(expand(value))
      else if (a === '--dir') opt.dirs.push(expand(value))
      else opt.before = expand(value)
    } else throw new Error(`unknown argument: ${a}`)
  }
  if (!opt.help && !opt.repos.length && !opt.dirs.length && !opt.docker) throw new Error('nothing to list: give --repo, --dir or --docker')
  return opt
}

function expand(path) {
  return path === '~' ? homedir() : path.startsWith('~/') ? join(homedir(), path.slice(2)) : path
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.error) return { missing: result.error.code === 'ENOENT', status: null, stdout: '', stderr: String(result.error.message) }
  return { missing: false, status: result.status, stdout: result.stdout, stderr: result.stderr }
}

function real(path) {
  try { return realpathSync(path) } catch { return path }
}

// Working directories of every process the user can see; null when lsof is not available.
function processDirectories() {
  const out = run('lsof', ['-n', '-w', '-d', 'cwd', '-Fpn'])
  if (out.missing || (!out.stdout && out.status !== 0)) return null
  const dirs = []
  let pid = null
  for (const line of out.stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && pid !== null) dirs.push({ pid, dir: line.slice(1) })
  }
  return dirs
}

function usersOf(path, dirs) {
  if (dirs === null) return null
  const target = real(path)
  return [...new Set(dirs.filter(d => d.dir === target || d.dir.startsWith(target + '/')).map(d => d.pid))].sort((x, y) => x - y)
}

function worktrees(repo, dirs) {
  const out = run('git', ['-C', repo, 'worktree', 'list', '--porcelain', '-z'])
  if (out.status !== 0) throw new Error(`git worktree list failed in ${repo}: ${out.stderr.trim()}`)
  const records = []
  let current = null
  for (const field of out.stdout.split('\0')) {
    if (field === '') { if (current) records.push(current); current = null; continue }
    const space = field.indexOf(' ')
    const label = space === -1 ? field : field.slice(0, space)
    const value = space === -1 ? true : field.slice(space + 1)
    if (label === 'worktree') current = { path: value, branch: null, head: null, detached: false, locked: false, prunable: false }
    else if (!current) continue
    else if (label === 'HEAD') current.head = value
    else if (label === 'branch') current.branch = String(value).replace(/^refs\/heads\//, '')
    else if (label === 'detached') current.detached = true
    else if (label === 'locked') current.locked = value
    else if (label === 'prunable') current.prunable = value
    else if (label === 'bare') current.bare = true
  }
  if (current) records.push(current)
  // The first record is the main worktree, which git worktree remove cannot remove.
  return records.slice(1).map(w => ({ ...w, changes: w.prunable ? null : changes(w.path), inUse: usersOf(w.path, dirs) }))
}

function changes(path) {
  // Without --no-optional-locks, status may take index.lock to refresh the index, which can
  // make a git command of another session working in that worktree fail.
  const out = run('git', ['--no-optional-locks', '-C', path, 'status', '--porcelain', '--untracked-files=all'])
  return out.status === 0 ? out.stdout.split('\n').filter(Boolean).length : null
}

function branches(repo) {
  const out = run('git', ['-C', repo, 'for-each-ref', '--format=%(refname:short)%00%(worktreepath)', 'refs/heads'])
  if (out.status !== 0) throw new Error(`git for-each-ref failed in ${repo}: ${out.stderr.trim()}`)
  return out.stdout.split('\n').filter(Boolean).map(line => {
    const [name, worktree] = line.split('\0')
    return { name, worktree: worktree || null }
  })
}

// An entry that cannot be read, or that another session removes meanwhile, is listed with
// its error instead of ending the listing.
function entries(dir, dirs, now) {
  let names
  try { names = readdirSync(dir).sort() } catch (error) { return { dir, error: error.code === 'ENOENT' ? 'missing' : error.code, entries: [] } }
  return {
    dir,
    entries: names.map(name => {
      const path = join(dir, name)
      let stat
      try { stat = lstatSync(path) } catch (error) { return { path, error: error.code } }
      const type = stat.isSymbolicLink() ? 'link' : stat.isDirectory() ? 'dir' : 'file'
      return { path, type, modified: stat.mtime.toISOString(), ageDays: Math.floor((now - stat.mtimeMs) / DAY_MS), inUse: type === 'dir' ? usersOf(path, dirs) : null }
    }),
  }
}

function jsonLines(text) {
  return text.split('\n').filter(Boolean).map(line => JSON.parse(line))
}

// docker image ls hides dangling images by default, and --all would add intermediate layers,
// so the tagged and the dangling images are two listings.
function docker() {
  const tagged = run('docker', ['image', 'ls', '--no-trunc', '--format', 'json'])
  if (tagged.missing || tagged.status !== 0) return { available: false, reason: tagged.stderr.trim(), images: [], containers: [] }
  const dangling = run('docker', ['image', 'ls', '--filter', 'dangling=true', '--no-trunc', '--format', 'json'])
  if (dangling.status !== 0) return { available: false, reason: dangling.stderr.trim(), images: [], containers: [] }
  const containers = run('docker', ['container', 'ls', '--all', '--no-trunc', '--format', 'json'])
  if (containers.status !== 0) return { available: false, reason: containers.stderr.trim(), images: [], containers: [] }
  const image = isDangling => i => ({ id: i.ID, name: isDangling ? null : `${i.Repository}:${i.Tag}`, dangling: isDangling, created: i.CreatedAt, size: i.Size, containers: i.Containers })
  return {
    available: true,
    images: [...jsonLines(tagged.stdout).map(image(false)), ...jsonLines(dangling.stdout).map(image(true))],
    containers: jsonLines(containers.stdout).filter(c => c.State !== 'running').map(c => ({ id: c.ID, name: c.Names, state: c.State, created: c.CreatedAt, image: c.Image })),
  }
}

// One key per listed object, so two inventories can be compared.
function keys(report) {
  const list = []
  for (const r of report.repos) {
    for (const w of r.worktrees) list.push(`worktree ${w.path}`)
    for (const b of r.branches) list.push(`branch ${r.repo} ${b.name}`)
  }
  for (const d of report.dirs) for (const e of d.entries) list.push(`entry ${e.path}`)
  if (report.docker) {
    for (const i of report.docker.images) list.push(i.dangling ? `image ${i.id}` : `image ${i.id} ${i.name}`)
    for (const c of report.docker.containers) list.push(`container ${c.id}`)
  }
  return list
}

function compare(before, after) {
  const was = new Set(keys(before))
  const now = new Set(keys(after))
  return { gone: [...was].filter(k => !now.has(k)), added: [...now].filter(k => !was.has(k)) }
}

function users(list) {
  return list === null ? 'unknown' : list.length ? list.join(',') : 'no'
}

function text(report) {
  const lines = []
  for (const r of report.repos) {
    lines.push(`worktrees of ${r.repo} (${r.worktrees.length})`)
    for (const w of r.worktrees) lines.push(`  ${w.path}  branch=${w.branch ?? 'detached'} changes=${w.changes ?? 'unknown'} locked=${w.locked ? 'yes' : 'no'} prunable=${w.prunable ? 'yes' : 'no'} inUse=${users(w.inUse)}`)
    lines.push(`branches of ${r.repo} (${r.branches.length})`)
    for (const b of r.branches) lines.push(`  ${b.name}  worktree=${b.worktree ?? '-'}`)
  }
  for (const d of report.dirs) {
    lines.push(`entries of ${d.dir} (${d.error ?? d.entries.length})`)
    for (const e of d.entries) lines.push(e.error ? `  ${e.path}  error=${e.error}` : `  ${e.path}  type=${e.type} ageDays=${e.ageDays} inUse=${e.type === 'dir' ? users(e.inUse) : '-'}`)
  }
  if (report.docker) {
    if (!report.docker.available) lines.push(`docker: unavailable (${report.docker.reason})`)
    else {
      lines.push(`docker images (${report.docker.images.length})`)
      for (const i of report.docker.images) lines.push(`  ${i.id}  name=${i.name ?? '-'} dangling=${i.dangling ? 'yes' : 'no'} created=${i.created} size=${i.size} containers=${i.containers}`)
      lines.push(`docker containers not running (${report.docker.containers.length})`)
      for (const c of report.docker.containers) lines.push(`  ${c.id}  name=${c.name} state=${c.state} created=${c.created} image=${c.image}`)
    }
  }
  if (report.compare) {
    lines.push(`gone since --before (${report.compare.gone.length})`, ...report.compare.gone.map(k => `  ${k}`))
    lines.push(`new since --before (${report.compare.added.length})`, ...report.compare.added.map(k => `  ${k}`))
  }
  return lines.join('\n')
}

function main() {
  let opt
  try { opt = parseArgs(process.argv.slice(2)) } catch (error) {
    process.stderr.write(`${error.message}\n${usage}`)
    process.exit(2)
  }
  if (opt.help) { process.stdout.write(usage); return }
  try { list(opt) } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exit(1)
  }
}

function list(opt) {
  const before = opt.before ? JSON.parse(readFileSync(opt.before, 'utf8')) : null
  const dirs = processDirectories()
  const now = Date.now()
  const report = {
    repos: opt.repos.map(repo => ({ repo, worktrees: worktrees(repo, dirs), branches: branches(repo) })),
    dirs: opt.dirs.map(dir => entries(dir, dirs, now)),
    docker: opt.docker ? docker() : null,
  }
  if (before) report.compare = compare(before, report)
  process.stdout.write((opt.json ? JSON.stringify(report, null, 2) : text(report)) + '\n')
}

main()
