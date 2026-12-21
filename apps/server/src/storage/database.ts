// The database a server process opens: the SQLite file in the data folder or a PostgreSQL database.
export type DatabaseConfig = SqliteConfig | PostgresConfig

export interface SqliteConfig {
  readonly driver: "sqlite"
}

export interface PostgresConfig {
  readonly driver: "postgres"
  readonly host: string
  readonly port: number
  readonly database: string
  readonly user: string
  readonly passwordFile: string
}

// The start-up flags that select and reach the database; errors name them.
export const databaseFlags = Object.freeze({
  driver: "database",
  host: "postgres-host",
  port: "postgres-port",
  database: "postgres-database",
  user: "postgres-user",
  passwordFile: "postgres-password-file",
})
