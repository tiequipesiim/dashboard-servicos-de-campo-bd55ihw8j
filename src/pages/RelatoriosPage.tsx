import React, { useEffect, useState } from 'react'
import { FieldServiceDataService } from '@/services/fieldServiceData'
import { CategoriaCapacidade, Tecnico, OrdemServico } from '@/types/fieldService'
import {
  BarChart3,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

const RelatoriosPage: React.FC = () => {
  const [capacidades, setCapacidades] = useState<CategoriaCapacidade[]>([])
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([])
  const [ordens, setOrdens] = useState<OrdemServico[]>([])

  useEffect(() => {
    FieldServiceDataService.getDadosPainel().then((dados) => {
      setCapacidades(dados.capacidades)
      setTecnicos(dados.tecnicos)
      setOrdens(dados.ordensServico)
    })
  }, [])

  const totalHorasAlocadas = tecnicos.reduce((acc, t) => acc + t.horasAlocadas, 0)
  const totalHorasDisponiveis = tecnicos.reduce((acc, t) => acc + t.horasTotais, 0)
  const ordensAtrasadas = ordens.filter((o) => o.status === 'atrasado').length
  const ordensConcluidasOuAndamento = ordens.filter((o) => o.status === 'em_andamento').length

  return (
    <div className="flex-1 p-4 md:p-6 max-w-[1600px] mx-auto w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[#1E3A5F]">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-blue-400" />
            Relatórios e Indicadores Operacionais
          </h1>
          <p className="text-xs md:text-sm text-slate-400">
            Métricas de SLA, produtividade da equipe e distribuição de horas de serviço
          </p>
        </div>

        <Button
          variant="outline"
          className="bg-[#0E1F38] border-[#1E3A5F] text-slate-200 hover:text-white text-xs gap-2"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
          Exportar Resumo (CSV)
        </Button>
      </div>

      {/* 4 Cards de Métricas Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0E1F38] border border-[#1E3A5F] rounded-xl p-4 shadow-lg flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Ocupação da Equipe</p>
            <p className="text-2xl font-bold font-mono text-white mt-1">
              {Math.round((totalHorasAlocadas / (totalHorasDisponiveis || 1)) * 100)}%
            </p>
            <p className="text-[11px] text-emerald-400 mt-0.5">Operação balanceada</p>
          </div>
          <div className="p-3 bg-blue-600/10 rounded-xl text-blue-400 border border-blue-500/20">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-[#0E1F38] border border-[#1E3A5F] rounded-xl p-4 shadow-lg flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Total de Horas Hoje</p>
            <p className="text-2xl font-bold font-mono text-white mt-1">
              {totalHorasAlocadas}h{' '}
              <span className="text-sm text-slate-400 font-normal">/ {totalHorasDisponiveis}h</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">{tecnicos.length} técnicos ativos</p>
          </div>
          <div className="p-3 bg-emerald-600/10 rounded-xl text-emerald-400 border border-emerald-500/20">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-[#0E1F38] border border-[#1E3A5F] rounded-xl p-4 shadow-lg flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Em Andamento</p>
            <p className="text-2xl font-bold font-mono text-blue-400 mt-1">
              {ordensConcluidasOuAndamento} OS
            </p>
            <p className="text-[11px] text-blue-300 mt-0.5">Execuções em campo</p>
          </div>
          <div className="p-3 bg-blue-600/10 rounded-xl text-blue-400 border border-blue-500/20">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-[#0E1F38] border border-[#1E3A5F] rounded-xl p-4 shadow-lg flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase font-semibold">Atrasos Registrados</p>
            <p className="text-2xl font-bold font-mono text-rose-400 mt-1">{ordensAtrasadas} OS</p>
            <p className="text-[11px] text-rose-300 mt-0.5">Atenção requerida do despacho</p>
          </div>
          <div className="p-3 bg-rose-600/10 rounded-xl text-rose-400 border border-rose-500/20">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Painel de Categorias de Serviço */}
      <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] p-5 shadow-lg space-y-4">
        <h2 className="text-sm font-bold text-white uppercase tracking-wide">
          Distribuição da Demanda por Categoria de Serviço
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {capacidades.map((cat) => (
            <div
              key={cat.nome}
              className="bg-[#081120] p-4 rounded-xl border border-[#1E3A5F] space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.cor }} />
                  {cat.nome}
                </span>
                <span className="font-mono text-slate-300 font-bold">
                  {cat.horasDemandadas}h demandadas ({cat.percentual}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#0A1628] border border-[#1E3A5F] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${cat.percentual}%`, backgroundColor: cat.cor }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default RelatoriosPage
