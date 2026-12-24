import commitScopes from "./.agents/config/commit-scopes.json" with { type: "json" }

// The home folder of a person on macOS, Linux or Windows, also with dashes, as Claude Code names its project folders.
// A placeholder such as `<name>`, a web address and the folder /home/runner of the GitHub runners do not match.
export const homeFolder = /\/Users\\*\/(?<!https?:(?:\\*\/){2}[\w.:/%~\\-]*)[\p{L}\p{N}_]|(?<![\p{L}\p{N}_.\\-])\\*\/home\\*\/(?!runner(?!\.?[\p{L}\p{N}_-]))[\p{L}\p{N}_]|[A-Za-z]:\\+[Uu]sers\\+[\p{L}\p{N}_]|(?<![\p{L}\p{N}_}&])-Users-[\p{L}\p{N}_]|(?<![\p{L}\p{N}_}&-])-home-(?!runner-)[\p{L}\p{N}_]/u

export default {
  extends: ["@commitlint/config-conventional"],
  defaultIgnores: false,
  // The title of a pull request becomes the message on main.
  plugins: [{ rules: { "home-folder": ({ header }) => [!homeFolder.test(header ?? ""), "the title holds the path of a home folder on somebody's computer"] } }],
  rules: { "scope-enum": [2, "always", commitScopes.scopes], "home-folder": [2, "always"] },
}
