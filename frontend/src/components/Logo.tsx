import { twMerge } from 'tailwind-merge'

export default function Logo({ label, className }: { label: string; className?: string }) {
  return (
    <h1 className="cursor-default text-center text-4xl">
      <span aria-hidden="true">Tr</span>
      <span className="sr-only">Trikkespor</span>
      <span className="group relative inline-block" role="status" tabIndex={0}>
        <span aria-hidden="true">ı</span>
        <span
          className={twMerge(
            'absolute top-[0.26em] left-1/2 size-[0.15em] -translate-1/2 rounded-full',
            className,
          )}
          aria-hidden="true"
        >
          <span className="pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 rounded bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {label}
          </span>
        </span>
      </span>
      <span aria-hidden="true">kkespor</span>
    </h1>
  )
}
