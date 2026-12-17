// Aba 4 do ApiConfigModal: Logs de Integração — últimas sincronizações e
// eventos de webhook, cada card com "Ver detalhes / JSON" expandindo
// endpoint, status HTTP, quantidades recebidas vs. gravadas, headers
// relevantes (sem chaves/senhas) e a amostra/JSON bruto formatado.
import React, { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { obterLogs } from '@/services/integracaoHibrida'
import type { DetalheSync, LogSincronizacao, LogWebhook } from '@/types/fieldService'
import {
  Aviso,
  BotaoDetalhes,
  JsonBruto,
  LinhaDetalhe,
  PainelDetalhes,
  cabecalhosWebhookDe,
  formatarDataHora,
  jsonTexto,
  objetoDe,
  textoDe,
} from './TabUtils'

interface LogsEstado {
  sincronizacoes: LogSincronizacao[]
  webhook: LogWebhook[]
}

const CardSync: React.FC<{ log: LogSincronizacao }> = ({ log }) => {
  const [aberto, setAberto] = useState(false)
  const detalhe = objetoDe(log.detalhe) as DetalheSync
  const recebidos = Number(detalhe.recebidos ?? NaN)
  const gravados = Number(detalhe.gravados ?? NaN)
  const temQuantidades = !Number.isNaN(recebidos) && !Number.isNaN(gravados)

  return (
    <div className="rounded border border-[#1E3A5F] bg-[#0A1628]/80">
      <div className="p-2 text-xs space-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-200 font-medium">{formatarDataHora(log.data_hora)}</span>
          <span
            className={
              log.sucesso ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'
            }
          >
            {log.sucesso ? 'OK' : 'ERRO'} · HTTP {log.status_http}
          </span>
        </div>
        <p className="text-slate-400">
          {log.tipo} · {log.registros} registro(s)
        </p>
        {log.ultimo_erro && <p className="text-red-400 truncate">{log.ultimo_erro}</p>}
        <BotaoDetalhes aberto={aberto} onClick={() => setAberto((v) => !v)} />
      </div>
      {aberto && (
        <PainelDetalhes>
          <LinhaDetalhe rotulo="Endpoint" valor={textoDe(detalhe.endpoint) || log.tipo || '—'} />
          <LinhaDetalhe
            rotulo="Status HTTP"
            valor={textoDe(detalhe.status_http ?? log.status_http)}
          />
          {temQuantidades ? (
            <LinhaDetalhe
              rotulo="Recebidos vs. gravados"
              valor={
                <>
                  {recebidos} recebido(s) → {gravados} gravado(s)
                </>
              }
            />
          ) : (
            <LinhaDetalhe rotulo="Registros gravados" valor={String(log.registros)} />
          )}
          <JsonBruto valor={log.detalhe} />
        </PainelDetalhes>
      )}
    </div>
  )
}

const CardWebhook: React.FC<{ log: LogWebhook }> = ({ log }) => {
  const [aberto, setAberto] = useState(false)
  const headers = cabecalhosWebhookDe(log)

  return (
    <div className="rounded border border-[#1E3A5F] bg-[#0A1628]/80">
      <div className="p-2 text-xs space-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-200 font-medium">
            {formatarDataHora(log.data_hora)} · {log.tipo_evento}
          </span>
          <span
            className={
              log.status_processamento === 'teste_ok' || log.status_processamento === 'aplicado'
                ? 'text-emerald-400 font-semibold'
                : log.status_processamento === 'recebido'
                  ? 'text-amber-400 font-semibold'
                  : 'text-slate-400 font-semibold'
            }
          >
            {log.status_processamento}
          </span>
        </div>
        <p className="text-[11px] text-slate-400">{log.acao_tomada}</p>
        <BotaoDetalhes aberto={aberto} onClick={() => setAberto((v) => !v)} />
      </div>
      {aberto && (
        <PainelDetalhes>
          <LinhaDetalhe rotulo="Endpoint" valor="/backend/v1/webhook/fieldcontrol" />
          <LinhaDetalhe rotulo="X-FieldControl-Event" valor={headers.evento} />
          <LinhaDetalhe rotulo="X-FieldControl-Delivery" valor={headers.delivery} />
          <LinhaDetalhe rotulo="X-FieldControl-Account" valor={headers.account} />
          <LinhaDetalhe rotulo="ID externo" valor={log.id_externo || '—'} />
          <LinhaDetalhe rotulo="Status" valor={log.status_processamento || '—'} />
          <JsonBruto valor={log.payload_bruto} />
        </PainelDetalhes>
      )}
    </div>
  )
}

export const AbaLogs: React.FC = () => {
  const [logs, setLogs] = useState<LogsEstado | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  const carregar = useCallback(() => {
    setCarregando(true)
    obterLogs(30)
      .then(setLogs)
      .catch(() => setErro('Falha ao carregar os logs de integração.'))
      .finally(() => setCarregando(false))
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-400">Últimas sincronizações e eventos de webhook.</p>
        <Button
          type="button"
          variant="outline"
          onClick={carregar}
          disabled={carregando}
          className="h-8 px-3 bg-transparent border-[#1E3A5F] text-slate-200 hover:bg-[#1E3A5F]/40 hover:text-white text-xs"
        >
          Atualizar
        </Button>
      </div>

      {erro && <Aviso erro={erro} />}

      {/* Sincronizações (API REST) */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wide">
          Sincronizações (API REST)
        </p>
        {logs && logs.sincronizacoes.length > 0 ? (
          logs.sincronizacoes.map((l) => <CardSync key={l.id} log={l} />)
        ) : (
          <p className="text-xs text-slate-500">Nenhuma sincronização registrada.</p>
        )}
      </div>

      {/* Eventos de webhook */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wide">
          Eventos de webhook
        </p>
        {logs && logs.webhook.length > 0 ? (
          logs.webhook.map((w) => <CardWebhook key={w.id} log={w} />)
        ) : (
          <p className="text-xs text-slate-500">Nenhum evento de webhook registrado.</p>
        )}
      </div>
    </div>
  )
}
