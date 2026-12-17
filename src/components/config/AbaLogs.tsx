// Aba 4 do ApiConfigModal: Logs de Integração — últimas sincronizações e
// eventos de webhook, com visualização do JSON bruto de cada evento.
import React, { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { obterLogs } from '@/services/integracaoHibrida'
import type { LogSincronizacao, LogWebhook } from '@/types/fieldService'
import { Aviso, formatarDataHora } from './TabUtils'

interface LogsEstado {
  sincronizacoes: LogSincronizacao[]
  webhook: LogWebhook[]
}

export const AbaLogs: React.FC = () => {
  const [logs, setLogs] = useState<LogsEstado | null>(null)
  const [erro, setErro] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)

  const carregar = useCallback(() => {
    obterLogs(30)
      .then(setLogs)
      .catch(() => setErro('Falha ao carregar os logs de integração.'))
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
          logs.sincronizacoes.map((l) => (
            <div
              key={l.id}
              className="p-2 rounded border border-[#1E3A5F] bg-[#0A1628]/80 text-xs space-y-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-200 font-medium">{formatarDataHora(l.data_hora)}</span>
                <span
                  className={
                    l.sucesso ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'
                  }
                >
                  {l.sucesso ? 'OK' : 'ERRO'} · HTTP {l.status_http}
                </span>
              </div>
              <p className="text-slate-400">
                {l.tipo} · {l.registros} registro(s)
              </p>
              {l.ultimo_erro && <p className="text-red-400 truncate">{l.ultimo_erro}</p>}
            </div>
          ))
        ) : (
          <p className="text-xs text-slate-500">Nenhuma sincronização registrada.</p>
        )}
      </div>

      {/* Eventos de webhook — clique abre o JSON bruto */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wide">
          Eventos de webhook
        </p>
        {logs && logs.webhook.length > 0 ? (
          logs.webhook.map((w) => {
            const idAberto = `wh-${w.id}`
            const estaAberto = aberto === idAberto
            return (
              <div key={w.id} className="rounded border border-[#1E3A5F] bg-[#0A1628]/80">
                <button
                  type="button"
                  onClick={() => setAberto(estaAberto ? null : idAberto)}
                  aria-expanded={estaAberto}
                  className="w-full p-2 text-xs flex items-center justify-between gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
                >
                  <span className="text-slate-200 font-medium">
                    {formatarDataHora(w.data_hora)} · {w.tipo_evento}
                  </span>
                  <span className="text-blue-400 font-semibold shrink-0">
                    {w.status_processamento}
                  </span>
                </button>
                <p className="px-2 pb-2 text-[11px] text-slate-400">{w.acao_tomada}</p>
                {estaAberto && (
                  <pre className="mx-2 mb-2 p-2 rounded bg-[#081120] border border-[#1E3A5F] text-[10px] text-slate-300 overflow-x-auto max-h-40">
                    {JSON.stringify(w.payload_bruto, null, 2)}
                  </pre>
                )}
              </div>
            )
          })
        ) : (
          <p className="text-xs text-slate-500">Nenhum evento de webhook registrado.</p>
        )}
      </div>
    </div>
  )
}
