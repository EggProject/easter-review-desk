#!/usr/bin/env node
// Turns a Claude Code session transcript into the source files of a session diary, and checks a written diary.
import { closeSync, existsSync, openSync, readdirSync, readSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import { join } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { fileURLToPath } from 'node:url'

export const USAGE = `Usage:
  extract.mjs --transcript <session.jsonl> --out <empty folder> [--since <ISO time>]
  extract.mjs check <diary.md | ->
  extract.mjs --help

--transcript  the session transcript; its subagents are read from <session>/subagents/ next to it
--out         an existing, empty folder: timeline.txt, qa.txt and subagent-reports.txt are written there
--since       keep only what happened at or after this time (a later part of a long session)
check         report every em dash, en dash, double hyphen and semicolon of a diary outside inline code and
              fenced blocks, with its line

Exit codes: 0 ok, 1 a source or a check failed, 2 usage error.`

const ZONE = 'Europe/Budapest'
const ASSISTANT_CUT = 1500
const REPORT_CUT = 4000
// Slash commands and harness notices are wrapped in these tags; pasted text is the user's own message.
const WRAPPED = /^\s*(?:<(?:command-|local-command-|task-notification|system-reminder)|\[Request interrupted)/

export const local = t => Number.isFinite(Date.parse(t))
  ? new Date(t).toLocaleString('sv-SE', { timeZone: ZONE }) : '?'
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)} [...]` : s)
const textOf = c => typeof c === 'string' ? c
  : Array.isArray(c) ? c.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n') : ''

// Read in 1 MB chunks, so a transcript of any size never becomes one string.
export function* fileLines(path) {
  const fd = openSync(path, 'r')
  const decoder = new StringDecoder('utf8')
  const buffer = Buffer.alloc(1 << 20)
  let carry = ''
  try {
    for (let n; (n = readSync(fd, buffer, 0, buffer.length, null)) > 0;) {
      const lines = (carry + decoder.write(buffer.subarray(0, n))).split('\n')
      carry = lines.pop()
      yield* lines.map(line => ({ line, last: false }))
    }
    carry += decoder.end()
    if (carry) yield { line: carry, last: true }
  } finally { closeSync(fd) }
}

// The user's own messages (typed, or queued while the agent worked), the assistant's messages,
// the questions with their answers and every subagent start, in time order.
export function readSession(input, sinceMs = -Infinity) {
  const entries = []
  const asked = new Map()
  const queued = []
  let invalid = 0
  const add = (time, kind, text) => { if (Date.parse(time) >= sinceMs) entries.push({ time, kind, text }) }
  for (const { line, last } of input) {
    if (!line.trim()) continue
    let row
    // A running session may end in a half-written line.
    try { row = JSON.parse(line) } catch { if (!last) invalid++; continue }
    if (!row || typeof row !== 'object' || row.isSidechain) continue
    const a = row.attachment
    if (row.type === 'attachment' && a?.type === 'queued_command' && a.origin?.kind === 'human' &&
        typeof a.prompt === 'string' && a.prompt.trim() && !WRAPPED.test(a.prompt)) {
      queued.push({ time: row.timestamp ?? a.timestamp, text: a.prompt })
      continue
    }
    const content = row.message?.content
    if (row.type === 'assistant' && Array.isArray(content)) {
      for (const b of content) {
        if (b?.type === 'text' && b.text.trim()) add(row.timestamp, 'ASSISTANT', cut(b.text, ASSISTANT_CUT))
        if (b?.type === 'tool_use' && b.name === 'AskUserQuestion' && Array.isArray(b.input?.questions)) asked.set(b.id, b.input.questions)
        if (b?.type === 'tool_use' && b.name === 'Agent') {
          add(row.timestamp, 'AGENT START', `${b.input?.subagent_type ?? b.input?.model ?? 'default'} ${b.input?.effort ?? ''}: ${b.input?.description ?? ''}`)
        }
      }
    }
    if (row.type !== 'user') continue
    if (Array.isArray(content)) {
      for (const b of content) {
        if (b?.type !== 'tool_result' || !asked.has(b.tool_use_id)) continue
        const answers = row.toolUseResult?.answers ?? {}
        for (const q of asked.get(b.tool_use_id)) {
          const options = (q.options ?? []).map(o => `${o.label}: ${o.description}`).join(' | ')
          // A rejected question: an error tool_result, whatever the rejection text is.
          const rejected = b.is_error
          const answer = rejected ? `REJECTED: ${cut(textOf(b.content), ASSISTANT_CUT)}` : answers[q.question] ?? '(no answer)'
          add(row.timestamp, 'QUESTION', `${q.question}\nOPTIONS: ${options}\nANSWER: ${answer}`)
        }
        asked.delete(b.tool_use_id)
      }
    }
    // A skill body or a hook text is a user row without a human origin.
    if (row.isMeta || row.isCompactSummary || row.origin?.kind !== 'human') continue
    if (Array.isArray(content) && content.some(b => b?.type === 'tool_result')) continue
    const text = textOf(content)
    if (text.trim() && !WRAPPED.test(text)) add(row.timestamp, 'USER', text)
  }
  // A queued message is also written as a user row once the agent takes it; keep one.
  const typed = entries.filter(e => e.kind === 'USER')
  for (const q of queued) {
    if (!typed.some(e => e.text === q.text && Date.parse(e.time) >= Date.parse(q.time))) add(q.time, 'USER', q.text)
  }
  entries.sort((x, y) => Date.parse(x.time) - Date.parse(y.time))
  return { entries, invalid }
}

// The first line of each subagent's brief and its final report: the last SubagentHandback
// message, or the last assistant text when there is none or it is empty.
export function readSubagents(folder, sinceMs = -Infinity) {
  if (!existsSync(folder)) return []
  const reports = []
  for (const name of readdirSync(folder).filter(n => n.endsWith('.jsonl')).sort()) {
    let start, brief, handback, text
    for (const { line } of fileLines(join(folder, name))) {
      let row
      try { row = JSON.parse(line) } catch { continue }
      start ??= row?.timestamp
      if (row?.type === 'user' && brief === undefined) {
        const t = textOf(row.message?.content)
        // A fork subagent opens with a fork-boilerplate; its brief line is the directive after it.
        brief = t.startsWith('<fork-boilerplate>')
          ? (t.split('</fork-boilerplate>')[1] ?? '').split('\n').find(l => l.trim()) ?? ''
          : t.split('\n')[0]
      }
      if (row?.type === 'assistant') {
        for (const b of Array.isArray(row.message?.content) ? row.message.content : []) {
          if (b?.type === 'tool_use' && b.name === 'SubagentHandback' && typeof b.input?.message === 'string' && b.input.message.trim()) handback = b.input.message
        }
        const t = textOf(row.message?.content)
        if (t.trim()) text = t
      }
    }
    const report = handback ?? text ?? '(no report)'
    if (Date.parse(start) >= sinceMs) reports.push({ name, start, brief: brief ?? '', report })
  }
  return reports
}

// Inline code spans and fenced code blocks are code, not prose: the check skips them.
// A standalone --- is a frontmatter delimiter or a horizontal rule, not a dash.
export function check(text) {
  const findings = []
  let fenced = false
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) { fenced = !fenced; return }
    if (fenced) return
    if (/^---\s*$/.test(line)) return
    const prose = line.replace(/`[^`]*`/g, '')
    for (const [re, what] of [[/—/, 'em dash'], [/–/, 'en dash'], [/--/, 'double hyphen as a dash'], [/;/, 'semicolon']]) {
      if (re.test(prose)) findings.push(`line ${i + 1}: ${what}`)
    }
  })
  return findings
}

function main(argv) {
  if (argv[0] === '--help') { console.log(USAGE); return 0 }
  if (argv[0] === 'check') {
    if (argv.length !== 2) { console.error(USAGE); return 2 }
    let text
    try { text = readFileSync(argv[1] === '-' ? 0 : argv[1], 'utf8') } catch (e) { console.error(`cannot read ${argv[1]}: ${e.code ?? e.message}`); return 1 }
    const findings = check(text)
    for (const f of findings) console.log(f)
    console.log(`check: ${findings.length} finding(s)`)
    return findings.length ? 1 : 0
  }
  const opt = {}
  for (let i = 0; i < argv.length; i += 2) {
    const [key, value] = [argv[i], argv[i + 1]]
    if (!['--transcript', '--out', '--since'].includes(key) || value === undefined) { console.error(USAGE); return 2 }
    opt[key.slice(2)] = value
  }
  if (!opt.transcript || !opt.out) { console.error(USAGE); return 2 }
  const sinceMs = opt.since === undefined ? -Infinity : Date.parse(opt.since)
  if (Number.isNaN(sinceMs)) { console.error(`not a time: ${opt.since}`); return 2 }
  try {
    if (!statSync(opt.transcript).isFile()) throw Object.assign(new Error('not a file'), { code: 'ENOTFILE' })
    if (!statSync(opt.out).isDirectory()) throw Object.assign(new Error('not a folder'), { code: 'ENOTDIR' })
  } catch (e) { console.error(`missing source: ${e.path ?? opt.transcript} (${e.code ?? e.message})`); return 1 }
  if (readdirSync(opt.out).length) { console.error(`not empty: ${opt.out}`); return 1 }
  const { entries, invalid } = readSession(fileLines(opt.transcript), sinceMs)
  const reports = readSubagents(join(opt.transcript.replace(/\.jsonl$/, ''), 'subagents'), sinceMs)
  const show = e => `[${local(e.time)}] ${e.kind}: ${e.text}`
  writeFileSync(join(opt.out, 'timeline.txt'), entries.map(show).join('\n\n') + '\n')
  writeFileSync(join(opt.out, 'qa.txt'), entries.filter(e => e.kind === 'QUESTION').map(show).join('\n\n') + '\n')
  writeFileSync(join(opt.out, 'subagent-reports.txt'), reports.map(r =>
    `=== ${r.name}, started ${local(r.start)}\nBRIEF: ${r.brief}\nREPORT:\n${cut(r.report, REPORT_CUT)}`).join('\n\n') + '\n')
  const count = kind => entries.filter(e => e.kind === kind).length
  // An empty timeline is a format change or a wrong file, never a quiet session.
  if (!count('USER')) { console.error(`no user message in ${opt.transcript}; the transcript format may have changed`); return 1 }
  console.log(`${count('USER')} user messages, ${count('QUESTION')} questions, ${count('ASSISTANT')} assistant messages, ${reports.length} subagents`)
  if (invalid) console.error(`${invalid} invalid line(s) skipped`)
  if (entries.length) console.log(`from ${local(entries[0].time)} to ${local(entries.at(-1).time)}`)
  console.log(opt.out)
  return 0
}

// The harness loads a skill through a folder link, so the called path and the module path differ until both are resolved.
const invoked = process.argv[1] ? (() => { try { return realpathSync(process.argv[1]) } catch { return null } })() : null
if (invoked && invoked === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2))
