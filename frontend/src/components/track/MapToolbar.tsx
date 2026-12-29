export type LineStyle = 'roughness' | 'acceleration' | 'comfort'
export type WidthStyle = 'speed' | 'roughness'

type Option<T> = { value: T; label: string }

const lineStyles: Option<LineStyle>[] = [
  { value: 'roughness', label: 'Roughness' },
  { value: 'acceleration', label: 'Acceleration' },
  { value: 'comfort', label: 'Comfort' },
]

const widthStyles: Option<WidthStyle>[] = [
  { value: 'speed', label: 'Speed' },
  { value: 'roughness', label: 'Roughness' },
]

const buttonClasses =
  'cursor-pointer rounded-full px-3 py-1.5 text-xs transition-colors bg-gray-50 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:outline-none aria-pressed:bg-gray-800 aria-pressed:text-white'

type Props = {
  lineStyle: LineStyle
  onLineStyleChange: (lineStyle: LineStyle) => void
  widthStyle: WidthStyle
  onWidthStyleChange: (widthStyle: WidthStyle) => void
  snapped: boolean
  onSnappedChange: (snapped: boolean) => void
}

export default function MapToolbar({
  lineStyle,
  onLineStyleChange,
  widthStyle,
  onWidthStyleChange,
  snapped,
  onSnappedChange,
}: Props) {
  return (
    <div className="absolute bottom-8 left-1/2 z-10 flex w-max -translate-x-1/2 gap-3 rounded-full bg-white p-1 text-sm shadow-md">
      <Choice label="Colour" options={lineStyles} value={lineStyle} onChange={onLineStyleChange} />
      <Divider />
      <Choice
        label="Width"
        options={widthStyles}
        value={widthStyle}
        onChange={onWidthStyleChange}
      />
      <Divider />
      <button
        type="button"
        aria-pressed={snapped}
        onClick={() => onSnappedChange(!snapped)}
        className={buttonClasses}
      >
        Snapping
      </button>
    </div>
  )
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={`Line ${label.toLowerCase()}`}
      className="flex items-center gap-1 first:pl-3"
    >
      <span className="mr-2 text-xs opacity-50">{label}</span>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={buttonClasses}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function Divider() {
  return <span className="my-1.5 w-px bg-gray-300" aria-hidden="true" />
}
