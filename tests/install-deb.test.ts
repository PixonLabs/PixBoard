import { spawn } from 'node:child_process'
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { installDeb, startAgain } from '../src/desktop/install-deb'

/** Stands in for pkexec. */
async function fake(script: string) {
  const file = join(await mkdtemp(join(tmpdir(), 'pixboard-')), 'pkexec')
  await writeFile(file, `#!/bin/sh\n${script}\n`)
  await chmod(file, 0o755)
  return file
}

test('a finished install succeeds', async () => {
  await expect(installDeb('/x/PixBoard-linux.deb', await fake('exit 0'))).resolves.toBeUndefined()
})

test('a refused password says what the system said, with its code', async () => {
  const ask = await fake('echo "Error executing command as another user: Request dismissed" >&2; exit 126')
  await expect(installDeb('/x/PixBoard-linux.deb', ask)).rejects.toThrow('Request dismissed (code 126)')
})

test('an app that may not gain rights is told to start again', async () => {
  const ask = await fake('echo "pkexec must be setuid root" >&2; exit 127')
  await expect(installDeb('/x/PixBoard-linux.deb', ask)).rejects.toThrow('open it again')
})

test('starts again only after the old app has ended', async () => {
  const program = await fake('echo started > "$0.log"')
  const old = spawn('sleep', ['1'])
  startAgain(program, old.pid)
  const log = () => readFile(`${program}.log`, 'utf8').catch(() => '')
  await new Promise((done) => setTimeout(done, 500))
  expect(await log()).toBe('')
  await expect.poll(log, { timeout: 5000 }).toBe('started\n')
})
