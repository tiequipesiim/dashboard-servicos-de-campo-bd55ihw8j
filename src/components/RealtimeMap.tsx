import { useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, MapPin, Minus, Plus, Radio, Route, Wrench } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { TechAvatar } from '@/components/TechAvatar'
import type { ChamadoAberto, OrdemServico, Tecnico } from '@/types/field'

interface RealtimeMapProps {
  tecnicos: Tecnico[]
  ordens: OrdemServico[]
  chamados: ChamadoAberto[]
  selecionado?: string | null
  aoSelecionar?: (id: string) => void
  compacto?: boolean
  mostrarLegenda?: boolean
}

type GoogleWindow = Window & {
  google?: {
    maps: {
      Map: new (elemento: HTMLElement, opcoes: Record<string, unknown>) => unknown
    }
  }
}

const estilosGoogle = [
  { elementType: 'geometry', stylers: [{ color: '#0d1b2a' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a1628' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#67819e' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#16304f' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#10263f' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#071a2d' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#10233a' }] },
]

function GoogleBase() {
  const ref = useRef<HTMLDivElement>(null)
  const key = import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined

  useEffect(() => {
    if (!key || !ref.current) return
    const iniciar = () => {
      const maps = (window as GoogleWindow).google?.maps
      if (!maps || !ref.current) return
      new maps.Map(ref.current, {
        center: { lat: -8.0476, lng: -34.877 },
        zoom: 12.4,
        disableDefaultUI: true,
        clickableIcons: false,
        styles: estilosGoogle,
        backgroundColor: '#081422',
      })
    }
    if ((window as GoogleWindow).google?.maps) {
      iniciar()
      return
    }
    const existente = document.querySelector<HTMLScriptElement>('script[data-field-google-map]')
    if (existente) {
      existente.addEventListener('load', iniciar, { once: true })
      return () => existente.removeEventListener('load', iniciar)
    }
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}`
    script.async = true
    script.dataset.fieldGoogleMap = 'true'
    script.addEventListener('load', iniciar, { once: true })
    document.head.appendChild(script)
    return () => script.removeEventListener('load', iniciar)
  }, [key])

  if (!key) return null
  return <div className="google-map-base" ref={ref} />
}

function CidadeSvg() {
  const ruasVerticais = [8, 17, 27, 38, 49, 61, 72, 84, 93]
  const ruasHorizontais = [9, 18, 28, 39, 50, 61, 73, 84, 93]
  return (
    <svg className="city-map" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="micro-grid" width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#14304b" strokeWidth=".22" />
        </pattern>
        <linearGradient id="map-glow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0e2a41" />
          <stop offset=".6" stopColor="#07192c" />
          <stop offset="1" stopColor="#0b2035" />
        </linearGradient>
        <filter id="street-glow">
          <feGaussianBlur stdDeviation=".25" />
        </filter>
      </defs>
      <rect width="100" height="100" fill="url(#map-glow)" />
      <rect width="100" height="100" fill="url(#micro-grid)" opacity=".8" />
      <path
        d="M77 -5 C75 13 81 24 76 38 C72 51 82 63 75 79 C70 90 77 101 77 105 L105 105 L105 -5Z"
        fill="#06182b"
      />
      <path
        d="M80 -5 C78 14 85 25 80 40 C76 52 86 64 79 81 C75 92 82 101 82 105"
        fill="none"
        stroke="#12436a"
        strokeWidth="1.1"
        opacity=".7"
      />
      <path
        d="M-5 88 C15 80 26 87 42 80 C59 73 68 79 83 72"
        fill="none"
        stroke="#12436a"
        strokeWidth="3.8"
        opacity=".55"
      />
      <path
        d="M-5 87 C15 79 27 86 42 79 C58 72 69 78 84 71"
        fill="none"
        stroke="#07182a"
        strokeWidth="2.8"
      />
      {ruasVerticais.map((x, indice) => (
        <path
          key={`v-${x}`}
          d={`M${x} -4 C${x + (indice % 2 ? 5 : -3)} 22 ${x - 4} 53 ${x + 2} 104`}
          fill="none"
          stroke="#19456d"
          strokeWidth={indice % 3 === 0 ? 0.7 : 0.38}
          opacity=".78"
        />
      ))}
      {ruasHorizontais.map((y, indice) => (
        <path
          key={`h-${y}`}
          d={`M-4 ${y} C24 ${y + (indice % 2 ? 4 : -2)} 57 ${y - 2} 104 ${y + 3}`}
          fill="none"
          stroke="#19456d"
          strokeWidth={indice % 3 === 1 ? 0.72 : 0.38}
          opacity=".78"
        />
      ))}
      <g fill="none" stroke="#1c5485" strokeWidth=".28" opacity=".8">
        <path d="M3 12 L22 31 L15 56 L34 82" />
        <path d="M13 4 L31 22 L44 20 L68 45 L72 69" />
        <path d="M4 62 L23 48 L45 51 L62 38 L78 36" />
        <path d="M25 101 L32 77 L55 65 L68 83" />
        <path d="M51 -2 L46 23 L59 41 L52 72 L64 98" />
      </g>
      <g fill="#0c263d" stroke="#153b5b" strokeWidth=".25" opacity=".9">
        <path d="M4 5h10v8H4zM19 7h12v8H19zM36 4h9v11h-9zM51 5h15v8H51z" />
        <path d="M7 34h13v9H7zM25 31h10v11H25zM42 33h14v8H42zM61 29h10v12H61z" />
        <path d="M4 68h14v10H4zM23 63h12v12H23zM42 67h10v9H42zM58 62h13v12H58z" />
      </g>
      <path
        d="M-5 46 C18 42 28 48 45 39 C57 33 67 25 81 24"
        fill="none"
        stroke="#2378ba"
        strokeWidth=".8"
        opacity=".75"
        filter="url(#street-glow)"
      />
      <path
        d="M11 104 C17 77 35 67 39 48 C43 29 59 18 68 -4"
        fill="none"
        stroke="#2378ba"
        strokeWidth=".8"
        opacity=".72"
        filter="url(#street-glow)"
      />
    </svg>
  )
}

function PinChamado({
  chamado,
  ativo,
  onClick,
}: {
  chamado: ChamadoAberto
  ativo: boolean
  onClick: () => void
}) {
  return (
    <button
      className={`call-pin${ativo ? ' map-pin--selected' : ''}`}
      style={{ left: `${chamado.x}%`, top: `${chamado.y}%` }}
      onClick={onClick}
      aria-label={`${chamado.codigo}: ${chamado.titulo}`}
    >
      <span>
        <MapPin size={14} fill="currentColor" />
      </span>
    </button>
  )
}

export function RealtimeMap({
  tecnicos,
  ordens,
  chamados,
  selecionado,
  aoSelecionar,
  compacto = false,
  mostrarLegenda = true,
}: RealtimeMapProps) {
  const navigate = useNavigate()
  const [zoom, setZoom] = useState(1)
  const [foco, setFoco] = useState<string | null>(selecionado ?? null)
  const [deslocamento, setDeslocamento] = useState({ x: 0, y: 0 })

  useEffect(() => setFoco(selecionado ?? null), [selecionado])

  const rotas = useMemo(
    () =>
      tecnicos.slice(0, 4).map((tecnico) => {
        const paradas = ordens.filter((ordem) => ordem.tecnicoId === tecnico.id)
        const pontos = [tecnico.posicao, ...paradas.map((ordem) => ({ x: ordem.x, y: ordem.y }))]
        return { tecnico, pontos }
      }),
    [tecnicos, ordens],
  )

  const itemSelecionado = foco
    ? (tecnicos.find((item) => item.id === foco) ?? chamados.find((item) => item.id === foco))
    : null

  const escolher = (id: string) => {
    setFoco(id)
    aoSelecionar?.(id)
  }

  return (
    <div className={`realtime-map${compacto ? ' realtime-map--compact' : ''}`}>
      <GoogleBase />
      <div
        className="map-transform"
        style={{ transform: `translate(${deslocamento.x}px, ${deslocamento.y}px) scale(${zoom})` }}
      >
        <CidadeSvg />
        <svg
          className="route-layer"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {rotas.map(({ tecnico, pontos }) => (
            <g key={tecnico.id}>
              <polyline
                points={pontos.map((ponto) => `${ponto.x},${ponto.y}`).join(' ')}
                fill="none"
                stroke={tecnico.cor}
                strokeWidth=".55"
                strokeDasharray="2 1.5"
                vectorEffect="non-scaling-stroke"
                className="animated-route"
              />
              {pontos.slice(1).map((ponto, indice) => (
                <circle
                  key={indice}
                  cx={ponto.x}
                  cy={ponto.y}
                  r=".75"
                  fill="#e8f4ff"
                  stroke={tecnico.cor}
                  strokeWidth=".4"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          ))}
        </svg>
        {chamados.map((chamado, indice) => (
          <span
            key={chamado.id}
            style={{ '--pin-delay': `${indice * 40}ms` } as React.CSSProperties}
          >
            <PinChamado
              chamado={chamado}
              ativo={foco === chamado.id}
              onClick={() => escolher(chamado.id)}
            />
          </span>
        ))}
        {tecnicos.map((tecnico, indice) => (
          <button
            key={tecnico.id}
            className={`tech-map-pin${foco === tecnico.id ? ' map-pin--selected' : ''}`}
            style={
              {
                left: `${tecnico.posicao.x}%`,
                top: `${tecnico.posicao.y}%`,
                '--pin-delay': `${(indice + chamados.length) * 40}ms`,
              } as React.CSSProperties
            }
            onClick={() => escolher(tecnico.id)}
            aria-label={`Localização de ${tecnico.nome}`}
          >
            <TechAvatar tecnico={tecnico} tamanho="md" ativo />
          </button>
        ))}
      </div>

      {mostrarLegenda ? (
        <div className="map-legend">
          <span>
            <MapPin size={16} fill="#F59E0B" color="#F59E0B" /> Chamado aberto
          </span>
          <span>
            <span className="legend-avatar">●</span> Técnico
          </span>
        </div>
      ) : null}

      <div className="map-controls">
        <button
          onClick={() => setZoom((valor) => Math.min(valor + 0.15, 1.65))}
          aria-label="Aumentar zoom"
        >
          <Plus size={18} />
        </button>
        <button
          onClick={() => setZoom((valor) => Math.max(valor - 0.15, 0.82))}
          aria-label="Diminuir zoom"
        >
          <Minus size={18} />
        </button>
        <button
          onClick={() => {
            setZoom(1)
            setDeslocamento({ x: 0, y: 0 })
          }}
          aria-label="Centralizar equipe"
        >
          <Crosshair size={18} />
        </button>
      </div>

      {itemSelecionado ? (
        <div className="map-tooltip">
          {'nome' in itemSelecionado ? (
            <>
              <div className="map-tooltip__title">
                <TechAvatar tecnico={itemSelecionado} tamanho="sm" />{' '}
                <strong>{itemSelecionado.nome}</strong>
              </div>
              <p>
                {itemSelecionado.cargaAtual}h de {itemSelecionado.cargaTotal}h alocadas hoje
              </p>
              <p className="map-tooltip__meta">
                <Route size={13} /> Próxima OS:{' '}
                {ordens.find((ordem) => ordem.tecnicoId === itemSelecionado.id)?.codigo ?? 'Sem OS'}
              </p>
              <button onClick={() => navigate(`/mapa?tecnico=${itemSelecionado.id}`)}>
                Acompanhar no mapa
              </button>
            </>
          ) : (
            <>
              <div className="map-tooltip__title">
                <span className="tooltip-alert">
                  <Radio size={14} />
                </span>
                <strong>{itemSelecionado.titulo}</strong>
              </div>
              <p>
                {itemSelecionado.categoria} · Urgência {itemSelecionado.urgencia}
              </p>
              <p className="map-tooltip__meta">
                <MapPin size={13} /> {itemSelecionado.endereco}
              </p>
              <button onClick={() => navigate(`/chamados?chamado=${itemSelecionado.id}`)}>
                <Wrench size={13} /> Abrir detalhes
              </button>
            </>
          )}
          <button className="map-tooltip__close" onClick={() => setFoco(null)} aria-label="Fechar">
            ×
          </button>
        </div>
      ) : null}
      <span className="map-attribution">RECIFE · MONITORAMENTO OPERACIONAL</span>
    </div>
  )
}
