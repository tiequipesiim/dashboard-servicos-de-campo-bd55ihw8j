//
// Field Control — integração híbrida (API REST + Webhook). Proxy server-side.
//
// Rotas (contrato consumido por src/services/integracaoHibrida.ts):
//   GET   /backend/v1/fieldcontrol/status
//   PATCH /backend/v1/fieldcontrol/config          (preferências, sem tocar na chave)
//   POST  /backend/v1/fieldcontrol/config          (chave validada na API antes de salvar)
//   POST  /backend/v1/fieldcontrol/sync
//   POST  /backend/v1/fieldcontrol/webhook-config
//   GET   /backend/v1/fieldcontrol/metas           → { metas: [...] }
//   POST  /backend/v1/fieldcontrol/metas
//   GET   /backend/v1/fieldcontrol/logs            → { sincronizacoes: [...], webhook: [...] }
//
// REGRAS DA JSVM: ZERO declarações fora dos callbacks — no nível raiz deste
// arquivo só existem chamadas routerAdd. Nada de function/const/let/var no
// topo, nem URLs nem helpers (pool de VMs já quebrou deploys). $os.sleep não
// existe: em HTTP 429 usa-se apenas o sleep(ms) GLOBAL, e somente se
// Retry-After <= 2s (máx. sleep(2000)).
//
// Regra permanente: a chave de API nunca é devolvida ao frontend (sempre
// mascarada — nem em GET, nem em erros).
//

routerAdd('GET', '/backend/v1/fieldcontrol/status', (e) => {
  const APP = e.app
  let conectado = false
  let ua = 'KanbanFieldControl/1.0'
  let intervalo = 30
  let temChave = false
  let ultimoSync = null
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    temChave = String(reg.getString('valor') || '').length > 0
    const cfg = JSON.parse(reg.getString('config') || '{}')
    conectado = temChave
    ua = String(cfg.user_agent || 'KanbanFieldControl/1.0')
    intervalo = Number(cfg.intervalo_segundos) || 30
  } catch (_) {}
  try {
    const logs = APP.findRecordsByFilter('sync_logs', 'tipo = "resumo"', '-created', 1, 0)
    if (logs.length > 0) {
      const l = logs[0]
      ultimoSync = {
        data_hora: l.getString('created'),
        status_http: l.getInt('status_http'),
        registros: l.getInt('registros'),
        sucesso: l.getBool('sucesso'),
        ultimo_erro: l.getString('ultimo_erro') || null,
      }
    }
  } catch (_) {}
  let whUrl = null
  let whAtivo = true
  let temSegredo = false
  let externaAtiva = false
  let temUrlExterna = false
  let ultimoEvento = null
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    const cfg = JSON.parse(reg.getString('config') || '{}')
    whAtivo = cfg.webhook_ativo !== false
    temSegredo = Boolean(
      String(cfg.usuario_wh || '').trim().length > 0 ||
      String(cfg.senha_wh || '').trim().length > 0,
    )
    externaAtiva = Boolean(cfg.webhook_externa_ativa)
    temUrlExterna = Boolean(String(cfg.url_externa || '').trim())
    ultimoEvento = cfg.ultimo_evento || null
  } catch (_) {}
  try {
    const basePublica = $os.getenv('FIELD_CONTROL_WEBHOOK_BASE_URL')
    if (basePublica) {
      whUrl = String(basePublica).replace(/\/+$/, '') + '/backend/v1/fieldcontrol/webhook'
    }
  } catch (_) {}
  e.json(200, {
    conectado: conectado,
    user_agent: ua,
    intervalo_segundos: intervalo,
    sync_ativo: true,
    intervalo_minutos: intervalo,
    ultimo_sync: ultimoSync,
    webhook: {
      url: whUrl,
      tem_segredo: temSegredo,
      ativo: whAtivo,
      webhook_externa_ativa: externaAtiva,
      tem_url_externa: temUrlExterna,
      ultimo_evento: ultimoEvento,
    },
  })
})

routerAdd('GET', '/backend/v1/fieldcontrol/config', (e) => {
  const APP = e.app
  let cfg = {}
  let temChave = false
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    temChave = String(reg.getString('valor') || '').length > 0
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}
  e.json(200, {
    api_key: '',
    tem_chave: temChave,
    user_agent: String(cfg.user_agent || 'KanbanFieldControl/1.0'),
    intervalo_segundos: Number(cfg.intervalo_segundos) || 30,
    sincronizacao_automatica: cfg.sincronizacao_automatica !== false,
    intervalo_minutos: Number(cfg.intervalo_minutos) || 30,
    sync_ativo: cfg.sync_ativo !== false,
  })
})

routerAdd('PATCH', '/backend/v1/fieldcontrol/config', (e) => {
  const APP = e.app
  let body = {}
  try {
    body = JSON.parse(String(e.request.body || '{}'))
  } catch (_) {
    body = {}
  }
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    let cfg = {}
    try {
      cfg = JSON.parse(reg.getString('config') || '{}')
    } catch (_) {
      cfg = {}
    }
    if (body.sync_ativo !== undefined) cfg.sync_ativo = Boolean(body.sync_ativo)
    if (body.intervalo_minutos !== undefined)
      cfg.intervalo_minutos = Math.max(0, Number(body.intervalo_minutos) || 0)
    if (body.sincronizacao_automatica !== undefined)
      cfg.sincronizacao_automatica = Boolean(body.sincronizacao_automatica)
    reg.set('config', JSON.stringify(cfg))
    APP.save(reg)
    e.json(200, { ok: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: 'Não foi possível salvar as preferências: ' + String(erro) })
  }
})

routerAdd('POST', '/backend/v1/fieldcontrol/config', (e) => {
  const APP = e.app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  let body = {}
  try {
    body = JSON.parse(String(e.request.body || '{}'))
  } catch (_) {
    body = {}
  }
  const novaChave = String(
    body.api_key === undefined || body.api_key === null ? '' : body.api_key,
  ).trim()
  const userAgent = String(body.user_agent || USER_AGENT_PADRAO).trim() || USER_AGENT_PADRAO
  const intervaloSegundos = Number(body.intervalo_segundos) || 30
  let temChave = false
  let cfg = {}
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    temChave = String(reg.getString('valor') || '').length > 0
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}
  if (!novaChave) {
    if (!temChave) {
      e.json(400, { ok: false, erro: 'Chave de API não configurada.' })
      return
    }
    cfg.user_agent = userAgent
    cfg.intervalo_segundos = intervaloSegundos
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      reg.set('config', JSON.stringify(cfg))
      APP.save(reg)
      e.json(200, { ok: true, conectado: true })
    } catch (erro) {
      e.json(500, { ok: false, erro: String(erro) })
    }
    return
  }
  let statusHttpValidacao = 0
  let erroValidacao = ''
  try {
    const resposta = $http.send({
      url: BASE + '/employees?limit=1',
      method: 'GET',
      headers: {
        'X-Api-Key': novaChave,
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
      timeout: 30,
    })
    statusHttpValidacao = resposta.statusCode
    if (statusHttpValidacao >= 400) {
      erroValidacao = resposta.raw ? String(resposta.raw).slice(0, 300) : 'erro HTTP'
    }
  } catch (erro) {
    erroValidacao = String(erro)
  }
  if (statusHttpValidacao !== 200) {
    e.json(400, {
      ok: false,
      erro:
        erroValidacao ||
        'Chave inválida (HTTP ' +
          statusHttpValidacao +
          ' na validação com a API do Field Control).',
    })
    return
  }
  try {
    let reg = null
    try {
      reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    } catch (_) {
      reg = null
    }
    if (!reg) {
      const col = APP.findCollectionByNameOrId('configuracoes')
      reg = new Record(col)
      reg.set('chave', 'field_control_api')
    }
    reg.set('valor', novaChave)
    cfg.user_agent = userAgent
    cfg.intervalo_segundos = intervaloSegundos
    reg.set('config', JSON.stringify(cfg))
    APP.save(reg)
    e.json(200, { ok: true, conectado: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

routerAdd('POST', '/backend/v1/fieldcontrol/sync', (e) => {
  const APP = e.app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  let CHAVE_SYNC = ''
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    CHAVE_SYNC = String(reg.getString('valor') || '')
  } catch (_) {}
  const CAB = () => {
    return {
      'X-Api-Key': CHAVE_SYNC,
      'User-Agent': 'KanbanFieldControl/1.0',
      Accept: 'application/json',
    }
  }
  if (!CHAVE_SYNC) {
    e.json(400, { ok: false, erro: 'Chave de API não configurada.' })
    return
  }

  const gravarLog = (endpoint, statusHttp, bruto, gravados, erroMsg, amostra) => {
    try {
      const col = APP.findCollectionByNameOrId('sync_logs')
      const r = new Record(col)
      r.set('tipo', 'endpoint: ' + String(endpoint || '').slice(0, 30))
      r.set('status_http', Number(statusHttp) || 0)
      r.set('registros', Number(gravados) || 0)
      r.set('sucesso', Number(statusHttp) >= 200 && Number(statusHttp) < 300 && !erroMsg)
      r.set('ultimo_erro', String(erroMsg || '').slice(0, 500))
      r.set(
        'detalhe',
        JSON.stringify({
          endpoint: String(endpoint || ''),
          status_http: Number(statusHttp) || 0,
          recebidos: Number(bruto) || 0,
          gravados: Number(gravados) || 0,
          amostra: String(amostra || '').slice(0, 1200),
        }).slice(0, 19000),
      )
      APP.save(r)
    } catch (_) {}
  }

  const buscarPaginado = (endpoint) => {
    let todos = []
    let statusFinal = 0
    let erroMsg = ''
    let amostra = ''
    let offset = 0
    let repetiu429 = false
    let retryInformado = null
    while (offset < 20 * 100) {
      let resposta = null
      try {
        resposta = $http.send({
          url:
            BASE +
            endpoint +
            (endpoint.indexOf('?') >= 0 ? '&' : '?') +
            'limit=100&offset=' +
            offset,
          method: 'GET',
          headers: CAB(),
          timeout: 30,
        })
      } catch (erro) {
        statusFinal = 0
        erroMsg = 'Falha de rede: ' + String(erro)
        break
      }
      statusFinal = resposta.statusCode
      if (statusFinal === 429) {
        let espera = 2
        try {
          espera = Number(resposta.headers['Retry-After']) || 2
        } catch (_) {}
        retryInformado = espera
        if (espera <= 2 && !repetiu429) {
          repetiu429 = true
          try {
            sleep(Math.min(Math.max(espera, 0), 2) * 1000)
          } catch (_) {}
          try {
            resposta = $http.send({
              url:
                BASE +
                endpoint +
                (endpoint.indexOf('?') >= 0 ? '&' : '?') +
                'limit=100&offset=' +
                offset,
              method: 'GET',
              headers: CAB(),
              timeout: 30,
            })
            statusFinal = resposta.statusCode
          } catch (erro2) {
            erroMsg = 'Falha de rede após 429: ' + String(erro2)
            break
          }
          if (statusFinal === 429) {
            erroMsg =
              'Limite de requisições (429) persistente — Retry-After ' +
              espera +
              's; paginação interrompida mantendo os registros já salvos'
            break
          }
        } else {
          erroMsg =
            'Limite de requisições (429) — Retry-After ' +
            espera +
            's acima do limite de espera (2s); paginação interrompida mantendo os registros já salvos'
          break
        }
      }
      if (statusFinal < 200 || statusFinal >= 300) {
        erroMsg = 'HTTP ' + statusFinal + ': ' + String(resposta.raw || '').slice(0, 200)
        break
      }
      let dados = null
      try {
        dados = JSON.parse(resposta.raw)
      } catch (erroParse) {
        erroMsg = 'JSON inválido: ' + String(erroParse)
        break
      }
      let itens = []
      if (Array.isArray(dados)) itens = dados
      else if (dados && Array.isArray(dados.items)) itens = dados.items
      else if (dados && Array.isArray(dados.data)) itens = dados.data
      else if (dados && Array.isArray(dados.results)) itens = dados.results
      else if (dados && dados.items && typeof dados.items === 'object') itens = [dados.items]
      if (amostra === '' && itens.length > 0) amostra = JSON.stringify(itens[0]).slice(0, 1200)
      todos = todos.concat(itens)
      if (itens.length < 100) break
      offset += 100
    }
    return {
      itens: todos,
      erro: erroMsg,
      statusHttp: statusFinal,
      amostra: amostra,
      retryAfter: retryInformado,
    }
  }

  // ---------- 1. Ordens de serviço (GET /orders, paginado) ----------
  let ordensNovas = 0
  let ordensAtualizadas = 0
  let ordensProtegidas = 0
  const rOrdens = buscarPaginado('/orders')
  gravarLog(
    '/orders',
    rOrdens.statusHttp,
    rOrdens.itens.length,
    0,
    rOrdens.erro,
    rOrdens.amostra || (rOrdens.retryAfter ? 'retry_after=' + rOrdens.retryAfter + 's' : ''),
  )
  if (rOrdens.erro === '') {
    for (const item of rOrdens.itens) {
      const idExterno = String(item.id === undefined || item.id === null ? '' : item.id)
      if (!idExterno) continue
      let existente = null
      try {
        existente = APP.findFirstRecordByFilter(
          'ordens_servico',
          'id_externo = "' + idExterno.replace(/"/g, '') + '"',
        )
      } catch (_) {
        existente = null
      }
      let tsOrigem = 0
      try {
        const brutoTs = item.updatedAt === undefined ? item.createdAt : item.updatedAt
        if (brutoTs) {
          const num = Number(brutoTs)
          if (!isNaN(num) && num > 1000000000) {
            tsOrigem = num < 10000000000 ? num : Math.floor(num / 1000)
          } else {
            const ts = Date.parse(String(brutoTs))
            if (!isNaN(ts)) tsOrigem = Math.floor(ts / 1000)
          }
        }
      } catch (_) {}
      const aplicar = (alvo, criando) => {
        alvo.set('id_externo', idExterno)
        alvo.set('numero', String(item.identifier === undefined ? '' : item.identifier))
        const nomeCliente =
          item.customer && item.customer.name
            ? String(item.customer.name)
            : String(item.description === undefined ? '' : item.description)
        alvo.set('cliente', (nomeCliente || '—').slice(0, 200))
        alvo.set(
          'categoria',
          String(item.service && item.service.name ? item.service.name : '').slice(0, 80),
        )
        alvo.set('status', String(item.status === undefined ? '' : item.status).slice(0, 40))
        const end = item.address === undefined ? null : item.address
        if (end && typeof end === 'object') {
          const partes = [
            String(end.street === undefined ? '' : end.street),
            String(end.number === undefined ? '' : end.number),
            String(end.city === undefined ? '' : end.city),
          ].filter((p) => {
            return p
          })
          if (partes.length) alvo.set('endereco', partes.join(', ').slice(0, 500))
          if (end.coords && typeof end.coords === 'object') {
            alvo.set(
              'latitude',
              Number(end.coords.latitude === undefined ? 0 : end.coords.latitude) || 0,
            )
            alvo.set(
              'longitude',
              Number(end.coords.longitude === undefined ? 0 : end.coords.longitude) || 0,
            )
          }
        }
        alvo.set('origem_ultima_atualizacao', 'api_rest')
        alvo.set(
          'atualizado_em_origem',
          tsOrigem ? new Date(tsOrigem * 1000).toISOString() : new Date().toISOString(),
        )
        alvo.set('atualizado_em_local', new Date().toISOString())
        if (criando) {
          alvo.set('data', String(item.createdAt === undefined ? '' : item.createdAt).slice(0, 10))
        }
        APP.save(alvo)
      }
      if (existente) {
        let tsLocal = 0
        try {
          tsLocal = Date.parse(existente.getString('atualizado_em_origem') || '') / 1000 || 0
        } catch (_) {}
        if (tsOrigem && tsLocal && tsLocal > tsOrigem) {
          ordensProtegidas++
          continue
        }
        try {
          aplicar(existente, false)
          ordensAtualizadas++
        } catch (_) {}
      } else {
        try {
          const colOs = APP.findCollectionByNameOrId('ordens_servico')
          const nova = new Record(colOs)
          aplicar(nova, true)
          ordensNovas++
        } catch (_) {}
      }
    }
  }
  // Corrige o log de /orders com a contagem real gravada.
  try {
    const colLog = APP.findCollectionByNameOrId('sync_logs')
    const logs = APP.findRecordsByFilter(
      'sync_logs',
      'tipo = "endpoint: /orders"',
      '-created',
      1,
      0,
    )
    if (logs.length > 0) {
      const l = logs[0]
      l.set('registros', ordensNovas + ordensAtualizadas)
      APP.save(l)
    }
  } catch (_) {}

  // ---------- 2. Colaboradores (GET /employees, paginado) ----------
  let tecnicosNovos = 0
  let tecnicosAtualizados = 0
  const rEmp = buscarPaginado('/employees')
  if (rEmp.erro === '') {
    for (const emp of rEmp.itens) {
      const idExterno = String(emp.id === undefined || emp.id === null ? '' : emp.id)
      if (!idExterno) continue
      let existente = null
      try {
        existente = APP.findFirstRecordByFilter(
          'tecnicos',
          'id_externo = "' + idExterno.replace(/"/g, '') + '"',
        )
      } catch (_) {
        existente = null
      }
      const ativo = emp.isActive === undefined ? true : Boolean(emp.isActive)
      const iniciais = String(emp.name === undefined ? '' : emp.name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => {
          return p[0] === undefined ? '' : String(p[0]).toUpperCase()
        })
        .join('')
      if (existente) {
        try {
          existente.set(
            'nome',
            String(emp.name === undefined ? existente.getString('nome') : emp.name),
          )
          existente.set('ativo', ativo)
          APP.save(existente)
          tecnicosAtualizados++
        } catch (_) {}
      } else {
        try {
          const colTec = APP.findCollectionByNameOrId('tecnicos')
          const novo = new Record(colTec)
          novo.set('id_externo', idExterno)
          novo.set(
            'nome',
            String(
              emp.name === undefined || emp.name === null || emp.name === ''
                ? 'Técnico ' + idExterno
                : emp.name,
            ),
          )
          novo.set('iniciais', iniciais)
          novo.set('cargo', 'Técnico de Campo')
          novo.set('jornada_horas', 8)
          novo.set('ativo', ativo)
          APP.save(novo)
          tecnicosNovos++
        } catch (_) {}
      }
    }
  }
  gravarLog(
    '/employees',
    rEmp.statusHttp,
    rEmp.itens.length,
    tecnicosNovos + tecnicosAtualizados,
    rEmp.erro,
    rEmp.amostra || (rEmp.retryAfter ? 'retry_after=' + rEmp.retryAfter + 's' : ''),
  )

  // ---------- 3. Atividades (GET /tasks, paginado) ----------
  let atividadesAplicadas = 0
  const rTasks = buscarPaginado('/tasks')
  if (rTasks.erro === '') {
    for (const task of rTasks.itens) {
      const idOrdemExt = String(task.order && task.order.id ? task.order.id : '')
      if (!idOrdemExt) continue
      let ordem = null
      try {
        ordem = APP.findFirstRecordByFilter(
          'ordens_servico',
          'id_externo = "' + idOrdemExt.replace(/"/g, '') + '"',
        )
      } catch (_) {
        ordem = null
      }
      if (!ordem) continue
      try {
        const statusAtividade = String(task.status === undefined ? '' : task.status)
        if (statusAtividade) ordem.set('status', statusAtividade.slice(0, 40))
        const sched =
          task.scheduling && typeof task.scheduling === 'object' ? task.scheduling : null
        if (sched && sched.date) {
          ordem.set('data', String(sched.date).slice(0, 10))
          if (sched.time) ordem.set('hora_inicio', String(sched.time).slice(0, 8))
        }
        const durMin = Number(task.duration === undefined ? 0 : task.duration) || 0
        if (durMin > 0) ordem.set('duracao_estimada_horas', Math.min(24, durMin / 60))
        ordem.set('origem_ultima_atualizacao', 'api_rest')
        ordem.set('atualizado_em_local', new Date().toISOString())
        const empId = String(task.employee && task.employee.id ? task.employee.id : '')
        if (empId) {
          let tec = null
          try {
            tec = APP.findFirstRecordByFilter(
              'tecnicos',
              'id_externo = "' + empId.replace(/"/g, '') + '"',
            )
          } catch (_) {
            tec = null
          }
          if (tec) ordem.set('tecnico', tec.id)
        }
        APP.save(ordem)
        atividadesAplicadas++
      } catch (_) {}
    }
  }
  gravarLog(
    '/tasks',
    rTasks.statusHttp,
    rTasks.itens.length,
    atividadesAplicadas,
    rTasks.erro,
    rTasks.amostra || (rTasks.retryAfter ? 'retry_after=' + rTasks.retryAfter + 's' : ''),
  )

  // ---------- 4. Localização (GET /employees/tracking, array direto) ----------
  let posicoesSalvas = 0
  let statusTracking = 0
  let amostraTracking = ''
  let erroTracking = ''
  try {
    const resposta = $http.send({
      url: BASE + '/employees/tracking',
      method: 'GET',
      headers: CAB(),
      timeout: 30,
    })
    statusTracking = resposta.statusCode
    if (statusTracking >= 200 && statusTracking < 300) {
      const dados = JSON.parse(resposta.raw)
      const lista = Array.isArray(dados) ? dados : Array.isArray(dados.items) ? dados.items : []
      if (lista.length > 0) amostraTracking = JSON.stringify(lista[0]).slice(0, 1200)
      for (const pos of lista) {
        const empId = String(pos.employee && pos.employee.id ? pos.employee.id : '')
        if (!empId) continue
        let tec = null
        try {
          tec = APP.findFirstRecordByFilter(
            'tecnicos',
            'id_externo = "' + empId.replace(/"/g, '') + '"',
          )
        } catch (_) {
          tec = null
        }
        if (!tec) continue
        try {
          const col = APP.findCollectionByNameOrId('posicoes_tecnicos')
          const novaPos = new Record(col)
          novaPos.set('tecnico', tec.id)
          const c = pos.coords === undefined ? {} : pos.coords
          novaPos.set('latitude', Number(c.latitude === undefined ? 0 : c.latitude) || 0)
          novaPos.set('longitude', Number(c.longitude === undefined ? 0 : c.longitude) || 0)
          novaPos.set(
            'timestamp_leitura',
            String(pos.timestamp === undefined ? new Date().toISOString() : pos.timestamp),
          )
          novaPos.set('origem', 'api_rest')
          APP.save(novaPos)
          posicoesSalvas++
        } catch (_) {}
      }
    } else {
      erroTracking = 'HTTP ' + statusTracking
    }
  } catch (erro) {
    erroTracking = String(erro)
  }
  gravarLog(
    '/employees/tracking',
    statusTracking,
    posicoesSalvas,
    posicoesSalvas,
    erroTracking,
    amostraTracking,
  )

  // ---------- 5. Resumo do ciclo (tipo "resumo" — lido por /status) ----------
  const totalBruto = rOrdens.itens.length + rEmp.itens.length + rTasks.itens.length
  const totalGravado =
    ordensNovas + ordensAtualizadas + tecnicosNovos + tecnicosAtualizados + posicoesSalvas
  const errosLista = [rOrdens.erro, rEmp.erro, rTasks.erro, erroTracking].filter((x) => {
    return x
  })
  try {
    const col = APP.findCollectionByNameOrId('sync_logs')
    const resumo = new Record(col)
    resumo.set('tipo', 'resumo')
    resumo.set('status_http', errosLista.length > 0 && totalGravado === 0 ? 429 : 200)
    resumo.set('registros', totalGravado)
    resumo.set('sucesso', errosLista.length === 0)
    resumo.set('ultimo_erro', String(errosLista.join('; ') || '').slice(0, 500))
    resumo.set(
      'detalhe',
      JSON.stringify({
        ordens_novas: ordensNovas,
        ordens_atualizadas: ordensAtualizadas,
        ordens_protegidas: ordensProtegidas,
        tecnicos_novos: tecnicosNovos,
        tecnicos_atualizados: tecnicosAtualizados,
        atividades_aplicadas: atividadesAplicadas,
        posicoes_salvas: posicoesSalvas,
        recebidos: {
          orders: rOrdens.itens.length,
          employees: rEmp.itens.length,
          tasks: rTasks.itens.length,
        },
        erros: errosLista,
        sincronizado_em: new Date().toISOString(),
      }).slice(0, 19000),
    )
    APP.save(resumo)
  } catch (_) {}

  e.json(200, {
    ok: errosLista.length === 0,
    registros: totalGravado,
    status_http: 200,
    erro: errosLista.join('; '),
    sincronizado_em: new Date().toISOString(),
    detalhes: {
      ordens: { novos: ordensNovas, atualizados: ordensAtualizadas, bruto: rOrdens.itens.length },
      tecnicos: {
        novos: tecnicosNovos,
        atualizados: tecnicosAtualizados,
        bruto: rEmp.itens.length,
      },
      atividades: { aplicadas: atividadesAplicadas, bruto: rTasks.itens.length },
      posicoes: posicoesSalvas,
    },
  })
})

routerAdd('POST', '/backend/v1/fieldcontrol/webhook-config', (e) => {
  const APP = e.app
  let body = {}
  try {
    body = JSON.parse(String(e.request.body || '{}'))
  } catch (_) {
    body = {}
  }
  let cfg = {}
  let reg = null
  try {
    reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {
    reg = null
  }
  if (!reg) {
    try {
      const col = APP.findCollectionByNameOrId('configuracoes')
      reg = new Record(col)
      reg.set('chave', 'field_control_webhook')
    } catch (erro) {
      e.json(500, { ok: false, erro: String(erro) })
      return
    }
  }
  if (body.webhook_ativo !== undefined) cfg.webhook_ativo = Boolean(body.webhook_ativo)
  // Credenciais Basic do webhook: "segredo" pode vir como "usuario:senha" (ou
  // só usuário). Ficam SÓ no servidor; nenhuma rota devolve esses valores.
  if (body.segredo !== undefined) {
    const segredo = String(
      body.segredo === undefined || body.segredo === null ? '' : body.segredo,
    ).trim()
    if (segredo === '') {
      cfg.usuario_wh = ''
      cfg.senha_wh = ''
    } else if (segredo.indexOf(':') >= 0) {
      cfg.usuario_wh = segredo.slice(0, segredo.indexOf(':'))
      cfg.senha_wh = segredo.slice(segredo.indexOf(':') + 1)
    } else {
      cfg.usuario_wh = segredo
    }
  }
  if (body.webhook_externa_ativa !== undefined)
    cfg.webhook_externa_ativa = Boolean(body.webhook_externa_ativa)
  if (body.url_externa !== undefined)
    cfg.url_externa = String(body.url_externa === undefined ? '' : body.url_externa).trim()
  if (body.token_externo !== undefined)
    cfg.token_externo = String(body.token_externo === undefined ? '' : body.token_externo).trim()
  try {
    reg.set('config', JSON.stringify(cfg))
    APP.save(reg)
    e.json(200, { ok: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

routerAdd('GET', '/backend/v1/fieldcontrol/metas', (e) => {
  const APP = e.app
  const lista = []
  try {
    const metas = APP.findRecordsByFilter('metas_capacidade', '', '-categoria', 100, 0)
    for (const m of metas) {
      lista.push({
        id: m.id,
        categoria: m.getString('categoria'),
        meta_horas_dia: m.getFloat('meta_horas_dia'),
        padrao: true,
      })
    }
  } catch (_) {}
  e.json(200, { metas: lista })
})

routerAdd('POST', '/backend/v1/fieldcontrol/metas', (e) => {
  const APP = e.app
  let body = {}
  try {
    body = JSON.parse(String(e.request.body || '{}'))
  } catch (_) {
    body = {}
  }
  const listaEntrada = Array.isArray(body.metas) ? body.metas : [body]
  try {
    for (const item of listaEntrada) {
      const categoria = String(item.categoria === undefined ? '' : item.categoria).trim()
      const meta = Number(item.meta_horas_dia) || 0
      if (!categoria) continue
      let existente = null
      try {
        existente = APP.findFirstRecordByFilter(
          'metas_capacidade',
          'categoria = "' + categoria.replace(/"/g, '') + '"',
        )
      } catch (_) {
        existente = null
      }
      if (existente) {
        existente.set('meta_horas_dia', meta)
        APP.save(existente)
      } else {
        const col = APP.findCollectionByNameOrId('metas_capacidade')
        const novo = new Record(col)
        novo.set('categoria', categoria)
        novo.set('meta_horas_dia', meta)
        APP.save(novo)
      }
    }
    e.json(200, { ok: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

routerAdd('GET', '/backend/v1/fieldcontrol/logs', (e) => {
  const APP = e.app
  let limite = 30
  try {
    const q = String(e.request.url.queryValue('limit') || '')
    if (Number(q) > 0) limite = Math.min(100, Number(q))
  } catch (_) {}
  const sincronizacoes = []
  const webhook = []
  try {
    const logs = APP.findRecordsByFilter('sync_logs', '', '-created', limite, 0)
    for (const l of logs) {
      let detalheBruto = l.getString('detalhe')
      let detalhe = detalheBruto
      try {
        detalhe = JSON.parse(detalheBruto)
      } catch (_) {
        detalhe = detalheBruto
      }
      sincronizacoes.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo: l.getString('tipo'),
        status_http: l.getInt('status_http'),
        registros: l.getInt('registros'),
        sucesso: l.getBool('sucesso'),
        ultimo_erro: l.getString('ultimo_erro') || null,
        detalhe: detalhe,
      })
    }
  } catch (_) {}
  try {
    const logs = APP.findRecordsByFilter('webhook_logs', '', '-created', limite, 0)
    for (const l of logs) {
      let payload = l.getString('payload_bruto')
      try {
        payload = JSON.parse(payload)
      } catch (_) {
        payload = payload
      }
      webhook.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo_evento: l.getString('tipo_evento'),
        status_processamento: l.getString('status_processamento'),
        acao_tomada: l.getString('acao_tomada'),
        id_externo: l.getString('id_externo'),
        payload_bruto: payload,
      })
    }
  } catch (_) {}
  e.json(200, { sincronizacoes: sincronizacoes, webhook: webhook })
})
