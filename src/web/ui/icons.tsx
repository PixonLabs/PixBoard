import { useId } from 'react'

const icon = (d: string, width = 2) =>
  function Icon({ size = 18 }: { size?: number }) {
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="square" className="block flex-none rtl:-scale-x-100">
        <path d={d} />
      </svg>
    )
  }

export const Check = icon('M5 12.5l4.500 4.500L19 7.500', 3)
export const Close = icon('M6 6l12 12M18 6L6 18')
export const Plus = icon('M12 5v14M5 12h14')
export const Back = icon('M15 5l-7 7 7 7')
export const ArrowUp = icon('M12 19V5M6 11l6-6 6 6')
export const ArrowDown = icon('M12 5v14M6 13l6 6 6-6')
export const Columns = icon('M4 5h16v14H4zM10 5v14M15 5v14')
export const Boards = icon('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')
export const Search = icon('M11 5a6 6 0 100 12 6 6 0 000-12zM16 16l4 4')
export const Gear = icon('M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6h4V4zM7 14v6h4v-6z')
export const Moon = icon('M19 14.500A8 8 0 019.500 5 7.500 7.500 0 1019 14.500z')
export const Spark = icon('M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z')
export const More = icon('M12 5v.01M12 12v.01M12 19v.01', 3)
export const Reply = icon('M9 7l-5 5 5 5M4 12h11q5 0 5 6')
export const Copy = icon('M9 9h11v11H9zM5 15H4V4h11v1')
export const Edit = icon('M4 20h4L19 9l-4-4L4 16zM13 7l4 4')
export const Retry = icon('M19 12a7 7 0 11-2-4.900M19 4v4h-4')
export const Trash = icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13')
export const ThumbUp = icon('M4 11h4v9H4zM8 11l4-7h2v6h6l-2 10H8')
export const ThumbDown = icon('M4 4h4v9H4zM8 13l4 7h2v-6h6L18 4H8')
export const Share = icon('M12 4v11M7 9l5-5 5 5M5 13v7h14v-7')
export const Leave = icon('M14 5h5v14h-5M4 12h10M10 8l4 4-4 4')

const P = 'M62 66Q62 42 86 42H142C181 42 204 66 204 102S181 162 142 162H122V188Q122 208 102 208H82Q62 208 62 188ZM122 80h24q10 0 10 10v24q0 10-10 10h-24q-10 0-10-10V90q0-10 10-10Z'

/** The PixBoard mark: a solid P whose hole is one pixel, dressed by the chosen look (see theme.css). */
export function Mark() {
  const id = useId()
  return (
    <span aria-hidden className="grid size-8 flex-none place-items-center rounded-[9px]" style={{ background: 'var(--tile)' }}>
      <svg width={20} height={23} viewBox="62 42 142 176">
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--logo-top)' }} />
          <stop offset="1" style={{ stopColor: 'var(--logo-bottom)' }} />
        </linearGradient>
        <path fillRule="evenodd" transform="translate(0 10)" style={{ fill: 'var(--logo-lip)' }} d={P} />
        <path fillRule="evenodd" fill={`url(#${id})`} d={P} />
      </svg>
    </span>
  )
}
