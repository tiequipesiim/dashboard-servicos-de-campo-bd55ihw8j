import React, { createContext, useContext, useEffect, useState } from 'react'
import { ConfiguracaoApi } from '@/types/fieldService'
import { FieldServiceDataService, USER_AGENT_PADRAO } from '@/services/fieldServiceData'
import { toast } from 'sonner'

interface ConfigContextType {
  config: ConfiguracaoApi
  isModalOpen: boolean
  openModal: () => void
  closeModal: () => void
  saveConfig: (data: Partial<ConfiguracaoApi>) => Promise<void>
  atualizarStatus: () => Promise<void>
  dataSelecionada: Date
  setDataSelecionada: (data: Date) => void
  avancarDia: () => void
  voltarDia: () => void
  irParaHoje: () => void
}

const ConfigContext = createContext<ConfigContextType | undefined>(undefined)

export const ConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<ConfiguracaoApi>({
    apiKey: '',
    userAgent: USER_AGENT_PADRAO,
    intervaloSegundos: 30,
    conectado: false,
  })
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [dataSelecionada, setDataSelecionada] = useState<Date>(new Date())

  // Sincroniza o status de conexão automaticamente ao abrir o painel.
  useEffect(() => {
    FieldServiceDataService.obterStatusConexao().then(setConfig)
  }, [])

  const atualizarStatus = async () => {
    const cfg = await FieldServiceDataService.obterStatusConexao()
    setConfig(cfg)
  }

  const openModal = () => setIsModalOpen(true)
  const closeModal = () => setIsModalOpen(false)

  const saveConfig = async (data: Partial<ConfiguracaoApi>) => {
    try {
      const updated = await FieldServiceDataService.salvarConfiguracao(data)
      setConfig(updated)
      if (updated.conectado) {
        toast.success('Configurações salvas e conexão estabelecida!')
      } else {
        toast.info('Configurações salvas. Operando em modo de dados locais.')
      }
      setIsModalOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar configurações.')
      throw err
    }
  }

  const avancarDia = () => {
    setDataSelecionada((prev) => {
      const n = new Date(prev)
      n.setDate(n.getDate() + 1)
      return n
    })
  }

  const voltarDia = () => {
    setDataSelecionada((prev) => {
      const n = new Date(prev)
      n.setDate(n.getDate() - 1)
      return n
    })
  }

  const irParaHoje = () => {
    setDataSelecionada(new Date())
  }

  return (
    <ConfigContext.Provider
      value={{
        config,
        isModalOpen,
        openModal,
        closeModal,
        saveConfig,
        atualizarStatus,
        dataSelecionada,
        setDataSelecionada,
        avancarDia,
        voltarDia,
        irParaHoje,
      }}
    >
      {children}
    </ConfigContext.Provider>
  )
}

export const useConfig = () => {
  const context = useContext(ConfigContext)
  if (!context) {
    throw new Error('useConfig must be used within a ConfigProvider')
  }
  return context
}
