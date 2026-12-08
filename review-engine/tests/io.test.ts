import { describe, it, expect } from 'vitest'
import { getFlag } from '../src/io.js'

describe('getFlag', () => {
  it('returns the value following the flag', () => {
    expect(getFlag(['--lesson', '0001-foo'], '--lesson')).toBe('0001-foo')
  })

  it('returns undefined when the flag is absent', () => {
    expect(getFlag(['--concept', 'x'], '--lesson')).toBeUndefined()
  })

  it('returns undefined when the flag has no following token', () => {
    expect(getFlag(['--lesson'], '--lesson')).toBeUndefined()
  })

  it('returns undefined instead of swallowing the next flag as a value', () => {
    expect(getFlag(['--lesson', '--concept', 'x'], '--lesson')).toBeUndefined()
  })
})
