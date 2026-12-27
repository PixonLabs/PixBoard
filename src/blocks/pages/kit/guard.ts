// The freeze guard. The compiler puts a call into every loop and function of a page.
export const NEVER_ENDS = 'The page did not finish: a loop never ends'
/** How long code may run without a pause. */
const LIMIT = 1500

/** Runs after the running task and all its promises. Timers would do, but a hidden frame slows them. */
function nextTask(then: () => void) {
  const channel = new MessageChannel()
  channel.port1.onmessage = () => {
    channel.port1.close()
    then()
  }
  channel.port2.postMessage(0)
}

export function makeTick(report: (text: string) => void, now = () => performance.now(), later = nextTask) {
  let since = 0
  let calls = 0
  let over = false
  return () => {
    // Asking the time is the costly part, so only now and then.
    if (!over && ++calls & 255 && since) return
    const time = now()
    if (!since) {
      since = time || 1
      later(() => {
        since = 0
        over = false
      })
      return
    }
    if (!over && time - since <= LIMIT) return
    // Told before the throw, which the page's own code may catch.
    if (!over) report(NEVER_ENDS)
    over = true
    throw new Error(NEVER_ENDS)
  }
}
