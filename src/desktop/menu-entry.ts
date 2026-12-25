// An AppImage is only a file, so the app adds itself to the Linux app menu. The menu entry is also what gives the taskbar our icon.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export function desktopEntry(appImage: string, icon: string) {
  // The desktop entry format escapes a value once, and a quoted program path once more.
  const value = (s: string) => s.replace(/\\/g, '\\\\')
  const program = `"${appImage.replace(/["`$\\]/g, '\\$&').replace(/%/g, '%%')}"`
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=PixBoard',
    'Comment=Boards, lists and mini apps',
    `Exec=${value(program)}`,
    // Hides the entry once the file is deleted or moved.
    `TryExec=${value(appImage)}`,
    `Icon=${value(icon)}`,
    'Terminal=false',
    'Categories=Office;',
    'StartupWMClass=pixboard',
    '',
  ].join('\n')
}

/**
 * Run on every start, so the entry follows the AppImage when it moves. The name must match "desktopName" in package.json.
 * An installed .deb brings its own entry, which one left by an AppImage would hide.
 */
export async function keepMenuEntry(appImage: string | undefined, iconFrom: string, data: string) {
  const entry = join(data, 'applications/pixboard.desktop')
  if (!appImage) return rm(entry, { force: true })
  const icons = join(data, 'pixboard')
  const apps = join(data, 'applications')
  await mkdir(icons, { recursive: true })
  await mkdir(apps, { recursive: true })
  const icon = join(icons, 'icon.png')
  await writeFile(icon, await readFile(iconFrom))
  await writeFile(entry, desktopEntry(appImage, icon))
}
