import { BarChart3, Clock3, Gauge, ShieldCheck, TriangleAlert, Users, Wrench } from 'lucide-react'

import { PanelHeader } from '@/components/PanelHeader'
import type { CapacidadeEquipe, Categoria } from '@/types/field'

const icones: Record<Categoria, typeof Wrench> = {
  Instalação: Wrench,
  Reparo: Wrench,
  'Chamado de Urgência': TriangleAlert,
  'Manutenção Preventiva': ShieldCheck,
}

export function CapacityPanel({ capacidade }: { capacidade: CapacidadeEquipe }) {
  return (
    <section className="dashboard-panel capacity-panel">
      <PanelHeader
        icon={BarChart3}
        title="Capacidade da Equipe"
        subtitle="Horas disponíveis vs. demandadas por categoria"
      />
      <div className="capacity-list">
        {capacidade.categorias.map((item, indice) => {
          const Icon = icones[item.categoria]
          return (
            <div
              className="capacity-row"
              key={item.categoria}
              style={
                {
                  '--capacity-color': item.cor,
                  '--capacity-delay': `${indice * 100}ms`,
                } as React.CSSProperties
              }
            >
              <div className="capacity-row__top">
                <span className="capacity-name">
                  <Icon size={18} />
                  {item.categoria}
                </span>
                <span className="capacity-values">
                  <strong>{item.alocadas}h</strong> / {item.disponiveis}h
                </span>
                <span
                  className={`percent-badge${item.percentual >= 70 ? ' percent-badge--high' : ''}`}
                >
                  {item.percentual}%
                </span>
              </div>
              <div className="capacity-progress">
                <span style={{ '--target-width': `${item.percentual}%` } as React.CSSProperties} />
              </div>
              <div className="capacity-row__labels">
                <span>
                  <i className="label-dot label-dot--available" />
                  Horas disponíveis<strong>{item.alocadas}h</strong>
                </span>
                <span>
                  <i className="label-dot label-dot--demand" />
                  Horas demandadas<strong>{item.disponiveis}h</strong>
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="capacity-bottom">
        <div className="donut-wrap">
          <div
            className="donut"
            style={
              { '--donut-value': `${capacidade.percentualTotal * 3.6}deg` } as React.CSSProperties
            }
          >
            <div>
              <strong>{capacidade.percentualTotal}%</strong>
              <span>
                Capacidade total
                <br />
                da equipe
              </span>
            </div>
          </div>
        </div>
        <div className="capacity-stats">
          <div>
            <span className="stat-icon">
              <Users size={22} />
            </span>
            <p>
              <strong>{capacidade.tecnicosEmCampo}</strong>
              <span>Técnicos em campo</span>
            </p>
          </div>
          <div>
            <span className="stat-icon">
              <Clock3 size={22} />
            </span>
            <p>
              <strong>
                {capacidade.horasAlocadas}h <small>/ {capacidade.horasDisponiveis}h</small>
              </strong>
              <span>Horas alocadas / disponíveis</span>
            </p>
          </div>
          <div className="capacity-live">
            <Gauge size={14} /> Capacidade atualizada agora
          </div>
        </div>
      </div>
    </section>
  )
}
