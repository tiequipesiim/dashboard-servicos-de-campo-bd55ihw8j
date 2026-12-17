// Types for Field Services Operational Dashboard

export type StatusOS = 'agendado' | 'em_andamento' | 'atrasado' | 'ocioso'

export interface OrdemServico {
  id: string
  codigo: string
  titulo: string
  cliente: string
  endereco: string
  status: StatusOS
  horaInicio: string // e.g. "08:30"
  horaFim: string // e.g. "11:00"
  duracaoHoras: number
  categoria: 'Instalação' | 'Reparo' | 'Chamado de Urgência' | 'Manutenção Preventiva'
  tecnicoId: string
  tecnicoNome: string
  prioridade: 'alta' | 'media' | 'baixa'
  valor?: number
  descricao?: string
  lat?: number
  lng?: number
}

export interface Tecnico {
  id: string
  nome: string
  avatar?: string
  iniciais: string
  cargo: string
  status: 'em_campo' | 'disponivel' | 'em_pausa' | 'offline'
  horasAlocadas: number
  horasTotais: number
  telefone: string
  veiculo: string
  localizacaoAtual: {
    lat: number
    lng: number
    descricao: string
  }
  chamadosAtribuidos: number
}

export interface CategoriaCapacidade {
  nome: 'Instalação' | 'Reparo' | 'Chamado de Urgência' | 'Manutenção Preventiva'
  horasDemandadas: number
  horasDisponiveis: number
  percentual: number
  cor: string
}

export interface ChamadoAberto {
  id: string
  codigo: string
  titulo: string
  cliente: string
  endereco: string
  prioridade: 'alta' | 'urgente' | 'media' | 'baixa'
  horaAbertura: string
  tempoEspera: string
  lat: number
  lng: number
}

export interface ConfiguracaoApi {
  apiKey: string
  userAgent: string
  intervaloSegundos: number
  conectado: boolean
  ultimaAtualizacao?: string
}

// ---------- Integração híbrida (API REST + Webhook) ----------

export interface UltimoSync {
  data_hora: string | null
  status_http: number
  registros: number
  sucesso: boolean
  ultimo_erro: string | null
}

export interface WebhookStatus {
  url: string | null
  tem_segredo: boolean
  ativo: boolean
  webhook_externa_ativa: boolean
  tem_url_externa: boolean
  ultimo_evento: string | null
}

export interface ProxyStatus {
  conectado: boolean
  user_agent: string
  intervalo_segundos: number
}

export interface StatusIntegracao extends ProxyStatus {
  sync_ativo: boolean
  intervalo_minutos: number
  ultimo_sync: UltimoSync | null
  webhook: WebhookStatus
}

export interface MetaCategoria {
  categoria: string
  meta_horas_dia: number
  padrao: boolean
}

export interface LogSincronizacao {
  id: string
  data_hora: string
  tipo: string
  status_http: number
  registros: number
  sucesso: boolean
  ultimo_erro: string | null
  // JSON detalhe gravado pela v0.0.9: endpoint, status_http, recebidos,
  // gravados, amostra (pode vir como objeto ou string crua).
  detalhe?: unknown
}

// Campos relevantes do detalhe de sync_logs (fallback tolerante).
export interface DetalheSync {
  endpoint?: string
  status_http?: number
  recebidos?: number
  gravados?: number
  amostra?: string
}

export interface LogWebhook {
  id: string
  data_hora: string
  tipo_evento: string
  status_processamento: string
  acao_tomada: string
  id_externo: string
  payload_bruto: unknown
}

// Headers relevantes derivados do payload (delivery/account gravados nele
// pela v0.0.9) — nunca expõem chaves/senhas.
export interface CabecalhosWebhook {
  evento: string
  delivery: string
  account: string
}
