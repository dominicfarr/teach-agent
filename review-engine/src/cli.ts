import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runComplete } from './commands/complete.js'
import { runDue } from './commands/due.js'
import { runReview } from './commands/review.js'
import { promptStdin } from './io.js'
import { createModel, resolveModelConfig } from './model.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const statePath = path.join(here, '../data/state.json')
const lessonsDir = path.join(here, '../../lessons')
const envPath = path.join(here, '../.env')

async function main(): Promise<void> {
  // Load review-engine/.env into process.env if present, so a user who
  // copies .env.example to .env and fills it in actually has it take
  // effect — tsx does not auto-load .env files on its own.
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath)
  }

  const command = process.argv[2]
  const args = process.argv.slice(3)
  const now = new Date()

  // registerLesson/saveState only rename a .tmp file into place; the state
  // directory has to exist first on a fresh checkout.
  mkdirSync(path.dirname(statePath), { recursive: true })

  switch (command) {
    case 'complete':
      runComplete({ args, statePath, lessonsDir, now, warn: console.warn })
      return
    case 'due':
      runDue({ statePath, now, log: console.log })
      return
    case 'review':
      await runReview({
        args,
        statePath,
        now,
        model: createModel(resolveModelConfig(process.env)),
        prompt: promptStdin,
      })
      return
    default:
      throw new Error(`Unknown command: ${command ?? '(none)'}. Expected one of: complete, due, review.`)
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
})
