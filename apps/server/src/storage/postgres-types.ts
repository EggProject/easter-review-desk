import { PgTypes } from "@effect/sql-pg"
import { Result } from "effect"

const size = 8

// bun:sqlite returns 64-bit integers as numbers; the PostgreSQL client reads and writes bigint the same way.
export const int8: PgTypes.Codec<number> = {
  decode: (bytes) => {
    if (bytes.length !== size) return Result.fail(new PgTypes.CodecError({ message: `int8 needs ${String(size)} bytes` }))
    const value = Number(new DataView(bytes.buffer, bytes.byteOffset, size).getBigInt64(0))
    return Number.isSafeInteger(value)
      ? Result.succeed(value)
      : Result.fail(new PgTypes.CodecError({ message: "int8 is outside the safe integer range" }))
  },
  encode: (value) => {
    if (!Number.isSafeInteger(value)) return Result.fail(new PgTypes.CodecError({ message: "int8 needs a safe integer" }))
    const bytes = new Uint8Array(size)
    new DataView(bytes.buffer).setBigInt64(0, BigInt(value))
    return Result.succeed(bytes)
  },
}

export const postgresTypes = () => {
  const registry = PgTypes.makeRegistry()
  registry.register(PgTypes.OID.int8, int8)
  return registry
}
