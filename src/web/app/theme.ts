import { useState } from 'react'

type Theme = 'light' | 'dark'

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  return [
    theme,
    () => {
      const next = theme === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = next
      localStorage.setItem('theme', next)
      setTheme(next)
    },
  ]
}

export const LOOKS = [
  { id: 'glass', name: 'Liquid glass', swatch: 'linear-gradient(135deg, #00d4ff, #a855f7, #ec4899)' },
  { id: 'midnight', name: 'Midnight', swatch: 'linear-gradient(135deg, #00bdeb, #151b40 55%, #090d26)' },
  { id: 'refined', name: 'Refined', swatch: 'linear-gradient(135deg, #ffffff 55%, #007ea8 55%)' },
] as const

export type Look = (typeof LOOKS)[number]['id']

/** The chosen look. public/theme.js applies the saved one before the first paint. */
export function useLook(): [Look, (next: Look) => void] {
  const [look, setLook] = useState(() => (document.documentElement.dataset.look ?? 'glass') as Look)
  return [
    look,
    (next) => {
      document.documentElement.dataset.look = next
      localStorage.setItem('look', next)
      setLook(next)
    },
  ]
}

/** The glass's transparency in percent. public/theme.js applies the saved value before the first paint. */
export function useClearness(): [number, (next: number) => void] {
  const [clear, setClear] = useState(() => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--clear'), 10))
  return [
    clear,
    (next) => {
      document.documentElement.style.setProperty('--clear', `${next}%`)
      localStorage.setItem('clear', String(next))
      setClear(next)
    },
  ]
}
