import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'

/** The text key that puts something after everything already in the list. */
export function positionAfter(list: { position: string }[]): string {
  const last = list.reduce<string | null>((max, x) => (max === null || x.position > max ? x.position : max), null)
  return generateKeyBetween(last, null)
}

export const firstPositions = (count: number): string[] => generateNKeysBetween(null, null, count)
