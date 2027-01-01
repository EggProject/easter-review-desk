# Review Desk

A Review Deskben képeket, mentett HTML-oldalakat, szövegeket és videókat nézhetsz át. A böngészőben jelöléseket és döntéseket menthetsz, az MCP-kliensből pedig lekérheted az eredményt.

## Indítás

A [fejlesztői környezetben](docs/product/quickstart.md#összeállítás) indítsd el a Dockert. A tároló gyökerében építsd fel az alkalmazást, majd indítsd el a helyi PostgreSQL-adatbázissal és a mentőszolgáltatással.

Új példányt normál felhasználóként indíts. A parancs a te nevedben hozza létre az adatmappát, és megáll, ha az már létezik. Korábbi telepítésnél előbb olvasd el [az adatok megőrzéséről szóló útmutatót](docs/deployment/docker.md#korábbi-fájlos-telepítés).

```sh
bun install --frozen-lockfile
bun run build --filter='!./apps/deploy'
test "$(id -u)" -ne 0 &&
  mkdir -p apps/deploy/docker/.local &&
  mkdir -m 700 apps/deploy/docker/.local/data &&
  PUID="$(id -u)" PGID="$(id -g)" DESK_PORT=3000 HTML_PORT=3001 \
  mise exec -- bun apps/deploy/src/local-compose.ts \
    --env-file apps/deploy/docker/local.env -f apps/deploy/docker/compose.yaml
```

Hozd létre az [első fiókot](docs/deployment/docker.md#az-első-belépés), és nyisd meg Chrome-ban a [Review Desket](http://127.0.0.1:3000/). A **Várakozók** listán keresd majd a feltöltött tételt.

- A [fejlesztői útmutató](docs/product/quickstart.md) egy HTML-csomag feltöltésén és visszaolvasásán keresztül mutatja be a HTTP- és az MCP-hívásokat, a projekt beállítását és a Chrome-bővítmény letöltését és betöltését.
- A [rendszerábrák](docs/product/system.md) a kérések, események és mentett adatok útját mutatják.
- A [tailnet-telepítési útmutató](docs/deployment/tailnet.md) a szerver tartós futtatását a Tailscale Serve mögött és a korábbi telepítés eredményeit írja le.
- A [Docker-útmutató](docs/deployment/docker.md) a helyi, Dockerből futó változatot, a mentést és a visszaállítást, a [Synology-útmutató](docs/deployment/synology.md) a NAS-telepítést írja le.

## Képernyőképek

[Várakozók](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-inbox.png) · [Mentett HTML-oldal](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-html.png) · [Beküldések](https://github.com/EggProject/easter-review-desk/blob/fc247b07b36ea6af15bae23e7021b5f52a10a87d/docs/evidence/issue-87/docs-submissions.png)

## Közös Turborepo-gyorsítótár

A `turbo` parancsok helyi gyorsítótárral minden beállítás nélkül működnek. A saját üzemeltetésű, közös gyorsítótárhoz az olvasó értékek kellenek. Ezeket a projekt tulajdonosától kapod meg. Tárold őket a repositoryn kívül, egy csak általad olvasható fájlban:

| Változó | Érték |
| --- | --- |
| `TURBO_API` | a szerver címe, titok |
| `TURBO_TOKEN` | az olvasó token, titok |
| `TURBO_REMOTE_CACHE_SIGNATURE_KEY` | az aláíró kulcs, titok |
| `TURBO_TEAM` | a projekt neve |
| `TURBO_CACHE` | `local:rw,remote:r`, mert az olvasó token nem tölthet fel |

Build előtt töltsd be a fájlt abba a terminálba, amelyben dolgozol. A `TURBO_ENV_FILE` a fájl útvonala:

```sh
set -a; . "$TURBO_ENV_FILE"; set +a
mise exec -- bun run build --filter='!./apps/deploy'
```

A kimenetben a `Remote caching enabled` sor jelzi, hogy a Turbo a közös gyorsítótárat is használja. A szerver elérését ez a parancs próbálja ki, a helyi gyorsítótár nélkül:

```sh
mise exec -- bunx turbo run build --filter='!./apps/deploy' --cache=remote:r
```

A `cache hit` találat a szerverről jött. Hibás cím vagy token mellett a build ugyanúgy lefut, de mindig `cache miss` látszik. Ha a szerver nem érhető el, a `TURBO_CACHE=local:rw` beállítással a build azonnal, helyi gyorsítótárral fut. A `turbo login` és a `turbo link` parancsra nincs szükség.

A gyorsítótárat az író tokennel rendelkező buildgép tölti fel. A GitHubon futó CI csak olvassa, a forkból érkező pull requestek futása nem éri el. A Dependabot futásai sem kapják meg a GitHub Actions titkait.

A böngészős tesztek és a gyökér ellenőrzéseinek eredménye is ide kerül. A közös gyorsítótár eredményei linuxos buildgépről származnak, és a Turbo kulcsában nincs benne az operációs rendszer. Ha egy taskot a saját gépeden kell lefuttatni, add a parancshoz a `--force` kapcsolót.

### Forráskód

[Build](package.json#L4-L15) · [Indítás](packages/hyper-transport/src/runtime/config.ts#L34-L46) · [Tételtípusok](packages/http-contract/src/http/reviews/requests.ts#L9-L19) · [Műveletek](packages/mcp-contract/src/mcp/tools.ts#L13-L22)

## Claude Code

Állítsd a `DESK_URL` értékét a Desk címére, záró perjel nélkül. Helyben a
loopback cím HTTP-n is használható, más gépen HTTPS szükséges.

```sh
claude mcp add --transport http review-desk "$DESK_URL/mcp"
```

A Claude Code-ban nyisd meg a `/mcp` menüt. Lépj be a böngészőben, ellenőrizd
a kliens azonosítóját és a válasz címét, majd engedélyezd a hozzáférést.
Az útmutatót a `skill://review-desk/SKILL.md` címen éred el.
