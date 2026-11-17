import { cn } from '@/lib/utils'
import type { Tecnico } from '@/types/field'

export function TechAvatar({
  tecnico,
  tamanho = 'md',
  ativo = false,
}: {
  tecnico: Pick<Tecnico, 'nome' | 'avatar' | 'iniciais' | 'cor'>
  tamanho?: 'sm' | 'md' | 'lg' | 'xl'
  ativo?: boolean
}) {
  return (
    <span
      className={cn('tech-avatar', `tech-avatar--${tamanho}`, ativo && 'tech-avatar--active')}
      style={{ '--avatar-color': tecnico.cor } as React.CSSProperties}
      aria-label={`Avatar de ${tecnico.nome}`}
    >
      {tecnico.avatar ? <img src={tecnico.avatar} alt="" /> : <span>{tecnico.iniciais}</span>}
    </span>
  )
}
