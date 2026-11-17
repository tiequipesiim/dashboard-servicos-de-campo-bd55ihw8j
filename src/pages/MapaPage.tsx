import React, { useEffect, useState } from 'react'
import { FieldServiceDataService } from '@/services/fieldServiceData'
import { Tecnico, ChamadoAberto } from '@/types/fieldService'
import { MapaTempoReal } from '@/components/dashboard/MapaTempoReal'
import { MapPin, Info } from 'lucide-react'

const MapaPage: React.FC = () => {
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([])
  const [chamados, setChamados] = useState<ChamadoAberto[]>([])

  useEffect(() => {
    FieldServiceDataService.getTecnicos().then(setTecnicos)
    FieldServiceDataService.getChamadosAbertos().then(setChamados)
  }, [])

  return (
    <div className="flex-1 p-3 md:p-6 max-w-[1800px] mx-auto w-full flex flex-col space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-[#1E3A5F]">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2.5">
            <MapPin className="w-6 h-6 text-blue-400" />
            Mapa Operacional Expandido
          </h1>
          <p className="text-xs md:text-sm text-slate-400">
            Visualização completa da malha de atendimento, rotas e técnicos em trânsito
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 bg-[#0E1F38] px-3 py-1.5 rounded-lg border border-[#1E3A5F]">
          <Info className="w-4 h-4 text-blue-400" />
          <span>Filtros e camadas sincronizados em tempo real</span>
        </div>
      </div>

      <div className="flex-1 h-[calc(100vh-12rem)] min-h-[600px]">
        <MapaTempoReal tecnicos={tecnicos} chamadosAbertos={chamados} />
      </div>
    </div>
  )
}

export default MapaPage
