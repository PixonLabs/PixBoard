import { expect, test } from 'vitest'
import { mayDevelop } from '../src/web/app/owner'
import { selfTest } from '../src/web/debug/self-test'

// SHA-256 of "owner@example.com".
const owner = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('owner@example.com'))).toString('hex')

test('developer options are for everyone, or for the owner alone', async () => {
  expect(await mayDevelop(undefined, owner, true)).toBe(true)
  expect(await mayDevelop(' Owner@Example.com ', owner, false)).toBe(true)
  expect(await mayDevelop('someone@example.com', owner, false)).toBe(false)
  expect(await mayDevelop(undefined, owner, false)).toBe(false)
})

test('the self-test reports every check, also after one fails', async () => {
  const report = await selfTest({ A: () => 'fine', B: () => Promise.reject(new Error('broken')), C: async () => 'fine' })
  expect(report).toBe('OK    A: fine\nFAIL  B: broken\nOK    C: fine')
})
