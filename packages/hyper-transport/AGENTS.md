# @easter-review-desk/hyper-transport

This package registers the HTTP contract handlers and HTML routes with Hyper.
The server owns configuration, migrations, authentication and listeners.
It passes a single process context and its request gate to the server entry.

The exports map lists the server, settings decoder, command, request checks,
static files and the HTTP, HTML and MCP handlers used by application and fixture code.
Keep every import through one of these entries. Keep the upstream Hyper packages unchanged.

Build the frame bootstrap with `bun run build` before using the HTML handlers.
Run `bun run test`, `bun run typecheck` and `bun run lint` from this package.
The server runtime tests cover the production listener and the contract tests
compare the operations to the checked-in OpenAPI document.
