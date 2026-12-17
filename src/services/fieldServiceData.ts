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

  // Dados operacionais para a data selecionada — REAL via proxy, com fallback mock.
  static async getDadosPainel(data: Date = new Date()) {
    const config = await this.obterStatusConexao()
    const metasMap = await this.metasPorCategoria()

    if (config.conectado) {
      try {
        const [tecnicos, ordensServico, chamadosAbertos] = await Promise.all([
          this.getTecnicos(data),
          this.getOrdensServico(data),
          this.getChamadosAbertos(),
        ])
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
      } catch {
        // Proxy indisponível em runtime: cai para o mock, sem erro visível
      }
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

  // Lista de técnicos (REAL via proxy quando conectado)
  static async getTecnicos(data: Date = new Date()): Promise<Tecnico[]> {
    if (await this.estaConectado()) {
      try {
        const ordens = await this.buscarOrdensReais(data)
        return ordens.tecnicos
      } catch {
        return [...MOCK_TECNICOS]
      }
    }
    return [...MOCK_TECNICOS]
  }

  // Lista de ordens de serviço (REAL via proxy quando conectado)
  static async getOrdensServico(data: Date = new Date()): Promise<OrdemServico[]> {
    if (await this.estaConectado()) {
      try {
        const ordens = await this.buscarOrdensReais(data)
        return ordens.ordens
      } catch {
        return [...MOCK_ORDENS_SERVICO]
      }
    }
    return [...MOCK_ORDENS_SERVICO]
  }

  // Lista de chamados abertos (REAL via proxy quando conectado)
  static async getChamadosAbertos(): Promise<ChamadoAberto[]> {
    if (await this.estaConectado()) {
      try {
        const res = await fetch(`${PROXY_BASE}/proxy/tasks`)
        if (!res.ok) throw new Error(`status ${res.status}`)
        const payload = await res.json()
        const itens = Array.isArray(payload) ? payload : (payload.data ?? [])
        if (itens.length === 0) return [...MOCK_CHAMADOS_ABERTOS]
        return itens.map(mapearChamado).filter(Boolean) as ChamadoAberto[]
      } catch {
        return [...MOCK_CHAMADOS_ABERTOS]
      }
    }
    return [...MOCK_CHAMADOS_ABERTOS]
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

  private static async estaConectado(): Promise<boolean> {
    try {
      const res = await fetch(`${PROXY_BASE}/status`)
      if (!res.ok) return false
      const status = (await res.json()) as ProxyStatus
      return Boolean(status.conectado)
    } catch {
      return false
    }
  }

  private static async buscarOrdensReais(
    data: Date,
  ): Promise<{ tecnicos: Tecnico[]; ordens: OrdemServico[] }> {
    const iso = data.toISOString().slice(0, 10)
    const res = await fetch(`${PROXY_BASE}/proxy/tasks?dateAddBetween=${iso}_${iso}&limit=100`)
    if (!res.ok) throw new Error(`status ${res.status}`)
    const payload = await res.json()
    const itens = Array.isArray(payload) ? payload : (payload.data ?? [])
    if (!itens.length) throw new Error('sem dados da API do Field Control')
    return this.mapearOrdensReais(itens)
  }

  private static mapearOrdensReais(itens: unknown[]): {
    tecnicos: Tecnico[]
    ordens: OrdemServico[]
  } {
    const tecnicos = new Map<string, Tecnico>()
    const ordens: OrdemServico[] = []

    for (const item of itens) {
      const raw = item as Record<string, unknown>
      const id = String(raw.id ?? '')
      const numero = Number(raw.number ?? raw.numero ?? 0)
      const desc = String(raw.description ?? raw.descricao ?? 'Ordem de serviço')
      const dataIni = String(raw.dateAdd ?? raw.dateAddFormat ?? '')
      const horaIni = dataIni ? dataIni.slice(11, 16) : '08:00'
      const durMin = Number(raw.minutes ?? raw.duracao ?? 60)
      const fimTs = Number(raw.dateAddTs ?? 0) + durMin * 60
      const horaFim = fimTs > 0 ? new Date(fimTs * 1000).toTimeString().slice(0, 5) : '09:00'

      const tecRaw = (raw.technician ?? raw.technicians ?? null) as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | null
      const tecList = Array.isArray(tecRaw) ? tecRaw : tecRaw ? [tecRaw] : []
      const primeiroTec = (tecList[0] ?? {}) as Record<string, unknown>
      const tecId = tecList.length ? String(primeiroTec.id ?? '') : 'sem-tecnico'
      const tecNome = tecList.length ? String(primeiroTec.name ?? 'Sem técnico') : 'Sem técnico'

      if (!tecnicos.has(tecId)) {
        tecnicos.set(tecId, {
          id: tecId,
          nome: tecNome,
          iniciais: iniciaisDe(tecNome),
          cargo: cargoDe(String(primeiroTec.position ?? '')),
          status: 'em_campo',
          horasAlocadas: 0,
          horasTotais: 8,
          telefone: String(primeiroTec.phone ?? ''),
          veiculo: '—',
          localizacaoAtual: { lat: 0, lng: 0, descricao: String(raw.address ?? '—') },
          chamadosAtribuidos: 0,
        })
      }
      const tec = tecnicos.get(tecId)!
      tec.horasAlocadas += durMin / 60
      tec.chamadosAtribuidos += 1

      ordens.push({
        id,
        codigo: `OS-${numero || id.slice(-4)}`,
        titulo: desc.split(' - ')[0]?.slice(0, 80) || 'Ordem de serviço',
        cliente: String(raw.customer ?? raw.clients?.[0]?.name ?? '—'),
        endereco: String(raw.address ?? '—'),
        status: mapearStatus(String(raw.statusName ?? raw.status ?? '')),
        horaInicio: horaIni,
        horaFim: horaFim,
        duracaoHoras: durMin / 60,
        categoria: mapearCategoria(String(raw.typeName ?? raw.type ?? '')),
        tecnicoId: tecId,
        tecnicoNome: tecNome,
        prioridade: raw.urgency ? 'alta' : 'media',
        valor: Number(raw.total ?? 0) || undefined,
        descricao: desc,
      })
    }

    return { tecnicos: [...tecnicos.values()], ordens }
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

// ---------- Helpers de mapeamento (fora da classe) ----------

function iniciaisDe(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

function cargoDe(posicao: string): string {
  if (!posicao) return 'Técnico de Campo'
  return posicao
}

function mapearStatus(nome: string): OrdemServico['status'] {
  const n = nome.toLowerCase()
  if (n.includes('andamento') || n.includes('start') || n.includes('execut')) return 'em_andamento'
  if (n.includes('atras') || n.includes('late') || n.includes('delay')) return 'atrasado'
  if (n.includes('final') || n.includes('done') || n.includes('conclu')) return 'ocioso'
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

function mapearChamado(item: unknown): ChamadoAberto | null {
  const raw = item as Record<string, unknown>
  const numero = Number(raw.number ?? raw.numero ?? 0)
  const desc = String(raw.description ?? 'Chamado aberto')
  const dataIni = String(raw.dateAdd ?? '')
  return {
    id: String(raw.id ?? ''),
    codigo: `CH-${numero || String(raw.id ?? '').slice(-4)}`,
    titulo: desc.split(' - ')[0]?.slice(0, 80) || 'Chamado aberto',
    cliente: String(raw.customer ?? '—'),
    endereco: String(raw.address ?? '—'),
    prioridade: raw.urgency ? 'urgente' : 'media',
    horaAbertura: dataIni ? dataIni.slice(11, 16) : '—',
    tempoEspera: tempoDecorrido(dataIni),
    lat: Number(raw.latitude ?? 0) || 0,
    lng: Number(raw.longitude ?? 0) || 0,
  }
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
