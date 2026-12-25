/** Runs every check, even after one fails, and gives a report to copy. */
export async function selfTest(checks: Record<string, () => string | Promise<string>>): Promise<string> {
  const lines = Object.entries(checks).map(async ([name, check]) => {
    try {
      return `OK    ${name}: ${await check()}`
    } catch (error) {
      return `FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`
    }
  })
  return (await Promise.all(lines)).join('\n')
}
