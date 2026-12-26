import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  /** Called once, when the person presses Enter or leaves the field with new text. */
  onSave(text: string): unknown
  /** Long text goes onto more lines instead of being cut off. */
  wrap?: boolean
}

/** Text you edit in place. Enter saves, Escape cancels. */
export function EditableText({ value, onSave, wrap, className = '', ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)
  const Field = (wrap ? 'textarea' : 'input') as 'input'
  return (
    <Field
      dir="auto"
      {...rest}
      {...(wrap && { rows: 1 })}
      className={`min-w-0 rounded text-left ${wrap ? 'field-sizing-content resize-none wrap-anywhere' : ''} ${className}`}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' && draft !== null) {
          e.stopPropagation()
          cancelled.current = true
          e.currentTarget.blur()
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onBlur={() => {
        if (!cancelled.current && draft !== null && draft !== value) onSave(draft)
        cancelled.current = false
        setDraft(null)
      }}
    />
  )
}

/** Longer text. Saves when the person leaves the field or the panel closes. */
export function EditableNotes({ value, onSave, maxLength }: { value: string; onSave(text: string): void; maxLength: number }) {
  const [draft, setDraft] = useState(value)
  const latest = useRef({ draft, value, onSave })
  latest.current = { draft, value, onSave }
  const save = () => {
    const l = latest.current
    if (l.draft !== l.value) l.onSave(l.draft)
  }
  useEffect(() => save, [])
  return (
    <textarea
      dir="auto"
      rows={4}
      maxLength={maxLength}
      value={draft}
      placeholder="Write anything"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      className="w-full resize-y rounded bg-ground px-3 py-2.5 leading-normal"
    />
  )
}

/** A line that adds something when you press Enter, then waits for the next one. */
export function AddLine({ label, placeholder, onAdd, className = '' }: { label: string; placeholder: string; onAdd(name: string): void; className?: string }) {
  const [text, setText] = useState('')
  return (
    <form
      className="flex min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onAdd(text.trim())
        setText('')
      }}
    >
      <input dir="auto" maxLength={200} aria-label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} className={`min-w-0 flex-1 rounded text-left ${className}`} />
    </form>
  )
}
