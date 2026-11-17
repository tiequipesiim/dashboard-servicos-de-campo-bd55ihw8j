import { useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, ExternalLink, MapPin } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { PanelHeader } from '@/components/PanelHeader'
import { TechAvatar } from '@/components/TechAvatar'
import { useFieldData } from '@/contexts/FieldDataContext'
import type { OrdemServico } from '@/types/field'

const horas = [8, 10, 12, 14, 16, 18]

function formatarData(data: Date) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
    .format(data)
    .replace(' de ', ' de ')
}

const statusTexto = {
  agendado: 'Agendado',
  em_andamento: 'Em andamento',
  atrasado: 'Atrasado',
}

export function DispatchBoard() {
  const { snapshot, dataSelecionada, definirData } = useFieldData()
  const [ordemAberta, setOrdemAberta] = useState<OrdemServico | null>(null)
  const [parametros] = useSearchParams()
  const navigate = useNavigate()
  const tecnicoDestacado = parametros.get('tecnico')

  const ordensPorTecnico = useMemo(() => {
    const mapa = new Map<string, OrdemServico[]>()
    snapshot.ordens.forEach((ordem) =>
      mapa.set(ordem.tecnicoId, [...(mapa.get(ordem.tecnicoId) ?? []), ordem]),
    )
    return mapa
  }, [snapshot.ordens])

  const moverData = (dias: number) => {
    const proxima = new Date(dataSelecionada)
    proxima.setDate(proxima.getDate() + dias)
    definirData(proxima)
  }

  return (
    <section className="dashboard-panel dispatch-panel">
      <PanelHeader
        icon={CalendarDays}
        title="Quadro de Despacho"
        subtitle="Técnicos, ordens de serviço e agenda do dia"
        action={
          <div className="date-selector">
            <button onClick={() => moverData(-1)} aria-label="Dia anterior">
              <ChevronLeft size={17} />
            </button>
            <span>
              <CalendarDays size={15} /> {formatarData(dataSelecionada)}
            </span>
            <button onClick={() => moverData(1)} aria-label="Próximo dia">
              <ChevronRight size={17} />
            </button>
          </div>
        }
      />
      <div className="dispatch-scroll">
        <div className="dispatch-table">
          <div className="dispatch-axis">
            <div className="dispatch-technician-head">
              <span>Técnico</span>
              <small>Total de hoje</small>
            </div>
            <div className="dispatch-hours">
              {horas.map((hora) => (
                <span key={hora} style={{ left: `${((hora - 8) / 10) * 100}%` }}>
                  {String(hora).padStart(2, '0')}:00
                </span>
              ))}
            </div>
          </div>
          <div className="dispatch-rows">
            {snapshot.tecnicos.map((tecnico) => {
              const ordens = ordensPorTecnico.get(tecnico.id) ?? []
              const destacado = tecnicoDestacado === tecnico.id
              return (
                <div
                  className={`dispatch-row${destacado ? ' dispatch-row--highlight' : ''}`}
                  key={tecnico.id}
                  id={`tecnico-${tecnico.id}`}
                >
                  <div className="dispatch-technician">
                    <TechAvatar tecnico={tecnico} tamanho="sm" />
                    <div>
                      <strong>{tecnico.nome}</strong>
                      <span>
                        {tecnico.cargaAtual}h / {tecnico.cargaTotal}h
                      </span>
                    </div>
                  </div>
                  <div className="dispatch-timeline">
                    {horas.slice(0, -1).map((hora) => (
                      <i key={hora} style={{ left: `${((hora - 8) / 10) * 100}%` }} />
                    ))}
                    {ordens.map((ordem) => (
                      <button
                        key={ordem.id}
                        className={`os-block os-block--${ordem.status}`}
                        style={{
                          left: `calc(${((ordem.horaInicio - 8) / 10) * 100}% + 4px)`,
                          width: `calc(${(ordem.duracaoHoras / 10) * 100}% - 8px)`,
                        }}
                        onClick={() => setOrdemAberta(ordem)}
                      >
                        <strong>{ordem.codigo}</strong>
                        <span>{ordem.duracaoHoras}h</span>
                      </button>
                    ))}
                    {tecnico.id === 'bruno' ? (
                      <button
                        className="os-block os-block--idle"
                        style={{ left: 'calc(20% + 4px)', width: 'calc(20% - 8px)' }}
                        onClick={() => setOrdemAberta(null)}
                      >
                        <strong>Tempo ocioso</strong>
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <footer className="dispatch-footer">
        <div className="status-legend">
          <span>
            <i className="legend-dot legend-dot--scheduled" />
            Agendado
          </span>
          <span>
            <i className="legend-dot legend-dot--progress" />
            Em andamento
          </span>
          <span>
            <i className="legend-dot legend-dot--late" />
            Atrasado
          </span>
        </div>
        <div className="dispatch-summary">
          <strong>8 técnicos</strong>
          <i /> <strong>32h / 64h</strong>
        </div>
      </footer>

      {ordemAberta ? (
        <div className="os-popover" role="dialog" aria-label={`Detalhes de ${ordemAberta.codigo}`}>
          <button className="os-popover__close" onClick={() => setOrdemAberta(null)}>
            ×
          </button>
          <div className="os-popover__code">
            <span
              className={`legend-dot legend-dot--${ordemAberta.status === 'agendado' ? 'scheduled' : ordemAberta.status === 'atrasado' ? 'late' : 'progress'}`}
            />{' '}
            {ordemAberta.codigo}
          </div>
          <h3>{ordemAberta.titulo}</h3>
          <dl>
            <div>
              <dt>Técnico</dt>
              <dd>{snapshot.tecnicos.find((item) => item.id === ordemAberta.tecnicoId)?.nome}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{statusTexto[ordemAberta.status]}</dd>
            </div>
            <div>
              <dt>Horário</dt>
              <dd>
                {String(ordemAberta.horaInicio).padStart(2, '0')}:00 · {ordemAberta.duracaoHoras}h
              </dd>
            </div>
            <div>
              <dt>Cliente</dt>
              <dd>{ordemAberta.cliente}</dd>
            </div>
          </dl>
          <p>
            <MapPin size={14} /> {ordemAberta.endereco}
          </p>
          <button
            className="primary-button"
            onClick={() => navigate(`/mapa?os=${ordemAberta.codigo}`)}
          >
            <ExternalLink size={15} /> Ver no mapa
          </button>
        </div>
      ) : null}
    </section>
  )
}
