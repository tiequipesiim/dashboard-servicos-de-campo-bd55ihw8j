// Aba 2 do ApiConfigModal: Webhook — URL do receptor (copiar), segredo mascarado,
// webhook externo opcional, toggle de processamento e teste de recebimento local.
import React, { useEffect, useState } from 'react'
import { Copy, Loader2, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import {
  copiarUrlWebhook,
  salvarWebhookConfig,
  testarWebhookLocal,
  urlWebhookReceptor,
} from '@/services/integracaoHibrida'
import type { StatusIntegracao } from '@/types/fieldService'
import { Aviso } from './TabUtils'

export const AbaWebhook: React.FC<{
  status: StatusIntegracao | null
  onMudanca: () => void
}> = ({ status, onMudanca }) => {
  const [segredo, setSegredo] = useState('')
  const [urlExterna, setUrlExterna] = useState('')
  const [externaAtiva, setExternaAtiva] = useState(false)
  const [processAtivo, setProcessAtivo] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [testando, setTestando] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  const wh = status?.webhook

  useEffect(() => {
    setExternaAtiva(Boolean(wh?.webhook_externa_ativa))
    setProcessAtivo(wh?.ativo !== false)
  }, [wh?.webhook_externa_ativa, wh?.ativo])

  const salvar = async () => {
    setSalvando(true)
    setErro('')
    setOk('')
    try {
      await salvarWebhookConfig({
        webhook_ativo: processAtivo,
        url_externa: urlExterna.trim(),
        webhook_externa_ativa: externaAtiva,
        ...(segredo.trim() ? { segredo: segredo.trim() } : {}),
      })
      setSegredo('')
      setOk('Configuração do webhook salva.')
      onMudanca()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a configuração do webhook.')
    } finally {
      setSalvando(false)
    }
  }

  const testar = async () => {
    setTestando(true)
    setErro('')
    setOk('')
    try {
      await testarWebhookLocal()
      setOk('Recebimento de teste validado (nenhum dado alterado). Veja em Logs.')
      onMudanca()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro no teste do webhook.')
    } finally {
      setTestando(false)
    }
  }

  const copiar = async () => {
    const okCopiado = await copiarUrlWebhook()
    if (okCopiado) toast.success('URL copiada para a área de transferência.')
    else toast.error('Não foi possível copiar a URL.')
  }

  return (
    <div className="space-y-4">
      {/* URL do webhook receptor — somente leitura + copiar */}
      <div className="space-y-1.5">
        <Label htmlFor="whUrl" className="text-xs font-semibold text-slate-200">
          URL do webhook receptor
        </Label>
        <div className="flex gap-2">
          <Input
            id="whUrl"
            readOnly
            value={urlWebhookReceptor()}
            className="bg-[#081120] border-[#1E3A5F] text-slate-300 font-mono text-xs h-10"
          />
          <Button
            type="button"
            variant="outline"
            onClick={copiar}
            aria-label="Copiar URL do webhook receptor"
            className="shrink-0 bg-transparent border-[#1E3A5F] text-slate-200 hover:bg-[#1E3A5F]/40 hover:text-white"
          >
            <Copy className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Segredo mascarado — salvo só no servidor */}
      <div className="space-y-1.5">
        <Label htmlFor="whSegredo" className="text-xs font-semibold text-slate-200">
          Segredo do webhook
        </Label>
        <Input
          id="whSegredo"
          type="password"
          autoComplete="off"
          value={segredo}
          onChange={(e) => setSegredo(e.target.value)}
          placeholder={
            wh?.tem_segredo
              ? 'Configurado •••• — digite para substituir'
              : 'Defina um segredo (header X-Webhook-Token)'
          }
          className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 text-sm h-10"
        />
        <p className="text-[11px] text-slate-400">
          Guardado apenas no servidor. Com segredo configurado, chamada sem o header responde
          401/403.
        </p>
      </div>

      {/* Encaminhamento opcional para webhook externo */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="whExterna" className="text-xs font-semibold text-slate-200">
            Encaminhar para webhook externo
          </Label>
          <Switch id="whExterna" checked={externaAtiva} onCheckedChange={setExternaAtiva} />
        </div>
        {externaAtiva && (
          <Input
            id="whExternaUrl"
            type="url"
            autoComplete="off"
            value={urlExterna}
            onChange={(e) => setUrlExterna(e.target.value)}
            placeholder="https://hooks.exemplo.com/…"
            className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 text-sm h-10"
          />
        )}
      </div>

      {/* Ativar/desativar o processamento sem apagar a config */}
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="whAtivo" className="text-xs font-semibold text-slate-200">
          Processar eventos do webhook
        </Label>
        <Switch id="whAtivo" checked={processAtivo} onCheckedChange={setProcessAtivo} />
      </div>

      <Button
        type="button"
        variant="outline"
        disabled={testando}
        onClick={testar}
        className="w-full bg-transparent border-[#1E3A5F] text-slate-200 hover:bg-[#1E3A5F]/40 hover:text-white"
      >
        {testando ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Testando...
          </>
        ) : (
          'Testar recebimento local'
        )}
      </Button>

      <Aviso erro={erro} ok={ok} />

      <Button
        type="button"
        disabled={salvando}
        onClick={salvar}
        className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold"
      >
        {salvando ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Salvando...
          </>
        ) : (
          <>
            <Save className="w-4 h-4 mr-2" /> Salvar webhook
          </>
        )}
      </Button>
    </div>
  )
}
