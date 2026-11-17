import React, { useEffect, useState } from 'react'
import { FieldServiceDataService } from '@/services/fieldServiceData'
import { Tecnico, OrdemServico, CategoriaCapacidade, ChamadoAberto } from '@/types/fieldService'
import { QuadroDespacho } from '@/components/dashboard/QuadroDespacho'
import { MapaTempoReal } from '@/components/dashboard/MapaTempoReal'
import { CapacidadeEquipe } from '@/components/dashboard/CapacidadeEquipe'
import { useConfig } from '@/context/ConfigContext'
import { Loader2 } from 'lucide-react'

const Index: React.FC = () => {
  const { dataSelecionada, config } = useConfig()
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([])
  const [ordensServico, setOrdensServico] = useState<OrdemServico[]>([])
  const [capacidades, setCapacidades] = useState<CategoriaCapacidade[]>([])
  const [chamadosAbertos, setChamadosAbertos] = useState<ChamadoAberto[]>([])
  const [carregando, setCarregando] = useState(true)

  const carregarDados = async () => {
    try {
      const dados = await FieldServiceDataService.getDadosPainel(dataSelecionada)
      setTecnicos(dados.tecnicos)
      setOrdensServico(dados.ordensServico)
      setCapacidades(dados.capacidades)
      setChamadosAbertos(dados.chamadosAbertos)
    } catch (err) {
      console.error('Erro ao carregar dados do painel:', err)
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarDados()
    // Timer com o intervalo configurado (padrão 30s)
    const intervaloMs = (config.intervaloSegundos || 30) * 1000
    const timer = setInterval(carregarDados, intervaloMs)
    return () => clearInterval(timer)
  }, [dataSelecionada, config.intervaloSegundos])

  if (carregando) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] text-slate-400 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <p className="text-sm font-medium">Carregando painel operacional...</p>
      </div>
    )
  }

  return (
    <div className="flex-1 p-3 md:p-4 lg:p-4 max-w-[1920px] mx-auto w-full flex flex-col">
      {/* Grade de 3 Colunas: Desktop (38% / 33% / 29%), Mobile Empilhado */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 items-stretch">
        {/* Coluna Esquerda: Quadro de Despacho (38% ≈ 4.5 a 5 de 12 colunas) */}
        <section className="lg:col-span-5 h-[620px] lg:h-[calc(100vh-5.5rem)] min-h-[580px]">
          <QuadroDespacho tecnicos={tecnicos} ordensServico={ordensServico} />
        </section>

        {/* Coluna Central: Mapa em Tempo Real (33% ≈ 4 de 12 colunas) */}
        <section className="lg:col-span-4 h-[500px] lg:h-[calc(100vh-5.5rem)] min-h-[500px]">
          <MapaTempoReal tecnicos={tecnicos} chamadosAbertos={chamadosAbertos} />
        </section>

        {/* Coluna Direita: Capacidade da Equipe (29% ≈ 3 de 12 colunas) */}
        <section className="lg:col-span-3 h-[500px] lg:h-[calc(100vh-5.5rem)] min-h-[500px]">
          <CapacidadeEquipe capacidades={capacidades} tecnicos={tecnicos} />
        </section>
      </div>
    </div>
  )
}

export default Index
