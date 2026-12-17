import { register } from "./registration/register.ts"
import { startStdio } from "./stdio/entry.ts"

startStdio(register)
