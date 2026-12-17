import React from 'react'
import { Calendar, ChevronLeft, ChevronRight, Clock, UserCheck } from 'lucide-react'
import { Tecnico, OrdemServico } from '@/types/fieldService'
import { useConfig } from '@/context/ConfigContext'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface QuadroDespachoProps {
  tecnicos: Tecnico[]
  ordensServico: OrdemServico[]
}

// Escala horizontal: 08:00 às 18:00 (10 horas no total = 600 minutos)
const HORA_INICIO_MINUTOS = 8 * 60 // 480
const HORA_FIM_MINUTOS = 18 * 60 // 1080
const TOTAL_MINUTOS = HORA_FIM_MINUTOS - HORA_INICIO_MINUTOS // 600

const parseHoraParaMinutos = (horaStr: string): number => {
  const [h, m] = horaStr.split(':').map(Number)
  return h * 60 + (m || 0)
}

// Primeiro intervalo livre (>= 1h) na linha do técnico, dentro do eixo
// 08:00–18:00 — usado para posicionar o bloco "Tempo ocioso" sem que ele
// fique embaixo dos cards de OS.
const calcularIntervaloLivre = (
  blocos: Array<{ inicio: number; fim: number }>,
): { inicio: number; fim: number } | null => {
  const ordenados = [...blocos].sort((a, b) => a.inicio - b.inicio)
  let cursor = HORA_INICIO_MINUTOS
  for (const b of ordenados) {
    if (b.inicio - cursor >= 60) return { inicio: cursor, fim: b.inicio }
    if (b.fim > cursor) cursor = b.fim
  }
  if (HORA_FIM_MINUTOS - cursor >= 60) return { inicio: cursor, fim: HORA_FIM_MINUTOS }
  return null
}

export const QuadroDespacho: React.FC<QuadroDespachoProps> = ({ tecnicos, ordensServico }) => {
  const { dataSelecionada, avancarDia, voltarDia, irParaHoje } = useConfig()

  const dataFormatadaPill = () => {
    const dia = dataSelecionada.getDate()
    const mesAbrev = dataSelecionada
      .toLocaleDateString('pt-BR', { month: 'short' })
      .replace('.', '')
    const ano = dataSelecionada.getFullYear()
    return `${dia} de ${mesAbrev}. de ${ano}`
  }

  // Horas marcadoras no eixo horizontal
  const marcadoresHoras = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00']

  return (
    <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] flex flex-col h-full shadow-lg overflow-hidden">
      {/* Cabeçalho do Card (compacto para o modo TV) */}
      <div className="px-3 py-2.5 border-b border-[#1E3A5F] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            <Calendar className="w-5 h-5 text-blue-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white tracking-tight leading-tight truncate">
              Quadro de Despacho
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              Técnicos, ordens de serviço e agenda do dia
            </p>
          </div>
        </div>

        {/* Seletor de Data */}
        <div className="flex items-center gap-1.5 bg-[#081120] p-1 rounded-lg border border-[#1E3A5F]">
          <button
            onClick={voltarDia}
            className="p-1.5 rounded hover:bg-[#1E3A5F]/50 text-slate-400 hover:text-white transition-colors"
            title="Dia anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={irParaHoje}
            className="px-2.5 py-1 text-xs font-semibold text-slate-200 hover:text-blue-400 transition-colors"
            title="Ir para hoje"
          >
            {dataFormatadaPill()}
          </button>
          <button
            onClick={avancarDia}
            className="p-1.5 rounded hover:bg-[#1E3A5F]/50 text-slate-400 hover:text-white transition-colors"
            title="Próximo dia"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Grade de Timeline (largura 100% da coluna, sem rolagem horizontal) */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Eixo de Horas (Cabeçalho da Grade) */}
        <div className="flex border-b border-[#1E3A5F] bg-[#0A1628]/60 text-xs font-mono text-slate-400">
          <div className="w-36 xl:w-44 shrink-0 px-2.5 py-2 border-r border-[#1E3A5F] font-semibold text-slate-300 text-[11px]">
            Técnico | Total hoje
          </div>
          <div className="flex-1 min-w-0 grid grid-cols-5 relative py-2 text-center">
            {marcadoresHoras.map((hora, idx) => (
              <span
                key={hora}
                className={`text-[11px] whitespace-nowrap tabular-nums ${
                  idx === 0
                    ? 'text-left'
                    : idx === marcadoresHoras.length - 1
                      ? 'text-right'
                      : 'text-center'
                }`}
              >
                {hora}
              </span>
            ))}
          </div>
        </div>

        {/* Linhas de Técnicos */}
        <div className="divide-y divide-[#1E3A5F] flex-1">
          {tecnicos.map((tecnico) => {
            const ordensDoTecnico = ordensServico.filter((os) => os.tecnicoId === tecnico.id)
            // Ordena por hora de início e calcula os blocos em minutos do eixo.
            const blocos = ordensDoTecnico
              .map((os) => ({
                os,
                inicio: parseHoraParaMinutos(os.horaInicio),
                fim: parseHoraParaMinutos(os.horaFim),
              }))
              .sort((a, b) => a.inicio - b.inicio)
            const livre = calcularIntervaloLivre(
              blocos
                .filter((b) => b.fim > b.inicio)
                .map((b) => ({
                  inicio: Math.min(Math.max(b.inicio, HORA_INICIO_MINUTOS), HORA_FIM_MINUTOS),
                  fim: Math.min(Math.max(b.fim, HORA_INICIO_MINUTOS), HORA_FIM_MINUTOS),
                })),
            )

            return (
              <div
                key={tecnico.id}
                className="flex h-16 items-center hover:bg-slate-800/20 transition-colors"
              >
                {/* Coluna Fixa do Técnico */}
                <div className="w-36 xl:w-44 shrink-0 px-2.5 flex items-center justify-between border-r border-[#1E3A5F] h-full bg-[#0A1628]/30">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <Avatar className="w-7 h-7 border border-[#1E3A5F] shrink-0 bg-slate-800">
                      <AvatarFallback className="text-[10px] font-bold text-blue-300 bg-blue-950">
                        {tecnico.iniciais}
                      </AvatarFallback>
                    </Avatar>
                    <div className="truncate">
                      <p className="text-xs font-medium text-white truncate leading-none mb-1">
                        {tecnico.nome}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">{tecnico.cargo}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-300 font-semibold bg-[#1E3A5F]/40 px-1.5 py-0.5 rounded shrink-0 ml-1">
                    {tecnico.horasAlocadas}h / {tecnico.horasTotais}h
                  </span>
                </div>

                {/* Eixo de Linha do Tempo com Blocos de OS */}
                <div className="flex-1 min-w-0 relative h-full bg-[#081120]/40">
                  {/* Linhas de Grade de Horas (08, 10, 12, 14, 16, 18) */}
                  <div className="absolute inset-0 grid grid-cols-5 pointer-events-none">
                    <div className="border-r border-[#1E3A5F]/40 h-full" />
                    <div className="border-r border-[#1E3A5F]/40 h-full" />
                    <div className="border-r border-[#1E3A5F]/40 h-full" />
                    <div className="border-r border-[#1E3A5F]/40 h-full" />
                    <div className="h-full" />
                  </div>

                  {/* Blocos de OS Absolutos */}
                  {blocos.map(({ os, inicio: inicioMin, fim: fimMin }) => {
                    const leftPercent = Math.max(
                      0,
                      ((inicioMin - HORA_INICIO_MINUTOS) / TOTAL_MINUTOS) * 100,
                    )
                    const widthPercent = Math.min(
                      100 - leftPercent,
                      Math.max(
                        1.5,
                        ((Math.min(fimMin, HORA_FIM_MINUTOS) -
                          Math.max(inicioMin, HORA_INICIO_MINUTOS)) /
                          TOTAL_MINUTOS) *
                          100,
                      ),
                    )
                    // Estilo conforme o status
                    let statusBg = 'bg-emerald-500/80 border-emerald-400 text-white'
                    if (os.status === 'em_andamento') {
                      statusBg = 'bg-blue-600/85 border-blue-400 text-white'
                    } else if (os.status === 'atrasado') {
                      statusBg = 'bg-rose-600/85 border-rose-400 text-white'
                    } else if (os.status === 'ocioso') {
                      statusBg =
                        'bg-transparent border-2 border-dashed border-slate-500 text-slate-300'
                    }

                    return (
                      <Tooltip key={os.id}>
                        <TooltipTrigger asChild>
                          <div
                            style={{
                              left: `${leftPercent}%`,
                              width: `${widthPercent}%`,
                            }}
                            className={`absolute top-2 bottom-2 rounded-md border px-2 py-1 flex flex-col justify-center cursor-pointer transition-transform hover:scale-[1.02] hover:z-20 shadow-sm overflow-hidden select-none ${statusBg}`}
                          >
                            <span className="text-[11px] font-bold leading-none truncate">
                              {os.codigo}
                            </span>
                            <span className="text-[9px] truncate opacity-90 leading-tight">
                              {os.cliente}
                            </span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent className="bg-[#0A1628] border-[#1E3A5F] text-white p-2.5 max-w-xs shadow-xl text-xs">
                          <p className="font-bold text-blue-400">
                            {os.codigo} - {os.titulo}
                          </p>
                          <p className="text-slate-300 font-medium">{os.cliente}</p>
                          <p className="text-slate-400 text-[11px]">{os.endereco}</p>
                          <div className="flex items-center gap-2 mt-1.5 pt-1.5 border-t border-[#1E3A5F] text-[11px]">
                            <span className="font-mono text-slate-300">
                              {os.horaInicio} - {os.horaFim} ({os.duracaoHoras}h)
                            </span>
                            <span className="capitalize font-semibold text-emerald-400">
                              Status: {os.status.replace('_', ' ')}
                            </span>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    )
                  })}

                  {/* Bloco "Tempo ocioso" no primeiro intervalo livre real */}
                  {livre && (
                    <div
                      style={{
                        left: `${((livre.inicio - HORA_INICIO_MINUTOS) / TOTAL_MINUTOS) * 100}%`,
                        width: `${((livre.fim - livre.inicio) / TOTAL_MINUTOS) * 100}%`,
                      }}
                      className="absolute top-2.5 bottom-2.5 rounded-md border border-dashed border-slate-600/80 bg-slate-900/40 px-1.5 flex items-center justify-center text-[9px] text-slate-400 font-medium select-none pointer-events-none overflow-hidden"
                    >
                      Tempo ocioso
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Rodapé da Coluna com Legenda e Resumo */}
      <div className="p-3 bg-[#0A1628] border-t border-[#1E3A5F] flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Legenda de Cores */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-emerald-500" />
            <span className="text-slate-300 text-[11px]">Agendado</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-blue-500" />
            <span className="text-slate-300 text-[11px]">Em andamento</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-rose-500" />
            <span className="text-slate-300 text-[11px]">Atrasado</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded border border-dashed border-slate-400" />
            <span className="text-slate-300 text-[11px]">Tempo ocioso</span>
          </div>
        </div>

        {/* Resumo */}
        <div className="flex items-center gap-2.5 text-slate-400 font-mono text-[10px] shrink-0">
          <span className="flex items-center gap-1">
            <UserCheck className="w-3 h-3 text-blue-400 shrink-0" />
            <span className="hidden xl:inline">
              <strong className="text-white">{tecnicos.length}</strong> técnicos ativos
            </span>
            <strong className="text-white xl:hidden">{tecnicos.length}</strong>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3 h-3 text-blue-400 shrink-0" />
            <strong className="text-white">
              {tecnicos.reduce((acc, t) => acc + t.horasAlocadas, 0)}h
            </strong>{' '}
            / {tecnicos.reduce((acc, t) => acc + t.horasTotais, 0)}h
          </span>
        </div>
      </div>
    </div>
  )
}
