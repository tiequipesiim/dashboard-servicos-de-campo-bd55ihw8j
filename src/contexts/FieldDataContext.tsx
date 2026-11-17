import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import useRealtime from '@/hooks/use-realtime'
import { obterProvider, obterStatusConexao } from '@/services/fieldData'
import type { ConfiguracaoConexao, FieldSnapshot } from '@/types/field'

interface FieldDataContextValue {
  snapshot: FieldSnapshot
  carregando: boolean
  dataSelecionada: Date
  definirData: (data: Date) => void
  config: ConfiguracaoConexao
  atualizar: () => Promise<void>
  recarregarStatus: () => Promise<void>
  versaoAtualizacao: number
}

const configInicial: ConfiguracaoConexao = {
  conectado: false,
  user_agent: 'AppEscritorio/1.0',
  intervalo_segundos: 30,
  ultimo_sync: null,
}

const snapshotInicial: FieldSnapshot = {
  tecnicos: [],
  ordens: [],
  chamados: [],
  capacidade: {
    categorias: [],
    percentualTotal: 0,
    tecnicosEmCampo: 0,
    horasAlocadas: 0,
    horasDisponiveis: 0,
  },
  atualizadoEm: new Date(),
  modo: 'demonstracao',
}

const FieldDataContext = createContext<FieldDataContextValue | null>(null)

export function FieldDataProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(snapshotInicial)
  const [config, setConfig] = useState(configInicial)
  const [carregando, setCarregando] = useState(true)
  const [dataSelecionada, definirData] = useState(new Date())
  const [versaoAtualizacao, setVersaoAtualizacao] = useState(0)

  const atualizar = useCallback(async () => {
    const provider = obterProvider(config.conectado)
    try {
      const [tecnicos, ordens, chamados, capacidade] = await Promise.all([
        provider.getTecnicos(dataSelecionada),
        provider.getOrdensServico(dataSelecionada),
        provider.getChamadosAbertos(),
        provider.getCapacidade(),
      ])
      setSnapshot({
        tecnicos,
        ordens,
        chamados,
        capacidade,
        atualizadoEm: new Date(),
        modo: config.conectado ? 'conectado' : 'demonstracao',
      })
      setVersaoAtualizacao((atual) => atual + 1)
    } finally {
      setCarregando(false)
    }
  }, [config.conectado, dataSelecionada])

  const recarregarStatus = useCallback(async () => {
    const status = await obterStatusConexao()
    setConfig(status)
  }, [])

  useEffect(() => {
    void recarregarStatus()
  }, [recarregarStatus])

  useEffect(() => {
    setCarregando(true)
    void atualizar()
    const timer = window.setInterval(
      () => void atualizar(),
      Math.max(config.intervalo_segundos, 10) * 1000,
    )
    return () => window.clearInterval(timer)
  }, [atualizar, config.intervalo_segundos])

  const aoVivo = useCallback(() => void atualizar(), [atualizar])
  useRealtime('tecnicos', aoVivo, config.conectado)
  useRealtime('ordens_servico', aoVivo, config.conectado)
  useRealtime('chamados_abertos', aoVivo, config.conectado)

  const valor = useMemo(
    () => ({
      snapshot,
      carregando,
      dataSelecionada,
      definirData,
      config,
      atualizar,
      recarregarStatus,
      versaoAtualizacao,
    }),
    [snapshot, carregando, dataSelecionada, config, atualizar, recarregarStatus, versaoAtualizacao],
  )

  return <FieldDataContext.Provider value={valor}>{children}</FieldDataContext.Provider>
}

export function useFieldData() {
  const contexto = useContext(FieldDataContext)
  if (!contexto) throw new Error('useFieldData precisa estar dentro de FieldDataProvider')
  return contexto
}
