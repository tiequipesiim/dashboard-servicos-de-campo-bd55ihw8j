import React, { useEffect, useState } from 'react'
import { FieldServiceDataService } from '@/services/fieldServiceData'
import { Tecnico } from '@/types/fieldService'
import { Users, Phone, Car, MapPin, Clock, CheckCircle2 } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'

const TecnicosPage: React.FC = () => {
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([])

  useEffect(() => {
    FieldServiceDataService.getTecnicos().then(setTecnicos)
  }, [])

  return (
    <div className="flex-1 p-4 md:p-6 max-w-[1600px] mx-auto w-full space-y-6">
      <div className="pb-2 border-b border-[#1E3A5F]">
        <h1 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2.5">
          <Users className="w-6 h-6 text-blue-400" />
          Equipe Técnica em Campo
        </h1>
        <p className="text-xs md:text-sm text-slate-400">
          Gerenciamento de disponibilidade, escalas, veículos e localização em tempo real
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tecnicos.map((tec) => (
          <div
            key={tec.id}
            className="bg-[#0E1F38] border border-[#1E3A5F] rounded-xl p-5 shadow-lg flex flex-col justify-between hover:border-blue-500/40 transition-all"
          >
            <div>
              {/* Topo do Card */}
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <Avatar className="w-12 h-12 border-2 border-blue-500/40 bg-slate-800">
                    <AvatarFallback className="bg-blue-950 text-blue-300 font-bold text-sm">
                      {tec.iniciais}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h2 className="font-bold text-white text-base leading-tight">{tec.nome}</h2>
                    <p className="text-xs text-slate-400">{tec.cargo}</p>
                  </div>
                </div>

                <Badge className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] uppercase font-bold">
                  Em campo
                </Badge>
              </div>

              {/* Informações detalhadas */}
              <div className="space-y-2 text-xs text-slate-300 bg-[#081120] p-3 rounded-lg border border-[#1E3A5F]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-blue-400" /> Contato:
                  </span>
                  <span className="font-mono text-slate-200">{tec.telefone}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Car className="w-3.5 h-3.5 text-blue-400" /> Veículo:
                  </span>
                  <span className="text-slate-200 truncate max-w-[180px]">{tec.veiculo}</span>
                </div>
                <div className="flex items-start justify-between gap-2 pt-1 border-t border-[#1E3A5F]">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" /> Local:
                  </span>
                  <span className="text-slate-300 text-right">
                    {tec.localizacaoAtual.descricao}
                  </span>
                </div>
              </div>
            </div>

            {/* Barra de Carga Horária */}
            <div className="mt-4 pt-3 border-t border-[#1E3A5F] flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-400" /> Carga diária:
              </span>
              <span className="font-mono font-bold text-white">
                {tec.horasAlocadas}h / {tec.horasTotais}h (
                {Math.round((tec.horasAlocadas / tec.horasTotais) * 100)}%)
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default TecnicosPage
