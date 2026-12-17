//
// Proxy server-side para a API REST do Field Control
// (https://carchost.fieldcontrol.com.br).
//
// O frontend chama APENAS este hook (rotas /backend/v1/fieldcontrol/*) — nunca
// a API do Field Control diretamente. A chave (X-Api-Key) fica guardada apenas
// no servidor, na coleção 'configuracoes' (registro chave = 'field_control_api',
// campo 'valor', oculto via migração 0003): nenhuma resposta devolve a chave.
//
// Headers enviados a cada chamada ao Field Control (definidos pelo usuário):
//   X-Api-Key: chave salva
//   User-Agent: "KanbanFieldControl/1.0" (padrão; configurável via modal)
//   Accept: application/json
//
// IMPORTANTE (JSVM do PocketBase): callbacks rodam em um pool de VMs separado —
// todo o helper está INLINE dentro de cada callback, sem referências ao escopo
// de topo do arquivo.
//
// Rotas:
//   GET    /backend/v1/fieldcontrol/status  → { conectado, user_agent, intervalo_segundos, ultimo_sync }
//   POST   /backend/v1/fieldcontrol/config  → salva a chave + validação real na API
//   PATCH  /backend/v1/fieldcontrol/config  → salva só preferências (user_agent, intervalo)
//   POST   /backend/v1/fieldcontrol/sync    → dispara a sincronização (leitura real na API)
//   ANY    /backend/v1/fieldcontrol/proxy/* → repassa qualquer chamada REST (GET/POST/PUT/PATCH/DELETE)
//

routerAdd('GET', '/backend/v1/fieldcontrol/status', (e) => {
  const CONFIG_COLLECTION = 'configuracoes'
  const CONFIG_KEY = 'field_control_api'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const INTERVALO_PADRAO = 30

  let chave = ''
  let config = ''
  let ultimaAtualizacao = ''
  try {
    const registro = e.app.findFirstRecordByFilter(
      CONFIG_COLLECTION,
      'chave = "' + CONFIG_KEY + '"',
    )
    chave = registro.getString('valor') || ''
    config = registro.getString('config') || ''
    ultimaAtualizacao = registro.getString('updated') || ''
  } catch (_) {
    // Sem registro: não conectado
  }

  let cfg = {}
  if (config) {
    try {
      const parsed = JSON.parse(config)
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
  }

  e.json(200, {
    conectado: Boolean(chave),
    user_agent: cfg.user_agent || USER_AGENT_PADRAO,
    intervalo_segundos: Number(cfg.intervalo_segundos) || INTERVALO_PADRAO,
    ultimo_sync: ultimaAtualizacao || null,
  })
})

// Salva a chave. Valida de verdade contra a API do Field Control
// (GET /employees?limit=1) antes de persistir; em caso de chave inválida
// responde 400. A resposta contém apenas o status, nunca a chave.
routerAdd('POST', '/backend/v1/fieldcontrol/config', (e) => {
  const CONFIG_COLLECTION = 'configuracoes'
  const CONFIG_KEY = 'field_control_api'
  const FIELD_CONTROL_BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const INTERVALO_PADRAO = 30

  const dados = e.requestInfo().body
  const novaChave = String(dados.api_key || '').trim()
  const userAgent = String(dados.user_agent || '').trim() || USER_AGENT_PADRAO
  const intervalo = Number(dados.intervalo_segundos) || INTERVALO_PADRAO

  if (!novaChave) {
    throw new BadRequestError('Informe a chave de API do Field Control.')
  }

  const teste = $http.send({
    url: FIELD_CONTROL_BASE + '/employees?limit=1',
    method: 'GET',
    headers: {
      'X-Api-Key': novaChave,
      'User-Agent': userAgent,
      Accept: 'application/json',
    },
  })
  if (teste.statusCode === 401 || teste.statusCode === 403) {
    throw new BadRequestError('Chave inválida ou sem permissão na API do Field Control.')
  }
  if (teste.statusCode >= 400) {
    throw new BadRequestError(
      'A API do Field Control rejeitou a validação (HTTP ' + teste.statusCode + ').',
    )
  }

  const configJson = JSON.stringify({ user_agent: userAgent, intervalo_segundos: intervalo })

  let registro = null
  try {
    registro = e.app.findFirstRecordByFilter(CONFIG_COLLECTION, 'chave = "' + CONFIG_KEY + '"')
  } catch (_) {
    registro = null
  }

  if (registro) {
    registro.set('valor', novaChave)
    registro.set('config', configJson)
    e.app.save(registro)
  } else {
    const colecao = e.app.findCollectionByNameOrId(CONFIG_COLLECTION)
    registro = new Record(colecao)
    registro.set('chave', CONFIG_KEY)
    registro.set('valor', novaChave)
    registro.set('config', configJson)
    e.app.save(registro)
  }

  e.json(200, {
    conectado: true,
    user_agent: userAgent,
    intervalo_segundos: intervalo,
    ultimo_sync: registro.getString('updated') || null,
  })
})

// Salva apenas preferências (user_agent / intervalo), sem tocar na chave.
routerAdd('PATCH', '/backend/v1/fieldcontrol/config', (e) => {
  const CONFIG_COLLECTION = 'configuracoes'
  const CONFIG_KEY = 'field_control_api'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const INTERVALO_PADRAO = 30

  const dados = e.requestInfo().body

  let chave = ''
  let config = ''
  let ultimaAtualizacao = ''
  try {
    const registro = e.app.findFirstRecordByFilter(
      CONFIG_COLLECTION,
      'chave = "' + CONFIG_KEY + '"',
    )
    chave = registro.getString('valor') || ''
    config = registro.getString('config') || ''
    ultimaAtualizacao = registro.getString('updated') || ''
  } catch (_) {
    // Sem registro: só preferências não podem ser salvas sem chave
    throw new BadRequestError('Nenhuma chave de API configurada. Salve a chave primeiro.')
  }

  let atual = {}
  if (config) {
    try {
      const parsed = JSON.parse(config)
      if (parsed && typeof parsed === 'object') atual = parsed
    } catch (_) {}
  }

  const userAgent = String(dados.user_agent || '').trim() || atual.user_agent || USER_AGENT_PADRAO
  const intervalo =
    Number(dados.intervalo_segundos) || Number(atual.intervalo_segundos) || INTERVALO_PADRAO

  const registro = e.app.findFirstRecordByFilter(CONFIG_COLLECTION, 'chave = "' + CONFIG_KEY + '"')
  registro.set('config', JSON.stringify({ user_agent: userAgent, intervalo_segundos: intervalo }))
  e.app.save(registro)

  e.json(200, {
    conectado: Boolean(chave),
    user_agent: userAgent,
    intervalo_segundos: intervalo,
    ultimo_sync: ultimaAtualizacao || null,
  })
})

// Dispara a sincronização: leitura real na API. Resposta nunca contém a chave.
routerAdd('POST', '/backend/v1/fieldcontrol/sync', (e) => {
  const CONFIG_COLLECTION = 'configuracoes'
  const CONFIG_KEY = 'field_control_api'
  const FIELD_CONTROL_BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'

  let chave = ''
  let config = ''
  try {
    const registro = e.app.findFirstRecordByFilter(
      CONFIG_COLLECTION,
      'chave = "' + CONFIG_KEY + '"',
    )
    chave = registro.getString('valor') || ''
    config = registro.getString('config') || ''
  } catch (_) {
    chave = ''
  }

  if (!chave) {
    throw new BadRequestError('Nenhuma chave de API configurada.')
  }

  let cfg = {}
  if (config) {
    try {
      const parsed = JSON.parse(config)
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
  }

  const resultado = $http.send({
    url: FIELD_CONTROL_BASE + '/orders?limit=1',
    method: 'GET',
    headers: {
      'X-Api-Key': chave,
      'User-Agent': cfg.user_agent || USER_AGENT_PADRAO,
      Accept: 'application/json',
    },
  })
  if (resultado.statusCode >= 400) {
    throw new BadRequestError(
      'A sincronização com o Field Control falhou (HTTP ' + resultado.statusCode + ').',
    )
  }
  // Marca o momento do último sync na config (sem tocar na chave).
  try {
    const regSync = e.app.findFirstRecordByFilter(CONFIG_COLLECTION, 'chave = "' + CONFIG_KEY + '"')
    let cfgSync = {}
    if (config) {
      try {
        const p = JSON.parse(config)
        if (p && typeof p === 'object') cfgSync = p
      } catch (_) {}
    }
    regSync.set(
      'config',
      JSON.stringify({
        user_agent: cfgSync.user_agent || USER_AGENT_PADRAO,
        intervalo_segundos: Number(cfgSync.intervalo_segundos) || 30,
        ultimo_sync: new Date().toISOString(),
      }),
    )
    e.app.save(regSync)
  } catch (_) {}

  e.json(200, { ok: true, sincronizado_em: new Date().toISOString() })
})

// Proxy genérico: repassa qualquer caminho após /proxy/ para a API do Field
// Control. Ex.: GET {backend}/backend/v1/fieldcontrol/proxy/orders?limit=50
routerAdd('ANY', '/backend/v1/fieldcontrol/proxy/{caminho...}', (e) => {
  const CONFIG_COLLECTION = 'configuracoes'
  const CONFIG_KEY = 'field_control_api'
  const FIELD_CONTROL_BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'

  let chave = ''
  let config = ''
  try {
    const registro = e.app.findFirstRecordByFilter(
      CONFIG_COLLECTION,
      'chave = "' + CONFIG_KEY + '"',
    )
    chave = registro.getString('valor') || ''
    config = registro.getString('config') || ''
  } catch (_) {
    chave = ''
  }

  if (!chave) {
    throw new BadRequestError('Nenhuma chave de API configurada. Salve a chave nas configurações.')
  }

  let cfg = {}
  if (config) {
    try {
      const parsed = JSON.parse(config)
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
  }

  // Query string da requisição original é repassada (ex.: ?limit=50&dateAdd=...).
  const query = e.request.url.query()
  const caminho = e.request.path.replace(/^.*\/fieldcontrol\/proxy\//, '')
  const metodo = e.request.method
  const temCorpo = metodo === 'POST' || metodo === 'PUT' || metodo === 'PATCH'
  const cabecalhos = {
    'X-Api-Key': chave,
    'User-Agent': cfg.user_agent || USER_AGENT_PADRAO,
    Accept: 'application/json',
  }
  if (temCorpo) cabecalhos['Content-Type'] = 'application/json'

  let urlDestino = FIELD_CONTROL_BASE + '/' + caminho
  if (query && query.length > 0) {
    urlDestino += '?' + query
  }

  const resultado = $http.send({
    url: urlDestino,
    method: metodo,
    headers: cabecalhos,
    body: temCorpo ? JSON.stringify(e.requestInfo().body) : null,
  })

  let dados = null
  try {
    dados = JSON.parse(resultado.raw)
  } catch (_) {
    dados = resultado.raw
  }
  e.json(resultado.statusCode, dados)
})
