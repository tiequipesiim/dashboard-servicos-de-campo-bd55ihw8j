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
  usuario_wh?: string
  senha_wh?: string
  webhook_ativo?: boolean
  url_externa?: string
  webhook_externa_ativa?: boolean
}

// A rota publicada na v0.0.9 recebe as credenciais Basic pelo campo
// "segredo", no formato "usuario:senha" (ou só o usuário). Vazio = limpa.
function segredoDe(entrada: WebhookConfigEntrada): string | undefined {
  if (entrada.usuario_wh === undefined && entrada.senha_wh === undefined) return undefined
  const usuario = (entrada.usuario_wh ?? '').trim()
  const senha = entrada.senha_wh ?? ''
  if (usuario === '' && senha === '') return ''
  return senha ? `${usuario}:${senha}` : usuario
}

export async function salvarWebhookConfig(entrada: WebhookConfigEntrada): Promise<void> {
  const body: Record<string, unknown> = { ...entrada }
  const segredo = segredoDe(entrada)
  delete body.usuario_wh
  delete body.senha_wh
  if (segredo !== undefined) body.segredo = segredo
  const res = await fetch(`${PROXY_BASE}/webhook-config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const dados = await lerJson<{ erro?: string }>(res)
  if (!res.ok) throw erroDe(res, dados)
}

// Payload simulado no formato real do Field Control (task dentro de order),
// consumido pelo webhook receptor da v0.0.9 (X-FieldControl-Event: task-updated).
export function payloadTesteWebhook(): Record<string, unknown> {
  const agora = new Date().toISOString()
  return {
    event: 'task-updated',
    order: {
      id: 900001,
      identifier: `OS-TESTE-${agora.slice(0, 10).replace(/-/g, '')}`,
      status: 'pending',
    },
    task: {
      id: Math.floor(Date.now() / 1000) % 100000000,
      order: { id: 900001 },
      status: 'pending',
      duration: 60,
      scheduling: { date: agora.slice(0, 10), time: '09:00' },
      employee: { id: 900002, name: 'Teste Local Webhook' },
    },
  }
}

export interface TesteWebhookEntrada {
  usuario?: string
  senha?: string
}

export async function testarWebhookLocal(entrada?: TesteWebhookEntrada): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-FieldControl-Event': 'task-updated',
    'X-FieldControl-Delivery': `teste-local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    'X-FieldControl-Account': 'teste-local',
  }
  const usuario = (entrada?.usuario ?? '').trim()
  const senha = entrada?.senha ?? ''
  if (usuario !== '' || senha !== '') {
    try {
      headers.Authorization = `Basic ${btoa(`${usuario}:${senha}`)}`
    } catch {
      // Substitui todo caractere fora do ASCII imprimível (código > 127 ou < 32)
      // por '?', equivalente ao antigo regex /[^\x00-\x7F]/ — sem usar regex.
      const ascii = `${usuario}:${senha}`
        .split('')
        .map((c) => (c.charCodeAt(0) >= 32 && c.charCodeAt(0) <= 126 ? c : '?'))
        .join('')
      headers.Authorization = `Basic ${btoa(ascii)}`
    }
  }
  const res = await fetch(WEBHOOK_BASE, {
    method: 'POST',
    headers,
    body: JSON.stringify(payloadTesteWebhook()),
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
