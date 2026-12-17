import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useConfig } from '@/context/ConfigContext'
import { FieldServiceDataService, USER_AGENT_PADRAO } from '@/services/fieldServiceData'
import { KeyRound, ShieldAlert, RefreshCw, Server, CheckCircle2, Loader2 } from 'lucide-react'

export const ApiConfigModal: React.FC = () => {
  const { config, isModalOpen, closeModal, saveConfig, atualizarStatus } = useConfig()
  const [apiKey, setApiKey] = useState('')
  const [userAgent, setUserAgent] = useState(USER_AGENT_PADRAO)
  const [intervaloSegundos, setIntervaloSegundos] = useState(30)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  // Sincroniza o status de conexão automaticamente ao abrir o modal.
  useEffect(() => {
    if (isModalOpen) {
      setErro('')
      setApiKey('') // nunca pré-preenche a chave: ela não vai ao frontend
      FieldServiceDataService.obterStatusConexao().then((cfg) => {
        setUserAgent(cfg.userAgent || USER_AGENT_PADRAO)
        setIntervaloSegundos(cfg.intervaloSegundos || 30)
      })
    }
  }, [isModalOpen])

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    setSalvando(true)
    setErro('')
    try {
      await saveConfig({
        apiKey: apiKey.trim() || undefined, // vazio = só preferências, mantém a chave salva
        userAgent,
        intervaloSegundos: Number(intervaloSegundos) || 30,
      })
      await atualizarStatus()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a configuração.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={isModalOpen} onOpenChange={(open) => !open && closeModal()}>
      <DialogContent className="bg-[#0E1F38] border-[#1E3A5F] text-white sm:max-w-[520px] shadow-2xl">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 bg-blue-600/20 rounded-lg text-blue-400 border border-blue-500/30">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold text-white tracking-tight">
                Configurações de API & Integração
              </DialogTitle>
              <DialogDescription className="text-slate-400 text-xs mt-0.5">
                Conecte ao Field Control para sincronização ao vivo ou utilize dados de simulação
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-4 pt-2">
          {/* Status Atual — apenas booleano, nunca a chave */}
          <div className="p-3 rounded-lg border bg-[#0A1628]/80 border-[#1E3A5F] flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Modo operacional:</span>
              {config.conectado ? (
                <span className="flex items-center gap-1.5 text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Conectado
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  <ShieldAlert className="w-3.5 h-3.5" /> Não conectado (mock)
                </span>
              )}
            </div>
            <span className="text-slate-500 text-[11px]">Proxy server-side</span>
          </div>

          {/* Campo Chave de API — vai ao backend, nunca volta */}
          <div className="space-y-1.5">
            <Label
              htmlFor="apiKey"
              className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-blue-400" />
              Chave de API do Field Control (X-Api-Key)
            </Label>
            <Input
              id="apiKey"
              type="password"
              autoComplete="off"
              placeholder={
                config.conectado
                  ? '•••••••• (já configurada — deixe em branco para manter)'
                  : 'Cole aqui a chave da API do Field Control'
              }
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 focus-visible:ring-blue-500 focus-visible:border-blue-500 text-sm h-10"
            />
            <p className="text-[11px] text-slate-400">
              A chave é armazenada apenas no servidor (coleção <code>configuracoes</code>) e é
              enviada como <span className="font-mono text-blue-300">X-Api-Key</span> pelo proxy.
              Nunca fica no navegador nem volta em nenhuma resposta.
            </p>
          </div>

          {/* Campo User-Agent */}
          <div className="space-y-1.5">
            <Label htmlFor="userAgent" className="text-xs font-semibold text-slate-200">
              User-Agent da Aplicação
            </Label>
            <Input
              id="userAgent"
              type="text"
              autoComplete="off"
              placeholder={USER_AGENT_PADRAO}
              value={userAgent}
              onChange={(e) => setUserAgent(e.target.value)}
              className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 focus-visible:ring-blue-500 text-sm h-10"
            />
            <p className="text-[11px] text-slate-400">
              Identificador enviado no cabeçalho das requisições REST. Padrão:{' '}
              <span className="font-mono text-blue-300">{USER_AGENT_PADRAO}</span>
            </p>
          </div>

          {/* Campo Intervalo de Atualização */}
          <div className="space-y-1.5">
            <Label
              htmlFor="intervalo"
              className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
              Intervalo de Atualização Automática (segundos)
            </Label>
            <Input
              id="intervalo"
              type="number"
              min={5}
              max={600}
              inputMode="numeric"
              value={intervaloSegundos}
              onChange={(e) => setIntervaloSegundos(Number(e.target.value))}
              className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 focus-visible:ring-blue-500 text-sm h-10"
            />
            <p className="text-[11px] text-slate-400">
              Tempo em segundos para re-consultar os técnicos e status de chamados em tempo real
              (recomendado: 30s).
            </p>
          </div>

          {erro && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded px-3 py-2">
              {erro}
            </p>
          )}

          <DialogFooter className="pt-3 gap-2 sm:gap-0 border-t border-[#1E3A5F]">
            <Button
              type="button"
              variant="outline"
              onClick={closeModal}
              className="bg-transparent border-[#1E3A5F] text-slate-300 hover:bg-[#1E3A5F]/40 hover:text-white"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={salvando}
              className="bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors"
            >
              {salvando ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" /> Salvando...
                </>
              ) : (
                'Salvar e Conectar'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
