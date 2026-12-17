// Aba 1 do ApiConfigModal: API REST — chave mascarada, toggles de sync,
// intervalo de reconciliação, status da última sincronização e "Sincronizar agora".
import React, { useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  dispararSincronizacao,
  salvarConfiguracaoApi,
  salvarPreferencias,
} from '@/services/integracaoHibrida'
import type { StatusIntegracao } from '@/types/fieldService'
import { Aviso, formatarDataHora } from './TabUtils'

export const AbaApiRest: React.FC<{
  status: StatusIntegracao | null
  conectado: boolean
  onMudanca: () => void
}> = ({ status, conectado, onMudanca }) => {
  const [apiKey, setApiKey] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  const ultimo = status?.ultimo_sync ?? null

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    setSalvando(true)
    setErro('')
    setOk('')
    try {
      await salvarConfiguracaoApi({ api_key: apiKey.trim() || undefined })
      setApiKey('')
      setOk('Chave validada na API do Field Control e salva no servidor.')
      onMudanca()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar a chave.')
    } finally {
      setSalvando(false)
    }
  }

  const preferencias = async (syncAtivo: boolean, intervaloMin: number) => {
    setErro('')
    setOk('')
    try {
      await salvarPreferencias({ sync_ativo: syncAtivo, intervalo_minutos: intervaloMin })
      setOk('Preferências salvas.')
      onMudanca()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar preferências.')
    }
  }

  const sincronizarAgora = async () => {
    setSincronizando(true)
    setErro('')
    setOk('')
    try {
      const r = await dispararSincronizacao()
      setOk(
        r.ok
          ? `Sincronização concluída: ${r.registros} registro(s) (HTTP ${r.status_http}).`
          : `Sincronização com erro: ${r.erro || 'desconhecido'}`,
      )
      onMudanca()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao sincronizar.')
    } finally {
      setSincronizando(false)
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-4">
      <p className="text-xs text-slate-400">
        A chave é armazenada apenas no servidor e enviada como{' '}
        <span className="font-mono text-blue-300">X-Api-Key</span> pelo proxy. Nunca fica no
        navegador nem volta em nenhuma resposta.
      </p>

      <div className="space-y-1.5">
        <Label htmlFor="apiKey" className="text-xs font-semibold text-slate-200">
          Chave de API do Field Control (X-Api-Key)
        </Label>
        <Input
          id="apiKey"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={
            conectado ? 'Configurada •••• — digite para substituir' : 'Cole aqui a chave da API'
          }
          className="bg-[#081120] border-[#1E3A5F] text-white placeholder:text-slate-500 text-sm h-10"
        />
      </div>

      {/* Sincronização automática + intervalo de reconciliação */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="syncAtivo" className="text-xs font-semibold text-slate-200">
            Sincronização automática
          </Label>
          <Switch
            id="syncAtivo"
            checked={status?.sync_ativo !== false}
            onCheckedChange={(v) => preferencias(v, status?.intervalo_minutos ?? 0)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="intervalo" className="text-xs font-semibold text-slate-200">
            Intervalo de reconciliação
          </Label>
          <Select
            value={String(status?.intervalo_minutos ?? 0)}
            onValueChange={(v) => preferencias(status?.sync_ativo !== false, Number(v))}
          >
            <SelectTrigger
              id="intervalo"
              className="bg-[#081120] border-[#1E3A5F] text-white text-sm"
            >
              <SelectValue placeholder="Selecione" />
            </SelectTrigger>
            <SelectContent className="bg-[#0E1F38] border-[#1E3A5F] text-white">
              <SelectItem value="0">Manual (sem reconciliação)</SelectItem>
              <SelectItem value="5">5 minutos</SelectItem>
              <SelectItem value="15">15 minutos</SelectItem>
              <SelectItem value="30">30 minutos</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Status da última sincronização */}
      <div className="p-3 rounded-lg border bg-[#0A1628]/80 border-[#1E3A5F] text-xs space-y-1">
        <p className="font-semibold text-slate-200 mb-1">Última sincronização</p>
        <p className="text-slate-400">
          Data/hora: <span className="text-slate-200">{formatarDataHora(ultimo?.data_hora)}</span>
        </p>
        <p className="text-slate-400">
          HTTP:{' '}
          <span className="text-slate-200 font-mono">{ultimo ? ultimo.status_http : '—'}</span>
        </p>
        <p className="text-slate-400">
          Registros:{' '}
          <span className="text-slate-200 font-mono">{ultimo ? ultimo.registros : '—'}</span>
        </p>
        {ultimo?.ultimo_erro && <p className="text-red-400">Último erro: {ultimo.ultimo_erro}</p>}
      </div>

      <Button
        type="button"
        variant="outline"
        disabled={sincronizando}
        onClick={sincronizarAgora}
        className="w-full bg-transparent border-[#1E3A5F] text-slate-200 hover:bg-[#1E3A5F]/40 hover:text-white"
      >
        {sincronizando ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Sincronizando...
          </>
        ) : (
          'Sincronizar agora'
        )}
      </Button>

      <Aviso erro={erro} ok={ok} />

      <Button
        type="submit"
        disabled={salvando}
        className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold"
      >
        {salvando ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Salvando...
          </>
        ) : (
          <>
            <Save className="w-4 h-4 mr-2" /> Salvar chave
          </>
        )}
      </Button>
    </form>
  )
}
