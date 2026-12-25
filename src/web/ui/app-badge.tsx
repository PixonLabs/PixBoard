import { Spark } from './icons'

/** The mark of a mini app, and of the button that changes one. */
export function AppBadge({ size = 44 }: { size?: number }) {
  return (
    <span aria-hidden className="grid flex-none place-items-center rounded-xl text-white" style={{ width: size, height: size, background: 'linear-gradient(135deg, #0092c4, #8b3fe0 55%, #d9357f)' }}>
      <Spark size={size / 2} />
    </span>
  )
}
