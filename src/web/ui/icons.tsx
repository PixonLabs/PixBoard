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
export const Columns = icon('M4 5h16v14H4zM10 5v14M15 5v14')
export const Boards = icon('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')
export const Search = icon('M11 5a6 6 0 100 12 6 6 0 000-12zM16 16l4 4')
export const Gear = icon('M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6h4V4zM7 14v6h4v-6z')
export const Moon = icon('M19 14.500A8 8 0 019.500 5 7.500 7.500 0 1019 14.500z')
export const Leave = icon('M14 5h5v14h-5M4 12h10M10 8l4 4-4 4')

/** The PixBoard mark: a solid P whose hole is one pixel. */
export function Mark({ className = 'text-mark' }: { className?: string }) {
  return (
    <svg aria-hidden width={24} height={28} viewBox="62 42 142 166" fill="currentColor" className={`block flex-none ${className}`}>
      <path fillRule="evenodd" d="M62 66Q62 42 86 42H142C181 42 204 66 204 102S181 162 142 162H122V188Q122 208 102 208H82Q62 208 62 188ZM122 80h24q10 0 10 10v24q0 10-10 10h-24q-10 0-10-10V90q0-10 10-10Z" />
    </svg>
  )
}
