import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { keepMenuEntry, desktopEntry } from '../src/desktop/menu-entry'

test('the Linux menu entry starts the AppImage and shows our icon', async () => {
  const data = await mkdtemp(join(tmpdir(), 'pixboard-'))
  await writeFile(join(data, 'from.png'), 'png')
  await keepMenuEntry('/home/a b/PixBoard-linux.AppImage', join(data, 'from.png'), data)
  const entry = await readFile(join(data, 'applications/pixboard.desktop'), 'utf8')
  expect(entry).toContain('Exec="/home/a b/PixBoard-linux.AppImage"\n')
  expect(entry).toContain(`Icon=${join(data, 'pixboard/icon.png')}\n`)
  // The installed .deb clears it again.
  await keepMenuEntry(undefined, '', data)
  await expect(readFile(join(data, 'applications/pixboard.desktop'))).rejects.toThrow()
})

test('a path with special characters stays one program', () => {
  expect(desktopEntry('/x/$HOME 100%.AppImage', '/i.png')).toContain('Exec="/x/\\\\$HOME 100%%.AppImage"\n')
})
