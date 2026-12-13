import type { ReactNode } from 'react'

export type StatusTone = 'info' | 'cold' | 'caution' | 'danger'

const TONE_CLASS: Record<StatusTone, string> = {
  info: 'border-app-border bg-app-bg',
  cold: 'border-app-cold/40 bg-app-cold/10',
  caution: 'border-app-caution/50 bg-app-caution/10',
  danger: 'border-app-danger/50 bg-app-danger/10',
}

const DOT_CLASS: Record<StatusTone, string> = {
  info: 'bg-app-muted',
  cold: 'bg-app-cold',
  caution: 'bg-app-caution',
  danger: 'bg-app-danger',
}

interface StatusBadgeProps {
  tone: StatusTone
  title?: string
  children: ReactNode
}

/** Tinted safety/status note; copy stays in app-text for contrast in both themes. */
export default function StatusBadge({ tone, title, children }: StatusBadgeProps) {
  return (
    <div
      className={`flex gap-2.5 rounded-xl border p-3 text-sm ${TONE_CLASS[tone]}`}
      role={tone === 'danger' ? 'alert' : undefined}
    >
      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT_CLASS[tone]}`} />
      <div className="flex min-w-0 flex-col gap-0.5">
        {title !== undefined && <p className="font-semibold text-app-text">{title}</p>}
        <p className="leading-relaxed text-app-text text-pretty">{children}</p>
      </div>
    </div>
  )
}
