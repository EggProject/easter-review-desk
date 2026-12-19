#!/usr/bin/env node
// Egy repó issue-kezelése: a napi parancsok a natív issue-státuszt (Draft, Backlog) és a needs-human labelt állítják,
// és listázzák, mit vehet fel ágens, mi vár emberre, és a repó összes nyitott issue-ját. Az install és a verify a hozzá tartozó beállítást telepíti és ellenőrzi:
// labelek, első milestone, egy Project a Status opciókkal, repó-link, a három nézet, és a kézi webes lépések listája.
// Az add-existing a repó nyitott issue-it teszi a Projectbe, mert az Auto-add workflow a meglévőket nem veszi fel.
// Minden író gh-hívás csak --apply mellett fut, nélküle a script kiírja a parancsot.
// Kilépési kód: 0 rendben, 1 egy ellenőrzés elbukott, a gh hibát adott vagy váratlan hiba történt, 2 használati hiba.
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const CORE_LABELS = [{ name: 'needs-human', color: 'c8371e', description: 'Az ágens elakadt, emberre vár' }];
const AREA_COLOR = '5b6b7a';
const AREA_COUNT = { min: 2, max: 4 };
const LEGACY_LABELS = ['bug', 'enhancement', 'duplicate', 'invalid', 'wontfix', 'question'];
// The most items one list call asks for; a list that comes back this long may be cut off, and the script says so.
const LIMIT = { labels: 1000, projects: 1000, issues: 100, legacyIssues: 1000, repositories: 100, views: 50, workflows: 50, planning: 50, linkedPulls: 20, projectItems: 50000 };
const ISSUE_TYPES = ['Bug', 'Feature', 'Task'];
const ISSUE_FIELDS = ['Priority', 'Effort'];
const STATUS_OPTIONS = ['Draft', 'Backlog', 'Todo', 'In progress', 'In review', 'Done'];
const NEW_OPTION_COLOR = { Draft: 'GRAY', Backlog: 'GRAY', Todo: 'BLUE', 'In progress': 'YELLOW', 'In review': 'PURPLE', Done: 'GREEN' };
// A status is matched by its category, as the GitHub docs ask, except Draft: it shares the backlog category with Backlog,
// so Draft is matched by its REST status id 0, and no other status counts as Draft. The search qualifiers and the view filter take names.
const DRAFT = { id: 0 };
const READY = { category: 'backlog' };
const OPEN = ['backlog', 'planned', 'started'].map(category => ({ category }));
const FREE = [READY, { category: 'planned' }];
const AUTO_ADD = 'Auto-add to project';
const VIEWS = [
  { name: 'Board', layout: 'board', filter: null, columns: 'Status' },
  { name: 'Agent-ready', layout: 'table', filter: 'status:Backlog,Todo no:assignee' },
  { name: 'Rád vár', layout: 'table', filter: 'label:needs-human' },
];
const LAYOUT_ENUM = { board: 'BOARD_LAYOUT', table: 'TABLE_LAYOUT' };
const MILESTONE_PATTERN = /^v(\d+)\.(\d+)$/;
const DEFAULT_MILESTONE = 'v0.1';

const MANUAL_STEPS = [
  'Státusz-szinkron: a Projectben jobb felül a menü, Workflows, a bal oldali sávban a "Statuses" alatt "Sync with issue status", majd a jobb oldali kapcsoló bekapcsolása (alapból ki van kapcsolva).',
  'Auto-add: a Projectben jobb felül a menü, Workflows, a "Default workflows" listában "Auto-add to project", Edit, a "Filters" alatt a repó kiválasztása és a szűrő: is:issue, végül "Save and turn on workflow". A meglévő issue-kat nem veszi fel.',
  'Show agent sessions: a Board, az Agent-ready és a Rád vár nézetben a View menüben legyen bekapcsolva (alapból be van kapcsolva, csak ellenőrizd).',
];
const MANUAL_CHECKS = [
  MANUAL_STEPS[0],
  `Auto-add: a Projectben jobb felül a menü, Workflows, "${AUTO_ADD}": a "Filters" alatt a repó ki van választva, és a szűrő is:issue (a bekapcsolt állapotot a verify gépileg nézi).`,
  MANUAL_STEPS[2],
];

const PROJECT_INFO_QUERY = `query($id: ID!) { node(id: $id) { ... on ProjectV2 { number title repositories(first: 100) { nodes { nameWithOwner } } field(name: "Status") { ... on ProjectV2SingleSelectField { id name options { id name color description } } } views(first: 50) { nodes { id name layout filter verticalGroupByFields(first: 5) { nodes { ... on ProjectV2FieldCommon { name } } } } } workflows(first: 50) { nodes { name enabled } } } } }`;
const PLANNING_QUERY = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { issueTypes(first: 50) { nodes { name isEnabled } } issueFields(first: 50) { nodes { ... on IssueFieldDate { name } ... on IssueFieldMultiSelect { name } ... on IssueFieldNumber { name } ... on IssueFieldSingleSelect { name } ... on IssueFieldText { name } } } } }`;
const STATUS_MUTATION = `mutation($field: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]) { updateProjectV2Field(input: {fieldId: $field, singleSelectOptions: $options}) { projectV2Field { ... on ProjectV2SingleSelectField { options { name } } } } }`;
const LINKED_PULLS_QUERY = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { issue(number: $number) { closedByPullRequestsReferences(first: ${LIMIT.linkedPulls}) { nodes { number repository { nameWithOwner } } } } } }`;
const DELETE_VIEW_MUTATION = `mutation($view: ID!) { deleteProjectV2View(input: {viewId: $view}) { projectV2View { name } } }`;

const COMMANDS = {
  install: {
    summary: 'install --repo OWNER/REPO --project-owner OWNER --area a,b[,c,d] [--project-title T] [--milestone v0.1] [--milestone-description MONDAT] [--add-existing] [--apply]',
    detail: 'Létrehozza vagy frissíti a needs-human és az area/ labeleket, törli a régi labeleket (bug, enhancement, duplicate, invalid, wontfix, question), létrehozza az első milestone-t, a Projectet, a repó-linket, a Status opciókat (Draft, Backlog, Todo, In progress, In review, Done) és a három nézetet (Board, Agent-ready, Rád vár). Előbb mindent kiolvas és ellenőriz, és csak utána ír. Újrafuttatható. --apply nélkül csak kiírja a parancsokat. A régi labelek törlése előtt labelenként kiírja az issue-kat (nyitott és lezárt), amelyeken rajta van, próbafutásban is. --milestone-description: egy mondat arról, mit tud majd a kiadás, új milestone-hoz kötelező (nélküle 2-vel lép ki), meglévőhöz nem nyúl. Ha a Status mezőben a hat néven kívül más opció is van, semmit nem ír, és 1-gyel lép ki. Az általa létrehozott új Projectből a három nézet létrehozása után törli a GitHub által adott alapnézetet, meglévő Projectből nézetet nem töröl. --add-existing: a nézetek után, a kézi lépések előtt a repó minden nyitott issue-ját a Projectbe teszi, ahogy az add-existing parancs, új Projectnél pedig a próbafutás ezt egy terv: sorral jelzi. A végén kiírja a kézi webes lépéseket. A --project-title alapértéke a repó neve.',
    options: { repo: 'string', 'project-owner': 'string', area: 'string', 'project-title': 'string', milestone: 'string', 'milestone-description': 'string', 'add-existing': 'boolean', apply: 'boolean' },
    required: ['repo', 'project-owner', 'area'],
    positionals: 0,
  },
  'add-existing': {
    summary: 'add-existing --repo OWNER/REPO --project-owner OWNER --project N [--apply]',
    detail: 'A repó minden nyitott issue-ját (Draft is, minden oldal) a Project N-be teszi, mert az Auto-add workflow a már meglévő issue-kat nem veszi fel. Előbb kiolvassa a Project elemeit, és ami már bent van, arra ok: sort ír, a többire gh project item-add hívást. A végén kiírja a darabszámokat. Lezárt issue-t nem tesz be. --apply nélkül csak kiírja a parancsokat.',
    options: { repo: 'string', 'project-owner': 'string', project: 'string', apply: 'boolean' },
    required: ['repo', 'project-owner', 'project'],
    positionals: 0,
  },
  verify: {
    summary: 'verify --repo OWNER/REPO --project-owner OWNER --project N',
    detail: 'Csak olvas. Ellenőrzésenként egy sor: ok / hiba / kézi ellenőrzés kell. Hibának jelzi a v<szám>.<szám> milestone üres leírását, a három nézeten kívüli nézetet és a kikapcsolt Auto-add workflow-t is. 0-val lép ki, ha minden gépi ellenőrzés rendben van.',
    options: { repo: 'string', 'project-owner': 'string', project: 'string' },
    required: ['repo', 'project-owner', 'project'],
    positionals: 0,
  },
  ready: {
    summary: 'ready --repo OWNER/REPO N [--apply]',
    detail: 'A Draft státuszú (0 id-jű) issue-t Backlogra állítja: onnantól ágens felveheti. Ha az issue nem Draft, nem ír semmit, és 1-gyel lép ki.',
    options: { repo: 'string', apply: 'boolean' },
    required: ['repo'],
    positionals: 1,
  },
  draft: {
    summary: 'draft --repo OWNER/REPO N [--apply]',
    detail: 'Draftra állítja az issue-t: ágens magától nem kezd bele. Csak nyitott issue-n ír (backlog, planned vagy started kategória: Backlog, Todo, In progress, In review); lezárt (Done, Not planned, Duplicate) vagy státusz nélküli issue-n semmit nem ír, és 1-gyel lép ki.',
    options: { repo: 'string', apply: 'boolean' },
    required: ['repo'],
    positionals: 1,
  },
  'needs-human': {
    summary: 'needs-human --repo OWNER/REPO N [--apply]',
    detail: 'Felteszi a needs-human labelt. Az ágens a számozott kérdések megírása után futtatja, mert a label után írt minden nem-bot komment válasz.',
    options: { repo: 'string', apply: 'boolean' },
    required: ['repo'],
    positionals: 1,
  },
  answered: {
    summary: 'answered --repo OWNER/REPO N [--apply]',
    detail: 'Leveszi a needs-human labelt.',
    options: { repo: 'string', apply: 'boolean' },
    required: ['repo'],
    positionals: 1,
  },
  queue: {
    summary: 'queue --repo OWNER/REPO [--milestone vX.Y]',
    detail: 'A nyitott, Backlog vagy Todo státuszú issue-k minden milestone-ból (és milestone nélkül), amelyekhez nincs senki rendelve, és nincs rajtuk needs-human label: ebből a körből veszi fel az ágens a munkát, amikor a user kéri. A státuszok nevét a repó planning-statuses listájából veszi (backlog vagy planned kategória, a 0 id-jű Draft nélkül), így átnevezett Backlogot vagy Todót is megtalál. A --milestone egy nyitott milestone-ra szűkít; ha nincs ilyen nyitott milestone, 1-gyel kilép. A végén kiírja, hány nyitott issue-nak nincs státusza.',
    options: { repo: 'string', milestone: 'string' },
    required: ['repo'],
    positionals: 0,
  },
  free: {
    summary: 'free --repo OWNER/REPO N',
    detail: 'Csak olvas. Felvétel előtt újra megnézi, szabad-e az issue: nyitott, Backlog vagy Todo státuszú, senkihez nincs rendelve, nincs rajta needs-human label, és nincs kapcsolódó nyitott PR-je. Pull request számán és lezárt issue-n a kapcsolódó PR-eket nem keresi. 0-val lép ki, ha szabad; 1-gyel, ha nem, és kiírja, miért nem.',
    options: { repo: 'string' },
    required: ['repo'],
    positionals: 1,
  },
  list: {
    summary: 'list --repo OWNER/REPO',
    detail: 'Csak olvas. A repó összes nyitott issue-ja (minden milestone, Draft is, minden oldal), szám szerint, soronként: #szám | státusz | milestone | labelek | hozzárendeltek | cím. A needs-human issue-knál a sor végén áll, jött-e nem-bot komment a label utolsó felrakása óta az issue-n vagy a kapcsolódó nyitott PR-en (issue-komment, beküldött review kommentje és beküldött review).',
    options: { repo: 'string' },
    required: ['repo'],
    positionals: 0,
  },
  waiting: {
    summary: 'waiting --repo OWNER/REPO',
    detail: 'A nyitott needs-human issue-k: ezek várnak emberre.',
    options: { repo: 'string' },
    required: ['repo'],
    positionals: 0,
  },
};

class UsageError extends Error {}
class GhError extends Error {
  constructor(args, stderr) {
    super(`a gh hibát adott: ${shellLine(args)}`);
    this.stderr = stderr;
  }
}
class CheckError extends Error {}

const print = line => process.stdout.write(`${line}\n`);

function warnIfFull(what, items, limit) {
  if (items.length >= limit) print(`figyelmeztetés: ${what}: ${items.length} elem jött, ennyi a korlát, ezért a lista lehet, hogy nem teljes`);
  return items;
}

function shellQuote(arg) {
  return /^[A-Za-z0-9_\/.,:=@%+-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}
const shellLine = (args, input) => ['gh', ...args].map(shellQuote).join(' ') + (input === undefined ? '' : ` <<< ${shellQuote(input)}`);

// 64 MiB: a 50000-item Project narrowed to type and URL is about 10 MB (200 bytes an item with the longest names), and 50000 narrowed open issues fit at 1.3 KB each.
const GH_MAX_BUFFER = 64 * 1024 * 1024;

function gh(args, input) {
  const out = spawnSync('gh', args, { encoding: 'utf8', input, maxBuffer: GH_MAX_BUFFER });
  if (out.error) throw new GhError(args, out.error.code === 'ENOBUFS' ? `a gh kimenete nagyobb, mint ${GH_MAX_BUFFER} bájt, ezt a szkript nem olvassa be\n` : out.error.message);
  if (out.status !== 0) throw new GhError(args, out.stderr);
  return out.stdout;
}
const ghJson = args => JSON.parse(gh(args));
const ghPages = args => ghJson(['api', '--paginate', '--slurp', ...args]).flat();
// gh rejects --slurp with --jq, and with --paginate it runs the --jq filter on each page and prints one compact JSON value a line.
const ghJsonLines = args => gh(args).split('\n').filter(Boolean).map(line => JSON.parse(line));

function writer(apply) {
  return (args, input) => {
    print(`${apply ? 'fut' : 'terv'}: ${shellLine(args, input)}`);
    return apply ? gh(args, input) : null;
  };
}

function splitRepo(repo) {
  const parts = repo.split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new UsageError(`a --repo alakja OWNER/REPO, kapott: ${repo}`);
  return parts;
}

function positiveNumber(value, what) {
  if (!/^[1-9]\d*$/.test(value ?? '')) throw new UsageError(`${what} pozitív egész, kapott: ${value ?? '(semmi)'}`);
  return value;
}

function milestoneName(value) {
  if (!MILESTONE_PATTERN.test(value)) throw new UsageError(`a milestone neve v<szám>.<szám> alakú, kapott: ${value}`);
  return value;
}

const sameName = (a, b) => a.toLowerCase().replace(/\s+/g, ' ').trim() === b.toLowerCase().replace(/\s+/g, ' ').trim();

function wantedLabels(areas) {
  return [...CORE_LABELS, ...areas.map(area => ({ name: `area/${area}`, color: AREA_COLOR }))];
}

function parseAreas(value) {
  const areas = value.split(',').map(a => a.trim());
  if (areas.length < AREA_COUNT.min || areas.length > AREA_COUNT.max) {
    throw new UsageError(`a --area ${AREA_COUNT.min}-${AREA_COUNT.max} nevet vár vesszővel, kapott: ${value}`);
  }
  for (const area of areas) if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(area)) throw new UsageError(`érvénytelen area név: ${area}`);
  const twice = areas.find((area, i) => areas.findIndex(a => sameName(a, area)) !== i);
  if (twice) throw new UsageError(`az area név kétszer szerepel: ${twice}`);
  return areas;
}

function planLabel(wanted, existing, repo) {
  const current = existing.find(l => sameName(l.name, wanted.name));
  const desc = wanted.description === undefined ? [] : ['--description', wanted.description];
  if (!current) return ['label', 'create', wanted.name, '--repo', repo, '--color', wanted.color, ...desc];
  const colorDiffers = current.color.toLowerCase() !== wanted.color;
  const descDiffers = wanted.description !== undefined && (current.description ?? '') !== wanted.description;
  if (colorDiffers || descDiffers) return ['label', 'edit', current.name, '--repo', repo, '--color', wanted.color, ...desc];
  return null;
}

// The list sent to updateProjectV2Field replaces every option, so an existing option whose id is not sent is deleted.
function planStatusOptions(field) {
  if (!field) throw new CheckError('a Projectben nincs Status nevű single select mező');
  const current = field.options;
  if (current.map(o => o.name).join('\n') === STATUS_OPTIONS.join('\n')) return null;
  const options = STATUS_OPTIONS.map(name => {
    const match = current.find(o => sameName(name, o.name));
    return match
      ? { id: match.id, name, color: match.color, description: match.description ?? '' }
      : { name, color: NEW_OPTION_COLOR[name], description: '' };
  });
  const kept = new Set(options.map(o => o.id).filter(Boolean));
  const dropped = current.filter(o => !kept.has(o.id));
  if (dropped.length) {
    throw new CheckError(`a Status mezőben olyan opció is van, amely a beállítás után nem maradna meg: ${dropped.map(o => o.name).join(', ')}. A script nem töröl opciót, mert a rajta lévő elemek Status értéke elveszne: döntsd el kézzel, hová kerüljenek, és töröld az opciót a Project beállításaiban. Semmi nem íródott.`);
  }
  return options;
}

function viewBody(view, statusFieldId) {
  const body = { name: view.name, layout: view.layout };
  if (view.filter) body.filter = view.filter;
  if (view.columns) body.vertical_group_by = [statusFieldId];
  return body;
}

// Projects REST paths: an organization by its login, a user by login for reads and by numeric id for creating views.
function ownerApi(owner) {
  if (owner?.type === 'Organization') return { fields: `orgs/${owner.login}/projectsV2`, views: `orgs/${owner.login}/projectsV2` };
  if (owner?.type === 'User') {
    const id = gh(['api', `users/${owner.login}`, '--jq', '.id']).trim();
    return { fields: `users/${owner.login}/projectsV2`, views: `users/${id}/projectsV2` };
  }
  throw new CheckError(`a Project tulajdonosának típusa ismeretlen: ${owner?.type ?? '(nincs)'}`);
}

function statusFieldId(api, number) {
  const field = ghPages([`${api.fields}/${number}/fields`]).find(f => sameName(f.name, 'Status') && f.data_type === 'single_select');
  if (!field) throw new CheckError('a Project REST mezőlistájában nincs Status nevű single select mező');
  return field.id;
}

function projectInfo(id) {
  const node = ghJson(['api', 'graphql', '-f', `query=${PROJECT_INFO_QUERY}`, '-f', `id=${id}`]).data.node;
  warnIfFull('a Project linkelt repói', node.repositories.nodes, LIMIT.repositories);
  warnIfFull('a Project nézetei', node.views.nodes, LIMIT.views);
  warnIfFull('a Project workflow-i', node.workflows?.nodes ?? [], LIMIT.workflows);
  return node;
}
const labelList = repo => warnIfFull('a labelek listája', ghJson(['label', 'list', '--repo', repo, '--json', 'name,color,description', '--limit', String(LIMIT.labels)]), LIMIT.labels);
const milestoneList = (repo, state) => ghPages([`repos/${repo}/milestones?state=${state}&per_page=100`]);
const issueStatus = (repo, number) => ghJson(['api', `repos/${repo}/issues/${number}`, '--jq', '.status']);
const isExtraView = view => !VIEWS.some(v => v.name === view.name);

function findProject(owner, title) {
  const listed = ghJson(['project', 'list', '--owner', owner, '--closed', '--format', 'json', '--limit', String(LIMIT.projects)]).projects;
  const same = warnIfFull('a projectek listája', listed, LIMIT.projects).filter(p => p.title === title);
  const closed = same.filter(p => p.closed);
  if (closed.length) throw new CheckError(`lezárt project is van "${title}" címmel: #${closed.map(p => p.number).join(', #')}. Nyisd újra, vagy adj meg más címet (--project-title).`);
  if (same.length > 1) throw new CheckError(`több nyitott project is "${title}" címmel: #${same.map(p => p.number).join(', #')}`);
  return same[0] ?? null;
}

// Every read and check of a project runs here, before any of its writes. Only a project this run created
// loses the views beyond the three, and only after the three exist.
function planProject(project, repo, created = false) {
  const steps = [];
  const ok = line => steps.push({ print: `ok: ${line}` });
  const info = projectInfo(project.id);
  const options = planStatusOptions(info.field);
  if (info.repositories.nodes.some(r => r.nameWithOwner.toLowerCase() === repo.toLowerCase())) ok(`a ${repo} repó linkelve`);
  else steps.push({ write: ['project', 'link', String(project.number), '--owner', project.owner.login, '--repo', repo] });
  if (options) steps.push({ write: ['api', 'graphql', '--input', '-'], input: JSON.stringify({ query: STATUS_MUTATION, variables: { field: info.field.id, options } }) });
  else ok(`a Status opciói: ${STATUS_OPTIONS.join(', ')}`);
  const missing = VIEWS.filter(view => !info.views.nodes.some(v => v.name === view.name));
  if (missing.length) {
    const api = ownerApi(project.owner);
    const statusId = missing.some(view => view.columns) ? statusFieldId(api, project.number) : null;
    for (const view of VIEWS) {
      if (missing.includes(view)) steps.push({ write: ['api', '-X', 'POST', `${api.views}/${project.number}/views`, '--input', '-'], input: JSON.stringify(viewBody(view, statusId)) });
      else ok(`a ${view.name} nézet megvan`);
    }
  } else ok(`a nézetek megvannak: ${VIEWS.map(v => v.name).join(', ')}`);
  const extra = info.views.nodes.filter(isExtraView);
  if (extra.length && created) {
    for (const view of extra) steps.push({ write: ['api', 'graphql', '--input', '-'], input: JSON.stringify({ query: DELETE_VIEW_MUTATION, variables: { view: view.id } }) });
  } else if (extra.length) {
    steps.push({ print: `megmarad: a Projectben más nézet is van: ${extra.map(v => v.name).join(', ')}. Meglévő Projectből a script nem töröl nézetet; a verify hibának jelzi.` });
  }
  return steps;
}

// The issue and item bodies are never used, and they would make the output of a large repository or Project too big to read.
const OPEN_ISSUE_FIELDS = '.[] | {number, title, html_url, pull_request: (.pull_request != null), status: .status.name, milestone: .milestone.title, labels: [(.labels // [])[] | if type == "string" then . else .name end], assignees: [(.assignees // [])[].login]}';
const PROJECT_ITEM_FIELDS = '[.items[] | {type: .content.type, url: .content.url}]';

const openRepoIssues = repo => ghJsonLines(['api', '--paginate', `repos/${repo}/issues?state=open&per_page=100`, '--jq', OPEN_ISSUE_FIELDS]).filter(i => !i.pull_request).sort((a, b) => a.number - b.number);

// Reads every open issue and every item of the project before any write, and adds only the issues not yet in it.
function planAddExisting(repo, owner, number) {
  const listed = ghJson(['project', 'item-list', String(number), '--owner', owner, '--format', 'json', '--limit', String(LIMIT.projectItems), '--jq', PROJECT_ITEM_FIELDS]);
  // Both sides carry the canonical issue URL, so a --repo given with a renamed repository's old name or other letter case still matches.
  const inProject = new Set(
    warnIfFull('a Project elemei', listed, LIMIT.projectItems)
      .filter(item => item.type === 'Issue' && item.url)
      .map(item => item.url.toLowerCase()),
  );
  const issues = openRepoIssues(repo);
  const steps = [];
  for (const issue of issues) {
    if (inProject.has(issue.html_url.toLowerCase())) steps.push({ print: `ok: a #${issue.number} már a Projectben van` });
    else steps.push({ write: ['project', 'item-add', String(number), '--owner', owner, '--url', issue.html_url] });
  }
  const added = steps.filter(step => step.write).length;
  steps.push({ print: `nyitott issue: ${issues.length}, már a Projectben: ${issues.length - added}, hozzáadás: ${added}` });
  return steps;
}

function runSteps(steps, write, repo) {
  for (const step of steps) {
    if (step.print !== undefined) print(step.print);
    else if (step.write) write(step.write, step.input);
    else {
      const created = write(step.create);
      if (created === null) {
        print(`terv: ${shellLine(['project', 'link', '<SZÁM>', '--owner', step.owner, '--repo', repo])}`);
        print(`terv: a Status opciók beállítása: ${STATUS_OPTIONS.join(', ')} (a project létrehozása után, gh api graphql --input -, updateProjectV2Field)`);
        print(`terv: a nézetek létrehozása: ${VIEWS.map(v => v.name).join(', ')} (a project létrehozása után, gh api -X POST .../projectsV2/<SZÁM>/views --input -)`);
        print('terv: a GitHub által adott alapnézet törlése a három nézet létrehozása után (gh api graphql --input -, deleteProjectV2View)');
        if (step.addExisting) print(`terv: a repó nyitott issue-inak hozzáadása a nézetek után (a project létrehozása után, ${shellLine(['project', 'item-add', '<SZÁM>', '--owner', step.owner, '--url', '<ISSUE_URL>'])})`);
      } else {
        const project = JSON.parse(created);
        runSteps(planProject(project, repo, true), write, repo);
        if (step.addExisting) runSteps(planAddExisting(repo, project.owner.login, project.number), write, repo);
      }
    }
  }
}

function install(o) {
  const [owner, name] = splitRepo(o.repo);
  if (o['project-owner'].toLowerCase() !== owner.toLowerCase()) {
    throw new UsageError(`a --project-owner (${o['project-owner']}) és a repó tulajdonosa (${owner}) egyezzen: a gh project link és a státusz-szinkron is ezt kéri`);
  }
  const areas = parseAreas(o.area);
  const milestone = milestoneName(o.milestone ?? DEFAULT_MILESTONE);
  const title = o['project-title'] ?? name;

  print(o.apply ? 'Telepítés (--apply): az író parancsok lefutnak.' : 'Próbafutás: semmit nem ír, csak kiírja a parancsokat. Futtatás: --apply.');
  const steps = [];
  const ok = line => steps.push({ print: `ok: ${line}` });
  const labels = labelList(o.repo);
  for (const wanted of wantedLabels(areas)) {
    const args = planLabel(wanted, labels, o.repo);
    if (args) steps.push({ write: args });
    else ok(`${wanted.name} label megvan`);
  }
  const legacy = labels.filter(e => LEGACY_LABELS.some(l => sameName(e.name, l))).map(e => e.name);
  if (!legacy.length) ok('régi label nincs');
  for (const label of legacy) {
    const listed = ghJson(['issue', 'list', '--repo', o.repo, '--label', label, '--state', 'all', '--json', 'number,title,state', '--limit', String(LIMIT.legacyIssues)]);
    const issues = warnIfFull(`a ${label} label issue-i`, listed, LIMIT.legacyIssues).sort((a, b) => a.number - b.number);
    steps.push({ print: `régi label: ${label}, ${issues.length} issue-n van rajta (nyitott és lezárt); a törlés mindegyikről leveszi${issues.length ? ':' : ''}` });
    for (const issue of issues) steps.push({ print: `  #${issue.number} ${issue.state} ${issue.title}` });
  }
  for (const label of legacy) steps.push({ write: ['label', 'delete', label, '--repo', o.repo, '--yes'] });
  if (milestoneList(o.repo, 'all').some(m => m.title === milestone)) ok(`${milestone} milestone megvan`);
  else {
    if (!o['milestone-description']?.trim()) throw new UsageError(`a ${milestone} milestone még nincs meg, és új milestone-hoz kötelező a --milestone-description: egy mondat arról, mit tud majd a kiadás`);
    steps.push({ write: ['api', '-X', 'POST', `repos/${o.repo}/milestones`, '-f', `title=${milestone}`, '-f', `description=${o['milestone-description']}`] });
  }
  const project = findProject(owner, title);
  if (project) {
    ok(`"${title}" project megvan (#${project.number})`);
    steps.push(...planProject(project, o.repo));
    if (o['add-existing']) steps.push(...planAddExisting(o.repo, project.owner.login, project.number));
  } else steps.push({ create: ['project', 'create', '--owner', owner, '--title', title, '--format', 'json'], owner, addExisting: Boolean(o['add-existing']) });

  runSteps(steps, writer(o.apply), o.repo);
  print('');
  print('Kézi lépések a webes felületen (a script ezeket nem végzi el):');
  MANUAL_STEPS.forEach((step, i) => print(`${i + 1}. ${step}`));
  return 0;
}

function addExisting(o) {
  const number = positiveNumber(o.project, 'a --project értéke');
  runSteps(planAddExisting(o.repo, o['project-owner'], number), writer(o.apply), o.repo);
  if (!o.apply) print('Próbafutás: a parancs nem futott le. Futtatás: --apply.');
  return 0;
}

function viewProblem(view, found) {
  if (!found) return 'nincs ilyen nevű nézet';
  const problems = [];
  if (found.layout !== LAYOUT_ENUM[view.layout]) problems.push(`az elrendezése ${found.layout}`);
  if ((found.filter ?? '').trim() !== (view.filter ?? '')) problems.push(`a szűrője "${found.filter ?? ''}"`);
  if (view.columns) {
    const columns = (found.verticalGroupByFields?.nodes ?? []).map(f => f.name).filter(Boolean);
    if (columns.join('\n') !== view.columns) problems.push(`az oszlopmezője: ${columns.join(', ') || 'nincs'}`);
  }
  return problems.length ? problems.join('; ') : null;
}

function verify(o) {
  const [owner, name] = splitRepo(o.repo);
  const number = positiveNumber(o.project, 'a --project értéke');
  let failed = false;
  const check = (label, fn) => {
    try {
      const problem = fn();
      if (problem) {
        failed = true;
        print(`hiba: ${label}: ${problem}`);
      } else print(`ok: ${label}`);
    } catch (error) {
      if (!(error instanceof GhError || error instanceof CheckError)) throw error;
      failed = true;
      print(`hiba: ${label}: ${error.message}`);
      if (error.stderr) process.stderr.write(error.stderr);
    }
  };
  const missing = (wanted, have) => wanted.filter(w => !have.some(h => sameName(h, w)));

  let planning;
  const planningData = () => {
    if (planning) return planning;
    planning = ghJson(['api', 'graphql', '-f', `query=${PLANNING_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`]).data.repository;
    warnIfFull('az issue típusok listája', planning.issueTypes?.nodes ?? [], LIMIT.planning);
    warnIfFull('az issue mezők listája', planning.issueFields?.nodes ?? [], LIMIT.planning);
    return planning;
  };
  check(`issue típusok (${ISSUE_TYPES.join(', ')})`, () => {
    const enabled = (planningData().issueTypes?.nodes ?? []).filter(t => t.isEnabled).map(t => t.name);
    const lack = missing(ISSUE_TYPES, enabled);
    return lack.length ? `hiányzik vagy ki van kapcsolva: ${lack.join(', ')}` : null;
  });
  check(`issue mezők (${ISSUE_FIELDS.join(', ')})`, () => {
    const lack = missing(ISSUE_FIELDS, (planningData().issueFields?.nodes ?? []).map(f => f.name).filter(Boolean));
    return lack.length ? `hiányzik: ${lack.join(', ')}` : null;
  });
  check(`natív issue-státusz (${STATUS_OPTIONS.join(', ')})`, () => {
    const statuses = ghJson(['api', `repos/${o.repo}/planning-statuses`]);
    const lack = [...(statuses.some(isDraft) ? [] : ['Draft']), ...missing(STATUS_OPTIONS.filter(name => name !== 'Draft'), statuses.filter(s => !isDraft(s)).map(s => s.name))];
    if (lack.length) return `hiányzó státusz: ${lack.join(', ')}`;
    // The Project sync pairs the issue status with a Status option by name, so Draft must keep its name.
    const draft = statuses.find(isDraft);
    return sameName(draft.name, 'Draft') ? null : `a 0 id-jű Draft státusz neve ${draft.name}, a Project szinkron név szerint párosít`;
  });

  let labels;
  const labelData = () => (labels ??= labelList(o.repo));
  for (const wanted of CORE_LABELS) {
    check(`${wanted.name} label (${wanted.color})`, () => {
      const current = labelData().find(l => sameName(l.name, wanted.name));
      if (!current) return 'nincs ilyen label';
      if (current.color.toLowerCase() !== wanted.color) return `a színe ${current.color}`;
      if ((current.description ?? '') !== wanted.description) return `a leírása "${current.description ?? ''}"`;
      return null;
    });
  }
  check(`area/ labelek (${AREA_COUNT.min}-${AREA_COUNT.max} darab, ${AREA_COLOR})`, () => {
    const areas = labelData().filter(l => l.name.toLowerCase().startsWith('area/'));
    if (areas.length < AREA_COUNT.min || areas.length > AREA_COUNT.max) return `${areas.length} darab van: ${areas.map(l => l.name).join(', ') || 'egy sem'}`;
    const wrong = areas.filter(l => l.color.toLowerCase() !== AREA_COLOR);
    return wrong.length ? `más színű: ${wrong.map(l => `${l.name} (${l.color})`).join(', ')}` : null;
  });
  check(`régi labelek törölve (${LEGACY_LABELS.join(', ')})`, () => {
    const present = labelData().filter(e => LEGACY_LABELS.some(l => sameName(e.name, l))).map(e => e.name);
    return present.length ? `megvan: ${present.join(', ')}` : null;
  });
  let milestones;
  const versions = () => (milestones ??= milestoneList(o.repo, 'all')).filter(m => MILESTONE_PATTERN.test(m.title));
  check('van v<szám>.<szám> milestone', () => (versions().length ? null : 'nincs ilyen nevű milestone'));
  check('a v<szám>.<szám> milestone-ok leírása nem üres', () => {
    const empty = versions().filter(m => !(m.description ?? '').trim()).map(m => m.title);
    return empty.length ? `üres a leírása: ${empty.join(', ')}` : null;
  });

  let info;
  const projectData = () => (info ??= projectInfo(ghJson(['project', 'view', number, '--owner', o['project-owner'], '--format', 'json']).id));
  check(`a Project Status opciói pontosan: ${STATUS_OPTIONS.join(', ')}`, () => {
    const field = projectData().field;
    if (!field) return 'nincs Status nevű single select mező';
    const names = field.options.map(opt => opt.name);
    return names.join('\n') === STATUS_OPTIONS.join('\n') ? null : `a jelenlegi opciók: ${names.join(', ')}`;
  });
  check(`a ${o.repo} repó linkelve a Projecthez`, () => (projectData().repositories.nodes.some(r => r.nameWithOwner.toLowerCase() === o.repo.toLowerCase()) ? null : 'nincs linkelve'));
  for (const view of VIEWS) {
    const what = [view.layout, view.filter ? `szűrő: ${view.filter}` : 'szűrő nélkül', ...(view.columns ? [`oszlopok: ${view.columns}`] : [])].join(', ');
    check(`${view.name} nézet (${what})`, () => viewProblem(view, projectData().views.nodes.find(v => v.name === view.name)));
  }
  check(`csak a három nézet van (${VIEWS.map(v => v.name).join(', ')})`, () => {
    const extra = projectData().views.nodes.filter(isExtraView).map(v => v.name);
    return extra.length ? `más nézet is van: ${extra.join(', ')}` : null;
  });
  check(`az "${AUTO_ADD}" workflow be van kapcsolva`, () => {
    const flows = (projectData().workflows?.nodes ?? []).filter(w => sameName(w.name, AUTO_ADD));
    if (!flows.length) return `nincs "${AUTO_ADD}" nevű workflow`;
    return flows.some(w => w.enabled) ? null : 'ki van kapcsolva';
  });

  for (const step of MANUAL_CHECKS) print(`kézi ellenőrzés kell: ${step}`);
  return failed ? 1 : 0;
}

function isDraft(status) {
  return status?.id === DRAFT.id;
}
const matches = (status, wanted) => (wanted === DRAFT ? isDraft(status) : Boolean(status) && !isDraft(status) && status.category === wanted.category);
const describe = wanted => (wanted === DRAFT ? `Draft (${DRAFT.id} id-jű státusz)` : `${wanted.category} kategóriájú státusz`);

// from: the statuses the command may start from; refusal: why any other status writes nothing.
function setStatus(o, issue, target, from, refusal) {
  const number = positiveNumber(issue, 'az issue száma');
  const current = issueStatus(o.repo, number);
  if (!from.some(wanted => matches(current, wanted))) {
    throw new CheckError(`a #${number} státusza ${current?.name ?? 'nincs'}, ${refusal}: semmi nem íródott`);
  }
  if (matches(current, target)) {
    print(`ok: a #${number} státusza már ${current.name}`);
    return 0;
  }
  const status = ghJson(['api', `repos/${o.repo}/planning-statuses`]).find(s => matches(s, target));
  if (!status) throw new CheckError(`a repó planning-statuses listájában nincs ${describe(target)}`);
  writer(o.apply)(['api', '-X', 'PATCH', `repos/${o.repo}/issues/${number}`, '-f', `status=${status.name}`, '--jq', '.status.name']);
  if (!o.apply) {
    print('Próbafutás: a parancs nem futott le. Futtatás: --apply.');
    return 0;
  }
  const after = issueStatus(o.repo, number);
  if (after?.id !== status.id) throw new CheckError(`írás után a #${number} státusza ${after?.name ?? 'nincs'}, nem ${status.name}`);
  print(`ok: a #${number} státusza ${after.name}`);
  return 0;
}

function editLabels(o, issue, flags) {
  writer(o.apply)(['issue', 'edit', positiveNumber(issue, 'az issue száma'), '--repo', o.repo, ...flags]);
  if (!o.apply) print('Próbafutás: a parancs nem futott le. Futtatás: --apply.');
  return 0;
}

function printIssues(issues, empty) {
  if (!issues.length) print(empty);
  for (const i of issues.sort((a, b) => a.number - b.number)) print(`#${i.number} ${i.title} ${i.url}`);
}

const openIssues = (repo, filter, what) =>
  warnIfFull(what, ghJson(['issue', 'list', '--repo', repo, '--state', 'open', '--json', 'number,title,url', '--limit', String(LIMIT.issues), ...filter]), LIMIT.issues);

// The search takes status names, so the names come from planning-statuses: a renamed Backlog or Todo is still found, Draft never.
const statusQualifier = name => `status:${/\s/.test(name) ? `"${name}"` : name}`;

function queue(o) {
  const pickable = ghJson(['api', `repos/${o.repo}/planning-statuses`]).filter(s => FREE.some(wanted => matches(s, wanted)));
  if (o.milestone !== undefined && !milestoneList(o.repo, 'open').some(m => m.title === o.milestone)) throw new CheckError(`nincs ilyen nyitott milestone: ${o.milestone}`);
  const scope = o.milestone === undefined ? [] : [`milestone:"${o.milestone}"`];
  // An issue that waits for a human's answer is not pickable, as free also refuses it.
  const issues = pickable.flatMap(s => openIssues(o.repo, ['--search', [...scope, statusQualifier(s.name), 'no:assignee', '-label:needs-human'].join(' ')], `a ${s.name} keresés`));
  printIssues(issues, o.milestone === undefined ? 'nincs felvehető issue' : `nincs felvehető issue a ${o.milestone} milestone-ban`);
  const unset = gh(['api', '-X', 'GET', 'search/issues', '-f', `q=repo:${o.repo} is:issue is:open no:status`, '-f', 'advanced_search=true', '--jq', '.total_count']).trim();
  print(`státusz nélküli nyitott issue: ${unset} (ezeket ágens nem veszi fel)`);
  return 0;
}

const linkedPulls = (repo, number) => {
  const [owner, name] = splitRepo(repo);
  return ghJson(['api', 'graphql', '-f', `query=${LINKED_PULLS_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`]).data.repository.issue.closedByPullRequestsReferences.nodes;
};

function free(o, [number]) {
  const issue = ghJson(['api', `repos/${o.repo}/issues/${number}`]);
  const assignees = (issue.assignees ?? []).map(a => a.login);
  const reasons = [
    issue.pull_request && 'pull request, nem issue',
    issue.state !== 'open' && 'le van zárva',
    !FREE.some(wanted => matches(issue.status, wanted)) && `a státusza ${issue.status?.name ?? 'nincs'}, nem Backlog vagy Todo`,
    assignees.length && `hozzá van rendelve: ${assignees.join(', ')}`,
    labelNames(issue).some(l => sameName(l, 'needs-human')) && 'needs-human label van rajta, válaszra vár',
  ].filter(Boolean);
  // The GraphQL issue field does not resolve a pull request number, and a closed issue is not free whatever its pull requests.
  if (!issue.pull_request && issue.state === 'open') {
    const pulls = linkedPulls(o.repo, number).map(pr => `${pr.repository.nameWithOwner}#${pr.number}`);
    if (pulls.length) reasons.push(`van kapcsolódó nyitott PR-je: ${pulls.join(', ')}`);
  }
  print(reasons.length ? `#${number} nem szabad: ${reasons.join('; ')}` : `#${number} szabad`);
  return reasons.length ? 1 : 0;
}

const labelNames = issue => (issue.labels ?? []).map(l => (typeof l === 'string' ? l : l.name));

// The agent writes its questions before it adds needs-human, and agent and user share one GitHub account,
// so every comment or submitted review by a non-bot after the latest needs-human labeled event is an answer.
function answerState(repo, number) {
  const labeled = ghPages([`repos/${repo}/issues/${number}/events?per_page=100`])
    .filter(e => e.event === 'labeled' && sameName(e.label?.name ?? '', 'needs-human'))
    .map(e => Date.parse(e.created_at));
  if (!labeled.length) return 'a needs-human felrakásának ideje nem olvasható ki';
  const since = Math.max(...labeled);
  const linked = linkedPulls(repo, number);
  warnIfFull(`a #${number} kapcsolódó nyitott PR-jei`, linked, LIMIT.linkedPulls);
  const later = (items, time) => items.some(c => c.user?.type !== 'Bot' && Date.parse(c[time]) > since);
  // A pending review has no submitted_at, so neither it nor a review comment of it counts.
  const pullAnswered = pr => {
    const base = `repos/${pr.repository.nameWithOwner}`;
    if (later(ghPages([`${base}/issues/${pr.number}/comments?per_page=100`]), 'created_at')) return true;
    const reviews = ghPages([`${base}/pulls/${pr.number}/reviews?per_page=100`]);
    const submitted = new Set(reviews.filter(r => r.submitted_at).map(r => r.id));
    const comments = ghPages([`${base}/pulls/${pr.number}/comments?per_page=100`]).filter(c => c.pull_request_review_id == null || submitted.has(c.pull_request_review_id));
    return later(comments, 'created_at') || later(reviews, 'submitted_at');
  };
  const answered = later(ghPages([`repos/${repo}/issues/${number}/comments?per_page=100`]), 'created_at') || linked.some(pullAnswered);
  return answered ? 'új komment a needs-human óta' : 'nincs komment a needs-human óta';
}

function list(o) {
  const issues = openRepoIssues(o.repo);
  if (!issues.length) print('nincs nyitott issue');
  for (const issue of issues) {
    const cells = [`#${issue.number}`, issue.status ?? 'nincs státusz', issue.milestone ?? 'nincs milestone', issue.labels.join(', ') || '-', issue.assignees.join(', ') || '-', issue.title];
    if (issue.labels.some(l => sameName(l, 'needs-human'))) cells.push(answerState(o.repo, issue.number));
    print(cells.join(' | '));
  }
  return 0;
}

const RUN = {
  install,
  'add-existing': addExisting,
  verify,
  ready: (o, [n]) => setStatus(o, n, READY, [DRAFT], 'nem Draft'),
  draft: (o, [n]) => setStatus(o, n, DRAFT, [DRAFT, ...OPEN], `Draftra csak nyitott issue állítható (${OPEN.map(s => s.category).join(', ')} kategória)`),
  'needs-human': (o, [n]) => editLabels(o, n, ['--add-label', 'needs-human']),
  answered: (o, [n]) => editLabels(o, n, ['--remove-label', 'needs-human']),
  queue,
  free,
  list,
  waiting: o => {
    printIssues(openIssues(o.repo, ['--label', 'needs-human'], 'a needs-human issue-k'), 'nincs emberre váró issue');
    return 0;
  },
};

function usage() {
  return [
    'használat: node github-issue-management.mjs <parancs> [kapcsolók]',
    '',
    'Parancsok:',
    ...Object.entries(COMMANDS).flatMap(([, c]) => [`  ${c.summary}`, `      ${c.detail}`]),
    '',
    'Kilépési kód: 0 rendben, 1 ellenőrzés elbukott, gh-hiba vagy váratlan hiba, 2 használati hiba.',
    'Részletek: node github-issue-management.mjs <parancs> --help',
  ].join('\n');
}

function main(argv) {
  const [name, ...rest] = argv;
  if (!name || name === '--help' || name === '-h') {
    if (!name) throw new UsageError('hiányzik a parancs');
    print(usage());
    return 0;
  }
  const command = COMMANDS[name];
  if (!command) throw new UsageError(`ismeretlen parancs: ${name}`);
  if (rest.includes('--help') || rest.includes('-h')) {
    print(`használat: node github-issue-management.mjs ${command.summary}\n\n${command.detail}`);
    return 0;
  }
  let parsed;
  try {
    parsed = parseArgs({
      args: rest,
      options: Object.fromEntries(Object.entries(command.options).map(([k, type]) => [k, { type }])),
      allowPositionals: command.positionals > 0,
      strict: true,
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  for (const key of command.required) if (!parsed.values[key]) throw new UsageError(`hiányzik: --${key}`);
  if (parsed.positionals.length !== command.positionals) throw new UsageError(`a ${name} ${command.positionals} pozicionális argumentumot vár`);
  if (parsed.values.repo) splitRepo(parsed.values.repo);
  if (parsed.values.milestone !== undefined) milestoneName(parsed.values.milestone);
  if (command.positionals) positiveNumber(parsed.positionals[0], 'az issue száma');
  return RUN[name](parsed.values, parsed.positionals);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`hiba: ${error.message}\n\n${usage()}\n`);
    process.exitCode = 2;
  } else if (error instanceof GhError) {
    process.stderr.write(`hiba: ${error.message}\n${error.stderr ?? ''}`);
    process.exitCode = 1;
  } else if (error instanceof CheckError) {
    process.stderr.write(`hiba: ${error.message}\n`);
    process.exitCode = 1;
  } else {
    process.stderr.write(`hiba: váratlan hiba: ${error?.message ?? error}\n`);
    process.exitCode = 1;
  }
}
