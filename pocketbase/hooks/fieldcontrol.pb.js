//
// Field Control — integração (arquitetura híbrida API REST + Webhook).
//
// Rotas (dono exclusivo destes paths) — contrato consumido por
// src/services/integracaoHibrida.ts:
//   GET   /backend/v1/fieldcontrol/status
//   PATCH /backend/v1/fieldcontrol/config          (preferências, sem tocar na chave)
//   POST  /backend/v1/fieldcontrol/config          (chave validada na API antes de salvar)
//   POST  /backend/v1/fieldcontrol/sync
//   POST  /backend/v1/fieldcontrol/webhook-config
//   GET   /backend/v1/fieldcontrol/metas           → { metas: [...] }
//   POST  /backend/v1/fieldcontrol/metas           (uma meta por chamada)
//   GET   /backend/v1/fieldcontrol/logs            → { sincronizacoes: [...], webhook: [...] }
//
// Alinhado à API oficial do Field Control (developers.fieldcontrol.com.br):
//   - Base: https://carchost.fieldcontrol.com.br, headers X-Api-Key (só no
//     servidor), User-Agent: KanbanFieldControl/1.0, Accept: application/json.
//   - Listagens paginadas: GET /orders, /tasks, /employees com limit=100 e
//     offset; resposta { items: [...], totalCount: N }, com fallback seguro
//     para array na raiz ou outra chave (data/results).
//   - Localização: GET /employees/tracking (array direto, sem paginação).
//   - Rate limit: 100 req/min. Em HTTP 429 usa o sleep(ms) global APENAS se
//     Retry-After <= 2s (máx. sleep(2000)) e repete a página 1x; Retry-After
//     maior que 2s NÃO trava a requisição: interrompe a paginação mantendo os
//     registros já salvos e registra 429 + Retry-After em sync_logs.
//   - Upsert por id_externo com proteção por timestamp: registro mais recente
//     nunca é sobrescrito por dado mais velho (webhook vs API).
//   - Regra permanente: a chave de API nunca é devolvida ao frontend.
//
// IMPORTANTE (JSVM do PocketBase v0.23+): toda a lógica fica INLINE dentro do
// callback da rota — NADA de funções/consts no topo do arquivo (escopo do
// pool de VMs já quebrou deploys antes). $os.sleep NÃO existe: usar o
// sleep(ms) global somente nas condições acima.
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
    temChave = reg.getString('valor').length > 0
    const cfg = JSON.parse(reg.getString('config') || '{}')
    conectado = Boolean(temChave)
    ua = String(cfg.user_agent || 'KanbanFieldControl/1.0')
    intervalo = Number(cfg.intervalo_segundos) || 30
  } catch (_) {}
  try {
    const logs = APP.findRecordsByFilter(
      'sync_logs',
      'endpoint = "resumo_do_ciclo"',
      '-created',
      1,
      0,
    )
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
  // Webhook (mesma resposta consolidada do /status para o frontend).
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
    if (basePublica) whUrl = basePublica.replace(/\/$/, '') + '/backend/v1/webhook/fieldcontrol'
  } catch (_) {}
  e.json(200, {
    conectado,
    user_agent: ua,
    intervalo_segundos: intervalo,
    sync_ativo: true,
    intervalo_minutos: 30,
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
    temChave = reg.getString('valor').length > 0
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}
  e.json(200, {
    api_key: '', // nunca exposta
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
  } catch (_) {}
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    let cfg = {}
    try {
      cfg = JSON.parse(reg.getString('config') || '{}')
    } catch (_) {}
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
  } catch (_) {}
  const novaChave = String(body.api_key ?? '').trim()
  const userAgent = String(body.user_agent || USER_AGENT_PADRAO).trim() || USER_AGENT_PADRAO
  const intervaloSegundos = Number(body.intervalo_segundos) || 30

  let temChave = false
  let cfg = {}
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    temChave = reg.getString('valor').length > 0
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}

  // Sem nova chave: atualiza apenas as preferências locais.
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

  // Com nova chave: valida de verdade contra a API oficial antes de salvar.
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
      const col = APP.findCollectionByNameOrId('configuracoes')
      reg = new Record(col)
      reg.set('chave', 'field_control_api')
    }
    reg.set('valor', novaChave) // fica SÓ no servidor — nunca devolvida
    reg.set(
      'config',
      JSON.stringify({ user_agent: userAgent, intervalo_segundos: intervaloSegundos }),
    )
    APP.save(reg)
    e.json(200, { ok: true, conectado: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

routerAdd('POST', '/backend/v1/fieldcontrol/sync', (e) => {
  const APP = e.app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const LIMITE_PAGINA = 100
  const MAX_PAGINAS = 20
  const MAX_LOG = 4000

  let chave = ''
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    chave = reg.getString('valor') || ''
  } catch (_) {}
  if (!chave) {
    e.json(400, { ok: false, erro: 'Chave de API não configurada.' })
    return
  }

  const agora = () => new Date().toISOString()

  const registrarLogEndpoint = (endpoint, httpStatus, bruto, gravados, erroMsg, amostra) => {
    try {
      const col = APP.findCollectionByNameOrId('sync_logs')
      const r = new Record(col)
      r.set('tipo', 'api_sync')
      r.set('endpoint', String(endpoint || ''))
      r.set('status_http', Number(httpStatus) || 0)
      r.set('registros', Number(gravados) || 0)
      r.set('registros_brutos', Number(bruto) || 0)
      r.set('sucesso', Number(httpStatus) === 200)
      r.set('ultimo_erro', String(erroMsg || '').slice(0, 500))
      r.set('detalhe', String(amostra || '').slice(0, MAX_LOG))
      APP.save(r)
    } catch (_) {}
  }

  // Busca paginada de um endpoint de listagem (orders/tasks/employees):
  // extrai a lista de res.items com fallback para array direto / outra chave.
  // Em 429: Retry-After <= 2s → sleep(ms) global 1x e repete a página;
  // Retry-After > 2s → para a paginação (mantém o que já foi salvo) e registra.
  const buscarPaginado = (endpoint, registrarLog) => {
    let todos = []
    let httpStatusFinal = 0
    let erroMsg = ''
    let amostra = ''
    let retryAfterInformado = null
    let repetiu429 = false
    let offset = 0
    while (offset < MAX_PAGINAS * LIMITE_PAGINA) {
      let resposta = null
      try {
        resposta = $http.send({
          url:
            BASE +
            endpoint +
            (endpoint.indexOf('?') >= 0 ? '&' : '?') +
            'limit=' +
            LIMITE_PAGINA +
            '&offset=' +
            offset,
          method: 'GET',
          headers: {
            'X-Api-Key': chave,
            'User-Agent': USER_AGENT_PADRAO,
            Accept: 'application/json',
          },
          timeout: 30,
        })
      } catch (erro) {
        httpStatusFinal = 0
        erroMsg = 'Falha de rede: ' + String(erro)
        break
      }
      httpStatusFinal = resposta.statusCode

      if (httpStatusFinal === 429) {
        let espera = 2
        try {
          espera = Number(resposta.headers['Retry-After']) || 2
        } catch (_) {}
        retryAfterInformado = espera
        if (espera <= 2 && !repetiu429) {
          // Espera curta: bloqueia por no máximo sleep(2000) e repete 1x.
          repetiu429 = true
          try {
            sleep(Math.min(espera, 2) * 1000)
          } catch (_) {}
          try {
            resposta = $http.send({
              url:
                BASE +
                endpoint +
                (endpoint.indexOf('?') >= 0 ? '&' : '?') +
                'limit=' +
                LIMITE_PAGINA +
                '&offset=' +
                offset,
              method: 'GET',
              headers: {
                'X-Api-Key': chave,
                'User-Agent': USER_AGENT_PADRAO,
                Accept: 'application/json',
              },
              timeout: 30,
            })
            httpStatusFinal = resposta.statusCode
          } catch (erro2) {
            erroMsg = 'Falha de rede após 429: ' + String(erro2)
            break
          }
          if (httpStatusFinal === 429) {
            erroMsg =
              'Limite de requisições (429) persistente — Retry-After ' +
              espera +
              's; ' +
              'paginação interrompida mantendo os registros já salvos'
            break
          }
        } else {
          // Retry-After > 2s: NÃO trava a requisição — para a paginação.
          erroMsg =
            'Limite de requisições (429) — Retry-After ' +
            espera +
            's acima do limite de espera ' +
            '(2s); paginação interrompida mantendo os registros já salvos'
          break
        }
      }

      if (httpStatusFinal < 200 || httpStatusFinal >= 300) {
        erroMsg = 'HTTP ' + httpStatusFinal + ': ' + String(resposta.raw || '').slice(0, 200)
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
      if (amostra === '' && itens.length > 0) amostra = JSON.stringify(itens[0]).slice(0, MAX_LOG)
      todos = todos.concat(itens)
      if (itens.length < LIMITE_PAGINA) break // última página
      offset += LIMITE_PAGINA
    }
    if (registrarLog) {
      registrarLog(endpoint, httpStatusFinal, todos.length, erroMsg, amostra, retryAfterInformado)
    }
    return { itens: todos, erro: erroMsg, httpStatus: httpStatusFinal }
  }

  // ---------- 1. Ordens de serviço (GET /orders, paginado) ----------
  let ordensNovas = 0
  let ordensAtualizadas = 0
  let ordensProtegidas = 0
  const rOrdens = buscarPaginado('/orders', (endpoint, httpStatus, total, erroMsg, amostra, ra) => {
    registrarLogEndpoint(
      endpoint,
      httpStatus,
      total,
      ordensNovas + ordensAtualizadas,
      erroMsg,
      amostra || (ra ? 'retry_after=' + ra + 's' : ''),
    )
  })
  if (rOrdens.erro === '') {
    for (const item of rOrdens.itens) {
      const idExterno = String(item.id ?? item.identifier ?? '')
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
      const tsOrigem = tsDe(item.updatedAt ?? item.createdAt ?? null)
      const aplicar = (alvo, criando) => {
        alvo.set('id_externo', idExterno)
        alvo.set('numero', String(item.identifier ?? ''))
        alvo.set(
          'cliente',
          item.customer && item.customer.name
            ? String(item.customer.name).slice(0, 120)
            : String(item.description ?? '—').slice(0, 120) || '—',
        )
        alvo.set(
          'categoria',
          String(item.service && item.service.name ? item.service.name : '').slice(0, 60),
        )
        alvo.set('status', String(item.status ?? '').slice(0, 30))
        const end = item.address ?? null
        if (end && typeof end === 'object') {
          const partes = [
            String(end.street ?? ''),
            String(end.number ?? ''),
            String(end.city ?? ''),
          ].filter((p) => p)
          if (partes.length) alvo.set('endereco', partes.join(', '))
          if (end.coords && typeof end.coords === 'object') {
            alvo.set('latitude', Number(end.coords.latitude ?? 0) || 0)
            alvo.set('longitude', Number(end.coords.longitude ?? 0) || 0)
          }
        }
        alvo.set('origem_ultima_atualizacao', 'api_rest')
        alvo.set(
          'atualizado_em_origem',
          tsOrigem ? new Date(tsOrigem * 1000).toISOString() : agora(),
        )
        alvo.set('atualizado_em_local', agora())
        if (criando) {
          alvo.set('data', String(item.createdAt ?? '').slice(0, 10))
          alvo.set('tecnico', '')
        }
        APP.save(alvo)
      }
      if (existente) {
        // Proteção por timestamp: nunca sobrescrever dado mais recente.
        const tsLocal = Date.parse(existente.getString('atualizado_em_origem') || '') / 1000 || 0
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

  // ---------- 2. Colaboradores (GET /employees, paginado) ----------
  let tecnicosNovos = 0
  let tecnicosAtualizados = 0
  const rEmp = buscarPaginado('/employees', (endpoint, httpStatus, total, erroMsg, amostra, ra) => {
    registrarLogEndpoint(
      endpoint,
      httpStatus,
      total,
      tecnicosNovos + tecnicosAtualizados,
      erroMsg,
      amostra || (ra ? 'retry_after=' + ra + 's' : ''),
    )
  })
  if (rEmp.erro === '') {
    for (const emp of rEmp.itens) {
      const idExterno = String(emp.id ?? '')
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
      const iniciais = String(emp.name ?? '')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
      if (existente) {
        try {
          existente.set('nome', String(emp.name ?? existente.getString('nome')))
          existente.set('email', String(emp.email ?? existente.getString('email')))
          existente.set('ativo', ativo)
          APP.save(existente)
          tecnicosAtualizados++
        } catch (_) {}
      } else {
        try {
          const colTec = APP.findCollectionByNameOrId('tecnicos')
          const novo = new Record(colTec)
          novo.set('id_externo', idExterno)
          novo.set('nome', String(emp.name ?? 'Técnico ' + idExterno))
          novo.set('email', String(emp.email ?? ''))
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

  // ---------- 3. Atividades (GET /tasks, paginado) ----------
  // Reconcilia o vínculo atividade↔ordem e status por id_externo.
  let atividadesSalvas = 0
  const rTasks = buscarPaginado('/tasks', (endpoint, httpStatus, total, erroMsg, amostra, ra) => {
    registrarLogEndpoint(
      endpoint,
      httpStatus,
      total,
      atividadesSalvas,
      erroMsg,
      amostra || (ra ? 'retry_after=' + ra + 's' : ''),
    )
  })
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
        const statusAtividade = String(task.status ?? '')
        if (statusAtividade) ordem.set('status', statusAtividade)
        const sched =
          task.scheduling && typeof task.scheduling === 'object' ? task.scheduling : null
        if (sched && sched.date) {
          ordem.set('data', String(sched.date).slice(0, 10))
          if (sched.time) ordem.set('hora_inicio', String(sched.time).slice(0, 5))
        }
        const durMin = Number(task.duration ?? 0)
        if (durMin > 0) ordem.set('duracao_minutos', durMin)
        ordem.set('origem_ultima_atualizacao', 'api_rest')
        ordem.set('atualizado_em_local', agora())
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
        atividadesSalvas++
      } catch (_) {}
    }
  }

  // ---------- 4. Localização (GET /employees/tracking, array direto) ----------
  let posicoesSalvas = 0
  let statusTracking = 0
  let amostraTracking = ''
  let erroTracking = ''
  try {
    const resposta = $http.send({
      url: BASE + '/employees/tracking',
      method: 'GET',
      headers: { 'X-Api-Key': chave, 'User-Agent': USER_AGENT_PADRAO, Accept: 'application/json' },
      timeout: 30,
    })
    statusTracking = resposta.statusCode
    if (statusTracking >= 200 && statusTracking < 300) {
      const dados = JSON.parse(resposta.raw)
      const lista = Array.isArray(dados) ? dados : Array.isArray(dados.items) ? dados.items : []
      if (lista.length > 0) amostraTracking = JSON.stringify(lista[0]).slice(0, MAX_LOG)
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
          const c = pos.coords ?? {}
          novaPos.set('latitude', Number(c.latitude ?? 0) || 0)
          novaPos.set('longitude', Number(c.longitude ?? 0) || 0)
          novaPos.set('capturado_em', String(pos.timestamp ?? agora()))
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
  registrarLogEndpoint(
    '/employees/tracking',
    statusTracking,
    posicoesSalvas,
    posicoesSalvas,
    erroTracking,
    amostraTracking,
  )

  // ---------- 5. Log resumo do ciclo ----------
  const totalBruto = rOrdens.itens.length + rEmp.itens.length + rTasks.itens.length
  const totalGravado =
    ordensNovas + ordensAtualizadas + tecnicosNovos + tecnicosAtualizados + posicoesSalvas
  let erroFinal = [rOrdens.erro, rEmp.erro, rTasks.erro, erroTracking].filter((x) => x)
  try {
    const col = APP.findCollectionByNameOrId('sync_logs')
    const resumo = new Record(col)
    resumo.set('tipo', 'api_sync')
    resumo.set('endpoint', 'resumo_do_ciclo')
    resumo.set('status_http', erroFinal.length > 0 && totalGravado === 0 ? 429 : 200)
    resumo.set('registros', totalGravado)
    resumo.set('registros_brutos', totalBruto)
    resumo.set('sucesso', erroFinal.length === 0)
    resumo.set(
      'detalhe',
      JSON.stringify({
        ordens_novas: ordensNovas,
        ordens_atualizadas: ordensAtualizadas,
        ordens_protegidas: ordensProtegidas,
        tecnicos_novos: tecnicosNovos,
        tecnicos_atualizados: tecnicosAtualizados,
        atividades_aplicadas: atividadesSalvas,
        posicoes_salvas: posicoesSalvas,
        erros: erroFinal,
      }).slice(0, MAX_LOG),
    )
    APP.save(resumo)
  } catch (_) {}

  e.json(200, {
    ok: erroFinal.length === 0,
    registros: totalGravado,
    status_http: 200,
    erro: erroFinal.join('; '),
    sincronizado_em: agora(),
    detalhes: {
      ordens: { novos: ordensNovas, atualizados: ordensAtualizadas, bruto: rOrdens.itens.length },
      tecnicos: {
        novos: tecnicosNovos,
        atualizados: tecnicosAtualizados,
        bruto: rEmp.itens.length,
      },
      atividades: { aplicadas: atividadesSalvas, bruto: rTasks.itens.length },
      posicoes: posicoesSalvas,
    },
  })
})

// ---------- Configuração do webhook (usuário/senha ficam SÓ no servidor) ----------

routerAdd('POST', '/backend/v1/fieldcontrol/webhook-config', (e) => {
  const APP = e.app
  let body = {}
  try {
    body = JSON.parse(String(e.request.body || '{}'))
  } catch (_) {}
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
  // Credenciais Basic do webhook: só o servidor guarda; segredo = usuário:senha.
  if (body.segredo !== undefined) {
    const segredo = String(body.segredo ?? '').trim()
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
  if (body.url_externa !== undefined) cfg.url_externa = String(body.url_externa ?? '').trim()
  if (body.token_externo !== undefined) cfg.token_externo = String(body.token_externo ?? '').trim()
  try {
    reg.set('config', JSON.stringify(cfg))
    APP.save(reg)
    e.json(200, { ok: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

// ---------- Metas por categoria ----------

routerAdd('GET', '/backend/v1/fieldcontrol/metas', (e) => {
  const APP = e.app
  const lista = []
  try {
    const metas = APP.findRecordsByFilter('metas_capacidade', '', '', 100, 0)
    for (const m of metas) {
      lista.push({
        id: m.id,
        categoria: m.getString('categoria'),
        meta_horas_dia: m.getFloat('meta_horas_dia'),
        padrao: Boolean(m.getBool('padrao')),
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
  } catch (_) {}
  const categoria = String(body.categoria ?? '').trim()
  const meta = Number(body.meta_horas_dia) || 0
  if (!categoria) {
    e.json(400, { ok: false, erro: 'categoria obrigatória' })
    return
  }
  try {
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
      existente.set('padrao', body.padrao !== false)
      APP.save(existente)
    } else {
      const col = APP.findCollectionByNameOrId('metas_capacidade')
      const novo = new Record(col)
      novo.set('categoria', categoria)
      novo.set('meta_horas_dia', meta)
      novo.set('padrao', body.padrao !== false)
      APP.save(novo)
    }
    e.json(200, { ok: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

// ---------- Logs (frontend consome { sincronizacoes, webhook }) ----------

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
      sincronizacoes.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo: l.getString('tipo'),
        endpoint: l.getString('endpoint'),
        status_http: l.getInt('status_http'),
        registros: l.getInt('registros'),
        registros_brutos: l.getInt('registros_brutos'),
        sucesso: l.getBool('sucesso'),
        ultimo_erro: l.getString('ultimo_erro'),
        detalhe: l.getString('detalhe'),
      })
    }
  } catch (_) {}
  try {
    const logs = APP.findRecordsByFilter('webhook_logs', '', '-created', limite, 0)
    for (const l of logs) {
      webhook.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo_evento: l.getString('tipo_evento'),
        status_processamento: l.getString('status_processamento'),
        acao_tomada: l.getString('acao_tomada'),
        id_externo: l.getString('id_externo'),
        payload_bruto: (() => {
          const p = l.getString('payload_bruto')
          try {
            return JSON.parse(p)
          } catch (_) {
            return p
          }
        })(),
      })
    }
  } catch (_) {}
  e.json(200, { sincronizacoes, webhook })
})

// ---------- Helpers privados (após as rotas; sem uso em escopo de topo) ----------

function tsDe(raw) {
  if (!raw) return 0
  const num = Number(raw)
  if (!isNaN(num) && num > 1000000000) return num < 10000000000 ? num : Math.floor(num / 1000)
  const ts = Date.parse(String(raw))
  return isNaN(ts) ? 0 : Math.floor(ts / 1000)
}
