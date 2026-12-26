// electron-updater's own .deb install freezes the window at the password step, hides a failure, and can reopen the old version.
import { execFile, spawn } from 'node:child_process'

/** Asks for the password and installs. Rejects with what the system said and its exit code. */
export function installDeb(file: string, ask = 'pkexec') {
  // Waits, instead of failing, while the system's own updates hold the package lock.
  const args = ['--disable-internal-agent', 'apt-get', 'install', '-y', '-o', 'DPkg::Lock::Timeout=120', file]
  return new Promise<void>((done, fail) => {
    execFile(ask, args, { maxBuffer: 16 * 1024 * 1024 }, (error, _, stderr) => {
      if (!error) return done()
      const why = `${stderr.trim().split('\n').pop() || error.message} (code ${error.code})`
      // This run of the app may not gain rights: a restart by an older version's updater left it so. A fresh start can.
      fail(new Error(why.includes('setuid root') ? `${why}. Close PixBoard, open it again and update.` : why))
    })
  })
}

/**
 * Starts the program again once this process has ended.
 * Not app.relaunch(): on Linux it starts the app unable to gain rights, so the next update's password step fails.
 */
export function startAgain(program: string, pid = process.pid) {
  const wait = 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; exec "$0"'
  spawn('/bin/sh', ['-c', wait, program, String(pid)], { detached: true, stdio: 'ignore' }).unref()
}
