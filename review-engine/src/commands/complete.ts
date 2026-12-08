import { existsSync } from 'node:fs'
import path from 'node:path'
import { loadState, saveState, registerLesson } from '../state.js'
import { getFlag } from '../io.js'

export function runComplete(opts: {
  args: string[]
  statePath: string
  lessonsDir: string
  now: Date
  warn: (msg: string) => void
}): void {
  const { args, statePath, lessonsDir, now, warn } = opts

  const lessonId = getFlag(args, '--lesson')
  const concept = getFlag(args, '--concept')
  if (!lessonId || !concept) {
    throw new Error('Usage: complete --lesson <id> --concept <summary>')
  }

  const lessonFile = path.join(lessonsDir, `${lessonId}.html`)
  if (!existsSync(lessonFile)) {
    warn(`No lesson file found for ${lessonId} at ${lessonFile}; registering anyway.`)
  }

  const state = loadState(statePath)
  const next = registerLesson(state, lessonId, concept, now)
  saveState(statePath, next)

  console.log(`Registered ${lessonId} for review.`)
}
