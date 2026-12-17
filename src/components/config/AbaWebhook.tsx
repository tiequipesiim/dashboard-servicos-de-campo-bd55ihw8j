// Aba 2 do ApiConfigModal: Webhook — URL do receptor (copiar), credenciais
// Basic opcionais (usuário/senha, mascaradas), webhook externo opcional,
// toggle de processamento e teste de recebimento local com headers reais.
import React, { useEffect, useState } from 'react'
import { Copy, KeyRound, Loader2, Save } from 'lucide-react'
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
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [urlExterna, setUrlExterna] = useState('')
  const [externaAtiva, setExternaAtiva] = useState(false)
  const [processAtivo, setProcessAtivo] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [testando, setTestando] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  const wh = status?.webhook
  // O servidor nunca devolve os valores: só o sinal de que existem.
  const credenciaisSalvas = Boolean(wh?.tem_segredo)

  useEffect(() => {
    setExternaAtiva(Boolean(wh?.webhook_externa_ativa))
    setProcessAtivo(wh?.ativo !== false)
  }, [wh?.webhook_externa_ativa, wh?.ativo])

  const limparCampos = () => {
    setUsuario('')
    setSenha('')
  }

  const salvar = async () => {
    setSalvando(true)
    setErro('')
    setOk('')
    try {
      await salvarWebhookConfig({
        webhook_ativo: processAtivo,
        url_externa: urlExterna.trim(),
        webhook_externa_ativa: externaAtiva,
        // Envia sempre os dois campos: ambos vazios = limpar credenciais
        // no servidor (webhook sem autenticação Basic).
        usuario_wh: usuario.trim(),
        senha_wh: senha,
      })
      limparCampos()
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
      // Envia o payload simulado no formato real do Field Control, com os
      // headers X-FieldControl-* e Basic quando o usuário digitou credenciais
      // aqui (o servidor nunca as devolve, então usamos as digitadas agora).
      await testarWebhookLocal({ usuario: usuario.trim(), senha })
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

      {/* Credenciais Basic opcionais — mascaradas, só no servidor */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          <p className="text-xs font-semibold text-slate-200">Autenticação Basic (opcional)</p>
          {credenciaisSalvas && (
            <span className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wide">
              configurado
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="whUsuario" className="text-xs text-slate-300">
              Usuário do Webhook
            </Label>
            <Input
              id="whUsuario"
              type="text"
              autoComplete="off"
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder={credenciaisSalvas ? 'Salvo •••• — digite para substituir' : 'Ex.: campo'}
              className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 text-sm h-10"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whSenha" className="text-xs text-slate-300">
              Senha do Webhook
            </Label>
            <Input
              id="whSenha"
              type="password"
              autoComplete="new-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder={credenciaisSalvas ? 'Salva •••• — digite para substituir' : 'Opcional'}
              className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 text-sm h-10"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Guardados apenas no servidor (nunca devolvidos). Com credenciais salvas, chamada sem
          Authorization responde 401. Deixe ambos vazios e salve para remover a autenticação.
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
