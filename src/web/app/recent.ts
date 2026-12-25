// Which boards were opened last, remembered on this device.
const KEY = 'opened'

function opened(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

export const markOpened = (id: string) => localStorage.setItem(KEY, JSON.stringify([id, ...opened().filter((x) => x !== id)].slice(0, 50)))

/** The last opened first. Boards never opened here keep their order, after the others. */
export function byRecent<T extends { id: string }>(boards: T[]): T[] {
  const order = opened()
  const rank = (b: T) => (order.indexOf(b.id) + 1 || order.length + 1)
  return [...boards].sort((a, b) => rank(a) - rank(b))
}
