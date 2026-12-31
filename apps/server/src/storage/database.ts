export interface DatabaseConfig {
  readonly host: string
  readonly port: number
  readonly database: string
  readonly user: string
  readonly passwordFile: string
}

export const databaseFlags = Object.freeze({
  host: "postgres-host",
  port: "postgres-port",
  database: "postgres-database",
  user: "postgres-user",
  passwordFile: "postgres-password-file",
})
