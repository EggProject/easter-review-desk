import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// The tests run against a fixed fixture, so editing the real models.json never breaks them.
const script = fileURLToPath(new URL('../pick-model', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-models.json', import.meta.url));
const run = (...args) => JSON.parse(execFileSync(process.execPath, [script, '--json', '--models', fixture, ...args], {encoding:'utf8'}));
const outside = ['--now','2026-11-03T22:00:00+01:00'];
const withTable = (change, fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'pick-model-')), file = join(dir, 'models.json');
  const data = JSON.parse(readFileSync(fixture, 'utf8')); change(data); writeFileSync(file, JSON.stringify(data));
  try { return fn(file); } finally { rmSync(dir, {recursive: true, force: true}); }
};
const runRaw = (file, ...args) => spawnSync(process.execPath, [script, '--models', file, ...args], {encoding:'utf8'});
test('the real models.json passes validation', () => {
  const result = spawnSync(process.execPath, [script, '--table'], {encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr);
});
test('table prints the availability switch once per model', () => {
  const table = execFileSync(process.execPath, [script, '--models', fixture, '--table'], {encoding:'utf8'}).split('\n');
  assert.equal(table[0], '| Modell | Hívás | Elérhető | Effort | Szint | Max. párh. | Szerepek | Figyelem |');
  assert.equal(table[2], '| `minimax-m3.1-flash` | `subagent_type` | igen | medium | közepes | 2 | diktált kódolás, keresés |  |');
  assert.equal(table[3], '|  |  |  | high | közepes | 2 | kódolás, javítókör, kutatás, review, biztonsági review, vezénylés |  |');
});
test('an unavailable model is skipped in every order', () => withTable(d => { d.models.find(m => m.model === 'gpt-6.1-terra').available = false; }, file => {
  const pick = role => JSON.parse(runRaw(file, '--json', '--role', role, ...outside).stdout)[0].model;
  assert.equal(pick('kódolás'), 'minimax-m3.1-flash');
  assert.equal(pick('keresés'), 'qwen3.8-flash');
  const strong = JSON.parse(runRaw(file, '--json', '--role', 'kódolás', '--strong', '--unavailable', 'fable', '--unavailable', 'gemini-4-argon', ...outside).stdout)[0];
  assert.equal(strong.model, 'gpt-6.1-sol');
}));
test('an invalid table stops with the path of the error', () => {
  const cases = [
    [d => { d.models[0].available = 'no'; }, 'models[0].available: true or false is required'],
    [d => { d.models[0].call = 'codex'; }, 'models[0].call: one of'],
    [d => { d.models[0].efforts[0].roles = ['kodolas']; }, 'models[0].efforts[0].roles: unknown role "kodolas"'],
    [d => { d.models[0].efforts[1].effort = 'medium'; }, 'models[0].efforts[1].effort: a unique one of'],
    [d => { d.orders['kódolás'].push('gpt-7'); }, 'orders.kódolás[5]: unknown model "gpt-7"'],
    [d => { d.strongOrder.push('gemini-4-argon[xhigh]'); }, 'strongOrder[3]: gemini-4-argon has no xhigh effort'],
    [d => { d.promptReview[1] = []; }, 'promptReview[1]: a non-empty candidate list is required'],
    [d => { d.models[1].model = d.models[0].model; }, 'models[1].model: a unique name is required'],
  ];
  for (const [change, message] of cases) withTable(change, file => {
    const result = runRaw(file, '--table');
    assert.equal(result.status, 2, message);
    assert.ok(result.stderr.startsWith(`Error: ${message}`), result.stderr);
  });
  const missing = runRaw(join(tmpdir(), 'pick-model-missing', 'models.json'), '--table');
  assert.equal(missing.status, 2); assert.ok(missing.stderr.startsWith('Error: cannot read the model table'));
});
test('every role of the real models.json is described in references/models.md', () => {
  const real = JSON.parse(readFileSync(new URL('../../../../config/models.json', import.meta.url), 'utf8'));
  const doc = readFileSync(new URL('../../references/models.md', import.meta.url), 'utf8');
  const section = doc.split('- **Szerepek:**\n')[1].split(/\n- \*\*/)[0];
  const described = new Set([...section.matchAll(/^ {2}- ([^:]+):/gm)].map(m => m[1]));
  const used = new Set([...Object.keys(real.orders), ...real.models.flatMap(m => m.efforts.flatMap(e => e.roles)), 'prompt review']);
  for (const role of used) assert.ok(described.has(role), `role "${role}" has no description in references/models.md`);
});
test('help names every long option the script reads', () => {
  const source = readFileSync(script, 'utf8'), helpText = execFileSync(process.execPath, [script, '--help'], {encoding:'utf8'});
  for (const option of new Set(source.match(/'--[a-z]+'/g).map(x => x.slice(1, -1)))) assert.ok(helpText.includes(option), option);
});
test('role filter and lowest effort', () => {
  const r = run('--role','kutatás',...outside)[0]; assert.equal(r.model,'deepseek-v4.1-flash-1017'); assert.equal(r.effort,'medium');
  const p = run('--role','tervezés','--exclude','deepseek-v4.1-flash-1017',...outside)[0]; assert.equal(p.model,'gpt-6.1-terra'); assert.equal(p.effort,'xhigh');
});
test('winter and summer expensive windows', () => {
  for (const time of ['2026-01-10T01:00:00+01:00','2026-07-10T02:00:00+02:00']) assert.notEqual(run('--role','review','--now',time)[0].model,'deepseek-v4.1-flash-1017');
  for (const time of ['2026-01-10T15:00:00+01:00','2026-07-10T16:00:00+02:00']) {
    const result = run('--role','review','--now',time)[0];
    assert.equal(result.model,'deepseek-v4.1-flash-1017');
    assert.ok(result.notes.includes('The expensive window end is exclusive.'));
  }
});
test('coding replacement in expensive window', () => {
  const r=run('--role','kódolás','--exclude','gpt-6.1-terra','--exclude','minimax-m3.1-flash','--now','2026-01-10T10:00:00+01:00')[0]; assert.equal(r.model,'deepseek-v4.1-flash');
});
test('capacity moves to next model and does not increase effort', () => {
  const r=run('--role','kódolás','--running','gpt-6.1-terra[high]=3',...outside)[0]; assert.equal(r.model,'minimax-m3.1-flash');
  const p=run('--role','keresés','--running','qwen3.8-flash[medium]=2',...outside)[0]; assert.equal(p.model,'gpt-6.1-terra');
});
test('all busy uses last busy effort', () => {
  const args=['--role','review',...outside]; for (const [model,effort,count] of [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]]) args.push('--running',`${model}[${effort}]=${count}`);
  const r=run(...args)[0]; assert.equal(r.model,'sonnet'); assert.equal(r.effort,'medium'); assert.ok(r.notes.includes('nincs szabad hely'));
});
test('four units alternate', () => assert.deepEqual(run('--role','kódolás','--units','4',...outside).map(x=>x.model),['gpt-6.1-terra','minimax-m3.1-flash','gpt-6.1-terra','minimax-m3.1-flash']));
test('mixed assignments skip a full first candidate', () => {
  for (const units of [2, 4]) assert.deepEqual(run('--role','kódolás','--units',String(units),'--running','gpt-6.1-terra[high]=3',...outside).map(x=>x.model),['minimax-m3.1-flash','deepseek-v4.1-flash-1017','minimax-m3.1-flash','deepseek-v4.1-flash-1017'].slice(0,units));
});
test('ineligible sonnet leaves the fallback unassignable', () => {
  const excluded = ['deepseek-v4.1-flash-1017','gpt-6.1-terra','deepseek-v4.1-flash','minimax-m3.1-flash','gpt-6.1-sol'].flatMap(model => ['--exclude',model]);
  for (const flag of ['--author','--exclude','--unavailable']) {
    const result = run('--role','review',...excluded,flag,'sonnet',...outside)[0];
    assert.equal(result.model,null); assert.equal(result.hint,null);
    assert.ok(result.notes.includes('Sonnet is ineligible; this unit is unassignable.'));
  }
});
test('a call model row needs a Claude model name', () => {
  let index;
  withTable(d => { index = d.models.findIndex(m => m.model === 'fable'); d.models[index].model = 'sonet'; }, file => {
    const result = runRaw(file, '--table');
    assert.equal(result.status, 2);
    assert.equal(result.stderr, `Error: models[${index}].model: a call "model" row needs one of fable, opus, sonnet, haiku\n`);
  });
});
test('all four Claude names are valid call model rows', () => withTable(d => {
  for (const model of ['opus','sonnet','haiku']) d.models.push({model, call:'model', level:'erős', available:true, notes:[], efforts:[{effort:'high',maxParallel:null,roles:['minden']}]});
}, file => {
  const result = runRaw(file, '--table');
  assert.equal(result.status, 0, result.stderr);
}));
test('a full sonnet row leaves the fallback unassignable', () => withTable(d => {
  d.models.push({model:'sonnet', call:'model', level:'erős', available:true, notes:[], efforts:[{effort:'medium',maxParallel:4,roles:['minden']},{effort:'high',maxParallel:4,roles:['minden']}]});
}, file => {
  const busy = [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]].flatMap(([model,effort,count]) => ['--running',`${model}[${effort}]=${count}`]);
  const result = JSON.parse(runRaw(file,'--json','--role','review',...busy,'--running','sonnet[medium]=4',...outside).stdout)[0];
  assert.equal(result.model,null); assert.equal(result.effort,null); assert.equal(result.hint,null);
  assert.ok(result.notes.includes('Sonnet is ineligible; this unit is unassignable.'));
}));
test('a sonnet row below its limit still gets the fallback', () => withTable(d => {
  d.models.push({model:'sonnet', call:'model', level:'erős', available:true, notes:[], efforts:[{effort:'medium',maxParallel:4,roles:['minden']},{effort:'high',maxParallel:4,roles:['minden']}]});
}, file => {
  const busy = [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]].flatMap(([model,effort,count]) => ['--running',`${model}[${effort}]=${count}`]);
  const result = JSON.parse(runRaw(file,'--json','--role','review',...busy,'--running','sonnet[medium]=3',...outside).stdout)[0];
  assert.equal(result.model,'sonnet'); assert.equal(result.effort,'medium'); assert.equal(result.call,'model');
}));
test('the fallback counts its units against the sonnet row limit', () => withTable(d => {
  d.models.push({model:'sonnet', call:'model', level:'erős', available:true, notes:[], efforts:[{effort:'medium',maxParallel:4,roles:['minden']},{effort:'high',maxParallel:4,roles:['minden']}]});
}, file => {
  const busy = [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]].flatMap(([model,effort,count]) => ['--running',`${model}[${effort}]=${count}`]);
  const units = JSON.parse(runRaw(file,'--json','--role','review','--units','3',...busy,'--running','sonnet[medium]=2',...outside).stdout);
  assert.deepEqual(units.map(x => [x.model, x.effort]), [['sonnet','medium'],['sonnet','medium'],[null,null]]);
  assert.ok(units[2].notes.includes('Sonnet is ineligible; this unit is unassignable.'));
}));
test('a sonnet row at another effort does not cap the fallback', () => withTable(d => {
  d.models.push({model:'sonnet', call:'model', level:'erős', available:true, notes:[], efforts:[{effort:'high',maxParallel:1,roles:['minden']}]});
}, file => {
  const busy = [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]].flatMap(([model,effort,count]) => ['--running',`${model}[${effort}]=${count}`]);
  const units = JSON.parse(runRaw(file,'--json','--role','review','--units','2',...busy,'--running','sonnet[high]=1',...outside).stdout);
  assert.deepEqual(units.map(x => [x.model, x.effort]), [['sonnet','medium'],['sonnet','medium']]);
}));
test('an unavailable sonnet row leaves the fallback unassignable', () => withTable(d => {
  d.models.push({model:'sonnet', call:'model', level:'erős', available:false, notes:[], efforts:[{effort:'medium',maxParallel:4,roles:['minden']},{effort:'high',maxParallel:4,roles:['minden']}]});
}, file => {
  const busy = [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]].flatMap(([model,effort,count]) => ['--running',`${model}[${effort}]=${count}`]);
  const result = JSON.parse(runRaw(file,'--json','--role','review',...busy,...outside).stdout)[0];
  assert.equal(result.model,null); assert.equal(result.effort,null); assert.equal(result.hint,null);
  assert.ok(result.notes.includes('Sonnet is ineligible; this unit is unassignable.'));
}));
test('the fallback never runs at xhigh', () => withTable(d => {
  const sol = d.models.find(m => m.model === 'gpt-6.1-sol');
  for (const effort of sol.efforts) effort.roles = effort.roles.filter(role => role !== 'review');
  sol.efforts.find(effort => effort.effort === 'xhigh').roles.push('review');
}, file => {
  const busy = [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2]].flatMap(([model,effort,count]) => ['--running',`${model}[${effort}]=${count}`]);
  const result = JSON.parse(runRaw(file,'--json','--role','review',...busy,'--running','gpt-6.1-sol[xhigh]=1',...outside).stdout)[0];
  assert.equal(result.model,null); assert.equal(result.effort,null); assert.equal(result.hint,null);
  assert.ok(result.notes.includes('nincs szabad hely'));
  assert.ok(result.notes.includes('Sonnet is ineligible; this unit is unassignable.'));
}));
test('a Claude model with table rows takes only its own efforts', () => withTable(d => {
  d.models.push({model:'sonnet', call:'model', level:'erős', available:true, notes:[], efforts:[{effort:'medium',maxParallel:4,roles:['minden']},{effort:'high',maxParallel:4,roles:['minden']}]});
}, file => {
  for (const effort of ['hgih','low','xhigh']) {
    const rejected = runRaw(file, '--table', '--running', `sonnet[${effort}]=1`);
    assert.equal(rejected.status, 2);
    assert.equal(rejected.stderr, `Error: invalid running entry: sonnet[${effort}]=1\n`);
  }
  for (const effort of ['medium','high']) {
    const accepted = runRaw(file, '--table', '--running', `sonnet[${effort}]=1`);
    assert.equal(accepted.status, 0, accepted.stderr);
  }
}));
test('a Claude model without table rows accepts any effort', () => {
  const result = run('--role','review','--running','sonnet[hgih]=1',...outside)[0];
  assert.equal(result.model,'deepseek-v4.1-flash-1017');
});
test('running Claude assignments are accepted without capacity limits', () => {
  // fable has a table row, so only its own effort is valid; the other three have none.
  for (const model of ['fable','opus','sonnet','haiku']) for (const effort of model === 'fable' ? ['high'] : ['low','medium','high','xhigh','max']) {
    const a = run('--role','prompt review','--running',`${model}[${effort}]=1`,...outside)[0].assignments;
    assert.deepEqual(a.map(x=>x.model),['opus','gemini-4-argon']);
    assert.ok(a.every(x => x.hint && x.rule === 'prompt review pair'));
  }
  const a = run('--role','prompt review','--running','opus[high]=50',...outside)[0].assignments;
  assert.deepEqual(a.map(x=>x.model),['opus','gemini-4-argon']);
  assert.ok(a.every(x => x.hint && x.rule === 'prompt review pair'));
});
test('prompt review assignments do not share notes', () => {
  for (const unit of run('--role','prompt review','--units','2',...outside)) for (const x of unit.assignments)
    assert.equal(x.notes.filter(n => n === 'The expensive window end is exclusive.').length, 1);
});
test('full alternating partners advance to the next model in order', () => {
  assert.deepEqual(run('--role','kódolás','--units','4','--running','gpt-6.1-terra[high]=2','--running','minimax-m3.1-flash[high]=1',...outside).map(x=>x.model),['gpt-6.1-terra','minimax-m3.1-flash','deepseek-v4.1-flash-1017','deepseek-v4.1-flash']);
});
test('inherited property names are invalid roles', () => {
  for (const role of ['constructor','toString','__proto__']) {
    const result = spawnSync(process.execPath,[script,'--role',role],{encoding:'utf8'});
    assert.equal(result.status,2); assert.equal(result.stderr,'Error: a valid --role is required\n');
  }
});
test('exclusion, unavailability, and author', () => {
  const r=run('--role','review','--exclude','deepseek-v4.1-flash-1017','--author','gpt-6.1-terra','--unavailable','deepseek-v4.1-flash',...outside)[0]; assert.equal(r.model,'minimax-m3.1-flash');
});
test('strong order and restricted effort', () => {
  const f=run('--role','kódolás','--strong',...outside)[0]; assert.equal(f.model,'fable'); assert.equal(f.effort,'high');
  assert.equal(run('--role','kódolás','--strong','--unavailable','fable',...outside)[0].model,'gemini-4-argon');
  const r=run('--role','kódolás','--strong','--unavailable','fable','--unavailable','gemini-4-argon',...outside)[0]; assert.equal(r.model,'gpt-6.1-sol'); assert.equal(r.effort,'high');
});
test('prompt review pair', () => assert.deepEqual(run('--role','prompt review',...outside)[0].assignments.map(x=>[x.model,x.effort]),[['opus','high'],['gemini-4-argon','high']]));
test('a prompt review member falls back along its candidate order', () => {
  const second = (...args) => run('--role','prompt review',...args,...outside)[0].assignments[1];
  assert.deepEqual([second('--unavailable','gemini-4-argon')].map(x=>[x.model,x.effort,x.call]),[['sonnet','high','model']]);
  assert.deepEqual([second('--unavailable','gemini-4-argon','--exclude','sonnet')].map(x=>[x.model,x.effort,x.call]),[['deepseek-v4.1-flash','high','subagent_type']]);
  assert.equal(second('--running','gemini-4-argon[high]=1').model,'sonnet');
  const none = second('--unavailable','gemini-4-argon','--exclude','sonnet','--exclude','deepseek-v4.1-flash');
  assert.equal(none.model,null); assert.equal(none.hint,null); assert.equal(none.rule,'prompt review member unavailable');
  withTable(d => { d.models.find(m => m.model === 'gemini-4-argon').available = false; }, file => assert.equal(JSON.parse(runRaw(file,'--json','--role','prompt review',...outside).stdout)[0].assignments[1].model,'sonnet'));
});
test('security review starts with fable and then gemini-4-argon', () => {
  const r=run('--role','biztonsági review',...outside)[0]; assert.equal(r.model,'fable'); assert.equal(r.effort,'high'); assert.equal(r.call,'model'); assert.equal(r.hint,'model: "fable", effort: "high"');
  const a=run('--role','biztonsági review','--author','fable',...outside)[0]; assert.equal(a.model,'gemini-4-argon'); assert.equal(a.effort,'medium');
  assert.deepEqual(run('--role','biztonsági review','--units','2',...outside).map(x=>x.model),['fable','gemini-4-argon']);
  assert.equal(run('--role','biztonsági review','--running','fable[high]=50',...outside)[0].model,'fable');
  assert.equal(run('--role','biztonsági review','--unavailable','fable','--unavailable','gemini-4-argon',...outside)[0].model,'gpt-6.1-terra');
});
test('fable is not picked for a role without the strong flag', () => {
  for (const role of ['kódolás','diktált kódolás','javítókör','review','tervezés','kutatás','keresés','vezénylés']) assert.notEqual(run('--role',role,...outside)[0].model,'fable');
});
test('Claude models are called through the model parameter', () => {
  const [o,g]=run('--role','prompt review',...outside)[0].assignments; assert.equal(o.call,'model'); assert.equal(o.hint,'model: "opus", effort: "high"'); assert.equal(g.call,'agy-delegate'); assert.equal(g.hint,'--model gemini-4-argon-high --timeout <dur>');
  const args=['--role','review',...outside]; for (const [model,effort,count] of [['deepseek-v4.1-flash-1017','high',2],['gpt-6.1-terra','high',3],['deepseek-v4.1-flash','high',2],['minimax-m3.1-flash','high',2],['gpt-6.1-sol','medium',2]]) args.push('--running',`${model}[${effort}]=${count}`);
  const r=run(...args)[0]; assert.equal(r.model,'sonnet'); assert.equal(r.call,'model'); assert.equal(r.hint,'model: "sonnet", effort: "medium"');
});
