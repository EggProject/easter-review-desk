# @easter-review-desk/mcp-contract

Define MCP tool input, result and error schemas.

## Consumers

The server registers the tools and validates data from callers. The test kit and contract tests verify the wire shapes.

## Public entry

`@easter-review-desk/mcp-contract/mcp-contract` is the public entry. Only the paths listed in `package.json` are public.

The main entry exports the tool catalogue and strict parsing options. The mcp folder holds a module for each operation and the shared wire formats. Use domain fields for search and list projections. Use the HTTP task and upload bounds without a reverse dependency.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Use the pinned Effect guide and keep strict optional fields enabled.
Run `mise exec -- bun run test` from this package for the public entry checks in
`test/mcp-contract.test.ts`. Check a changed wire format with its consumers and the
[contract tests](../contract/AGENTS.md).
