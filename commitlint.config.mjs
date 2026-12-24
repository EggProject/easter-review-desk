import semantic from "./.agents/config/git-semantic.json" with { type: "json" }

export default {
  extends: ["@commitlint/config-conventional"],
  defaultIgnores: false,
  rules: { "scope-enum": [2, "always", semantic.scopes] },
}
