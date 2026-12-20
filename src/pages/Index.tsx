import React, { useCallback, useEffect, useRef, useState } from 'react'
import { FieldServiceDataService } from '@/services/fieldServiceData'
import { Tecnico, OrdemServico, CategoriaCapacidade, ChamadoAberto } from '@/types/fieldService'
import { QuadroDespacho } from '@/components/dashboard/QuadroDespacho'
import { MapaTempoReal } from '@/components/dashboard/MapaTempoReal'
import { CapacidadeEquipe, CapacidadeDonut } from '@/components/dashboard/CapacidadeEquipe'
import { useConfig } from '@/context/ConfigContext'
import { useRealtime } from '@/hooks/use-realtime'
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

  // Exibe os registros reais assim que o sync/webhook grava no banco:
  // mudanças em ordens_servico/tecnicos recarregam o painel, com debounce de 500ms
  // após a última mudança, para que uma rajada de eventos gere uma única recarga.
  const temporizadorRecargaRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const aoMudarBanco = useCallback(() => {
    if (temporizadorRecargaRef.current) clearTimeout(temporizadorRecargaRef.current)
    temporizadorRecargaRef.current = setTimeout(() => {
      temporizadorRecargaRef.current = null
      carregarDados()
    }, 500)
  }, [dataSelecionada])
  useEffect(() => {
    return () => {
      if (temporizadorRecargaRef.current) clearTimeout(temporizadorRecargaRef.current)
    }
  }, [])
  useRealtime('ordens_servico', aoMudarBanco)
  useRealtime('tecnicos', aoMudarBanco)

  if (carregando) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] text-slate-400 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <p className="text-sm font-medium">Carregando painel operacional...</p>
      </div>
    )
  }

  return (
    // Modo TV (lg+): altura exata do restante da viewport (100vh - cabeçalho 56px), sem rolagem
    <div className="flex-1 p-3 md:p-4 max-w-[1920px] mx-auto w-full flex flex-col lg:min-h-0 lg:overflow-hidden">
      {/* Grade de 3 Colunas no modo TV: 40% / 33% / 27%, Mobile Empilhado */}
      <div className="grid grid-cols-1 lg:grid-cols-[40fr_33fr_27fr] gap-3 lg:gap-4 flex-1 lg:min-h-0 items-stretch">
        {/* Coluna 1 (Esquerda ~40%): Quadro de Despacho */}
        <section className="h-[620px] lg:h-full lg:min-h-0">
          <QuadroDespacho tecnicos={tecnicos} ordensServico={ordensServico} />
        </section>

        {/* Coluna 2 (Centro ~33%): Mapa em Tempo Real, altura total da coluna */}
        <section className="h-[500px] lg:h-full lg:min-h-0">
          <MapaTempoReal tecnicos={tecnicos} chamadosAbertos={chamadosAbertos} />
        </section>

        {/* Coluna 3 (Direita ~27%): Capacidade em cima + Donut abaixo, juntos na altura da tela */}
        <section className="h-[500px] lg:h-full lg:min-h-0 flex flex-col gap-3 lg:gap-4">
          <div className="flex-1 min-h-[260px] lg:min-h-0">
            <CapacidadeEquipe capacidades={capacidades} />
          </div>
          <div className="shrink-0">
            <CapacidadeDonut tecnicos={tecnicos} />
          </div>
        </section>
      </div>
    </div>
  )
}

export default Index
