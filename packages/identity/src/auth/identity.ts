import { apiKey } from "@better-auth/api-key"
import { createKyselyAdapter } from "@better-auth/kysely-adapter"
import { betterAuth, type BetterAuthOptions } from "better-auth"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { cimd } from "@better-auth/cimd"
import { fetchClientMetadataResource } from "@better-auth/cimd/node"
import { mcp } from "@better-auth/mcp"
import type { IdentitySettings } from "../settings.ts"
import { admin, jwt } from "better-auth/plugins"
import { Schema } from "effect"
import type { Pool } from "pg"
import { additionalFields } from "./preferences/fields.ts"
import { attempts } from "./attempts.ts"
import { extensionClientId, extensionResource, extensionScopes, permitsExtensionGrant } from "./extension-client.ts"
import { registerExtensionClient } from "./extension-registration.ts"

const login = Schema.Struct({ email: Schema.NonEmptyString })
const authorization = Schema.Struct({
  client_id: Schema.String, scope: Schema.optional(Schema.Unknown), resource: Schema.optional(Schema.Unknown),
})
const consent = Schema.Struct({ accept: Schema.Literal(true), oauth_query: Schema.String, scope: Schema.optional(Schema.Unknown) })

function requireExtensionScopes(scope: unknown) {
  if (typeof scope !== "string" || !permitsExtensionGrant(scope.split(" "))) {
    throw new APIError("BAD_REQUEST", { error: "invalid_scope" })
  }
}

async function prepareIdentity(
  database: NonNullable<BetterAuthOptions["database"]>,
  baseURL: string,
  secret: string,
  now: () => number,
  config: IdentitySettings,
) {
  const { kysely } = await createKyselyAdapter({ database })
  if (!kysely) throw new Error("Missing authentication database")
  const counter = attempts(kysely, config.auth)
  const extensionResourceUrl = extensionResource(baseURL)
  const options = {
    database, baseURL, secret,
    user: { additionalFields },
    emailAndPassword: { enabled: true, disableSignUp: true },
    session: { modelName: "desk_auth_session" },
    rateLimit: { customRules: { "/sign-in/email": false } },
    plugins: [
      admin(),
      apiKey({ rateLimit: { enabled: config.auth.apiKeyRateLimitEnabled } }),
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: new URL("/mcp", baseURL).href,
        loginPage: "/login",
        consentPage: "/consent",
        scopes: [config.mcp.scope, "offline_access"],
        advertisedMetadata: { scopes_supported: [config.mcp.scope, "offline_access"] },
        resources: [{ identifier: extensionResourceUrl, allowedScopes: [...extensionScopes] }],
        customTokenResponseFields: ({ grantType, user, scopes, verificationValue }) => {
          if (grantType !== "authorization_code" || !verificationValue) return {}
          if (verificationValue.query.client_id !== extensionClientId(baseURL)) return {}
          const resources = verificationValue.resource
          if (resources?.length !== 1 || resources[0] !== extensionResourceUrl || !permitsExtensionGrant(scopes)) return {}
          if (!user || typeof user.id !== "string" || !user.id || typeof user.email !== "string" || !user.email) return {}
          return { account: { id: user.id, email: user.email } }
        },
        accessTokenExpiresIn: config.mcp.accessTokenExpiresIn,
        refreshTokenExpiresIn: config.mcp.refreshTokenExpiresIn,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body: unknown = ctx.body
        if (ctx.path === "/oauth2/authorize") {
          const input: unknown = ctx.method === "POST" ? body : ctx.query
          if (Schema.is(authorization)(input) && input.client_id === extensionClientId(baseURL)) {
            requireExtensionScopes(input.scope)
            if (typeof input.resource !== "string" || !input.resource) {
              throw new APIError("BAD_REQUEST", { error: "invalid_target" })
            }
          }
          return
        }
        if (ctx.path === "/oauth2/consent" && Schema.is(consent)(body)) {
          const query = new URLSearchParams(body.oauth_query)
          if (query.get("client_id") === extensionClientId(baseURL)) {
            requireExtensionScopes(query.get("scope"))
            if (body.scope !== undefined) requireExtensionScopes(body.scope)
          }
          return
        }
        if (ctx.path !== "/sign-in/email") return
        if (!Schema.is(login)(body)) throw new APIError("BAD_REQUEST")
        if (!await counter.reserve(body.email.toLowerCase(), now())) throw new APIError("FORBIDDEN", { message: "A belépés átmenetileg zárolva van." })
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && ctx.context.newSession) {
          await counter.clear(ctx.context.newSession.user.email.toLowerCase())
        }
      }),
    },
  } satisfies BetterAuthOptions
  return { options, kysely }
}

export async function identityOptions(database: NonNullable<BetterAuthOptions["database"]>, baseURL: string, secret: string, now: () => number, config: IdentitySettings) {
  const { options } = await prepareIdentity(database, baseURL, secret, now, config)
  return options
}

export async function identity(...parameters: Parameters<typeof identityOptions>) {
  const [, baseURL, , , config] = parameters
  const { options, kysely } = await prepareIdentity(...parameters)
  // Plugin initialization writes the OAuth resource. Finish it before the
  // server announces that another process can open the same store.
  const auth = betterAuth(options)
  await auth.$context
  await registerExtensionClient(kysely, baseURL, config.auth.extensionOrigins)
  return Object.assign(auth, { extension: { origins: config.auth.extensionOrigins, database: kysely } })
}

export type Identity = Awaited<ReturnType<typeof identity>> & { readonly preferencesDatabase?: Pool }
