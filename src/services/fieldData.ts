import pb from '@/lib/pocketbase/client'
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
    cicloMock += 1
    return dadosMockComMovimento(cicloMock).chamados
  },
  async getCapacidade() {
    return mockCapacidade
  },
}

type Registro = Record<string, unknown> & { id: string }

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

const realProvider: FieldDataProvider = {
  async getTecnicos() {
    const registros = await pb.collection('tecnicos').getFullList<Registro>({ sort: 'nome' })
    return registros.map((registro, indice) => {
      const nome = String(registro.nome ?? 'Técnico')
      const carga = Number(registro.carga_atual ?? 0)
      const total = Number(registro.carga_horaria_diaria ?? 8)
      const lat = Number(registro.lat ?? -8.0476)
      const lng = Number(registro.lng ?? -34.877)
      return {
        id: registro.id,
        nome,
        iniciais: iniciais(nome),
        avatar: registro.avatar
          ? pb.files.getURL(registro, String(registro.avatar), { thumb: '128x128' })
          : undefined,
        cor: cores[indice % cores.length],
        cargaAtual: carga,
        cargaTotal: total,
        categoriaPrincipal: String(
          registro.categoria_principal ?? 'Reparo',
        ) as Tecnico['categoriaPrincipal'],
        ativo: Boolean(registro.ativo),
        status: carga > 0 ? 'em_campo' : 'disponivel',
        posicao: {
          lat,
          lng,
          x: 50 + (lng + 34.877) / 0.00125,
          y: 50 - (lat + 8.0476) / 0.00125,
        },
      }
    })
  },
  async getOrdensServico(data) {
    const filtro = dataLocal(data)
    const registros = await pb.collection('ordens_servico').getFullList<Registro>({
      filter: `data >= "${filtro} 00:00:00" && data <= "${filtro} 23:59:59"`,
      sort: 'hora_inicio',
    })
    return registros.map((registro) => {
      const lat = Number(registro.lat ?? -8.0476)
      const lng = Number(registro.lng ?? -34.877)
      const categoria = String(registro.categoria ?? 'Reparo') as OrdemServico['categoria']
      return {
        id: registro.id,
        codigo: String(registro.codigo),
        tecnicoId: String(registro.tecnico ?? ''),
        categoria,
        status: String(registro.status) as OrdemServico['status'],
        data: filtro,
        horaInicio: Number(registro.hora_inicio ?? 8),
        duracaoHoras: Number(registro.duracao_horas ?? 1),
        cliente: String(registro.cliente ?? 'Cliente Field Control'),
        endereco: String(registro.endereco ?? ''),
        lat,
        lng,
        x: 50 + (lng + 34.877) / 0.00125,
        y: 50 - (lat + 8.0476) / 0.00125,
        titulo: String(registro.titulo ?? `Atendimento ${categoria}`),
      }
    })
  },
  async getChamadosAbertos() {
    const registros = await pb
      .collection('chamados_abertos')
      .getFullList<Registro>({ sort: '-created' })
    return registros.map((registro, indice) => {
      const lat = Number(registro.lat ?? -8.0476)
      const lng = Number(registro.lng ?? -34.877)
      return {
        id: registro.id,
        codigo: String(registro.codigo ?? `CH-${String(indice + 1).padStart(4, '0')}`),
        titulo: String(registro.titulo),
        categoria: String(registro.categoria) as ChamadoAberto['categoria'],
        urgencia: String(registro.urgencia) as ChamadoAberto['urgencia'],
        endereco: String(registro.endereco ?? ''),
        lat,
        lng,
        x: 50 + (lng + 34.877) / 0.00125,
        y: 50 - (lat + 8.0476) / 0.00125,
        criadoEm: String(registro.created ?? new Date().toISOString()),
      }
    })
  },
  async getCapacidade(): Promise<CapacidadeEquipe> {
    const tecnicos = await this.getTecnicos(new Date())
    const total = tecnicos.reduce((soma, item) => soma + item.cargaTotal, 0)
    const alocadas = tecnicos.reduce((soma, item) => soma + item.cargaAtual, 0)
    return {
      ...mockCapacidade,
      percentualTotal: total ? Math.round((alocadas / total) * 100) : 0,
      tecnicosEmCampo: tecnicos.filter((item) => item.status === 'em_campo').length,
      horasAlocadas: alocadas,
      horasDisponiveis: total,
    }
  },
}

export async function obterStatusConexao(): Promise<ConfiguracaoConexao> {
  const padrao: ConfiguracaoConexao = {
    conectado: false,
    user_agent: 'AppEscritorio/1.0',
    intervalo_segundos: 30,
    ultimo_sync: null,
  }
  if (!backendBase) return padrao
  try {
    const resposta = await fetch(`${backendBase}/backend/v1/fieldcontrol/status`)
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
  const resposta = await fetch(`${backendBase}/backend/v1/fieldcontrol/config`, {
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

export async function dispararSincronizacao() {
  if (!backendBase) return
  await fetch(`${backendBase}/backend/v1/fieldcontrol/sync`, { method: 'POST' })
}
