import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export function PanelHeader({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: LucideIcon
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <div className="panel-header">
      <div className="panel-heading">
        <span className="panel-heading__icon">
          <Icon size={21} strokeWidth={2.3} />
        </span>
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </div>
      {action ? <div className="panel-header__action">{action}</div> : null}
    </div>
  )
}
