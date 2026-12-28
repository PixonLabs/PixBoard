// Every long <select>, in the app and in an app's page, opens a list with a search box instead of the system's own.
// Plain DOM, so that it also works for a select an AI wrote. The select stays the field: picking fires its change.

const LONG = 20
const names = new Intl.DisplayNames(['en'], { type: 'currency', fallback: 'none' })

/** What each choice shows and is found by. A list of currency codes also gets their names. */
export function choicesOf(options: { value: string; text: string; disabled: boolean }[]) {
  const real = options.filter((o) => o.value !== '' && !o.disabled)
  const codes = real.every((o) => /^[A-Z]{3}$/.test(o.text))
  return real.map(({ value, text }) => ({ value, text, hint: (codes && names.of(text)) || '' }))
}

export const matching = <T extends { text: string; hint: string }>(choices: T[], query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return choices.filter((c) => words.every((w) => `${c.text} ${c.hint}`.toLowerCase().includes(w)))
}

function open(select: HTMLSelectElement) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: object): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), props)
  const all = choicesOf([...select.options])
  const label = select.getAttribute('aria-label') ?? select.labels?.[0]?.firstChild?.textContent?.trim() ?? 'Choose'
  const box = make('dialog', { className: 'fixed inset-x-4 top-[8dvh] bottom-auto m-0 mx-auto max-h-[70dvh] max-w-sm flex-col gap-2 rounded-2xl border border-line bg-card p-3 text-ink open:flex' })
  box.setAttribute('aria-label', label)
  const search = make('input', { type: 'search', placeholder: 'Search', className: 'h-11 flex-none rounded-xl bg-ink/8 px-3', dir: 'auto' })
  search.setAttribute('aria-label', `Search ${label}`)
  const list = make('div', { className: 'flex min-h-0 flex-col overflow-y-auto' })
  const close = () => {
    box.remove()
    select.focus({ preventScroll: true })
  }
  const pick = (value: string) => {
    close()
    if (value === select.value) return
    select.value = value
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const fill = () => {
    const found = matching(all, search.value)
    list.replaceChildren(
      ...found.map((c) => {
        const row = make('button', { type: 'button', className: 'flex min-h-11 flex-none items-center gap-3 rounded-lg px-3 text-start aria-pressed:bg-accent aria-pressed:text-on-accent', onclick: () => pick(c.value) })
        row.setAttribute('aria-pressed', String(c.value === select.value))
        row.appendChild(make('span', { className: 'font-semibold', textContent: c.text }))
        row.appendChild(make('span', { textContent: c.hint }))
        return row
      }),
      ...(found.length ? [] : [make('p', { className: 'p-3 text-soft', textContent: 'Nothing found.' })]),
    )
  }
  search.oninput = fill
  box.onkeydown = (e) => {
    // The panel under this one must not close too.
    e.stopPropagation()
    const rows = [...list.querySelectorAll('button')]
    if (e.key === 'Enter' && e.target === search) {
      e.preventDefault()
      rows[0]?.click()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = rows.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1)
      ;(next < 0 ? search : rows[Math.min(next, rows.length - 1)])?.focus()
    }
  }
  box.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  // A press on the dimmed part around it.
  box.onclick = (e) => {
    e.stopPropagation()
    const r = box.getBoundingClientRect()
    if (e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close()
  }
  box.appendChild(search)
  box.appendChild(list)
  // Inside a sheet or a menu that the select is in, so that a press here is not one outside it.
  ;(select.closest('dialog, [role=dialog]') ?? document.body).appendChild(box)
  fill()
  box.showModal()
  search.focus()
  list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' })
}

const long = (target: EventTarget | null): target is HTMLSelectElement => target instanceof HTMLSelectElement && !target.multiple && !target.disabled && target.options.length > LONG

export function searchLongSelects() {
  const take = (e: Event) => {
    if (e.defaultPrevented || !long(e.target)) return
    if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ' && !(e.altKey && e.key === 'ArrowDown')) return
    // The press only keeps the system's own list shut. Opening waits for the click, or the finger's lift would land on the new list.
    e.preventDefault()
    if (e.type !== 'mousedown') open(e.target)
  }
  addEventListener('mousedown', take, true)
  addEventListener('click', (e) => long(e.target) && open(e.target), true)
  addEventListener('keydown', take, true)
}
