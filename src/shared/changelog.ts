export interface Release {
  version: string
  changes: string[]
}

/** The "- " lines of release notes. */
export const changesIn = (notes: string) => notes.split('\n').flatMap((line) => (line.startsWith('- ') ? [line.slice(2).trim()] : []))

/** The "### x.y.z" sections of README.md, newest first as written there. */
export function parseChangelog(readme: string): Release[] {
  return readme.split(/^(?=#{1,6} )/m).flatMap((section) => {
    const version = /^### (\d+\.\d+\.\d+)\s*$/m.exec(section)?.[1]
    return version ? [{ version, changes: changesIn(section) }] : []
  })
}
