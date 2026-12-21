import { apiKey } from "@better-auth/api-key"
import { createKyselyAdapter } from "@better-auth/kysely-adapter"
import { betterAuth, type BetterAuthOptions } from "better-auth"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { getMigrations } from "better-auth/db/migration"
import { cimd } from "@better-auth/cimd"
import { fetchClientMetadataResource } from "@better-auth/cimd/node"
import { mcp } from "@better-auth/mcp"
import { config } from "../config.ts"
import { admin, jwt } from "better-auth/plugins"
import { Schema } from "effect"
import { attempts } from "./attempts.ts"

const login = Schema.Struct({ email: Schema.NonEmptyString })

export async function identity(database: NonNullable<BetterAuthOptions["database"]>, baseURL: string, secret: string, now: () => number) {
  const { kysely } = await createKyselyAdapter({ database })
  if (!kysely) throw new Error("Missing authentication database")
  const counter = await attempts(kysely)
  const auth = betterAuth({
    database, baseURL, secret,
    emailAndPassword: { enabled: true, disableSignUp: true },
    session: { modelName: "desk_auth_session" },
    rateLimit: { customRules: { "/sign-in/email": false } },
    plugins: [
      admin(), apiKey(), jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: new URL("/mcp", baseURL).href,
        loginPage: "/login",
        consentPage: "/consent",
        scopes: [config.mcp.scope, "offline_access"],
        accessTokenExpiresIn: config.mcp.accessTokenExpiresIn,
        refreshTokenExpiresIn: config.mcp.refreshTokenExpiresIn,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return
        const body: unknown = ctx.body
        if (!Schema.is(login)(body)) throw new APIError("BAD_REQUEST")
        if (!await counter.reserve(body.email.toLowerCase(), now())) throw new APIError("FORBIDDEN", { message: "A belépés átmenetileg zárolva van." })
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && ctx.context.newSession) {
          await counter.clear(ctx.context.newSession.user.email.toLowerCase())
        }
      }),
    },
  })
  const migrations = await getMigrations(auth.options)
  await migrations.runMigrations()
  return auth
}

export type Identity = Awaited<ReturnType<typeof identity>>
