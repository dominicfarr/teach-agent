import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { registerLesson, saveState } from '../../src/state.js'
import { runDue } from '../../src/commands/due.js'

describe('runDue', () => {
  it('prints the lessonIds (and review numbers) that findDue returns, via an injected log function', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const due = registerLesson([], 'due-lesson', 'Explain X', new Date('2026-01-01T00:00:00.000Z'))
    const state = registerLesson(due, 'not-due-lesson', 'Explain Y', new Date('2026-01-10T00:00:00.000Z'))
    saveState(statePath, state)

    const lines: string[] = []
    runDue({
      statePath,
      now: new Date('2026-01-02T00:00:00.000Z'),
      log: (msg) => lines.push(msg),
    })

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('due-lesson')
    expect(lines[0]).not.toContain('not-due-lesson')
  })

  it('logs nothing when no state file exists yet', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const lines: string[] = []
    runDue({ statePath, now: new Date(), log: (msg) => lines.push(msg) })
    expect(lines).toEqual([])
  })
})
