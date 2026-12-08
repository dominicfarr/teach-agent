import { loadState, findDue } from '../state.js'

export function runDue(opts: {
  statePath: string
  now: Date
  log: (msg: string) => void
}): void {
  const { statePath, now, log } = opts

  const state = loadState(statePath)
  const due = findDue(state, now)

  for (const item of due) {
    log(`${item.lessonId} review${item.reviewNumber}`)
  }
}
