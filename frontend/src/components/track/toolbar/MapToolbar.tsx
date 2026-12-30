import { buttonClasses } from './toolbarClasses'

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

type Props = {
  lineStyle: LineStyle
  onLineStyleChange: (lineStyle: LineStyle) => void
  widthStyle: WidthStyle
  onWidthStyleChange: (widthStyle: WidthStyle) => void
  snapped: boolean
  onSnappedChange: (snapped: boolean) => void
  showJolts: boolean
  onShowJoltsChange: (showJolts: boolean) => void
  showSpeeds: boolean
  onShowSpeedsChange: (showSpeeds: boolean) => void
}

export default function MapToolbar({
  lineStyle,
  onLineStyleChange,
  widthStyle,
  onWidthStyleChange,
  snapped,
  onSnappedChange,
  showJolts,
  onShowJoltsChange,
  showSpeeds,
  onShowSpeedsChange,
}: Props) {
  return (
    <div className="absolute bottom-8 left-1/2 z-10 flex w-max -translate-x-1/2 gap-2 rounded-full bg-white p-1.5 text-sm shadow-md">
      <Choice label="Colour" options={lineStyles} value={lineStyle} onChange={onLineStyleChange} />
      <Divider />
      <Choice
        label="Width"
        options={widthStyles}
        value={widthStyle}
        onChange={onWidthStyleChange}
      />
      <Divider />
      <div className="flex gap-1">
        <button
          type="button"
          aria-pressed={snapped}
          onClick={() => onSnappedChange(!snapped)}
          className={buttonClasses}
        >
          Snapping
        </button>
        <button
          type="button"
          aria-pressed={showJolts}
          onClick={() => onShowJoltsChange(!showJolts)}
          className={buttonClasses}
        >
          Jolts
        </button>
        <button
          type="button"
          aria-pressed={showSpeeds}
          onClick={() => onShowSpeedsChange(!showSpeeds)}
          className={buttonClasses}
        >
          Speeds
        </button>
      </div>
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
