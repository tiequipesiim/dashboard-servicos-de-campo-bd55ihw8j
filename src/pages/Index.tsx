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
    // Modo lado a lado (md+): altura exata do restante da viewport (100vh - cabeçalho 56px), sem rolagem
    <div className="flex-1 p-3 md:p-4 max-w-[1920px] mx-auto w-full flex flex-col md:min-h-0 md:overflow-hidden">
      {/* Grade lado a lado (md+): Quadro de Despacho (40%) + coluna direita (60%), Mobile Empilhado */}
      <div className="grid grid-cols-1 md:grid-cols-[35fr_65fr] gap-3 md:gap-4 flex-1 md:min-h-0 items-stretch">
        {/* Coluna 1 (Esquerda ~35%): Quadro de Despacho, altura total */}
        <section className="h-[620px] md:h-full md:min-h-0">
          <QuadroDespacho tecnicos={tecnicos} ordensServico={ordensServico} />
        </section>

        {/* Coluna 2 (Direita ~65%): faixa de capacidade em cima, Mapa em Tempo Real ocupando o restante */}
        <div className="flex flex-col gap-3 md:gap-4 min-w-0 md:min-h-0">
          {/* Faixa compacta: Capacidade da Equipe à esquerda, Donut + métricas à direita; uma linha no md+, quebra só em telas estreitas */}
          <div className="shrink-0 flex flex-wrap md:flex-nowrap items-stretch gap-3 md:gap-3">
            <div className="flex-[1_1_480px] md:flex-1 min-w-0">
              <CapacidadeEquipe capacidades={capacidades} />
            </div>
            <div className="w-full md:w-auto md:shrink-0 md:min-w-[320px]">
              <CapacidadeDonut tecnicos={tecnicos} />
            </div>
          </div>

          <section className="h-[500px] md:h-auto md:flex-1 md:min-h-0">
            <MapaTempoReal tecnicos={tecnicos} chamadosAbertos={chamadosAbertos} />
          </section>
        </div>
      </div>
    </div>
  )
}

export default Index
