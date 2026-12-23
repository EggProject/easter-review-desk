#!/usr/bin/env node
// ci-lint: checks GitHub Actions workflows against the ci-workflows skill.
//   draft-if         every job's if: skips a draft pull request
//   timeout          every job that runs steps sets timeout-minutes
//   macos            no job runs on macOS, neither in runs-on nor in its matrix
//   upload-overwrite every actions/upload-artifact step sets overwrite: true
//   upload-name      an upload name has no run_attempt, is unique in the run,
//                    and carries the matrix values in a matrix job
// YAML is read with the pinned npm yaml package through npx, so the repository needs
// no package.json. --strict is required: without it a broken file prints an error
// but still exits 0 with partial JSON.
// Usage: node scripts/ci-lint.mjs [<file|dir>...] [--json]   (default: .github/workflows)
// Exit: 0 clean, 1 findings, 2 usage, read or parse error, or npx could not run yaml.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const TOOL = 'yaml@2.9.1';

const USAGE = 'usage: node scripts/ci-lint.mjs [<file|dir>...] [--json] [--help]\n';
function fail(message) { process.stderr.write(`ci-lint: ${message}\n`); process.exit(2); }

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) { process.stdout.write(USAGE); process.exit(0); }
const json = args.includes('--json');
const unknown = args.find(a => a.startsWith('-') && a !== '--json');
if (unknown) fail(`unknown option: ${unknown}\n${USAGE}`);
const targets = args.filter(a => !a.startsWith('-'));

function files(target) {
  let stat;
  try { stat = statSync(target); } catch (error) { fail(`cannot read ${target}: ${error.message}`); }
  if (!stat.isDirectory()) return [target];
  return readdirSync(target).filter(name => /\.ya?ml$/.test(name)).sort().map(name => join(target, name));
}

function load(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (error) { fail(`cannot read ${file}: ${error.message}`); }
  try {
    return JSON.parse(execFileSync('npx', ['--yes', TOOL, '--json', '--single', '--strict'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, npm_config_ignore_scripts: 'true' } }));
  } catch (error) {
    if (error.code === 'ENOENT') fail('npx is not installed');
    const stderr = String(error.stderr || error.message);
    // The yaml CLI names its own errors (YAMLParseError and kin); anything else is npx failing.
    const parseError = /YAML\w*Error[^\n]*/.exec(stderr);
    if (parseError) fail(`cannot parse ${file}: ${parseError[0]}`);
    fail(`could not run npx ${TOOL}: ${stderr.trim().split('\n').slice(-3).join(' ')}`);
  }
}

const mentionsMacos = value => typeof value === 'string' ? /macos/i.test(value)
  : value !== null && typeof value === 'object' && Object.values(value).some(mentionsMacos);

function lint(file, workflow) {
  const findings = [], uploadNames = new Map();
  const report = (job, rule, message) => findings.push({ file, job, rule, message });
  const jobs = workflow?.jobs;
  if (!jobs || typeof jobs !== 'object') { report('', 'jobs', 'the workflow has no jobs map'); return findings; }
  // A draft exists only for a pull request, so only a pull_request workflow needs the draft if:.
  const on = workflow.on, triggers = typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on ?? {});
  const onPullRequest = triggers.includes('pull_request') || triggers.includes('pull_request_target');
  for (const [id, job] of Object.entries(jobs)) {
    if (onPullRequest && !String(job?.if ?? '').replace(/\s+/g, '').includes('!github.event.pull_request.draft')) report(id, 'draft-if', 'if: must skip a draft (!github.event.pull_request.draft)');
    // A job that calls a reusable workflow has no runner and cannot set timeout-minutes.
    if (job?.uses) continue;
    if (job?.['timeout-minutes'] === undefined) report(id, 'timeout', 'timeout-minutes is not set');
    if (mentionsMacos(job?.['runs-on']) || mentionsMacos(job?.strategy?.matrix)) report(id, 'macos', 'jobs run only on Linux');
    for (const step of Array.isArray(job?.steps) ? job.steps : []) {
      if (typeof step?.uses !== 'string' || !/^actions\/upload-artifact@/.test(step.uses)) continue;
      const name = step.with?.name;
      if (step.with?.overwrite !== true && step.with?.overwrite !== 'true') report(id, 'upload-overwrite', `upload ${name ?? '(no name)'}: overwrite: true is not set`);
      if (typeof name !== 'string' || name === '') { report(id, 'upload-name', 'upload has no name'); continue; }
      if (name.includes('run_attempt')) report(id, 'upload-name', `upload ${name}: the name contains run_attempt`);
      if (job.strategy?.matrix && !name.includes('matrix.')) report(id, 'upload-name', `upload ${name}: a matrix job's name carries its matrix values`);
      // Shared step lists expand github.job to the ID of each calling job.
      const resolved = name.replaceAll('${{ github.job }}', id);
      if (uploadNames.has(resolved)) report(id, 'upload-name', `upload ${name}: job ${uploadNames.get(resolved)} uploads under the same name`);
      else uploadNames.set(resolved, id);
    }
  }
  return findings;
}

const all = (targets.length ? targets : ['.github/workflows']).flatMap(files);
const findings = all.flatMap(file => lint(file, load(file)));
if (json) process.stdout.write(`${JSON.stringify({ ok: findings.length === 0, findings })}\n`);
else {
  for (const f of findings) process.stdout.write(`${f.file}:${f.job} ${f.rule} ${f.message}\n`);
  process.stdout.write(`ci-lint: ${all.length} file(s) checked, ${findings.length} finding(s)\n`);
}
process.exit(findings.length ? 1 : 0);
