import type { ReactNode } from 'react'

export default function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex flex-col">
      <span className="text-[0.6rem] uppercase opacity-50">{label}</span>
      <span className="text-sm">{children}</span>
    </span>
  )
}
