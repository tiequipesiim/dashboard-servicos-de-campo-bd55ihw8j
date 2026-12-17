// Serviço frontend do fluxo híbrido (API REST + Webhook) do Field Control.
// Toda chamada passa pelo proxy server-side (/backend/v1/fieldcontrol/*);
// o navegador nunca fala com o Field Control diretamente, e a chave/segredo
// ficam só no servidor — nada devolve a chave.

import pb from '@/lib/pocketbase/client'
import type {
  LogSincronizacao,
  LogWebhook,
  MetaCategoria,
  StatusIntegracao,
} from '@/types/fieldService'

const PROXY_BASE = `${pb.buildURL('').replace(/\/$/, '')}/backend/v1/fieldcontrol`
const WEBHOOK_BASE = `${pb.buildURL('').replace(/\/$/, '')}/backend/v1/webhook/fieldcontrol`

async function lerJson<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T
  } catch {
    return null as T
  }
}

function erroDe(res: Response, dados: { erro?: string } | null): Error {
  return new Error(dados?.erro || `Falha na operação (HTTP ${res.status}).`)
}

// ---------- Status estendido ----------

export async function obterStatusIntegracao(): Promise<StatusIntegracao> {
  const res = await fetch(`${PROXY_BASE}/status`)
  if (!res.ok) throw new Error(`status ${res.status}`)
  return lerJson<StatusIntegracao>(res)
}

// ---------- Preferências de sincronização (sem tocar na chave) ----------

export interface PreferenciasEntrada {
  sync_ativo?: boolean
  intervalo_minutos?: number // 0 = manual
}

export async function salvarPreferencias(entrada: PreferenciasEntrada): Promise<void> {
  const res = await fetch(`${PROXY_BASE}/config`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entrada),
  })
  const dados = await lerJson<{ erro?: string }>(res)
  if (!res.ok) throw erroDe(res, dados)
}

// ---------- Salvar/validar a chave (POST /config) ----------

export interface ConfigEntrada {
  api_key?: string
}

export async function salvarConfiguracaoApi(entrada: ConfigEntrada): Promise<void> {
  const res = await fetch(`${PROXY_BASE}/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entrada),
  })
  const dados = await lerJson<{ erro?: string }>(res)
  if (!res.ok) throw erroDe(res, dados)
}

// ---------- Sincronizar agora (POST /sync) ----------

export interface ResultadoSync {
  ok: boolean
  registros: number
  status_http: number
  erro: string
  sincronizado_em: string
}

export async function dispararSincronizacao(): Promise<ResultadoSync> {
  const res = await fetch(`${PROXY_BASE}/sync`, { method: 'POST' })
  const dados = await lerJson<ResultadoSync>(res)
  if (!res.ok) throw erroDe(res, dados)
  return dados
}

// ---------- Metas padrão (fallback mock quando sem dados) ----------

export const METAS_PADRAO: MetaCategoria[] = [
  { categoria: 'Instalação', meta_horas_dia: 4, padrao: true },
  { categoria: 'Reparo', meta_horas_dia: 4, padrao: true },
  { categoria: 'Chamado de Urgência', meta_horas_dia: 2, padrao: true },
  { categoria: 'Manutenção Preventiva', meta_horas_dia: 4, padrao: true },
]

// ---------- Webhook ----------

export interface WebhookConfigEntrada {
  segredo?: string
  webhook_ativo?: boolean
  url_externa?: string
  webhook_externa_ativa?: boolean
}

export async function salvarWebhookConfig(entrada: WebhookConfigEntrada): Promise<void> {
  const res = await fetch(`${PROXY_BASE}/webhook-config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entrada),
  })
  const dados = await lerJson<{ erro?: string }>(res)
  if (!res.ok) throw erroDe(res, dados)
}

export async function testarWebhookLocal(): Promise<void> {
  const res = await fetch(WEBHOOK_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teste: true }),
  })
  const dados = await lerJson<{ erro?: string }>(res)
  if (!res.ok) throw erroDe(res, dados)
}

export async function copiarUrlWebhook(): Promise<boolean> {
  if (!WEBHOOK_BASE) return false
  try {
    await navigator.clipboard.writeText(WEBHOOK_BASE)
    return true
  } catch {
    return false
  }
}

export function urlWebhookReceptor(): string {
  return WEBHOOK_BASE
}

// ---------- Metas da equipe ----------

export async function obterMetas(): Promise<MetaCategoria[]> {
  const res = await fetch(`${PROXY_BASE}/metas`)
  if (!res.ok) throw new Error(`status ${res.status}`)
  const dados = await lerJson<{ metas: MetaCategoria[] }>(res)
  return dados?.metas ?? []
}

export async function salvarMetas(metas: MetaCategoria[]): Promise<void> {
  const res = await fetch(`${PROXY_BASE}/metas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metas }),
  })
  const dados = await lerJson<{ erro?: string }>(res)
  if (!res.ok) throw erroDe(res, dados)
}

// ---------- Logs de integração ----------

export interface LogsIntegracao {
  sincronizacoes: LogSincronizacao[]
  webhook: LogWebhook[]
}

export async function obterLogs(limite = 30): Promise<LogsIntegracao> {
  const res = await fetch(`${PROXY_BASE}/logs?limit=${limite}`)
  if (!res.ok) throw new Error(`status ${res.status}`)
  return (await lerJson<LogsIntegracao>(res)) ?? { sincronizacoes: [], webhook: [] }
}
