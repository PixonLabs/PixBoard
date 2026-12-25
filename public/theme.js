// Runs before the first paint, so a dark screen never flashes white.
document.documentElement.dataset.theme =
  localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
const clear = localStorage.getItem('clear')
if (clear) document.documentElement.style.setProperty('--clear', `${clear}%`)
document.documentElement.dataset.look = localStorage.getItem('look') ?? 'glass'
