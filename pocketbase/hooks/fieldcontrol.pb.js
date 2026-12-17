//
// Proxy server-side para a API REST do Field Control
// (https://carchost.fieldcontrol.com.br) + rotas da integração híbrida.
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
// todo helper fica INLINE dentro de cada callback, sem referências ao escopo
// de topo do arquivo.
//
// Rotas:
//   GET    /backend/v1/fieldcontrol/status          → status API + webhook + último sync detalhado
//   POST   /backend/v1/fieldcontrol/config          → salva a chave + validação real na API
//   PATCH  /backend/v1/fieldcontrol/config          → salva só preferências (user_agent, intervalos)
//   POST   /backend/v1/fieldcontrol/sync            → sincronização real (upsert por id_externo)
//   ANY    /backend/v1/fieldcontrol/proxy/{caminho...} → repassa qualquer chamada REST
//   POST   /backend/v1/fieldcontrol/webhook-config  → segredo/toggles do webhook + URL externa
//   GET    /backend/v1/fieldcontrol/metas           → metas de horas por categoria
//   POST   /backend/v1/fieldcontrol/metas           → salva as metas
//   GET    /backend/v1/fieldcontrol/logs            → sync_logs + webhook_logs (JSON bruto)
//
// Cron:
//   reconciliacao_fieldcontrol (*/5 * * * *) → reconciliação periódica pela API,
//     respeitando o intervalo configurado (manual/5/15/30 min).
//
// O webhook receptor (POST /backend/v1/webhook/fieldcontrol) está em webhook.pb.js.
//

// ---------- Status estendido da integração ----------
routerAdd('GET', '/backend/v1/fieldcontrol/status', (e) => {
  const APP = e.app
  const CONFIG_COLLECTION = 'configuracoes'
  const CONFIG_KEY = 'field_control_api'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const INTERVALO_PADRAO = 30

  let chave = ''
  let cfg = {}
  try {
    const registro = APP.findFirstRecordByFilter(CONFIG_COLLECTION, 'chave = "' + CONFIG_KEY + '"')
    chave = registro.getString('valor') || ''
    const parsed = JSON.parse(registro.getString('config') || '{}')
    if (parsed && typeof parsed === 'object') cfg = parsed
  } catch (_) {}

  let cfgWh = {}
  let temSegredo = false
  try {
    const reg = APP.findFirstRecordByFilter(CONFIG_COLLECTION, 'chave = "field_control_webhook"')
    temSegredo = Boolean(reg.getString('valor') || '')
    const parsed = JSON.parse(reg.getString('config') || '{}')
    if (parsed && typeof parsed === 'object') cfgWh = parsed
  } catch (_) {}

  // Última sincronização registrada em sync_logs (data/hora, HTTP, registros, erro).
  let ultimoSync = null
  try {
    const logs = APP.findRecordsByFilter('sync_logs', '', '-created', 1, 0)
    if (logs.length) {
      const l = logs[0]
      ultimoSync = {
        data_hora: l.getString('created') || null,
        status_http: l.getInt('status_http'),
        registros: l.getInt('registros'),
        sucesso: l.getBool('sucesso'),
        ultimo_erro: l.getString('ultimo_erro') || null,
      }
    }
  } catch (_) {}

  const base = ($os.getenv('FIELD_CONTROL_WEBHOOK_BASE_URL') || '').toString().trim()
  const urlWebhook = base ? base.replace(/\/$/, '') + '/backend/v1/webhook/fieldcontrol' : null

  e.json(200, {
    conectado: Boolean(chave),
    user_agent: cfg.user_agent || USER_AGENT_PADRAO,
    intervalo_segundos: Number(cfg.intervalo_segundos) || INTERVALO_PADRAO,
    sync_ativo: cfg.sync_ativo !== false,
    intervalo_minutos: Number(cfg.intervalo_minutos) || 0,
    ultimo_sync: ultimoSync || (cfg.ultimo_sync ? { data_hora: cfg.ultimo_sync } : null),
    webhook: {
      url: urlWebhook,
      tem_segredo: temSegredo,
      ativo: cfgWh.webhook_ativo !== false,
      webhook_externa_ativa: cfgWh.webhook_externa_ativa === true,
      tem_url_externa: Boolean(String(cfgWh.url_externa || '').trim()),
      ultimo_evento: cfgWh.ultimo_evento || null,
    },
  })
})

// ---------- Salvar a chave + validação real na API ----------
// POST /backend/v1/fieldcontrol/config
// Body: { api_key?, user_agent?, intervalo_segundos? }
// Chave nova → validada de verdade com GET /employees?limit=1 antes de salvar
// (inválida → 400, nada é persistido). A chave NUNCA volta em nenhuma resposta.
routerAdd('POST', '/backend/v1/fieldcontrol/config', (e) => {
  const APP = e.app
  const FIELD_CONTROL_BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const dados = e.requestInfo().body

  let registro = null
  let cfg = {}
  try {
    registro = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    const parsed = JSON.parse(registro.getString('config') || '{}')
    if (parsed && typeof parsed === 'object') cfg = parsed
  } catch (_) {
    registro = null
  }

  // Só grava a config base quando o registro ainda não existe (idempotente).
  if (registro === null) {
    const col = APP.findCollectionByNameOrId('configuracoes')
    registro = new Record(col)
    registro.set('chave', 'field_control_api')
  }

  if (dados.user_agent !== undefined) cfg.user_agent = String(dados.user_agent || '').trim()
  if (dados.intervalo_segundos !== undefined)
    cfg.intervalo_segundos = Number(dados.intervalo_segundos) || 30

  // Nova chave informada → valida de verdade contra a API antes de salvar.
  const novaChave = String(dados.api_key ?? '').trim()
  if (novaChave) {
    let httpStatus = 0
    let falhou = ''
    try {
      const resposta = $http.send({
        url: FIELD_CONTROL_BASE + '/employees?limit=1',
        method: 'GET',
        headers: {
          'X-Api-Key': novaChave,
          'User-Agent': cfg.user_agent || USER_AGENT_PADRAO,
          Accept: 'application/json',
        },
        timeout: 20,
      })
      httpStatus = resposta.statusCode
      if (resposta.statusCode >= 400) {
        falhou = 'A API do Field Control rejeitou a chave (HTTP ' + resposta.statusCode + ').'
      }
    } catch (err) {
      falhou = 'Não foi possível validar a chave na API do Field Control: ' + String(err)
    }
    if (falhou) {
      throw new BadRequestError(
        falhou + (httpStatus ? ' (HTTP ' + httpStatus + ')' : '') + ' Nada foi salvo.',
      )
    }
    registro.set('valor', novaChave)
  }

  registro.set('config', JSON.stringify(cfg))
  APP.save(registro)

  const conectado = Boolean(registro.getString('valor') || '')
  e.json(200, {
    conectado,
    user_agent: cfg.user_agent || USER_AGENT_PADRAO,
    intervalo_segundos: Number(cfg.intervalo_segundos) || 30,
  })
})

// ---------- Preferências sem tocar na chave ----------
// PATCH /backend/v1/fieldcontrol/config
routerAdd('PATCH', '/backend/v1/fieldcontrol/config', (e) => {
  const APP = e.app
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const dados = e.requestInfo().body

  let registro = null
  try {
    registro = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
  } catch (_) {
    registro = null
  }

  let cfg = {}
  if (registro) {
    try {
      const parsed = JSON.parse(registro.getString('config') || '{}')
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
  } else {
    const col = APP.findCollectionByNameOrId('configuracoes')
    registro = new Record(col)
    registro.set('chave', 'field_control_api')
  }

  if (dados.user_agent !== undefined) cfg.user_agent = String(dados.user_agent || '').trim()
  if (dados.intervalo_segundos !== undefined)
    cfg.intervalo_segundos = Number(dados.intervalo_segundos) || 30
  if (dados.sync_ativo !== undefined) cfg.sync_ativo = Boolean(dados.sync_ativo)
  if (dados.intervalo_minutos !== undefined)
    cfg.intervalo_minutos = Number(dados.intervalo_minutos) || 0

  registro.set('config', JSON.stringify(cfg))
  APP.save(registro)

  const conectado = Boolean(registro.getString('valor') || '')
  e.json(200, {
    conectado,
    user_agent: cfg.user_agent || USER_AGENT_PADRAO,
    intervalo_segundos: Number(cfg.intervalo_segundos) || 30,
    sync_ativo: cfg.sync_ativo !== false,
    intervalo_minutos: Number(cfg.intervalo_minutos) || 0,
  })
})

// ---------- Sincronização real ----------
// POST /backend/v1/fieldcontrol/sync
// GET /tasks do dia na API do Field Control e UPSERT por id_externo nas
// coleções normalizadas, com proteção de timestamps. Registra sync_logs.
// TODO o motor (helpers incluídos) fica INLINE no callback: na JSVM do
// PocketBase, declarações de topo de arquivo não são visíveis nos callbacks.
routerAdd('POST', '/backend/v1/fieldcontrol/sync', (e) => {
  const APP = e.app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const AGORA = new Date().toISOString()

  // ---------- helpers inline ----------
  const tsDe = (raw) => {
    if (!raw) return 0
    const num = Number(raw)
    if (!isNaN(num) && num > 1000000000) return num < 10000000000 ? num : Math.floor(num / 1000)
    const ts = Date.parse(String(raw))
    return isNaN(ts) ? 0 : Math.floor(ts / 1000)
  }
  const limpar = (v) => String(v ?? '').replace(/"/g, '')
  const iniciaisDe = (nome) =>
    String(nome || '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('')

  const upsertTecnico = (idExterno, nome, cargo) => {
    if (!idExterno) return null
    let t = null
    try {
      t = APP.findFirstRecordByFilter('tecnicos', 'id_externo = "' + limpar(idExterno) + '"')
    } catch (_) {
      t = null
    }
    if (t) {
      if (nome) t.set('nome', nome)
      if (!t.getString('iniciais')) t.set('iniciais', iniciaisDe(nome))
      APP.save(t)
      return t
    }
    try {
      const col = APP.findCollectionByNameOrId('tecnicos')
      t = new Record(col)
      t.set('id_externo', String(idExterno))
      t.set('nome', nome || 'Técnico ' + idExterno)
      t.set('iniciais', iniciaisDe(nome))
      t.set('cargo', cargo || 'Técnico de Campo')
      t.set('jornada_horas', 8)
      t.set('ativo', true)
      APP.save(t)
      return t
    } catch (_) {
      return null
    }
  }

  const upsertOrdem = (item, origem) => {
    const idExterno = String(item.id ?? item.taskId ?? '')
    if (!idExterno) return false

    const tecRaw = item.technician ?? (Array.isArray(item.technicians) ? item.technicians[0] : null)
    const tec = tecRaw && typeof tecRaw === 'object' ? tecRaw : null
    let tecnicoId = ''
    if (tec && (tec.id || tec.name)) {
      const regTec = upsertTecnico(String(tec.id ?? ''), String(tec.name ?? ''), '')
      tecnicoId = regTec ? regTec.id : ''
    } else if (item.technicianId) {
      const regTec = upsertTecnico(String(item.technicianId), '', '')
      tecnicoId = regTec ? regTec.id : ''
    }

    const tsOrigem = tsDe(item.updatedAt ?? item.modifiedTs ?? item.dateUpdate ?? null)
    const agora = new Date().toISOString()

    let existente = null
    try {
      existente = APP.findFirstRecordByFilter(
        'ordens_servico',
        'id_externo = "' + limpar(idExterno) + '"',
      )
    } catch (_) {
      existente = null
    }

    const aplicar = (alvo) => {
      if (tecnicoId) alvo.set('tecnico', tecnicoId)
      if (item.number) alvo.set('numero', String(item.number))
      alvo.set('cliente', String((item.customer && item.customer.name) ?? item.customer ?? '—'))
      alvo.set('categoria', String(item.typeName ?? item.type ?? ''))
      alvo.set('status', String(item.statusName ?? item.status ?? ''))
      const data = String(item.dateAdd ?? '').slice(0, 10)
      if (data) alvo.set('data', data)
      alvo.set('hora_inicio', String(item.dateAdd ?? '').slice(11, 16) || '08:00')
      alvo.set('duracao_estimada_horas', Number(item.minutes ?? 0) / 60)
      alvo.set('endereco', String(item.address ?? '—'))
      alvo.set('latitude', Number(item.latitude ?? 0) || 0)
      alvo.set('longitude', Number(item.longitude ?? 0) || 0)
      alvo.set('origem_ultima_atualizacao', origem)
      alvo.set('atualizado_em_origem', tsOrigem ? new Date(tsOrigem * 1000).toISOString() : agora)
      alvo.set('atualizado_em_local', agora)
      APP.save(alvo)
    }

    if (existente) {
      // Proteção de conflito: não sobrescrever registro local mais recente.
      const tsLocal = Date.parse(existente.getString('atualizado_em_origem') || '') / 1000 || 0
      if (tsOrigem && tsLocal && tsLocal > tsOrigem) return false
      aplicar(existente)
      return true
    }

    const col = APP.findCollectionByNameOrId('ordens_servico')
    const nova = new Record(col)
    nova.set('id_externo', idExterno)
    nova.set('numero', String(item.number ?? ''))
    aplicar(nova)
    return true
  }

  // ---------- execução ----------
  let chave = ''
  let cfg = {}
  try {
    const registro = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    chave = registro.getString('valor') || ''
    const parsed = JSON.parse(registro.getString('config') || '{}')
    if (parsed && typeof parsed === 'object') cfg = parsed
  } catch (_) {}

  if (!chave) {
    e.json(400, { ok: false, erro: 'Nenhuma chave de API configurada.' })
    return
  }

  let statusHttp = 0
  let registros = 0
  let erro = ''

  try {
    const hoje = AGORA.slice(0, 10)
    const resposta = $http.send({
      url: BASE + '/tasks?dateAddBetween=' + hoje + '_' + hoje + '&limit=100',
      method: 'GET',
      headers: {
        'X-Api-Key': chave,
        'User-Agent': cfg.user_agent || USER_AGENT_PADRAO,
        Accept: 'application/json',
      },
      timeout: 30,
    })
    statusHttp = resposta.statusCode
    if (resposta.statusCode >= 400) {
      throw new Error('A API do Field Control respondeu HTTP ' + resposta.statusCode)
    }
    let itens = []
    try {
      const corpo = JSON.parse(resposta.raw)
      itens = Array.isArray(corpo) ? corpo : corpo.data || []
    } catch (_) {
      itens = []
    }
    for (const item of itens) {
      try {
        if (upsertOrdem(item, 'api')) registros++
      } catch (_) {}
    }
  } catch (err) {
    erro = String(err && err.message ? err.message : err)
  }

  // Registro operacional em sync_logs (rotação de 30 dias em outra execução).
  try {
    const col = APP.findCollectionByNameOrId('sync_logs')
    const r = new Record(col)
    r.set('tipo', 'api_sync')
    r.set('status_http', statusHttp)
    r.set('registros', registros)
    r.set('sucesso', !erro)
    r.set('ultimo_erro', erro.slice(0, 480))
    r.set('detalhe', { sincronizado_em: AGORA, origem: 'manual_ou_reconciliacao' })
    APP.save(r)
  } catch (_) {}

  // Marca o momento do último sync na config (sem tocar na chave).
  if (!erro) {
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      let atual = {}
      try {
        const p = JSON.parse(reg.getString('config') || '{}')
        if (p && typeof p === 'object') atual = p
      } catch (_) {}
      atual.ultimo_sync = AGORA
      reg.set('config', JSON.stringify(atual))
      APP.save(reg)
    } catch (_) {}
  }

  e.json(erro ? 502 : 200, {
    ok: !erro,
    registros,
    status_http: statusHttp,
    erro,
    sincronizado_em: AGORA,
  })
})

// ---------- Configuração do Webhook (segredo + toggles) ----------
// POST /backend/v1/fieldcontrol/webhook-config
// Body: { segredo?, webhook_ativo?, url_externa?, webhook_externa_ativa?, token_externo? }
// O segredo vai ao campo 'valor' (oculto via API pública); o resto em 'config'.
routerAdd('POST', '/backend/v1/fieldcontrol/webhook-config', (e) => {
  const APP = e.app
  const dados = e.requestInfo().body

  let registro = null
  try {
    registro = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
  } catch (_) {
    registro = null
  }

  let cfg = {}
  if (registro) {
    try {
      const parsed = JSON.parse(registro.getString('config') || '{}')
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
  }

  if (registro === null) {
    const col = APP.findCollectionByNameOrId('configuracoes')
    registro = new Record(col)
    registro.set('chave', 'field_control_webhook')
  }

  // Segredo: só sobrescreve quando o usuário digitou algo novo (mascarado no frontend).
  const segredo = String(dados.segredo ?? '').trim()
  if (segredo) registro.set('valor', segredo)

  if (dados.webhook_ativo !== undefined) cfg.webhook_ativo = Boolean(dados.webhook_ativo)
  if (dados.url_externa !== undefined) cfg.url_externa = String(dados.url_externa || '').trim()
  if (dados.webhook_externa_ativa !== undefined)
    cfg.webhook_externa_ativa = Boolean(dados.webhook_externa_ativa)
  if (dados.token_externo !== undefined)
    cfg.token_externo = String(dados.token_externo || '').trim()

  registro.set('config', JSON.stringify(cfg))
  APP.save(registro)

  e.json(200, {
    ok: true,
    webhook: {
      tem_segredo: Boolean(registro.getString('valor') || ''),
      ativo: cfg.webhook_ativo !== false,
      url_externa: cfg.url_externa || '',
      webhook_externa_ativa: cfg.webhook_externa_ativa === true,
      tem_token_externo: Boolean(String(cfg.token_externo || '').trim()),
    },
  })
})

// ---------- Metas da equipe (horas/dia por categoria) ----------
routerAdd('GET', '/backend/v1/fieldcontrol/metas', (e) => {
  const PADRAO = {
    Instalação: 4,
    Reparo: 4,
    'Chamado de Urgência': 2,
    'Manutenção Preventiva': 4,
  }
  const salvos = {}
  try {
    const registros = e.app.findRecordsByFilter('metas_capacidade', '', '', 50, 0)
    for (const r of registros) salvos[r.getString('categoria')] = r.getFloat('meta_horas_dia')
  } catch (_) {}

  const metas = []
  for (const cat of Object.keys(PADRAO)) {
    metas.push({
      categoria: cat,
      meta_horas_dia: salvos[cat] !== undefined ? salvos[cat] : PADRAO[cat],
      padrao: salvos[cat] === undefined,
    })
  }
  e.json(200, { metas })
})

routerAdd('POST', '/backend/v1/fieldcontrol/metas', (e) => {
  const APP = e.app
  const lista = Array.isArray(e.requestInfo().body.metas) ? e.requestInfo().body.metas : []
  if (!lista.length) throw new BadRequestError('Nenhuma meta informada.')

  const salvas = []
  for (const item of lista) {
    const categoria = String(item.categoria || '').trim()
    const horas = Number(item.meta_horas_dia)
    if (!categoria || isNaN(horas) || horas < 0 || horas > 24) continue
    let registro = null
    try {
      registro = APP.findFirstRecordByFilter(
        'metas_capacidade',
        'categoria = "' + categoria.replace(/"/g, '') + '"',
      )
    } catch (_) {
      registro = null
    }
    if (!registro) {
      const col = APP.findCollectionByNameOrId('metas_capacidade')
      registro = new Record(col)
      registro.set('categoria', categoria)
    }
    registro.set('meta_horas_dia', horas)
    APP.save(registro)
    salvas.push({ categoria, meta_horas_dia: horas })
  }
  if (!salvas.length) throw new BadRequestError('Nenhuma meta válida para salvar.')
  e.json(200, { ok: true, metas: salvas })
})

// ---------- Logs de integração ----------
routerAdd('GET', '/backend/v1/fieldcontrol/logs', (e) => {
  const APP = e.app
  const limite = Math.min(Number(e.request.url.query().get('limit')) || 30, 100)

  const sincronizacoes = []
  try {
    const logs = APP.findRecordsByFilter('sync_logs', '', '-created', limite, 0)
    for (const l of logs) {
      sincronizacoes.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo: l.getString('tipo'),
        status_http: l.getInt('status_http'),
        registros: l.getInt('registros'),
        sucesso: l.getBool('sucesso'),
        ultimo_erro: l.getString('ultimo_erro') || null,
      })
    }
  } catch (_) {}

  const eventos = []
  try {
    const logs = APP.findRecordsByFilter('webhook_logs', '', '-created', limite, 0)
    for (const l of logs) {
      let bruto = null
      try {
        bruto = JSON.parse(l.getString('payload_bruto') || 'null')
      } catch (_) {
        bruto = null
      }
      eventos.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo_evento: l.getString('tipo_evento'),
        status_processamento: l.getString('status_processamento'),
        acao_tomada: l.getString('acao_tomada'),
        id_externo: l.getString('id_externo'),
        payload_bruto: bruto,
      })
    }
  } catch (_) {}

  e.json(200, { sincronizacoes, webhook: eventos })
})

// ---------- Proxy genérico (preservado) ----------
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

// ---------- Reconciliação periódica pela API ----------
// Roda a cada 5 minutos e respeita o intervalo configurado (manual = não roda;
// 5/15/30 minutos = roda quando a última sincronização bem-sucedida estiver
// mais antiga que o intervalo). Recupera eventos do webhook que falharam.
cronAdd('reconciliacao_fieldcontrol', '*/5 * * * *', () => {
  const APP = $app
  try {
    let cfg = {}
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      const parsed = JSON.parse(reg.getString('config') || '{}')
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}

    if (cfg.sync_ativo === false) return
    const intervaloMin = Number(cfg.intervalo_minutos) || 0
    if (intervaloMin <= 0) return // manual

    let ultimo = 0
    try {
      const logs = APP.findRecordsByFilter('sync_logs', 'sucesso = true', '-created', 1, 0)
      if (logs.length) ultimo = Date.parse(logs[0].getString('created') || '') / 1000 || 0
    } catch (_) {}
    const agoraSec = Date.now() / 1000
    if (ultimo && agoraSec - ultimo < intervaloMin * 60 - 30) return

    const base = ($os.getenv('PB_INSTANCE_URL') || 'http://127.0.0.1:8090').replace(/\/$/, '')
    $http.send({
      url: base + '/backend/v1/fieldcontrol/sync',
      method: 'POST',
      timeout: 90,
    })
  } catch (_) {}
})
