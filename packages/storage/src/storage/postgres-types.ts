import { PgTypes } from "@effect/sql-pg"
import { Result } from "effect"

const size = 8

// Decode bigint as a number only within the safe integer range.
export const int8 = {
  decode: (bytes) => {
    if (bytes.length !== size) return Result.fail(new PgTypes.CodecError({ message: `int8 needs ${String(size)} bytes` }))
    const value = Number(new DataView(bytes.buffer, bytes.byteOffset, size).getBigInt64(0))
    return Number.isSafeInteger(value)
      ? Result.succeed(value)
      : Result.fail(new PgTypes.CodecError({ message: "int8 is outside the safe integer range" }))
  },
  encode: (value: number | bigint) => {
    // PgClient converts integers outside the int4 range to bigint before binding.
    const number = typeof value === "bigint" ? Number(value) : value
    if (!Number.isSafeInteger(number)) return Result.fail(new PgTypes.CodecError({ message: "int8 needs a safe integer" }))
    const bytes = new Uint8Array(size)
    new DataView(bytes.buffer).setBigInt64(0, BigInt(value))
    return Result.succeed(bytes)
  },
} satisfies PgTypes.Codec<number>

export const postgresTypes = () => {
  const registry = PgTypes.makeRegistry()
  registry.register(PgTypes.OID.int8, int8)
  return registry
}
