# A munkás jogai

A [worker-settings.json](../worker-settings.json) a Claude Code saját beállításaiból áll. Ezt a leírást a beállítások változtatásakor vagy egy elutasított művelet vizsgálatakor olvasod.

| Beállítás | Mit ad |
|---|---|
| `blockReadsOutsideWorkingDirectories`, `blockWritesOutsideWorkingDirectories` | a worktree-n kívül nem olvas és nem ír |
| `sandbox.enabled`, `failIfUnavailable`, `allowUnsandboxedCommands: false` | a határ a parancsokra is érvényes, és sandbox nélkül semmi nem fut |
| `sandbox.network.allowedDomains: ["*"]`, `WebSearch`, `WebFetch`, `exa` | állandó internetelérés |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`, `sandbox.credentials` | a kulcsok és tokenek nem jutnak el a munkás parancsaihoz |
| `sandbox.filesystem.allowRead` | a `mise` telepített eszközei olvashatók, különben a `node` és a `bun` nem indul |

## Korlátok

- A repó közös `.git` mappája írható marad, mert a commithoz kell.
- A `git push` tiltása parancsminta, nem védőfal. A push joga a feladatban sem adható oda.
- A mappahatár a fájlokat védi, a hálózat nyitott. Titkot a feladatba és a worktree-be ne tegyél.
- A sandbox leírása az `allowedDomains` magában álló `*` értékét nem említi, csak a próba igazolja.

## Próba a beállítások változtatása után

Mindkét modell egy próbafutásban:

- elutasítást kap a `../` alá írásra és a worktree-n kívüli olvasásra, paranccsal és fájleszközzel is;
- sikerrel futtatja a `mise exec -- node --version` és a `curl -sSI https://example.com` parancsot, egy webes keresést és egy commitot;
- a környezetében nem lát kulcsot vagy tokent.

## Források

[Beállítások](https://code.claude.com/docs/en/settings-reference), [worktree](https://code.claude.com/docs/en/worktrees), [sandbox](https://code.claude.com/docs/en/sandbox-reference), [környezeti változók](https://code.claude.com/docs/en/env-vars), [mise](https://mise.jdx.dev/configuration/settings.html).
