// electron-updater's own .deb install freezes the window at the password step, hides a failure, and can reopen the old version.
import { execFile } from 'node:child_process'

/** Asks for the password and installs. Rejects with what the system said and its exit code. */
export function installDeb(file: string, ask = 'pkexec') {
  // Waits, instead of failing, while the system's own updates hold the package lock.
  const args = ['--disable-internal-agent', 'apt-get', 'install', '-y', '-o', 'DPkg::Lock::Timeout=120', file]
  return new Promise<void>((done, fail) => {
    execFile(ask, args, { maxBuffer: 16 * 1024 * 1024 }, (error, _, stderr) => {
      if (!error) return done()
      fail(new Error(`${stderr.trim().split('\n').pop() || error.message} (code ${error.code})`))
    })
  })
}
