// Modal de configuração da integração Field Control, em 4 abas:
// API REST, Webhook, Metas da Equipe e Logs de Integração.
import React, { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useConfig } from '@/context/ConfigContext'
import { obterStatusIntegracao } from '@/services/integracaoHibrida'
import type { StatusIntegracao } from '@/types/fieldService'
import { AbaApiRest } from './config/AbaApiRest'
import { AbaWebhook } from './config/AbaWebhook'
import { AbaMetas } from './config/AbaMetas'
import { AbaLogs } from './config/AbaLogs'

const ApiConfigModal: React.FC = () => {
  const { isModalOpen, closeModal, atualizarStatus, config } = useConfig()
  const [status, setStatus] = useState<StatusIntegracao | null>(null)
  const [carregando, setCarregando] = useState(false)

  const carregarStatus = useCallback(async () => {
    setCarregando(true)
    try {
      setStatus(await obterStatusIntegracao())
    } catch {
      setStatus(null)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (isModalOpen) carregarStatus()
  }, [isModalOpen, carregarStatus])

  // Qualquer mudança (chave, preferências, webhook, metas) atualiza o painel.
  const aoMudar = useCallback(() => {
    carregarStatus()
    atualizarStatus()
  }, [carregarStatus, atualizarStatus])

  return (
    <Dialog open={isModalOpen} onOpenChange={(open) => (open ? null : closeModal())}>
      <DialogContent className="max-w-2xl max-h-[85dvh] overflow-y-auto bg-[#0B1B33] border-[#1E3A5F] text-slate-100">
        <DialogHeader>
          <DialogTitle className="text-white">Integração Field Control</DialogTitle>
          <DialogDescription className="text-slate-400">
            {config.conectado
              ? 'Conectado à API do Field Control via proxy server-side.'
              : 'Configure a conexão com a API do Field Control via proxy server-side.'}
          </DialogDescription>
        </DialogHeader>

        {carregando && !status ? (
          <div className="flex items-center justify-center py-10 text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Carregando configuração...
          </div>
        ) : (
          <Tabs defaultValue="api-rest" className="w-full">
            {/* Aba ativa azul sólida com texto branco e sem o gradiente claro
                do tema default (que tornava o texto invisível no dark). */}
            <TabsList className="grid w-full grid-cols-4 bg-[#0E1F38] border border-[#1E3A5F] p-1 h-auto rounded-lg text-slate-300 text-xs data-[state=active]:text-white">
              {(
                [
                  ['api-rest', 'API REST'],
                  ['webhook', 'Webhook'],
                  ['metas', 'Metas'],
                  ['logs', 'Logs'],
                ] as const
              ).map(([valor, rotulo]) => (
                <TabsTrigger
                  key={valor}
                  value={valor}
                  className="rounded-md text-xs text-slate-300 data-[state=active]:bg-blue-600 data-[state=active]:text-white data-[state=active]:font-semibold data-[state=active]:shadow-none"
                >
                  {rotulo}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="api-rest" className="mt-4">
              <AbaApiRest status={status} conectado={config.conectado} onMudanca={aoMudar} />
            </TabsContent>
            <TabsContent value="webhook" className="mt-4">
              <AbaWebhook status={status} onMudanca={aoMudar} />
            </TabsContent>
            <TabsContent value="metas" className="mt-4">
              <AbaMetas onMetasSalvas={aoMudar} />
            </TabsContent>
            <TabsContent value="logs" className="mt-4">
              <AbaLogs />
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default ApiConfigModal
