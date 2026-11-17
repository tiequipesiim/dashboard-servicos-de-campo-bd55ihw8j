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

const CONFIG_KEY = 'field_control_api'

export class FieldServiceDataService {
  private static cachedConfig: ConfiguracaoApi = {
    apiKey: '',
    userAgent: 'AppEscritorio/1.0',
    intervaloSegundos: 30,
    conectado: false,
  }

  // Obter configurações de API (tenta PocketBase, depois cache local)
  static async getConfiguracao(): Promise<ConfiguracaoApi> {
    try {
      // Buscar registro na coleção configuracoes
      const record = await pb.collection('configuracoes').getFirstListItem(`chave="${CONFIG_KEY}"`)
      if (record && record.valor) {
        const parsed = JSON.parse(record.valor)
        this.cachedConfig = {
          ...this.cachedConfig,
          ...parsed,
        }
        return this.cachedConfig
      }
    } catch (_) {
      // Fallback para localStorage no cliente
      if (typeof window !== 'undefined') {
        const local = localStorage.getItem(CONFIG_KEY)
        if (local) {
          try {
            this.cachedConfig = JSON.parse(local)
            return this.cachedConfig
          } catch {
            /* intentionally ignored */
          }
        }
      }
    }
    return this.cachedConfig
  }

  // Salvar configurações de API no PocketBase e localStorage
  static async salvarConfiguracao(config: Partial<ConfiguracaoApi>): Promise<ConfiguracaoApi> {
    const updated: ConfiguracaoApi = {
      ...this.cachedConfig,
      ...config,
      conectado: Boolean(config.apiKey && config.apiKey.trim().length > 0),
      ultimaAtualizacao: new Date().toISOString(),
    }

    this.cachedConfig = updated

    if (typeof window !== 'undefined') {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(updated))
    }

    try {
      // Upsert no PocketBase
      let existingId: string | null = null
      try {
        const existing = await pb
          .collection('configuracoes')
          .getFirstListItem(`chave="${CONFIG_KEY}"`)
        existingId = existing.id
      } catch {
        /* intentionally ignored */
      }

      if (existingId) {
        await pb.collection('configuracoes').update(existingId, {
          valor: JSON.stringify(updated),
        })
      } else {
        await pb.collection('configuracoes').create({
          chave: CONFIG_KEY,
          valor: JSON.stringify(updated),
        })
      }
    } catch (err) {
      console.warn('Não foi possível persistir no PocketBase, usando cache local:', err)
    }

    return updated
  }

  // Dados operacionais para a data selecionada
  static async getDadosPainel(_data: Date = new Date()) {
    const config = await this.getConfiguracao()

    // Se tiver chave de API real e conexão, aqui faria o fetch para API do Field Control
    // if (config.conectado && config.apiKey) {
    //   return this.fetchRealFieldControlData(config, data)
    // }

    // Retorna os dados mock fiéis à imagem anexada
    return {
      isMock: !config.conectado,
      tecnicos: [...MOCK_TECNICOS],
      ordensServico: [...MOCK_ORDENS_SERVICO],
      capacidades: [...MOCK_CATEGORIAS_CAPACIDADE],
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

  // Lista de técnicos
  static async getTecnicos(): Promise<Tecnico[]> {
    return MOCK_TECNICOS
  }

  // Lista de ordens de serviço
  static async getOrdensServico(): Promise<OrdemServico[]> {
    return MOCK_ORDENS_SERVICO
  }

  // Lista de chamados abertos
  static async getChamadosAbertos(): Promise<ChamadoAberto[]> {
    return MOCK_CHAMADOS_ABERTOS
  }
}
