import React, { useCallback, useRef, useState } from 'react'
import type { Map as LeafletMap } from 'leaflet'
import { Navigation, Plus, Minus, Layers } from 'lucide-react'
import { Tecnico, ChamadoAberto } from '@/types/fieldService'
import { MapaCamada, classificarPontos } from '@/components/dashboard/MapaCamada'
import logoSiim from '@/assets/equipe-sim-icone-original-sem-fundo-7d71e.png'

interface MapaTempoRealProps {
  tecnicos: Tecnico[]
  chamadosAbertos: ChamadoAberto[]
}

// Zoom mínimo 4: afasta até ver o Brasil inteiro (deve casar com ZOOM_MINIMO de
// MapaCamada.tsx).
const ZOOM_MINIMO = 4
const ZOOM_MAXIMO = 18
// Zoom inicial do enquadramento em São José do Rio Preto (ver MapaCamada.tsx).
const ZOOM_INICIAL = 12

export const MapaTempoReal: React.FC<MapaTempoRealProps> = ({ tecnicos, chamadosAbertos }) => {
  const [zoomLevel, setZoomLevel] = useState(ZOOM_INICIAL)
  const [filtroRotas, setFiltroRotas] = useState(true)
  const [mostrarForaRmsp, setMostrarForaRmsp] = useState(false)
  const mapaRef = useRef<LeafletMap | null>(null)

  // Guarda o zoom REAL do Leaflet (pode vir fracionado, ex. 10.5, por zoomSnap 0.5);
  // o arredondamento é só na exibição do rodapé — o estado nunca mente.
  const aoMudarZoom = useCallback((zoom: number) => setZoomLevel(zoom), [])

  // Mesma função de classificação usada dentro do MapaCamada (memorizada lá);
  // aqui serve só para o aviso discreto de contagem no painel — a fonte da
  // verdade do desenho continua sendo o MapaCamada.
  const contagens = React.useMemo(
    () => classificarPontos(tecnicos, chamadosAbertos).contagens,
    [tecnicos, chamadosAbertos],
  )

  const temAviso = contagens.semGps > 0 || contagens.fora > 0

  return (
    <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] flex flex-col h-full shadow-lg overflow-hidden relative">
      {/* Cabeçalho do Card */}
      <div className="px-4 py-3 border-b border-[#1E3A5F] flex items-center justify-between z-10 bg-[#0E1F38]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Navigation className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight leading-tight">
              Mapa em Tempo Real
            </h2>
            <p className="text-xs text-slate-400">Posição dos técnicos e chamados pendentes</p>
          </div>
        </div>

        {/* Botão de alternar rotas (invalida o tamanho do mapa ao alternar) */}
        <button
          onClick={() => {
            setFiltroRotas((v) => !v)
            // Alternar o painel pode mudar o layout: garante escala correta.
            requestAnimationFrame(() => mapaRef.current?.invalidateSize())
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
            filtroRotas
              ? 'bg-blue-600/20 border-blue-500 text-blue-300'
              : 'bg-[#081120] border-[#1E3A5F] text-slate-400 hover:text-white'
          }`}
          title="Alternar traçado de rotas"
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Rotas ativas</span>
        </button>
      </div>

      {/* Área do Mapa Real (Leaflet, tema escuro) */}
      <div className="flex-1 min-h-0 relative w-full h-[400px] md:h-full bg-[#0E1F38] overflow-hidden">
        <MapaCamada
          tecnicos={tecnicos}
          chamadosAbertos={chamadosAbertos}
          filtroRotas={filtroRotas}
          mostrarForaRmsp={mostrarForaRmsp}
          mapaRef={mapaRef}
          onZoom={aoMudarZoom}
        />

        {/* Legenda Flutuante (Canto Superior Direito) */}
        <div
          className="absolute top-3 right-3 z-20 bg-[#0A1628]/95 backdrop-blur-md p-2.5 rounded-lg border border-[#1E3A5F] shadow-xl text-xs space-y-1.5"
          onWheel={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-blue-500 ring-2 ring-blue-400/40 flex items-center justify-center text-[8px] font-bold text-white">
              •
            </span>
            <span className="text-slate-300 font-medium">Técnico em campo</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-amber-500 ring-2 ring-amber-400/40 flex items-center justify-center text-[8px] font-bold text-white">
              !
            </span>
            <span className="text-slate-300 font-medium">Chamado aberto</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded bg-slate-900 ring-2 ring-emerald-400/40 flex items-center justify-center">
              <img src={logoSiim} alt="" className="h-2.5 w-2.5 object-contain" draggable="false" />
            </span>
            <span className="text-slate-300 font-medium">Sede da empresa</span>
          </div>
          {mostrarForaRmsp && (
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-violet-500 ring-2 ring-violet-400/40 flex items-center justify-center text-[8px] font-bold text-white">
                •
              </span>
              <span className="text-slate-300 font-medium">Ponto fora da RMSP</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-blue-400" />
            <span className="text-slate-300 font-medium">Rota ativa</span>
          </div>
        </div>

        {/* Aviso discreto de contagem + toggle de pontos fora da RMSP */}
        {temAviso && (
          <div className="absolute top-3 left-3 z-20 bg-[#0A1628]/95 backdrop-blur-md px-3 py-2 rounded-lg border border-[#1E3A5F] shadow-xl text-[11px] space-y-1.5 max-w-[240px]">
            <p className="text-slate-300">
              {contagens.semGps > 0 && (
                <>
                  <span className="font-semibold text-amber-300">{contagens.semGps}</span> registro
                  {contagens.semGps > 1 ? 's' : ''} sem GPS
                  {contagens.fora > 0 ? ' • ' : ''}
                </>
              )}
              {contagens.fora > 0 && (
                <>
                  <span className="font-semibold text-violet-300">{contagens.fora}</span> fora da
                  RMSP
                </>
              )}
            </p>
            {contagens.fora > 0 && (
              <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={mostrarForaRmsp}
                  onChange={(e) => setMostrarForaRmsp(e.target.checked)}
                  className="accent-violet-500 h-3.5 w-3.5"
                />
                Mostrar pontos fora da RMSP
              </label>
            )}
          </div>
        )}
      </div>

      {/* Controles de Zoom (Canto Inferior Direito) */}
      <div className="absolute bottom-3 right-3 z-20 flex flex-col gap-1.5 bg-[#0A1628]/90 backdrop-blur-md p-1 rounded-lg border border-[#1E3A5F] shadow-lg">
        <button
          type="button"
          onClick={() => mapaRef.current?.zoomIn()}
          disabled={zoomLevel >= ZOOM_MAXIMO}
          aria-label="Aumentar zoom"
          title="Aumentar zoom"
          className="p-1.5 rounded text-slate-300 hover:bg-[#1E3A5F] hover:text-white transition-colors disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="h-[1px] bg-[#1E3A5F]" />
        <button
          type="button"
          onClick={() => mapaRef.current?.zoomOut()}
          disabled={zoomLevel <= ZOOM_MINIMO}
          aria-label="Diminuir zoom"
          title="Diminuir zoom"
          className="p-1.5 rounded text-slate-300 hover:bg-[#1E3A5F] hover:text-white transition-colors disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
