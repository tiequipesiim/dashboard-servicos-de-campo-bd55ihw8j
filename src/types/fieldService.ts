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
