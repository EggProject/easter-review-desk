import commitScopes from "./.agents/config/commit-scopes.json" with { type: "json" }

export default {
  extends: ["@commitlint/config-conventional"],
  defaultIgnores: false,
  rules: { "scope-enum": [2, "always", commitScopes.scopes] },
}
