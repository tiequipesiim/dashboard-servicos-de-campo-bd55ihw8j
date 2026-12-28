import pb from '@/lib/pocketbase/client'
import {
  ConfiguracaoApi,
  Tecnico,
  OrdemServico,
  CategoriaCapacidade,
  ChamadoAberto,
} from '@/types/fieldService'
import {
  MOCK_TECNICOS,
  MOCK_ORDENS_SERVICO,
  MOCK_CATEGORIAS_CAPACIDADE,
  MOCK_CHAMADOS_ABERTOS,
} from './mockData'
import { obterMetas } from './integracaoHibrida'

// Rota base do proxy server-side (pb_hooks no backend Skip Cloud).
// A chave X-Api-Key NUNCA passa pelo frontend: fica só no servidor.
const PROXY_BASE = `${pb.buildURL('').replace(/\/$/, '')}/backend/v1/fieldcontrol`
export const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'

interface ProxyStatus {
  conectado: boolean
  user_agent: string
  intervalo_segundos: number
}

export class FieldServiceDataService {
  private static cachedConfig: ConfiguracaoApi = {
    apiKey: '',
    userAgent: USER_AGENT_PADRAO,
    intervaloSegundos: 30,
    conectado: false,
  }

  // Status da conexão (conectado/não conectado) — SEM retornar a chave.
  static async obterStatusConexao(): Promise<ConfiguracaoApi> {
    try {
      const res = await fetch(`${PROXY_BASE}/status`)
      if (!res.ok) throw new Error(`status ${res.status}`)
      const status = (await res.json()) as ProxyStatus
      this.cachedConfig = {
        ...this.cachedConfig,
        apiKey: '',
        userAgent: status.user_agent || USER_AGENT_PADRAO,
        intervaloSegundos: status.intervalo_segundos || 30,
        conectado: Boolean(status.conectado),
      }
    } catch {
      // Proxy indisponível: modo demonstração, sem erro visível
      this.cachedConfig = { ...this.cachedConfig, apiKey: '', conectado: false }
    }
    return this.cachedConfig
  }

  // Salvar a chave via backend (endpoint do hook). A chave nunca fica no cliente.
  static async salvarConfiguracao(input: {
    apiKey?: string
    userAgent?: string
    intervaloSegundos?: number
  }): Promise<ConfiguracaoApi> {
    const body: Record<string, unknown> = {
      user_agent: input.userAgent || USER_AGENT_PADRAO,
      intervalo_segundos: Number(input.intervaloSegundos) || 30,
    }
    // Só envia a chave quando o usuário digitou uma nova (evita sobrescrever com vazio)
    if (input.apiKey && input.apiKey.trim().length > 0) {
      body.api_key = input.apiKey.trim()
    }
    try {
      const res = await fetch(`${PROXY_BASE}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`status ${res.status}`)
      const status = (await res.json()) as ProxyStatus
      this.cachedConfig = {
        ...this.cachedConfig,
        apiKey: '',
        userAgent: status.user_agent || USER_AGENT_PADRAO,
        intervaloSegundos: status.intervalo_segundos || 30,
        conectado: Boolean(status.conectado),
        ultimaAtualizacao: new Date().toISOString(),
      }
    } catch {
      throw new Error('Não foi possível salvar a configuração (proxy indisponível).')
    }
    return this.cachedConfig
  }

  // Dados operacionais — REAL do banco local (populado pelo sync/webhook do
  // backend), com fallback mock. Sem filtro de data no lado do Field Control:
  // a filtragem por dia acontece aqui, na consulta do painel.
  static async getDadosPainel(data: Date = new Date()): Promise<DadosPainel> {
    const dia = diaLocalDe(data)
    const metasMap = await this.metasPorCategoria()

    try {
      const [tecnicos, ordensServico, chamadosAbertos] = await Promise.all([
        this.getTecnicos(dia),
        this.getOrdensServico(dia),
        this.getChamadosAbertos(),
      ])
      const temDados = tecnicos.length > 0 || ordensServico.length > 0
      if (temDados) {
        return {
          isMock: false,
          tecnicos,
          ordensServico,
          capacidades: this.aplicarMetas(
            this.calcularCapacidade(tecnicos, ordensServico),
            metasMap,
          ),
          chamadosAbertos,
          estatisticas: {
            tecnicosAtivos: tecnicos.filter((t) => t.status === 'em_campo').length,
            tecnicosTotais: tecnicos.length,
            horasAlocadasTotal: tecnicos.reduce((acc, t) => acc + t.horasAlocadas, 0),
            horasDisponiveisTotal: tecnicos.reduce((acc, t) => acc + t.horasTotais, 0),
            percentualCapacidade: this.calcularPercentualGeral(tecnicos),
          },
        }
      }
      // Conectado mas banco ainda vazio: usa o mock até o primeiro sync gravar.
    } catch {
      // Banco/proxy indisponível: cai para o mock, sem erro visível
    }

    return {
      isMock: true,
      tecnicos: [...MOCK_TECNICOS],
      ordensServico: [...MOCK_ORDENS_SERVICO],
      capacidades: this.aplicarMetas([...MOCK_CATEGORIAS_CAPACIDADE], metasMap),
      chamadosAbertos: [...MOCK_CHAMADOS_ABERTOS],
      estatisticas: {
        tecnicosAtivos: MOCK_TECNICOS.filter((t) => t.status === 'em_campo').length,
        tecnicosTotais: MOCK_TECNICOS.length,
        horasAlocadasTotal: MOCK_TECNICOS.reduce((acc, t) => acc + t.horasAlocadas, 0),
        horasDisponiveisTotal: MOCK_TECNICOS.reduce((acc, t) => acc + t.horasTotais, 0),
        percentualCapacidade: Math.round(
          (MOCK_TECNICOS.reduce((acc, t) => acc + t.horasAlocadas, 0) /
            MOCK_TECNICOS.reduce((acc, t) => acc + t.horasTotais, 0)) *
            100,
        ),
      },
    }
  }

  // ---------- Leitura do banco local (coleções espelhadas do Field Control) ----------

  private static async listarColecao<T>(
    colecao: string,
    filtro: string,
    mapa: (raw: Record<string, unknown>) => T | null,
    ordenacao: string = '-created',
    maxPaginas: number = 5,
  ): Promise<T[]> {
    // Pagina a consulta (200 por página, até 1000 registros): com a base crescendo
    // a primeira página parava de conter as OS do dia e elas sumiam do painel.
    const porPagina = 200
    const saida: T[] = []
    for (let pagina = 1; pagina <= maxPaginas; pagina++) {
      const params = new URLSearchParams({
        filter: filtro,
        perPage: String(porPagina),
        page: String(pagina),
        sort: ordenacao,
      })
      const res = await fetch(
        `${pb.buildURL('').replace(/\/$/, '')}/api/collections/${colecao}/records?${params}`,
      )
      if (!res.ok) throw new Error(`status ${res.status}`)
      const payload = (await res.json()) as {
        items?: Array<Record<string, unknown>>
        totalPages?: number
      }
      for (const item of payload.items ?? []) {
        const mapeado = mapa(item)
        if (mapeado) saida.push(mapeado)
      }
      if (pagina >= (payload.totalPages ?? 1)) break
    }
    return saida
  }

  // Técnicos do banco local; carga horária derivada das ordens do dia e
  // posição GPS real da última leitura de tracking (coleção posicoes_tecnicos).
  static async getTecnicos(dia: string = ''): Promise<Tecnico[]> {
    const [tecnicos, ordens, ultimaPosicao] = await Promise.all([
      this.listarColecao('tecnicos', 'ativo = true', (raw) => ({
        id: String(raw.id ?? ''),
        id_externo: String(raw.id_externo ?? ''),
        nome: String(raw.nome ?? '—'),
        iniciais: String(raw.iniciais ?? '') || iniciaisDe(String(raw.nome ?? '')),
        cargo: String(raw.cargo ?? 'Técnico de Campo'),
        ativo: raw.ativo !== false,
      })),
      this.getOrdensServico(dia),
      this.ultimaPosicaoPorTecnico(),
    ])
    const horasPorTecnico = new Map<string, { alocadas: number; chamados: number }>()
    for (const o of ordens) {
      const atual = horasPorTecnico.get(o.tecnicoId) ?? { alocadas: 0, chamados: 0 }
      atual.alocadas += o.duracaoHoras
      atual.chamados += 1
      horasPorTecnico.set(o.tecnicoId, atual)
    }
    return tecnicos.map((t) => {
      const uso = horasPorTecnico.get(t.id) ?? { alocadas: 0, chamados: 0 }
      const pos = ultimaPosicao.get(t.id)
      return {
        ...t,
        status: (uso.alocadas > 0 ? 'em_campo' : 'ocioso') as Tecnico['status'],
        horasAlocadas: Math.round(uso.alocadas * 10) / 10,
        horasTotais: 8,
        telefone: '',
        veiculo: '—',
        localizacaoAtual: {
          lat: pos?.lat ?? 0,
          lng: pos?.lng ?? 0,
          descricao: pos?.quando ?? '—',
        },
        chamadosAtribuidos: uso.chamados,
      }
    })
  }

  // Última leitura de tracking por técnico (origem cron_tracking/api_rest).
  // Ordenado por timestamp_leitura desc no servidor; o primeiro registro de
  // cada técnico é a posição mais recente. Sem isso, localizacaoAtual ficava
  // em (0,0) e NENHUM técnico aparecia no mapa do painel.
  private static async ultimaPosicaoPorTecnico(): Promise<
    Map<string, { lat: number; lng: number; quando: string }>
  > {
    const saida = new Map<string, { lat: number; lng: number; quando: string }>()
    try {
      // Ordena por timestamp_leitura desc: assim o primeiro registro de cada
      // técnico no mapa é a leitura MAIS RECENTE.
      await this.listarColecao<null>(
        'posicoes_tecnicos',
        '',
        (raw) => {
          const id = String(raw.tecnico ?? '')
          if (id && !saida.has(id)) {
            saida.set(id, {
              lat: Number(raw.latitude ?? 0) || 0,
              lng: Number(raw.longitude ?? 0) || 0,
              quando: String(raw.timestamp_leitura ?? '')
                .slice(0, 16)
                .replace('T', ' '),
            })
          }
          return null
        },
        '-timestamp_leitura',
        // Só a 1ª página (as leituras mais recentes): 5 técnicos × 2 origens geram
        // ~10 leituras/min e paginar 1000 registros a cada carga do painel é custo
        // desnecessário — a ordenação desc garante que a página 1 tem o último fix.
        1,
      )
    } catch {
      // Sem posições: mapa segue mostrando só os chamados (comportamento anterior).
    }
    return saida
  }

  // Ordens de serviço do banco local, filtradas pelo dia na consulta do painel.
  static async getOrdensServico(dia: string = ''): Promise<OrdemServico[]> {
    return this.listarColecao('ordens_servico', '', (raw) => {
      // Filtragem por dia AQUI (a sync grava tudo, sem filtro de data).
      const dataOs = String(raw.data ?? '').slice(0, 10)
      if (dia && dataOs && dataOs !== dia) return null
      const expansao = raw.expand as Record<string, Record<string, unknown>> | undefined
      const nomeTecnico = expansao?.tecnico?.nome
      const status = mapearStatus(String(raw.status ?? ''))
      return {
        id: String(raw.id ?? ''),
        codigo: `OS-${String(raw.numero ?? raw.id_externo ?? '').slice(-6)}`,
        titulo:
          String(raw.descricao ?? '')
            .split(' - ')[0]
            ?.slice(0, 80) || `Ordem ${String(raw.numero ?? '')}`,
        cliente: String(raw.cliente ?? '—'),
        endereco: String(raw.endereco ?? '—'),
        status,
        horaInicio: String(raw.hora_inicio ?? '08:00').slice(0, 5) || '08:00',
        horaFim: horaFimDe(raw),
        // A v0.0.9 grava a duração em HORAS (duracao_estimada_horas).
        duracaoHoras: Number(raw.duracao_estimada_horas ?? 0) || 0.5,
        categoria: mapearCategoria(String(raw.categoria ?? '')),
        tecnicoId: String(raw.tecnico ?? 'sem-tecnico'),
        tecnicoNome: String(nomeTecnico ?? 'Sem técnico'),
        prioridade: (raw.prioridade
          ? String(raw.prioridade)
          : 'media') as OrdemServico['prioridade'],
        valor: Number(raw.valor ?? 0) || undefined,
        descricao: String(raw.descricao ?? ''),
      }
    })
  }

  // Chamados abertos: ordens com status inicial (não iniciadas/concluídas).
  static async getChamadosAbertos(): Promise<ChamadoAberto[]> {
    return this.listarColecao('ordens_servico', '', (raw) => {
      // Aberto = ainda não concluída nem cancelada. O sync/webhook grava os
      // status canônicos do painel ("agendada", "em_andamento"), que também
      // são chamados em aberto — antes só "pending"/"aberto" passavam e
      // nenhum ponto chegava ao mapa.
      const status = String(raw.status ?? '')
        .trim()
        .toLowerCase()
      const fechado =
        status.includes('conclu') ||
        status.includes('complet') ||
        status.includes('done') ||
        status.includes('cancel')
      if (fechado) return null
      const criadoEm = String(raw.created ?? '')
      return {
        id: String(raw.id ?? ''),
        codigo: `CH-${String(raw.numero ?? raw.id_externo ?? '').slice(-6)}`,
        titulo:
          String(raw.descricao ?? '')
            .split(' - ')[0]
            ?.slice(0, 80) || 'Chamado aberto',
        cliente: String(raw.cliente ?? '—'),
        endereco: String(raw.endereco ?? '—'),
        prioridade: 'media',
        horaAbertura: criadoEm ? criadoEm.slice(11, 16) : '—',
        tempoEspera: tempoDecorrido(criadoEm),
        lat: Number(raw.latitude ?? 0) || 0,
        lng: Number(raw.longitude ?? 0) || 0,
      }
    })
  }

  // ---------- Internos ----------

  // Metas diárias salvas no modal (fallback: vazio → usa o valor calculado/mock).
  private static async metasPorCategoria(): Promise<Record<string, number>> {
    try {
      const lista = await obterMetas()
      const mapa: Record<string, number> = {}
      for (const m of lista) mapa[m.categoria] = m.meta_horas_dia
      return mapa
    } catch {
      return {}
    }
  }

  // Substitui a "Meta" (horasDisponiveis) de cada categoria pela meta salva
  // e recalcula o percentual do dia.
  private static aplicarMetas(
    capacidades: CategoriaCapacidade[],
    metasMap: Record<string, number>,
  ): CategoriaCapacidade[] {
    return capacidades.map((c) => {
      const meta = metasMap[c.nome]
      if (meta == null || meta <= 0) return c
      return {
        ...c,
        horasDisponiveis: Math.round(meta * 10) / 10,
        percentual:
          meta > 0 ? Math.min(999, Math.round((c.horasDemandadas / meta) * 100)) : c.percentual,
      }
    })
  }

  private static calcularCapacidade(
    tecnicos: Tecnico[],
    ordens: OrdemServico[],
  ): CategoriaCapacidade[] {
    const nomes = ['Instalação', 'Reparo', 'Chamado de Urgência', 'Manutenção Preventiva']
    const cores = ['#3B82F6', '#F59E0B', '#EF4444', '#22C55E']
    return nomes.map((nome, i) => {
      const doDia = ordens.filter((o) => o.categoria === nome)
      const demandadas = doDia.reduce((acc, o) => acc + o.duracaoHoras, 0)
      const disponiveis = tecnicos.reduce((acc, t) => acc + t.horasTotais, 0) / nomes.length
      return {
        nome: nome as CategoriaCapacidade['nome'],
        horasDemandadas: Math.round(demandadas * 10) / 10,
        horasDisponiveis: Math.round(disponiveis * 10) / 10,
        percentual: disponiveis > 0 ? Math.round((demandadas / disponiveis) * 100) : 0,
        cor: cores[i],
      }
    })
  }

  private static calcularPercentualGeral(tecnicos: Tecnico[]): number {
    const aloc = tecnicos.reduce((acc, t) => acc + t.horasAlocadas, 0)
    const total = tecnicos.reduce((acc, t) => acc + t.horasTotais, 0)
    return total > 0 ? Math.round((aloc / total) * 100) : 0
  }
}

interface DadosPainel {
  isMock: boolean
  tecnicos: Tecnico[]
  ordensServico: OrdemServico[]
  capacidades: CategoriaCapacidade[]
  chamadosAbertos: ChamadoAberto[]
  estatisticas: {
    tecnicosAtivos: number
    tecnicosTotais: number
    horasAlocadasTotal: number
    horasDisponiveisTotal: number
    percentualCapacidade: number
  }
}

// ---------- Helpers de mapeamento (fora da classe) ----------

// Dia civil SELECIONADO no fuso do navegador (UTC−3): usar toISOString() aqui
// recuava/avançava um dia perto da meia-noite e as OS do dia sumiam dos filtros.
// As datas das OS são comparadas como string "YYYY-MM-DD" (sem hora), então
// "2026-12-28 00:00:00.000Z" (meia-noite UTC) conta como dia 28 — sem recuo.
function diaLocalDe(data: Date): string {
  const local = new Date(data.getTime() - data.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function iniciaisDe(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

function horaFimDe(raw: Record<string, unknown>): string {
  const ini = String(raw.hora_inicio ?? '08:00').slice(0, 5) || '08:00'
  // Duração em horas no banco (duracao_estimada_horas) → minutos.
  const durMin = Number(raw.duracao_estimada_horas ?? 0) * 60
  if (!durMin) return ini
  const [h, m] = ini.split(':').map(Number)
  const total = h * 60 + m + durMin
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function mapearStatus(nome: string): OrdemServico['status'] {
  const n = nome.toLowerCase()
  if (
    n.includes('andamento') ||
    n.includes('start') ||
    n.includes('execut') ||
    n.includes('started')
  )
    return 'em_andamento'
  if (n.includes('atras') || n.includes('late') || n.includes('delay')) return 'atrasado'
  if (n.includes('final') || n.includes('done') || n.includes('conclu') || n.includes('complet'))
    return 'ocioso'
  return 'agendado'
}

function mapearCategoria(nome: string): OrdemServico['categoria'] {
  const n = nome.toLowerCase()
  if (n.includes('instal')) return 'Instalação'
  if (n.includes('reparo') || n.includes('repair')) return 'Reparo'
  if (n.includes('urgên') || n.includes('urgenc') || n.includes('urgent'))
    return 'Chamado de Urgência'
  return 'Manutenção Preventiva'
}

function tempoDecorrido(isoData: string): string {
  if (!isoData) return '—'
  const ts = Date.parse(isoData)
  if (!ts) return '—'
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (mins < 60) return `${mins} min`
  const horas = Math.floor(mins / 60)
  return `${horas}h ${mins % 60}min`
}
