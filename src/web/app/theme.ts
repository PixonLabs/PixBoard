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
