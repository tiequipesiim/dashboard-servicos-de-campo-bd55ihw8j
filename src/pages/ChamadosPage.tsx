import React, { useEffect, useState } from 'react'
import { FieldServiceDataService } from '@/services/fieldServiceData'
import { OrdemServico, ChamadoAberto } from '@/types/fieldService'
import { ClipboardList, AlertCircle, Clock, MapPin, User, Search, Filter } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

const ChamadosPage: React.FC = () => {
  const [ordens, setOrdens] = useState<OrdemServico[]>([])
  const [chamadosAbertos, setChamadosAbertos] = useState<ChamadoAberto[]>([])
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState<string>('todos')

  useEffect(() => {
    FieldServiceDataService.getOrdensServico().then(setOrdens)
    FieldServiceDataService.getChamadosAbertos().then(setChamadosAbertos)
  }, [])

  const ordensFiltradas = ordens.filter((os) => {
    const matchBusca =
      os.codigo.toLowerCase().includes(busca.toLowerCase()) ||
      os.titulo.toLowerCase().includes(busca.toLowerCase()) ||
      os.cliente.toLowerCase().includes(busca.toLowerCase()) ||
      os.tecnicoNome.toLowerCase().includes(busca.toLowerCase())
    if (filtroStatus === 'todos') return matchBusca
    return matchBusca && os.status === filtroStatus
  })

  return (
    <div className="flex-1 p-4 md:p-6 max-w-[1600px] mx-auto w-full space-y-6">
      {/* Título e Filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[#1E3A5F]">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-blue-400" />
            Ordens de Serviço & Chamados
          </h1>
          <p className="text-xs md:text-sm text-slate-400">
            Acompanhamento detalhado de atendimentos de campo e chamados pendentes
          </p>
        </div>

        {/* Barra de Pesquisa */}
        <div className="flex items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por código, cliente..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full bg-[#0E1F38] border border-[#1E3A5F] rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Chamados Pendentes na Fila de Despacho (Cards Destaque) */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-amber-400 uppercase tracking-wide flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> Chamados Abertos Aguardando Despacho (
          {chamadosAbertos.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {chamadosAbertos.map((ch) => (
            <div
              key={ch.id}
              className="bg-[#0E1F38] border border-amber-500/40 rounded-xl p-4 shadow-lg flex flex-col justify-between hover:border-amber-400 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-xs font-bold text-amber-400">{ch.codigo}</span>
                  <Badge
                    variant="outline"
                    className="border-rose-500/40 text-rose-400 text-[10px] uppercase font-bold"
                  >
                    Espera: {ch.tempoEspera}
                  </Badge>
                </div>
                <h3 className="font-bold text-white text-sm leading-snug mb-1">{ch.titulo}</h3>
                <p className="text-xs font-medium text-slate-300">{ch.cliente}</p>
                <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-1">
                  <MapPin className="w-3 h-3 text-slate-500 shrink-0" /> {ch.endereco}
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#1E3A5F] flex items-center justify-between text-[11px] text-slate-400">
                <span>Aberto às: {ch.horaAbertura}</span>
                <span className="text-blue-400 font-semibold cursor-pointer hover:underline">
                  Atribuir técnico →
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabela de Ordens de Serviço */}
      <div className="bg-[#0E1F38] rounded-xl border border-[#1E3A5F] overflow-hidden shadow-lg">
        <div className="p-4 border-b border-[#1E3A5F] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-white">Ordens do Dia ({ordensFiltradas.length})</h2>

          {/* Filtros de Status */}
          <div className="flex items-center gap-1.5 text-xs">
            {['todos', 'agendado', 'em_andamento', 'atrasado'].map((status) => (
              <button
                key={status}
                onClick={() => setFiltroStatus(status)}
                className={`px-2.5 py-1 rounded-md font-semibold capitalize transition-colors ${
                  filtroStatus === status
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#081120] text-slate-400 hover:text-white border border-[#1E3A5F]'
                }`}
              >
                {status.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E3A5F] bg-[#0A1628]/80 text-slate-400 font-semibold">
                <th className="p-3">Código</th>
                <th className="p-3">Título / Descrição</th>
                <th className="p-3">Cliente / Endereço</th>
                <th className="p-3">Técnico</th>
                <th className="p-3">Horário</th>
                <th className="p-3">Categoria</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E3A5F]/60 text-slate-300">
              {ordensFiltradas.map((os) => (
                <tr key={os.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="p-3 font-mono font-bold text-blue-400">{os.codigo}</td>
                  <td className="p-3">
                    <p className="font-semibold text-white">{os.titulo}</p>
                    <p className="text-[11px] text-slate-400 line-clamp-1">{os.descricao}</p>
                  </td>
                  <td className="p-3">
                    <p className="font-medium text-slate-200">{os.cliente}</p>
                    <p className="text-[11px] text-slate-400">{os.endereco}</p>
                  </td>
                  <td className="p-3">
                    <span className="flex items-center gap-1.5 font-medium text-slate-200">
                      <User className="w-3.5 h-3.5 text-blue-400" />
                      {os.tecnicoNome}
                    </span>
                  </td>
                  <td className="p-3 font-mono">
                    <span className="flex items-center gap-1 text-slate-300">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      {os.horaInicio} - {os.horaFim} ({os.duracaoHoras}h)
                    </span>
                  </td>
                  <td className="p-3">
                    <span className="bg-[#1E3A5F]/40 border border-[#1E3A5F] px-2 py-0.5 rounded text-[11px] text-slate-200">
                      {os.categoria}
                    </span>
                  </td>
                  <td className="p-3">
                    {os.status === 'agendado' && (
                      <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-semibold">
                        Agendado
                      </span>
                    )}
                    {os.status === 'em_andamento' && (
                      <span className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded font-semibold">
                        Em andamento
                      </span>
                    )}
                    {os.status === 'atrasado' && (
                      <span className="bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded font-semibold">
                        Atrasado
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export default ChamadosPage
