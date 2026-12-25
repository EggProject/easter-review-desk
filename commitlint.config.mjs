import commitScopes from "./.agents/config/commit-scopes.json" with { type: "json" }
import { homeFolder } from "./.github/scripts/commits/home-folder.mts"

export default {
  extends: ["@commitlint/config-conventional"],
  defaultIgnores: false,
  // The title of a pull request becomes the message on main.
  plugins: [{ rules: { "home-folder": ({ header }) => [!homeFolder.test(header ?? ""), "the title holds the path of a home folder on somebody's computer"] } }],
  rules: { "scope-enum": [2, "always", commitScopes.scopes], "home-folder": [2, "always"] },
}
