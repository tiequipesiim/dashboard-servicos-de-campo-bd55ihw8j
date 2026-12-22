import React from 'react'
import { Calendar, ChevronLeft, ChevronRight, Clock, UserCheck } from 'lucide-react'
import { Tecnico, OrdemServico } from '@/types/fieldService'
import { useConfig } from '@/context/ConfigContext'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

interface QuadroDespachoProps {
  tecnicos: Tecnico[]
  ordensServico: OrdemServico[]
}

export const QuadroDespacho: React.FC<QuadroDespachoProps> = ({ tecnicos }) => {
  const { dataSelecionada, avancarDia, voltarDia, irParaHoje } = useConfig()

  const dataFormatadaPill = () => {
    const dia = dataSelecionada.getDate()
    const mesAbrev = dataSelecionada
      .toLocaleDateString('pt-BR', { month: 'short' })
      .replace('.', '')
    const ano = dataSelecionada.getFullYear()
    return `${dia} de ${mesAbrev}. de ${ano}`
  }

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

      {/* Lista de Técnicos em grid de 2 colunas, ocupando a altura do card sem rolagem */}
      <div className="flex-1 min-h-0 grid grid-cols-2 auto-rows-fr gap-2 p-2">
        {tecnicos.map((tecnico) => (
          <div
            key={tecnico.id}
            className="flex items-center justify-between gap-2 px-2.5 rounded-lg border border-[#1E3A5F] bg-[#0A1628]/30 hover:bg-slate-800/20 transition-colors min-w-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Avatar className="w-7 h-7 border border-[#1E3A5F] shrink-0 bg-slate-800">
                <AvatarFallback className="text-[10px] font-bold text-blue-300 bg-blue-950">
                  {tecnico.iniciais}
                </AvatarFallback>
              </Avatar>
              <p className="text-xs font-medium text-white leading-tight break-words min-w-0">
                {tecnico.nome}
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-300 font-semibold bg-[#1E3A5F]/40 px-1.5 py-0.5 rounded shrink-0">
              {tecnico.horasAlocadas}h / {tecnico.horasTotais}h
            </span>
          </div>
        ))}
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
