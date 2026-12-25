import { expect, it } from 'vitest'
import { parseChangelog } from '../src/shared/changelog'

it('reads each version and its changes from the README', () => {
  const readme = '# App\n- not a change\n## Changelog\n\n### Unreleased\n- later\n\n### 0.10.0\r\n- One.\r\n- Two.\r\n\r\n### 0.9.0\n- Three.\n## Other\n- no'
  expect(parseChangelog(readme)).toEqual([
    { version: '0.10.0', changes: ['One.', 'Two.'] },
    { version: '0.9.0', changes: ['Three.'] },
  ])
})
