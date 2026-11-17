import React from 'react'
import { Activity, Users, Clock, ArrowUpRight } from 'lucide-react'
import { CategoriaCapacidade, Tecnico } from '@/types/fieldService'
import { Progress } from '@/components/ui/progress'

interface CapacidadeEquipeProps {
  capacidades: CategoriaCapacidade[]
}

// Donut Chart com contadores totais (usado no modo TV, abaixo do painel de capacidade)
export const CapacidadeDonut: React.FC<{ tecnicos: Tecnico[] }> = ({ tecnicos }) => {
  const horasAlocadasTotal = tecnicos.reduce((acc, t) => acc + t.horasAlocadas, 0)
  const horasDisponiveisTotal = tecnicos.reduce((acc, t) => acc + t.horasTotais, 0)
  const percentualGeral =
    horasDisponiveisTotal > 0 ? Math.round((horasAlocadasTotal / horasDisponiveisTotal) * 100) : 0
  const tecnicosEmCampo = tecnicos.filter((t) => t.status === 'em_campo').length

  // Coordenadas para SVG Donut Chart
  // Raio 42, centro (50, 50), circunferência = 2 * PI * 42 ≈ 263.89
  const radius = 42
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (percentualGeral / 100) * circumference

  return (
    <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] shadow-lg overflow-hidden p-3.5">
      <div className="flex items-center justify-between gap-4">
        {/* Gráfico de Rosca SVG */}
        <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
            {/* Círculo de fundo */}
            <circle
              cx="50"
              cy="50"
              r={radius}
              className="text-slate-800"
              strokeWidth="11"
              stroke="currentColor"
              fill="transparent"
            />
            {/* Arco de progresso */}
            <circle
              cx="50"
              cy="50"
              r={radius}
              className="text-blue-500 transition-all duration-1000 ease-out"
              strokeWidth="11"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              stroke="currentColor"
              fill="transparent"
            />
          </svg>
          {/* Texto central do Donut */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-base font-bold font-mono text-white leading-none">
              {percentualGeral}%
            </span>
            <span className="text-[8px] text-slate-400 uppercase tracking-wider mt-0.5">
              Ocupação
            </span>
          </div>
        </div>

        {/* Contadores Totais */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="bg-[#081120] px-2.5 py-2 rounded-lg border border-[#1E3A5F] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded bg-blue-500/10 text-blue-400 shrink-0">
                <Users className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <p className="text-[9px] text-slate-400 uppercase font-semibold truncate">
                  Técnicos em campo
                </p>
                <p className="text-sm font-bold text-white font-mono leading-none">
                  {tecnicosEmCampo} de {tecnicos.length}
                </p>
              </div>
            </div>
            <span className="text-emerald-400 text-[11px] font-semibold shrink-0">100%</span>
          </div>

          <div className="bg-[#081120] px-2.5 py-2 rounded-lg border border-[#1E3A5F] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded bg-emerald-500/10 text-emerald-400 shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <p className="text-[9px] text-slate-400 uppercase font-semibold truncate">
                  Horas Alocadas / Totais
                </p>
                <p className="text-sm font-bold text-white font-mono leading-none">
                  {horasAlocadasTotal}h / {horasDisponiveisTotal}h
                </p>
              </div>
            </div>
            <span className="text-blue-400 text-[11px] font-semibold flex items-center shrink-0">
              <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export const CapacidadeEquipe: React.FC<CapacidadeEquipeProps> = ({ capacidades }) => {
  return (
    <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] flex flex-col h-full shadow-lg overflow-hidden min-h-0">
      {/* Cabeçalho do Card */}
      <div className="p-4 border-b border-[#1E3A5F] flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            <Activity className="w-5 h-5 text-blue-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white tracking-tight leading-tight truncate">
              Capacidade da Equipe
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              Disponibilidade vs. demanda por serviço
            </p>
          </div>
        </div>

        <span className="text-[10px] font-mono font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-md border border-emerald-500/20 whitespace-nowrap">
          Operação Estável
        </span>
      </div>

      {/* Conteúdo Principal: barras por categoria */}
      <div className="p-4 space-y-3 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
          <span>Categoria de Serviço</span>
          <span>Alocação / Meta</span>
        </div>

        <div className="space-y-3 flex-1 min-h-0">
          {capacidades.map((cat) => (
            <div key={cat.nome} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-slate-200 flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cat.cor }}
                  />
                  <span className="truncate">{cat.nome}</span>
                </span>
                <div className="flex items-center gap-1.5 font-mono shrink-0">
                  <span className="text-slate-400 text-[10px]">
                    {cat.horasDemandadas}h / {cat.horasDisponiveis}h
                  </span>
                  <span className="font-bold text-white text-xs">{cat.percentual}%</span>
                </div>
              </div>

              <Progress
                value={cat.percentual}
                className="h-2 bg-[#081120] border border-[#1E3A5F]"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
