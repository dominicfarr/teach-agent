import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runComplete } from '../../src/commands/complete.js'
import { loadState } from '../../src/state.js'

describe('runComplete', () => {
  it('registers a lesson and warns (but still registers) when no matching lesson file exists', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const lessonsDir = path.join(dir, 'lessons') // deliberately empty
    const warnings: string[] = []
    runComplete({
      args: ['--lesson', '0099-missing', '--concept', 'Explain Y'],
      statePath,
      lessonsDir,
      now: new Date('2026-01-01T00:00:00.000Z'),
      warn: (msg) => warnings.push(msg),
    })
    const state = loadState(statePath)
    expect(state[0].lessonId).toBe('0099-missing')
    expect(warnings.some((w) => w.includes('0099-missing'))).toBe(true)
  })

  it('rejects a missing lesson id instead of reading the next flag as its value', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const run = () => runComplete({
      args: ['--lesson', '--concept', 'Explain Y'],
      statePath,
      lessonsDir: dir,
      now: new Date(),
      warn: () => {},
    })
    expect(run).toThrow('Usage: complete --lesson <id> --concept <summary>')
  })

  it('rejects a duplicate lessonId', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const run = () => runComplete({
      args: ['--lesson', 'dup', '--concept', 'Explain Z'],
      statePath,
      lessonsDir: dir,
      now: new Date(),
      warn: () => {},
    })
    run()
    expect(run).toThrow()
  })
})
