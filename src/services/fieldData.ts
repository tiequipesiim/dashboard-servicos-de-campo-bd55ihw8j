import { dadosMockComMovimento, mockCapacidade } from '@/data/mockFieldData'
import type {
  CapacidadeEquipe,
  ChamadoAberto,
  ConfiguracaoConexao,
  FieldDataProvider,
  OrdemServico,
  Tecnico,
} from '@/types/field'

const backendBase = import.meta.env.VITE_POCKETBASE_URL?.replace(/\/$/, '') ?? ''
let cicloMock = 0

export const PROXY_BASE = `${backendBase}/backend/v1/fieldcontrol`

export const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'

function dataLocal(data: Date) {
  const local = new Date(data.getTime() - data.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

const mockProvider: FieldDataProvider = {
  async getTecnicos() {
    return dadosMockComMovimento(cicloMock).tecnicos
  },
  async getOrdensServico() {
    return dadosMockComMovimento(cicloMock).ordens
  },
  async getChamadosAbertos() {
    cicloMock = (cicloMock + 1) % 2
    const dados = dadosMockComMovimento(cicloMock).chamados
    return dados
  },
  async getCapacidade() {
    return mockCapacidade
  },
}

type Registro = Record<string, any> & { id: string }

function iniciais(nome: string) {
  return nome
    .split(' ')
    .slice(0, 2)
    .map((parte) => parte[0])
    .join('')
    .toUpperCase()
}

const cores = [
  '#3B82F6',
  '#22C55E',
  '#06B6D4',
  '#A855F7',
  '#F59E0B',
  '#14B8A6',
  '#8B5CF6',
  '#EC4899',
]

// Chama o PROXY do backend (nunca a API do Field Control diretamente).
async function proxyGet(caminho: string): Promise<Registro[]> {
  const resposta = await fetch(`${PROXY_BASE}/proxy/${caminho}`)
  if (!resposta.ok) {
    throw new Error(`Proxy do Field Control respondeu HTTP ${resposta.status}`)
  }
  const dados = (await resposta.json()) as { items?: Registro[] } | Registro[]
  if (Array.isArray(dados)) return dados
  return dados.items ?? []
}

async function proxyGetUm(caminho: string): Promise<Registro | null> {
  const resposta = await fetch(`${PROXY_BASE}/proxy/${caminho}`)
  if (!resposta.ok) throw new Error(`Proxy do Field Control respondeu HTTP ${resposta.status}`)
  return (await resposta.json()) as Registro
}

const realProvider: FieldDataProvider = {
  async getTecnicos() {
    // Colaboradores do Field Control (= técnicos em campo)
    const registros = await proxyGet('employees?limit=100')
    // Última posição registrada de cada colaborador (sem paginação)
    let posicoes: Registro[] = []
    try {
      posicoes = await proxyGet('employees/tracking')
    } catch {
      posicoes = []
    }
    const porEmployee = new Map<string, Registro>()
    for (const p of posicoes) {
      const emp = p.employee as Registro | undefined
      if (emp && emp.id) porEmployee.set(String(emp.id), p)
    }

    return registros
      .filter((registro) => registro.isActive !== false)
      .map((registro, indice) => {
        const nome = String(registro.name ?? 'Técnico')
        const pos = porEmployee.get(String(registro.id))
        const lat = Number(pos?.coords?.latitude ?? 0)
        const lng = Number(pos?.coords?.longitude ?? 0)
        return {
          id: String(registro.id),
          nome,
          iniciais: iniciais(nome),
          avatar: registro.avatarUrl ? String(registro.avatarUrl) : undefined,
          cor: cores[indice % cores.length],
          cargaAtual: 0,
          cargaTotal: 8,
          categoriaPrincipal: 'Reparo' as Tecnico['categoriaPrincipal'],
          ativo: registro.isActive !== false,
          status: 'disponivel' as const,
          posicao: {
            lat,
            lng,
            x: 50 + (lng + 34.877) / 0.00125,
            y: 50 - (lat + 8.0476) / 0.00125,
          },
        }
      })
  },

  async getOrdensServico() {
    // Ordens de serviço dos últimos 7 dias (criação) — mapeadas para o formato interno
    const registros = await proxyGet('orders?limit=100&sort=-updated_at')
    const agora = new Date()
    return registros.map((registro, indice) => {
      const categoriaUp = String(registro.service?.name ?? 'Reparo') as OrdemServico['categoria']
      const lat = Number(registro.address?.coords?.latitude ?? 0)
      const lng = Number(registro.address?.coords?.longitude ?? 0)
      const statusUp = String(registro.status ?? '').toLowerCase()
      return {
        id: String(registro.id),
        codigo: String(registro.identifier ?? registro.id),
        tecnicoId: String(registro.employees?.[0]?.id ?? ''),
        categoria: categoriaUp || ('Reparo' as OrdemServico['categoria']),
        status: (['agendado', 'em_andamento', 'atrasado'].includes(statusUp)
          ? statusUp
          : 'agendado') as OrdemServico['status'],
        data: String(registro.deadlineAt ?? dataLocal(agora)),
        horaInicio: 8 + (indice % 9),
        duracaoHoras: 1,
        cliente: String(registro.customer?.id ?? 'Cliente Field Control'),
        endereco: [
          registro.address?.street,
          registro.address?.number,
          registro.address?.neighborhood,
          registro.address?.city,
        ]
          .filter(Boolean)
          .join(', '),
        lat,
        lng,
        x: 50 + (lng + 34.877) / 0.00125,
        y: 50 - (lat + 8.0476) / 0.00125,
        titulo: String(registro.description ?? `Atendimento ${categoriaUp}`),
      }
    })
  },

  async getChamadosAbertos() {
    // Ordens arquivadas=false sem colaborador atribuído = chamados em aberto
    const registros = await proxyGet('orders?limit=100&sort=-created_at&q=archived:false')
    return registros.map((registro, indice) => {
      const categoriaUp = String(registro.service?.name ?? 'Reparo') as ChamadoAberto['categoria']
      const lat = Number(registro.address?.coords?.latitude ?? 0)
      const lng = Number(registro.address?.coords?.longitude ?? 0)
      return {
        id: String(registro.id),
        codigo: String(registro.identifier ?? `CH-${String(indice + 1).padStart(4, '0')}`),
        titulo: String(registro.description ?? 'Chamado Field Control'),
        categoria: categoriaUp || ('Chamado de Urgência' as ChamadoAberto['categoria']),
        urgencia: 'media' as ChamadoAberto['urgencia'],
        endereco: [registro.address?.street, registro.address?.number, registro.address?.city]
          .filter(Boolean)
          .join(', '),
        lat,
        lng,
        x: 50 + (lng + 34.877) / 0.00125,
        y: 50 - (lat + 8.0476) / 0.00125,
        criadoEm: String(registro.createdAt ?? new Date().toISOString()),
      }
    })
  },

  async getCapacidade(): Promise<CapacidadeEquipe> {
    // Sem dados de carga por colaborador na API pública: capacidade derivada
    const tecnicos = await this.getTecnicos(new Date())
    const total = tecnicos.length * 8
    return {
      ...mockCapacidade,
      percentualTotal: 0,
      tecnicosEmCampo: tecnicos.filter((item) => item.status === 'em_campo').length,
      horasAlocadas: 0,
      horasDisponiveis: total,
    }
  },
}

export async function obterStatusConexao(): Promise<ConfiguracaoConexao> {
  const padrao: ConfiguracaoConexao = {
    conectado: false,
    user_agent: USER_AGENT_PADRAO,
    intervalo_segundos: 30,
    ultimo_sync: null,
  }
  if (!backendBase) return padrao
  try {
    const resposta = await fetch(`${PROXY_BASE}/status`)
    if (!resposta.ok) return padrao
    return { ...padrao, ...(await resposta.json()) }
  } catch {
    return padrao
  }
}

export function obterProvider(conectado: boolean): FieldDataProvider {
  return conectado ? realProvider : mockProvider
}

export async function salvarConfiguracao(payload: {
  api_key: string
  user_agent: string
  intervalo_segundos: number
}) {
  const resposta = await fetch(`${PROXY_BASE}/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    const erro = new Error('Não foi possível validar a configuração') as Error & {
      fields?: Record<string, string>
    }
    erro.fields = dados.errors ?? {}
    throw erro
  }
  return dados as ConfiguracaoConexao
}

export async function salvarPreferencias(payload: {
  user_agent: string
  intervalo_segundos: number
}) {
  const resposta = await fetch(`${PROXY_BASE}/config`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    const erro = new Error('Não foi possível salvar as preferências') as Error & {
      fields?: Record<string, string>
    }
    erro.fields = dados.errors ?? {}
    throw erro
  }
  return dados as ConfiguracaoConexao
}

export async function dispararSincronizacao() {
  if (!backendBase) return
  const resposta = await fetch(`${PROXY_BASE}/sync`, { method: 'POST' })
  if (!resposta.ok) {
    throw new Error('Sincronização com o Field Control falhou')
  }
}
