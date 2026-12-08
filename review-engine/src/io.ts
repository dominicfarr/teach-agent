import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'

export async function promptStdin(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout })
  try {
    return await rl.question(question)
  } finally {
    rl.close()
  }
}

/**
 * Reads the value following `flag` in `args`. Returns undefined if the flag
 * is absent, has no following token, or is immediately followed by another
 * flag (e.g. `--lesson --concept x` must not read `--concept` as the
 * lesson id) — a missing value should fail the same way an absent flag does,
 * not silently swallow the next flag.
 */
export function getFlag(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index === -1) return undefined
  const value = args[index + 1]
  return value === undefined || value.startsWith('--') ? undefined : value
}
