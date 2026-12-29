import type { ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'

import { buttonClasses } from './toolbarClasses'

export type BaseMap = 'map' | 'satellite'

const baseMaps: { value: BaseMap; label: string; icon: ReactNode }[] = [
  {
    value: 'map',
    label: 'Map',
    icon: <path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Zm0 0v13m6-10v13" />,
  },
  {
    value: 'satellite',
    label: 'Satellite',
    icon: (
      <path d="m9.5 12 2.5-2.5 2.5 2.5-2.5 2.5L9.5 12ZM3 7l4-4 4 4-4 4-4-4Zm10 10 4-4 4 4-4 4-4-4ZM9 9l1.75 1.75m2.5 2.5L15 15M4 15a5 5 0 0 0 5 5" />
    ),
  },
]

type Props = { baseMap: BaseMap; onBaseMapChange: (baseMap: BaseMap) => void }

export default function BaseMapToolbar({ baseMap, onBaseMapChange }: Props) {
  return (
    <div
      role="group"
      aria-label="Base map"
      className="absolute top-4 right-4 z-10 flex flex-col gap-1 rounded-full bg-white p-1.5 shadow-md"
    >
      {baseMaps.map(({ value, label, icon }) => (
        <button
          key={value}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={value === baseMap}
          onClick={() => onBaseMapChange(value)}
          className={twMerge(buttonClasses, 'p-2')}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {icon}
          </svg>
        </button>
      ))}
    </div>
  )
}
