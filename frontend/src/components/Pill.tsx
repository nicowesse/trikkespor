import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'

export default function Pill({
  tooltip,
  className,
  children,
}: {
  tooltip?: string
  className?: string
  children: ReactNode
}) {
  return (
    <span className="group relative z-10 inline-block align-middle">
      <span className={twMerge('rounded-full bg-gray-200 px-2 py-0.5 text-xs', className)}>
        {children}
      </span>
      {tooltip && (
        <span className="pointer-events-none absolute top-full left-1/2 z-50 mt-2 -translate-x-1/2 rounded bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100">
          {tooltip}
        </span>
      )}
    </span>
  )
}
