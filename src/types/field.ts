export type Categoria = 'Instalação' | 'Reparo' | 'Chamado de Urgência' | 'Manutenção Preventiva'

export type StatusOS = 'agendado' | 'em_andamento' | 'atrasado'
export type Urgencia = 'baixa' | 'media' | 'alta'

export interface CoordenadaMapa {
  lat: number
  lng: number
  x: number
  y: number
}

export interface Tecnico {
  id: string
  nome: string
  avatar?: string
  iniciais: string
  cor: string
  cargaAtual: number
  cargaTotal: number
  categoriaPrincipal: Categoria
  ativo: boolean
  status: 'em_campo' | 'disponivel' | 'folga'
  posicao: CoordenadaMapa
}

export interface OrdemServico {
  id: string
  codigo: string
  tecnicoId: string
  categoria: Categoria
  status: StatusOS
  data: string
  horaInicio: number
  duracaoHoras: number
  cliente: string
  endereco: string
  lat: number
  lng: number
  x: number
  y: number
  titulo: string
}

export interface ChamadoAberto {
  id: string
  codigo: string
  titulo: string
  categoria: Categoria
  urgencia: Urgencia
  endereco: string
  lat: number
  lng: number
  x: number
  y: number
  criadoEm: string
  tecnicoId?: string
}

export interface CapacidadeCategoria {
  categoria: Categoria
  alocadas: number
  disponiveis: number
  percentual: number
  cor: string
}

export interface CapacidadeEquipe {
  categorias: CapacidadeCategoria[]
  percentualTotal: number
  tecnicosEmCampo: number
  horasAlocadas: number
  horasDisponiveis: number
}

export interface ConfiguracaoConexao {
  conectado: boolean
  user_agent: string
  intervalo_segundos: number
  ultimo_sync: string | null
}

export interface FieldSnapshot {
  tecnicos: Tecnico[]
  ordens: OrdemServico[]
  chamados: ChamadoAberto[]
  capacidade: CapacidadeEquipe
  atualizadoEm: Date
  modo: 'demonstracao' | 'conectado'
}

export interface FieldDataProvider {
  getTecnicos(data: Date): Promise<Tecnico[]>
  getOrdensServico(data: Date): Promise<OrdemServico[]>
  getChamadosAbertos(): Promise<ChamadoAberto[]>
  getCapacidade(): Promise<CapacidadeEquipe>
}
