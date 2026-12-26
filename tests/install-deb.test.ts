import { chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { installDeb } from '../src/desktop/install-deb'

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
