import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { USAGE, check, readSession, readSubagents } from '../extract.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'extract.mjs')
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
const fresh = () => mkdtempSync(join(tmpdir(), 'session-diary-test-'))
const lines = rows => rows.map(r => ({ line: typeof r === 'string' ? r : JSON.stringify(r), last: false }))
const human = (t, text) => ({ type: 'user', timestamp: t, origin: { kind: 'human' }, message: { content: text } })

const SESSION = [
  human('2026-11-21T10:00:00Z', 'írj egy skillt'),
  { type: 'user', timestamp: '2026-11-21T10:00:01Z', isMeta: true, message: { content: [{ type: 'text', text: 'Base directory for this skill: /x' }] } },
  { type: 'user', timestamp: '2026-11-21T10:00:02Z', message: { content: 'hook text without an origin' } },
  human('2026-11-21T10:00:03Z', '<command-name>/review</command-name>'),
  human('2026-11-21T10:00:04Z', '[Request interrupted by user]'),
  { type: 'user', timestamp: '2026-11-21T10:00:05Z', isCompactSummary: true, origin: { kind: 'human' }, message: { content: 'summary' } },
  { type: 'assistant', timestamp: '2026-11-21T10:01:00Z', isSidechain: true, message: { content: [{ type: 'text', text: 'sidechain' }] } },
  { type: 'assistant', timestamp: '2026-11-21T10:02:00Z', message: { content: [
    { type: 'text', text: 'x'.repeat(1600) },
    { type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Mehet?', options: [{ label: 'Igen', description: 'merge' }] }] } },
    { type: 'tool_use', id: 'a1', name: 'Agent', input: { subagent_type: 'reviewer', effort: 'high', description: 'fact review' } },
  ] } },
  { type: 'user', timestamp: '2026-11-21T10:03:00Z', origin: { kind: 'human' }, toolUseResult: { answers: { 'Mehet?': 'Igen' } },
    message: { content: [{ type: 'tool_result', tool_use_id: 'q1', content: 'answered' }] } },
  { type: 'attachment', timestamp: '2026-11-21T10:04:00Z', attachment: { type: 'queued_command', origin: { kind: 'human' }, prompt: 'közben írtam' } },
  { type: 'attachment', timestamp: '2026-11-21T10:04:30Z', attachment: { type: 'queued_command', origin: { kind: 'human' }, prompt: 'később is megjött' } },
  human('2026-11-21T10:05:00Z', 'később is megjött'),
  { type: 'attachment', timestamp: '2026-11-21T10:06:00Z', attachment: { type: 'queued_command', origin: { kind: 'task-notification' }, prompt: 'agent done' } },
  '{"half": ',
]

test('the timeline keeps the user, the assistant, the answered questions and the subagent starts, and drops the rest', () => {
  const { entries, invalid } = readSession(lines(SESSION))
  assert.equal(invalid, 1)
  assert.deepEqual(entries.map(e => e.kind), ['USER', 'ASSISTANT', 'AGENT START', 'QUESTION', 'USER', 'USER'])
  assert.deepEqual(entries.filter(e => e.kind === 'USER').map(e => e.text), ['írj egy skillt', 'közben írtam', 'később is megjött'])
  assert.equal(entries[1].text, `${'x'.repeat(1500)} [...]`)
  assert.equal(entries[2].text, 'reviewer high: fact review')
  assert.equal(entries[3].text, 'Mehet?\nOPTIONS: Igen: merge\nANSWER: Igen')
})

test('--since keeps only what happened at or after it', () => {
  const { entries } = readSession(lines(SESSION), Date.parse('2026-11-21T10:03:00Z'))
  assert.deepEqual(entries.map(e => e.kind), ['QUESTION', 'USER', 'USER'])
})

test('a rejected question is answered with REJECTED and the tool result text', () => {
  const long = 'y'.repeat(1600)
  const rows = [
    { type: 'assistant', timestamp: '2026-11-21T10:02:00Z', message: { content: [
      { type: 'tool_use', id: 'q2', name: 'AskUserQuestion', input: { questions: [{ question: 'Melyik?', options: [{ label: 'A', description: 'first' }] }] } },
    ] } },
    { type: 'user', timestamp: '2026-11-21T10:03:00Z', toolUseResult: 'Error: The user does not want to proceed with this tool use.',
      message: { content: [{ type: 'tool_result', tool_use_id: 'q2', is_error: true, content: 'The user wants to clarify these questions.' }] } },
    { type: 'assistant', timestamp: '2026-11-21T10:04:00Z', message: { content: [
      { type: 'tool_use', id: 'q3', name: 'AskUserQuestion', input: { questions: [{ question: 'Hosszú?', options: [{ label: 'B', description: 'second' }] }] } },
    ] } },
    { type: 'user', timestamp: '2026-11-21T10:05:00Z', toolUseResult: 'Error: rejected.',
      message: { content: [{ type: 'tool_result', tool_use_id: 'q3', is_error: true, content: long }] } },
    { type: 'assistant', timestamp: '2026-11-21T10:06:00Z', message: { content: [
      { type: 'tool_use', id: 'q4', name: 'AskUserQuestion', input: { questions: [{ question: 'Mégis?', options: [{ label: 'C', description: 'third' }] }] } },
    ] } },
    { type: 'user', timestamp: '2026-11-21T10:07:00Z', toolUseResult: 'User rejected tool use',
      message: { content: [{ type: 'tool_result', tool_use_id: 'q4', is_error: true,
        content: 'The user does not want to proceed with this tool use.' }] } },
  ]
  const { entries } = readSession(lines(rows))
  assert.deepEqual(entries.filter(e => e.kind === 'QUESTION').map(e => e.text), [
    'Melyik?\nOPTIONS: A: first\nANSWER: REJECTED: The user wants to clarify these questions.',
    `Hosszú?\nOPTIONS: B: second\nANSWER: REJECTED: ${long.slice(0, 1500)} [...]`,
    'Mégis?\nOPTIONS: C: third\nANSWER: REJECTED: The user does not want to proceed with this tool use.',
  ])
})

test('the subagent report is the last SubagentHandback message, or the last assistant text without one', t => {
  const dir = fresh()
  t.after(() => rmSync(dir, { recursive: true }))
  const rows = [
    { type: 'user', timestamp: '2026-11-21T10:00:00Z', message: { content: 'fix the review findings' } },
    { type: 'assistant', timestamp: '2026-11-21T10:00:10Z', message: { content: [
      { type: 'thinking', thinking: 'plan' },
      { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/x' } },
    ] } },
    { type: 'assistant', timestamp: '2026-11-21T10:00:20Z', message: { content: [{ type: 'text', text: 'preamble, not the report' }] } },
    { type: 'assistant', timestamp: '2026-11-21T10:00:30Z', message: { content: [
      { type: 'text', text: 'handing back' },
      { type: 'tool_use', id: 't2', name: 'SubagentHandback', input: { message: 'status: done\ncommits: 2' } },
    ] } },
  ]
  const write = (name, rs) => writeFileSync(join(dir, name), rs.map(r => JSON.stringify(r)).join('\n'))
  write('agent-handback.jsonl', rows)
  write('agent-empty.jsonl', [...rows.slice(0, -1), { type: 'assistant', timestamp: '2026-11-21T10:00:40Z', message: { content: [
    { type: 'tool_use', id: 't3', name: 'SubagentHandback', input: { message: '' } },
  ] } }])
  const reports = readSubagents(dir)
  assert.equal(reports.find(r => r.name === 'agent-handback.jsonl').report, 'status: done\ncommits: 2')
  assert.equal(reports.find(r => r.name === 'agent-empty.jsonl').report, 'preamble, not the report')
})

test('a fork subagent brief is its directive line, the first non-empty line after the fork-boilerplate', t => {
  const dir = fresh()
  t.after(() => rmSync(dir, { recursive: true }))
  const brief = '<fork-boilerplate>\nYou are a worker fork. Execute one directive, then stop.\n</fork-boilerplate>\n\nYour directive: save the sources and upload them.\n'
  writeFileSync(join(dir, 'agent-fork.jsonl'), [
    { type: 'fork-context-ref', agentId: 'f', parentSessionId: 'p', contextLength: 1000 },
    { type: 'user', timestamp: '2026-11-21T10:00:00Z', message: { content: [{ type: 'text', text: brief }] } },
    { type: 'assistant', timestamp: '2026-11-21T10:01:00Z', message: { content: [
      { type: 'tool_use', id: 'h1', name: 'SubagentHandback', input: { message: 'status: done' } },
    ] } },
  ].map(r => JSON.stringify(r)).join('\n'))
  const [report] = readSubagents(dir)
  assert.equal(report.start, '2026-11-21T10:00:00Z')
  assert.equal(report.brief, 'Your directive: save the sources and upload them.')
  assert.equal(report.report, 'status: done')
})

test('the command writes the three files with Budapest times and reads the subagents next to the transcript', t => {
  const dir = fresh()
  t.after(() => rmSync(dir, { recursive: true }))
  const transcript = join(dir, 's1.jsonl')
  // A broken line inside the file is counted, the half-written last line of a running session is not.
  writeFileSync(transcript, [...SESSION.slice(0, -1).map(r => JSON.stringify(r)), 'not json', SESSION.at(-1)].join('\n'))
  mkdirSync(join(dir, 's1', 'subagents'), { recursive: true })
  writeFileSync(join(dir, 's1', 'subagents', 'agent-a.jsonl'), [
    { type: 'user', timestamp: '2026-11-21T10:02:30Z', message: { content: '# fact review: check the list\nmore' } },
    { type: 'assistant', timestamp: '2026-11-21T10:02:40Z', message: { content: [{ type: 'text', text: 'first' }] } },
    { type: 'assistant', timestamp: '2026-11-21T10:02:50Z', message: { content: [{ type: 'text', text: 'status: done' }] } },
  ].map(r => JSON.stringify(r)).join('\n'))
  writeFileSync(join(dir, 's1', 'subagents', 'agent-a.meta.json'), '{}')
  const out = join(dir, 'out')
  mkdirSync(out)
  const r = run('--transcript', transcript, '--out', out)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^3 user messages, 1 questions, 1 assistant messages, 1 subagents\nfrom 2026-11-21 11:00:00 to 2026-11-21 11:05:00\n/)
  assert.match(r.stderr, /1 invalid line\(s\) skipped/)
  assert.deepEqual(readdirSync(out).sort(), ['qa.txt', 'subagent-reports.txt', 'timeline.txt'])
  assert.match(readFileSync(join(out, 'timeline.txt'), 'utf8'), /^\[2026-11-21 11:00:00\] USER: írj egy skillt\n/)
  assert.equal(readFileSync(join(out, 'qa.txt'), 'utf8'), '[2026-11-21 11:03:00] QUESTION: Mehet?\nOPTIONS: Igen: merge\nANSWER: Igen\n')
  assert.equal(readFileSync(join(out, 'subagent-reports.txt'), 'utf8'),
    '=== agent-a.jsonl, started 2026-11-21 11:02:30\nBRIEF: # fact review: check the list\nREPORT:\nstatus: done\n')
})

test('the command runs when it is called through a linked skill folder, as the harness loads it', t => {
  const dir = fresh()
  t.after(() => rmSync(dir, { recursive: true }))
  // The harness loads a skill through a folder link, so argv[1] is the link path, not the real one.
  symlinkSync(dirname(dirname(SCRIPT)), join(dir, 'linked-skill'))
  const r = spawnSync(process.execPath, [join(dir, 'linked-skill', 'scripts', 'extract.mjs'), '--help'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), USAGE)
})

test('the command fails on a wrong call, a missing source, a used folder and a transcript without user messages', t => {
  const dir = fresh()
  t.after(() => rmSync(dir, { recursive: true }))
  const transcript = join(dir, 's.jsonl')
  writeFileSync(transcript, JSON.stringify(human('2026-11-21T10:00:00Z', 'szia')))
  const empty = () => { const o = join(dir, `o${Math.random()}`); mkdirSync(o); return o }
  assert.equal(run().status, 2)
  assert.equal(run('--transcript', transcript).status, 2)
  assert.equal(run('--transcript', transcript, '--out', empty(), '--bogus', 'x').status, 2)
  assert.equal(run('--transcript', transcript, '--out', empty(), '--since', 'yesterday').status, 2)
  assert.equal(run('--transcript', join(dir, 'none.jsonl'), '--out', empty()).status, 1)
  assert.equal(run('--transcript', transcript, '--out', join(dir, 'none')).status, 1)
  const used = empty()
  writeFileSync(join(used, 'x'), '')
  assert.equal(run('--transcript', transcript, '--out', used).status, 1)
  const silent = join(dir, 'silent.jsonl')
  writeFileSync(silent, JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:00:00Z', message: { content: 'no origin' } }))
  const r = run('--transcript', silent, '--out', empty())
  assert.equal(r.status, 1)
  assert.match(r.stderr, /no user message/)
})

test('check reports each forbidden character with its line, skips code and passes a clean diary', t => {
  assert.deepEqual(check('---\nname: napló\n---\n# Napló\nok, rendben\nhiba — itt\na – b\nx -- y\nelső; második\n`--since` marad\nszó--másik\n`kód; --x`\n```\nzárt; --kód\n```'),
    ['line 6: em dash', 'line 7: en dash', 'line 8: double hyphen as a dash', 'line 9: semicolon',
      'line 11: double hyphen as a dash'])
  const dir = fresh()
  t.after(() => rmSync(dir, { recursive: true }))
  writeFileSync(join(dir, 'clean.md'), '# Napló\n\n- 7-21 s, `--since`\n')
  assert.equal(run('check', join(dir, 'clean.md')).status, 0)
  const bad = spawnSync(process.execPath, [SCRIPT, 'check', '-'], { input: 'a; b\n', encoding: 'utf8' })
  assert.equal(bad.status, 1)
  assert.match(bad.stdout, /^line 1: semicolon\ncheck: 1 finding\(s\)\n$/)
  assert.equal(run('check').status, 2)
  assert.equal(run('check', join(dir, 'none.md')).status, 1)
})

test('help names every long option and command the script reads', () => {
  const r = run('--help')
  assert.equal(r.status, 0)
  const source = readFileSync(SCRIPT, 'utf8')
  const options = [...new Set(source.match(/'--[a-z]+'/g).map(o => o.slice(1, -1)))]
  assert.deepEqual(options.sort(), ['--help', '--out', '--since', '--transcript'])
  for (const o of [...options, 'check']) assert.ok(r.stdout.includes(o), o)
  assert.equal(r.stdout.trim(), USAGE)
})
