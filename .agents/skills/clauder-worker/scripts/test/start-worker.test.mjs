import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const script = fileURLToPath(new URL("../start-worker.mjs", import.meta.url));
const config = JSON.parse(readFileSync(new URL("../../worker-config.json", import.meta.url), "utf8"));
const [first, second] = config.models;

// Ideiglenes repó távoli párral; a clauder és a mise hamis parancs a PATH elején.
function setup(t, clauder = 'printf "%s\\n" "$PWD" "$MISE_TRUSTED_CONFIG_PATHS" "$@"', available = config.models) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "start-worker-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const main = join(root, "main"), bin = join(root, "bin"), brief = join(root, "brief.md");
  mkdirSync(join(main, ".agents", "config"), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(main, ".agents", "config", "folders.json"), '{"worktree-folder":"../work"}');
  const models = config.models.map((model) => ({ model, available: available.includes(model), efforts: [{ effort: "medium" }] }));
  writeFileSync(join(main, ".agents", "config", "models.json"), JSON.stringify({ models }));
  writeFileSync(brief, "a feladat szövege");
  for (const [name, body] of [["clauder", clauder], ["mise", `echo "$@" >> "${root}/mise.log"`]]) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: main, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  git("init", "-b", "main"); git("add", "."); git("commit", "-m", "init");
  git("clone", "--bare", main, join(root, "origin.git")); git("remote", "add", "origin", join(root, "origin.git"));
  const environment = { ...process.env, PATH: `${bin}:${process.env.PATH}`, SHELL: "/bin/sh", XDG_STATE_HOME: join(root, "state") };
  const options = (...extra) => [script, "--name", "teszt", "--branch", "uj-ag", "--brief", brief, ...extra];
  const run = (...extra) => spawnSync(process.execPath, options(...extra), { cwd: main, env: environment, encoding: "utf8" });
  return { root, main, git, run, options, environment, worktree: join(root, "work", "uj-ag") };
}

test("új worktree-ben, előkészítés után, a teljes paranccsal indít", (t) => {
  const { root, run, worktree } = setup(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const lines = result.stdout.split("\n");
  assert.deepEqual(lines.slice(0, 2), [worktree, worktree]);
  assert.deepEqual(lines.slice(2, 12), ["-p", "--name", `teszt-${first}`, "--model", first, "--effort", "medium", "--permission-mode", "dontAsk", "--settings"]);
  assert.match(lines[12], /clauder-worker\/worker-settings\.json$/);
  assert.match(result.stdout, /# A munkás szabályai[\s\S]*a feladat szövege/);
  assert.equal(readFileSync(join(root, "mise.log"), "utf8").trim().split("\n").length, config.prepare.length);
});

test("felváltva adja a modelleket, a szerző helyett a másikat", (t) => {
  const { run } = setup(t);
  const model = (result) => /--model (\S+)/.exec(result.stderr)[1];
  assert.deepEqual([model(run()), model(run()), model(run())], [first, second, first]);
  assert.equal(model(run("--author", first)), second);
  assert.equal(model(run("--author", second)), first);
  assert.equal(model(run("--author", "opus")), second);
});

test("a models.json szerint nem elérhető modellt kihagyja", (t) => {
  const { run } = setup(t, "exit 0", [second]);
  for (let count = 0; count < 2; count += 1) assert.match(run().stderr, new RegExp(`--model ${second.replace(".", "\\.")} `));
  assert.equal(run("--author", second).status, 2);
});

test("a --print semmit nem hoz létre és nem indít", (t) => {
  const { root, run, worktree } = setup(t);
  const result = run("--print");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /clauder -p --name/);
  assert.equal(existsSync(worktree) || existsSync(join(root, "state")), false);
});

test("meglévő ágból nyit worktree-t, a fő checkoutban megáll", (t) => {
  const { git, run, worktree } = setup(t);
  git("branch", "uj-ag");
  assert.equal(run().status, 0);
  assert.equal(existsSync(worktree), true);
  git("worktree", "remove", "--force", worktree); git("switch", "uj-ag");
  const refused = run();
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /fő checkoutban/);
});

test("a csak távoli ág tartalmára nyit worktree-t", (t) => {
  const { git, run, worktree } = setup(t);
  git("switch", "-c", "uj-ag"); git("commit", "--allow-empty", "-m", "távoli munka"); git("push", "origin", "uj-ag");
  git("switch", "main"); git("branch", "-D", "uj-ag");
  assert.equal(run().status, 0);
  assert.equal(git("-C", worktree, "log", "-1", "--format=%s").trim(), "távoli munka");
});

test("egy hosszabb nevű ágat nem néz a kért ágnak", (t) => {
  const { git, run } = setup(t);
  git("push", "origin", "main:refs/heads/uj-ag/masik");
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

test("a közös .git hookját nem futtatja", (t) => {
  const { root, main, run } = setup(t);
  const hook = join(main, ".git", "hooks", "post-checkout");
  mkdirSync(join(main, ".git", "hooks"), { recursive: true });
  writeFileSync(hook, `#!/bin/sh\ntouch "${root}/hook-ran"\n`);
  chmodSync(hook, 0o755);
  assert.equal(run().status, 0);
  assert.equal(existsSync(join(root, "hook-ran")), false);
});

test("átírt eszközbeállításnál telepítés előtt megáll, átnézés után indul", (t) => {
  const { root, run, worktree } = setup(t);
  assert.equal(run().status, 0);
  const before = readFileSync(join(root, "mise.log"), "utf8");
  for (const file of ["mise.toml", "mise.local.toml", "package.json"]) {
    writeFileSync(join(worktree, file), "");
    const refused = run();
    assert.equal(refused.status, 2);
    assert.ok(refused.stderr.includes(file), refused.stderr);
    if (file !== "package.json") rmSync(join(worktree, file));
  }
  assert.equal(readFileSync(join(root, "mise.log"), "utf8"), before);
  assert.equal(run("--reviewed").status, 0);
});

test("hiányzó kapcsolónál 2-vel, a munkás hibájánál annak kódjával lép ki", (t) => {
  const { main, run, environment } = setup(t, "exit 7");
  assert.equal(spawnSync(process.execPath, [script], { cwd: main, env: environment }).status, 2);
  assert.equal(run().status, 7);
});

test("leállításkor a munkás folyamata is leáll", async (t) => {
  const { main, options, environment } = setup(t, "echo $$; exec tail -f /dev/null");
  const child = spawn(process.execPath, options(), { cwd: main, env: environment, stdio: ["ignore", "pipe", "ignore"] });
  const exited = new Promise((done) => child.on("close", done));
  const worker = Number(await new Promise((done) => child.stdout.once("data", done)));
  child.kill("SIGTERM");
  await exited;
  assert.throws(() => process.kill(worker, 0), { code: "ESRCH" });
});

test("az indítás pillanatában érkező jel is leállítja a munkást", (t) => {
  const { root, main, options, environment } = setup(t);
  const preload = join(root, "signal-after-spawn.mjs"), workerFile = join(root, "worker.pid"), shell = join(root, "bin", "shell");
  // A spawn visszatérése a két lépés közti legkorábbi pillanat: itt érkezik a jel, időzítő és terhelés nélkül.
  writeFileSync(preload, `import childProcess from "node:child_process";
import { writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const spawn = childProcess.spawn;
childProcess.spawn = (...args) => {
  const child = spawn(...args);
  writeFileSync(${JSON.stringify(workerFile)}, String(child.pid));
  process.kill(process.pid, "SIGTERM");
  return child;
};
syncBuiltinESMExports();
`);
  // A kimenetét elengedi, különben egy árván maradt munkás miatt a teszt nem érne véget.
  writeFileSync(shell, "#!/bin/sh\nexec tail -f /dev/null >/dev/null 2>&1\n");
  chmodSync(shell, 0o755);
  const result = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, ...options()], { cwd: main, env: { ...environment, SHELL: shell }, encoding: "utf8" });
  // Most olvassa be, mert a setup takarítása a fájlt előbb törli, mint hogy egy későbbi takarítás olvashatná.
  const worker = Number(readFileSync(workerFile, "utf8"));
  t.after(() => {
    try { process.kill(-worker, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; }
  });
  assert.equal(result.signal, null, result.stderr);
  assert.equal(result.status, 1, result.stderr);
  assert.throws(() => process.kill(worker, 0), { code: "ESRCH" });
});
