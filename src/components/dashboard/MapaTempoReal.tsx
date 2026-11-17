import React, { useState } from 'react'
import { MapPin, Navigation, Plus, Minus, Layers, AlertCircle } from 'lucide-react'
import { Tecnico, ChamadoAberto } from '@/types/fieldService'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface MapaTempoRealProps {
  tecnicos: Tecnico[]
  chamadosAbertos: ChamadoAberto[]
}

export const MapaTempoReal: React.FC<MapaTempoRealProps> = ({ tecnicos, chamadosAbertos }) => {
  const [zoomLevel, setZoomLevel] = useState(13)
  const [filtroRotas, setFiltroRotas] = useState(true)

  // Posições fictícias mapeadas para coordenadas relativas em porcentagem dentro do SVG
  // Simula o mapa da grande São Paulo com eixos Pinheiros, Paulista, Centro, Lapa, Brooklin
  const tecnicosPosicoes = [
    { id: 'tec-1', x: 50, y: 44, tec: tecnicos[0] }, // Paulista
    { id: 'tec-2', x: 42, y: 58, tec: tecnicos[1] }, // Itaim
    { id: 'tec-3', x: 62, y: 35, tec: tecnicos[2] }, // Centro
    { id: 'tec-4', x: 28, y: 26, tec: tecnicos[3] }, // Lapa
    { id: 'tec-5', x: 38, y: 72, tec: tecnicos[4] }, // Brooklin
  ]

  const chamadosPosicoes = [
    { id: 'ch-1', x: 48, y: 40, ch: chamadosAbertos[0] }, // Consolação
    { id: 'ch-2', x: 35, y: 52, ch: chamadosAbertos[1] }, // Faria Lima
    { id: 'ch-3', x: 68, y: 18, ch: chamadosAbertos[2] }, // Santana
  ]

  return (
    <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] flex flex-col h-full shadow-lg overflow-hidden relative">
      {/* Cabeçalho do Card */}
      <div className="p-4 border-b border-[#1E3A5F] flex items-center justify-between z-10 bg-[#0E1F38]">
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

        {/* Botão de alternar rotas */}
        <button
          onClick={() => setFiltroRotas(!filtroRotas)}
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

      {/* Área do Mapa Visual Dark */}
      <div className="flex-1 relative w-full h-[400px] md:h-full bg-[#081120] overflow-hidden select-none">
        {/* Camada de Fundo Estilizado do Mapa (Grelha Dark + Vias Urbanas) */}
        <svg
          className="absolute inset-0 w-full h-full opacity-60 pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="grid-pattern" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#1E3A5F"
                strokeWidth="0.5"
                opacity="0.4"
              />
            </pattern>
            {/* Gradiente de vias principais */}
            <linearGradient id="route-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.3" />
            </linearGradient>
          </defs>

          {/* Fundo com Grid */}
          <rect width="100%" height="100%" fill="url(#grid-pattern)" />

          {/* Vias Expressas Principais (Representação vetorial estilizada) */}
          <path
            d="M -10 120 Q 180 180 320 220 T 600 380 T 900 480"
            fill="none"
            stroke="#1E3A5F"
            strokeWidth="3.5"
            opacity="0.7"
          />
          <path
            d="M 220 -20 Q 240 200 280 350 T 400 600"
            fill="none"
            stroke="#1E3A5F"
            strokeWidth="3"
            opacity="0.6"
          />
          <path
            d="M 80 500 Q 280 320 480 200 T 800 120"
            fill="none"
            stroke="#1E3A5F"
            strokeWidth="2.5"
            opacity="0.5"
          />

          {/* Rios / Linhas de relevo */}
          <path
            d="M 120 0 C 140 180, 80 320, 180 500 S 260 700, 310 900"
            fill="none"
            stroke="#142C4E"
            strokeWidth="8"
            opacity="0.8"
          />

          {/* Rotas Tracejadas entre Técnicos e Chamados Abertos */}
          {filtroRotas && (
            <>
              {/* Rota Carlos Mendes -> Chamado Consolação */}
              <line
                x1="50%"
                y1="44%"
                x2="48%"
                y2="40%"
                stroke="#3B82F6"
                strokeWidth="2"
                strokeDasharray="4 4"
                className="animate-pulse"
              />
              {/* Rota Mariana Ribeiro -> Chamado Faria Lima */}
              <line
                x1="42%"
                y1="58%"
                x2="35%"
                y2="52%"
                stroke="#3B82F6"
                strokeWidth="2"
                strokeDasharray="4 4"
                className="animate-pulse"
              />
              {/* Rota Eduardo Silveira -> Chamado Santana */}
              <line
                x1="62%"
                y1="35%"
                x2="68%"
                y2="18%"
                stroke="#F59E0B"
                strokeWidth="2"
                strokeDasharray="4 4"
                className="animate-pulse"
              />
            </>
          )}
        </svg>

        {/* Legenda Flutuante (Canto Superior Direito) */}
        <div className="absolute top-3 right-3 z-20 bg-[#0A1628]/90 backdrop-blur-md p-2.5 rounded-lg border border-[#1E3A5F] shadow-xl text-xs space-y-1.5 pointer-events-auto">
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
            <span className="w-4 h-0.5 border-t-2 border-dashed border-blue-400" />
            <span className="text-slate-300 font-medium">Rota ativa</span>
          </div>
        </div>

        {/* Controles de Zoom (Canto Inferior Direito) */}
        <div className="absolute bottom-3 right-3 z-20 flex flex-col gap-1.5 bg-[#0A1628]/90 backdrop-blur-md p-1 rounded-lg border border-[#1E3A5F] shadow-lg pointer-events-auto">
          <button
            onClick={() => setZoomLevel((z) => Math.min(z + 1, 18))}
            className="p-1.5 rounded hover:bg-[#1E3A5F] text-slate-300 hover:text-white transition-colors"
            title="Aumentar zoom"
          >
            <Plus className="w-4 h-4" />
          </button>
          <div className="h-[1px] bg-[#1E3A5F]" />
          <button
            onClick={() => setZoomLevel((z) => Math.max(z - 1, 10))}
            className="p-1.5 rounded hover:bg-[#1E3A5F] text-slate-300 hover:text-white transition-colors"
            title="Diminuir zoom"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {/* Rótulo da Região Operacional */}
        <div className="absolute bottom-3 left-3 z-20 bg-[#0A1628]/80 backdrop-blur-sm px-2.5 py-1 rounded border border-[#1E3A5F] text-[11px] font-mono text-slate-400">
          São Paulo / SP • Zoom: {zoomLevel}x
        </div>

        {/* PINOS DE TÉCNICOS NO MAPA */}
        {tecnicosPosicoes.map(({ id, x, y, tec }) => {
          if (!tec) return null
          return (
            <Tooltip key={id}>
              <TooltipTrigger asChild>
                <div
                  style={{ left: `${x}%`, top: `${y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-20 cursor-pointer group"
                >
                  <div className="relative flex items-center justify-center">
                    {/* Anel de pulso em volta do técnico */}
                    <span className="animate-ping absolute inline-flex h-8 w-8 rounded-full bg-blue-400 opacity-30" />
                    {/* Marcador do Técnico com Avatar/Iniciais */}
                    <div className="w-7 h-7 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center text-[10px] font-bold text-white transition-transform group-hover:scale-125">
                      {tec.iniciais}
                    </div>
                  </div>
                </div>
              </TooltipTrigger>
              <TooltipContent className="bg-[#0A1628] border-[#1E3A5F] text-white p-2.5 max-w-xs shadow-2xl text-xs z-50">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <p className="font-bold text-blue-400">{tec.nome}</p>
                </div>
                <p className="text-slate-300 text-[11px] mb-0.5">{tec.cargo}</p>
                <p className="text-slate-400 text-[11px] flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-500" />
                  {tec.localizacaoAtual.descricao}
                </p>
                <div className="mt-1 pt-1 border-t border-[#1E3A5F] flex items-center justify-between text-[10px] text-slate-400">
                  <span>Veículo: {tec.veiculo}</span>
                  <span className="text-emerald-400 font-semibold">
                    {tec.horasAlocadas}h alocadas
                  </span>
                </div>
              </TooltipContent>
            </Tooltip>
          )
        })}

        {/* PINOS DE CHAMADOS ABERTOS (Laranjas) */}
        {chamadosPosicoes.map(({ id, x, y, ch }) => {
          if (!ch) return null
          return (
            <Tooltip key={id}>
              <TooltipTrigger asChild>
                <div
                  style={{ left: `${x}%`, top: `${y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-20 cursor-pointer group"
                >
                  <div className="relative flex items-center justify-center">
                    <span className="animate-ping absolute inline-flex h-7 w-7 rounded-full bg-amber-400 opacity-40" />
                    <div className="w-6 h-6 rounded-full bg-amber-500 border-2 border-white shadow-lg flex items-center justify-center text-white transition-transform group-hover:scale-125">
                      <AlertCircle className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>
              </TooltipTrigger>
              <TooltipContent className="bg-[#0A1628] border-[#1E3A5F] text-white p-2.5 max-w-xs shadow-2xl text-xs z-50">
                <p className="font-bold text-amber-400">
                  {ch.codigo} - {ch.titulo}
                </p>
                <p className="text-slate-300 font-medium text-[11px]">{ch.cliente}</p>
                <p className="text-slate-400 text-[11px]">{ch.endereco}</p>
                <div className="mt-1.5 pt-1 border-t border-[#1E3A5F] flex items-center justify-between text-[10px]">
                  <span className="text-rose-400 font-bold uppercase">
                    Espera: {ch.tempoEspera}
                  </span>
                  <span className="text-slate-400">Aberto às {ch.horaAbertura}</span>
                </div>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}
