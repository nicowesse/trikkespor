import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'

export default function Box({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={twMerge(
        'flex h-120 w-full items-center justify-center overflow-hidden rounded-xl border-2 border-gray-200 text-center text-neutral-800',
        className,
      )}
    >
      {children}
    </div>
  )
}
