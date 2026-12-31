# @easter-review-desk/http-contract

Define HTTP requests, responses, endpoint groups and OpenAPI generation.

## Consumers

The server consumes the groups. The web client and extension read the request and preference shapes. MCP uses the task result and upload rules. The contract test package publishes the document.

## Public entry

`@easter-review-desk/http-contract/http-contract` is the public entry. Only the paths listed in `package.json` are public.

The main entry exports ReviewDeskApi. The http folder contains one directory per route group. The openapi folder describes the session body, serializes the document and writes it to a caller-supplied URL. Share data with MCP through domain schemas.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Use the pinned Effect guide and keep strict optional fields enabled.
Run `mise exec -- bun run test` from this package for the public entry checks in
`test/http-contract.test.ts`. Check a changed wire format with its consumers and the
[contract tests](../contract/AGENTS.md).
