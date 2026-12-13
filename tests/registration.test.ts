import { expect, test } from 'vitest'
import { registerSketchlet } from '../src/index.js'

test('server import needs no DOM', () => {
  expect(typeof window).toBe('undefined')
  expect(typeof registerSketchlet).toBe('function')
})
