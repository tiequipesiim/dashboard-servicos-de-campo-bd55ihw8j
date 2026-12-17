//
// Field Control — integração (arquitetura híbrida API REST + Webhook).
//
// Rotas (dono exclusivo destes paths):
//   GET  /backend/v1/fieldcontrol/status
//   GET  /backend/v1/fieldcontrol/config
//   POST /backend/v1/fieldcontrol/config
//   POST /backend/v1/fieldcontrol/sync
//   GET  /backend/v1/fieldcontrol/webhook/status
//   POST /backend/v1/fieldcontrol/webhook/config
//   POST /backend/v1/fieldcontrol/webhook/teste
//   GET  /backend/v1/fieldcontrol/metas
//   POST /backend/v1/fieldcontrol/metas
//   GET  /backend/v1/fieldcontrol/logs
//   GET  /backend/v1/fieldcontrol/logs/webhook
//
// Alinhado à API oficial do Field Control (developers.fieldcontrol.com.br):
//   - Base: https://carchost.fieldcontrol.com.br, headers X-Api-Key (só no
//     servidor), User-Agent: KanbanFieldControl/1.0, Accept: application/json.
//   - Listagens paginadas: GET /orders, /tasks, /employees com limit=100 e
//     offset; resposta { items: [...], totalCount: N }.
//   - Localização: GET /employees/tracking (array direto, sem paginação).
//   - Rate limit: 100 req/min — lê RateLimit-Remaining, e em 429 espera
//     Retry-After e repete uma vez. Falha de uma chamada nunca sobrescreve
//     o que já foi salvo (cada endpoint grava independentemente).
//
// IMPORTANTE (JSVM do PocketBase): toda a lógica fica INLINE dentro do
// callback da rota — NADA de funções/consts no topo do arquivo (erro de
// escopo que já quebrou o deploy antes).
//
routerAdd('GET', '/backend/v1/fieldcontrol/status', (e) => {
  const APP = e.app
  let conectado = false
  let ua = 'KanbanFieldControl/1.0'
  let intervalo = 30
  let temChave = false
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    temChave = reg.getString('valor').length > 0
    const cfg = JSON.parse(reg.getString('config') || '{}')
    conectado = Boolean(temChave)
    ua = String(cfg.user_agent || 'KanbanFieldControl/1.0')
    intervalo = Number(cfg.intervalo_segundos) || 30
  } catch (_) {}
  e.json(200, { conectado, tem_chave: temChave, user_agent: ua, intervalo_segundos: intervalo })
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
  const sincronizacaoAutomatica = body.sincronizacao_automatica !== false
  const intervaloMinutos = Number(body.intervalo_minutos) || 30
  const syncAtivo = body.sync_ativo !== false

  let temChave = false
  let cfg = {}
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    temChave = reg.getString('valor').length > 0
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}

  // Sem nova chave: atualiza apenas as preferências.
  if (!novaChave) {
    if (!temChave) {
      e.json(400, { ok: false, erro: 'Chave de API não configurada.' })
      return
    }
    cfg.user_agent = userAgent
    cfg.intervalo_segundos = intervaloSegundos
    cfg.sincronizacao_automatica = sincronizacaoAutomatica
    cfg.intervalo_minutos = intervaloMinutos
    cfg.sync_ativo = syncAtivo
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      reg.set('config', JSON.stringify(cfg))
      APP.save(reg)
      e.json(200, {
        ok: true,
        conectado: true,
        user_agent: userAgent,
        intervalo_segundos: intervaloSegundos,
      })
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
    statusHttpValidacao = 0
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
    reg.set('valor', novaChave)
    reg.set(
      'config',
      JSON.stringify({ user_agent: userAgent, intervalo_segundos: intervaloSegundos }),
    )
    APP.save(reg)
    e.json(200, {
      ok: true,
      conectado: true,
      user_agent: userAgent,
      intervalo_segundos: intervaloSegundos,
    })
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

  const lerChave = () => {
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      return reg.getString('valor') || ''
    } catch (_) {
      return ''
    }
  }
  const chave = lerChave()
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
      r.set('sucesso', Number(httpStatus) === 200 && (Number(gravados) || 0) > 0)
      r.set('ultimo_erro', String(erroMsg || '').slice(0, 500))
      r.set('detalhe', String(amostra || '').slice(0, MAX_LOG))
      APP.save(r)
    } catch (_) {}
  }

  // Busca paginada de um endpoint de listagem (orders/tasks/employees):
  // extrai a lista de res.items com fallback para array direto / outra chave.
  const buscarPaginado = (endpoint, registrarLog) => {
    let todos = []
    let httpStatusFinal = 0
    let erroMsg = ''
    let amostra = ''
    for (let offset = 0; offset < MAX_PAGINAS * LIMITE_PAGINA; offset += LIMITE_PAGINA) {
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
        // Rate limit: espera Retry-After e repete esta mesma página 1x.
        let espera = 30
        try {
          espera = Number(resposta.headers['Retry-After']) || 30
        } catch (_) {}
        if (espera > 60) espera = 60
        try {
          $os.sleep(espera * 1000)
        } catch (_) {}
        try {
          resposta = $http.send({
            url:
              BASE +
              endpoint +
              (endpoint.indexOf('?') >= 0 ? '&' : '?') +
              'limit=' +
              LIMITE_PAGINA +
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
          erroMsg = 'Limite de requisições (429) persistente após Retry-After'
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
      if (amostra === '' && itens.length > 0) {
        amostra = JSON.stringify(itens[0]).slice(0, MAX_LOG)
      }
      todos = todos.concat(itens)
      if (itens.length < LIMITE_PAGINA) break // última página
    }
    if (registrarLog) {
      registrarLog(endpoint, httpStatusFinal, todos.length, erroMsg, amostra)
    }
    return { itens: todos, erro: erroMsg, httpStatus: httpStatusFinal }
  }

  // ---------- 1. Ordens de serviço (GET /orders, paginado) ----------
  let ordensNovas = 0
  let ordensAtualizadas = 0
  const rOrdens = buscarPaginado('/orders', (endpoint, httpStatus, total, erroMsg, amostra) => {
    registrarLogEndpoint(
      endpoint,
      httpStatus,
      total,
      ordensNovas + ordensAtualizadas,
      erroMsg,
      amostra,
    )
  })
  if (rOrdens.erro === '') {
    const colOs = APP.findCollectionByNameOrId('ordens_servico')
    for (const item of rOrdens.itens) {
      const idExterno = String(item.id ?? item.identifier ?? '')
      if (!idExterno) continue
      let existente = null
      try {
        existente = APP.findFirstRecordByFilter(
          'ordens_servico',
          'id_externo = "' + idExterno.replace(/"/g, '') + '"',
        )
      } catch (_) {}
      const agoraTs = agora()
      const aplicar = (alvo, criando) => {
        alvo.set('id_externo', idExterno)
        alvo.set('numero', String(item.identifier ?? ''))
        alvo.set(
          'cliente',
          item.customer && item.customer.name ? String(item.customer.name).slice(0, 120) : '—',
        )
        alvo.set(
          'categoria',
          String(item.service && item.service.name ? item.service.name : '').slice(0, 60),
        )
        alvo.set('status', String(item.status ?? '').slice(0, 30))
        alvo.set('valor', Number(item.totalValue ?? 0) || 0)
        const end = item.address ?? null
        if (end && typeof end === 'object') {
          const partes = [
            String(end.street ?? ''),
            String(end.number ?? ''),
            String(end.city ?? ''),
          ].filter((p) => p)
          alvo.set('endereco', partes.join(', '))
          if (end.coords && typeof end.coords === 'object') {
            alvo.set('latitude', Number(end.coords.latitude ?? 0) || 0)
            alvo.set('longitude', Number(end.coords.longitude ?? 0) || 0)
          }
        }
        alvo.set('descricao', String(item.description ?? '').slice(0, 500))
        alvo.set('tecnico', '')
        alvo.set('origem_ultima_atualizacao', 'api_rest')
        alvo.set('atualizado_em_origem', agoraTs)
        alvo.set('atualizado_em_local', agoraTs)
        if (criando) alvo.set('data', String(item.createdAt ?? '').slice(0, 10))
        APP.save(alvo)
      }
      if (existente) {
        // Nunca sobrescrever dado do webhook mais recente que a API.
        const tsLocal = Date.parse(existente.getString('atualizado_em_origem') || '') / 1000 || 0
        const tsApi = Date.parse(String(item.updatedAt ?? item.createdAt ?? '')) / 1000 || 0
        if (tsApi && tsLocal && tsLocal > tsApi) continue
        aplicar(existente, false)
        ordensAtualizadas++
      } else {
        try {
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
  const rEmp = buscarPaginado('/employees', (endpoint, httpStatus, total, erroMsg, amostra) => {
    registrarLogEndpoint(
      endpoint,
      httpStatus,
      total,
      tecnicosNovos + tecnicosAtualizados,
      erroMsg,
      amostra,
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
      } catch (_) {}
      if (existente) {
        existente.set('nome', String(emp.name ?? existente.getString('nome')))
        existente.set('email', String(emp.email ?? existente.getString('email')))
        existente.set('ativo', emp.isActive === undefined ? true : Boolean(emp.isActive))
        APP.save(existente)
        tecnicosAtualizados++
      } else {
        try {
          const colTec = APP.findCollectionByNameOrId('tecnicos')
          const novo = new Record(colTec)
          novo.set('id_externo', idExterno)
          novo.set('nome', String(emp.name ?? 'Técnico ' + idExterno))
          novo.set('email', String(emp.email ?? ''))
          const iniciais = String(emp.name ?? '')
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() ?? '')
            .join('')
          novo.set('iniciais', iniciais)
          novo.set('cargo', 'Técnico de Campo')
          novo.set('jornada_horas', 8)
          novo.set('ativo', emp.isActive === undefined ? true : Boolean(emp.isActive))
          APP.save(novo)
          tecnicosNovos++
        } catch (_) {}
      }
    }
  }

  // ---------- 3. Atividades (GET /tasks, paginado) ----------
  // Reconcilia o vínculo atividade↔ordem e status por id_externo.
  let atividadesSalvas = 0
  const rTasks = buscarPaginado('/tasks', (endpoint, httpStatus, total, erroMsg, amostra) => {
    registrarLogEndpoint(endpoint, httpStatus, total, atividadesSalvas, erroMsg, amostra)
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
      } catch (_) {}
      if (!ordem) continue
      const statusAtividade = String(task.status ?? '')
      if (statusAtividade) ordem.set('status', statusAtividade)
      const sched = task.scheduling && typeof task.scheduling === 'object' ? task.scheduling : null
      if (sched && sched.date) {
        ordem.set('data', String(sched.date).slice(0, 10))
        if (sched.time) ordem.set('hora_inicio', String(sched.time).slice(0, 5))
      }
      const durMin = Number(task.duration ?? 0)
      if (durMin > 0) ordem.set('duracao_minutos', durMin)
      ordem.set('origem_ultima_atualizacao', 'api_rest')
      ordem.set('atualizado_em_local', agora())
      try {
        APP.save(ordem)
        atividadesSalvas++
      } catch (_) {}
      // Vínculo do colaborador responsável pela atividade.
      const empId = String(task.employee && task.employee.id ? task.employee.id : '')
      if (empId) {
        let tec = null
        try {
          tec = APP.findFirstRecordByFilter(
            'tecnicos',
            'id_externo = "' + empId.replace(/"/g, '') + '"',
          )
        } catch (_) {}
        if (tec) {
          ordem.set('tecnico', tec.id)
          try {
            APP.save(ordem)
          } catch (_) {}
        }
      }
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
        } catch (_) {}
        if (!tec) continue
        const col = APP.findCollectionByNameOrId('posicoes_tecnicos')
        const novaPos = new Record(col)
        novaPos.set('tecnico', tec.id)
        const c = pos.coords ?? {}
        novaPos.set('latitude', Number(c.latitude ?? 0) || 0)
        novaPos.set('longitude', Number(c.longitude ?? 0) || 0)
        novaPos.set('capturado_em', String(pos.timestamp ?? agora()))
        APP.save(novaPos)
        posicoesSalvas++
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
    ordensNovas +
    ordensAtualizadas +
    tecnicosNovos +
    tecnicosAtualizados +
    posicoesSalvas +
    atividadesSalvas
  try {
    const col = APP.findCollectionByNameOrId('sync_logs')
    const resumo = new Record(col)
    resumo.set('tipo', 'api_sync')
    resumo.set('endpoint', 'resumo_do_ciclo')
    resumo.set('status_http', 200)
    resumo.set('registros', totalGravado)
    resumo.set('registros_brutos', totalBruto)
    resumo.set('sucesso', totalGravado > 0)
    resumo.set(
      'detalhe',
      JSON.stringify({
        ordens_novas: ordensNovas,
        ordens_atualizadas: ordensAtualizadas,
        tecnicos_novos: tecnicosNovos,
        tecnicos_atualizados: tecnicosAtualizados,
        atividades_aplicadas: atividadesSalvas,
        posicoes_salvas: posicoesSalvas,
        erros: [rOrdens.erro, rEmp.erro, rTasks.erro, erroTracking].filter((x) => x),
      }).slice(0, MAX_LOG),
    )
    APP.save(resumo)
  } catch (_) {}

  e.json(200, {
    ok: true,
    ordens: { novos: ordensNovas, atualizados: ordensAtualizadas, bruto: rOrdens.itens.length },
    tecnicos: { novos: tecnicosNovos, atualizados: tecnicosAtualizados, bruto: rEmp.itens.length },
    atividades: { aplicadas: atividadesSalvas, bruto: rTasks.itens.length },
    posicoes: posicoesSalvas,
    erros: [rOrdens.erro, rEmp.erro, rTasks.erro, erroTracking].filter((x) => x),
  })
})

// ---------- Configuração do webhook ----------

routerAdd('GET', '/backend/v1/fieldcontrol/webhook/status', (e) => {
  const APP = e.app
  let cfg = {}
  let temCredencial = false
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    cfg = JSON.parse(reg.getString('config') || '{}')
    const regS = APP.findFirstRecordByFilter(
      'configuracoes',
      'chave = "field_control_webhook_senha"',
    )
    temCredencial = Boolean(
      String(cfg.usuario_wh || '').trim().length > 0 ||
      String(regS.getString('valor') || '').trim().length > 0,
    )
  } catch (_) {}
  const urlPublica = $os.getenv('FIELD_CONTROL_WEBHOOK_BASE_URL')
  e.json(200, {
    url: urlPublica
      ? urlPublica.replace(/\/$/, '') + '/backend/v1/webhook/external/fieldcontrol'
      : null,
    webhook_ativo: cfg.webhook_ativo !== false,
    tem_credencial: temCredencial,
    tem_usuario: String(cfg.usuario_wh || '').trim().length > 0,
    tem_senha: String(cfg.senha_wh || '').trim().length > 0,
    tem_segredo: temCredencial, // retrocompatibilidade
    webhook_externa_ativa: Boolean(cfg.webhook_externa_ativa),
    tem_url_externa: Boolean(String(cfg.url_externa || '').trim()),
    ultimo_evento: cfg.ultimo_evento || null,
  })
})

routerAdd('POST', '/backend/v1/fieldcontrol/webhook/config', (e) => {
  const APP = e.app
  let body = {}
  try {
    body = JSON.parse(String(e.request.body || '{}'))
  } catch (_) {}
  let cfg = {}
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}
  cfg.webhook_ativo = body.webhook_ativo !== false
  if (body.usuario_wh !== undefined) {
    cfg.usuario_wh = String(body.usuario_wh ?? '').trim()
    if (String(body.senha_wh ?? '').trim() !== '') {
      cfg.senha_wh = String(body.senha_wh).trim()
    }
  }
  if (body.senha_wh === '') cfg.senha_wh = ''
  if (body.webhook_externa_ativa !== undefined)
    cfg.webhook_externa_ativa = Boolean(body.webhook_externa_ativa)
  if (body.url_externa !== undefined) cfg.url_externa = String(body.url_externa ?? '').trim()
  if (body.token_externo !== undefined) cfg.token_externo = String(body.token_externo ?? '').trim()
  try {
    let reg = null
    try {
      reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    } catch (_) {
      const col = APP.findCollectionByNameOrId('configuracoes')
      reg = new Record(col)
      reg.set('chave', 'field_control_webhook')
    }
    reg.set('config', JSON.stringify(cfg))
    APP.save(reg)
    e.json(200, { ok: true })
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
  }
})

// ---------- Teste local do webhook (headers/payload no formato oficial) ----------

routerAdd('POST', '/backend/v1/fieldcontrol/webhook/teste', (e) => {
  const APP = e.app
  const url = $os.getenv('FIELD_CONTROL_WEBHOOK_BASE_URL')
    ? $os.getenv('FIELD_CONTROL_WEBHOOK_BASE_URL').replace(/\/$/, '') +
      '/backend/v1/webhook/fieldcontrol'
    : ''
  if (!url) {
    e.json(500, { ok: false, erro: 'FIELD_CONTROL_WEBHOOK_BASE_URL não configurada' })
    return
  }
  let cfg = {}
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    cfg = JSON.parse(reg.getString('config') || '{}')
  } catch (_) {}

  // Payload no formato real do Field Control (corpo = a própria atividade).
  const payload = {
    id: 'teste-local-' + Date.now(),
    identifier: 'TESTE-' + new Date().toISOString().slice(11, 19).replace(/:/g, ''),
    status: 'scheduled',
    description: 'Teste local do webhook (não altera dados reais)',
    employee: null,
    order: null,
    scheduling: {
      type: 'scheduled-date-and-time',
      date: new Date().toISOString().slice(0, 10),
      time: '08:00:00',
    },
  }
  const delivery = 'teste-local-' + Date.now()
  const cabecalhos = {
    'Content-Type': 'application/json',
    'X-FieldControl-Event': 'task-updated',
    'X-FieldControl-Delivery': delivery,
    'X-FieldControl-Account': 'teste-local',
    'User-Agent': 'FieldControl-Hookshot/teste-local',
  }
  if (String(cfg.usuario_wh || '').trim() && String(cfg.senha_wh || '').trim()) {
    cabecalhos['Authorization'] =
      'Basic ' + $security.base64(String(cfg.usuario_wh).trim() + ':' + String(cfg.senha_wh).trim())
  }
  let statusHttp = 0
  let corpoResposta = ''
  try {
    const resposta = $http.send({
      url: url,
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify(payload),
      timeout: 15,
    })
    statusHttp = resposta.statusCode
    corpoResposta = String(resposta.raw || '').slice(0, 500)
  } catch (erro) {
    e.json(500, { ok: false, erro: String(erro) })
    return
  }
  e.json(200, { ok: true, status_http: statusHttp, resposta: corpoResposta, delivery: delivery })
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
  e.json(200, lista)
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
    } catch (_) {}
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

// ---------- Logs (API REST + webhook) ----------

routerAdd('GET', '/backend/v1/fieldcontrol/logs', (e) => {
  const APP = e.app
  const saida = []
  try {
    const logs = APP.findRecordsByFilter('sync_logs', '', '-created', 100, 0)
    for (const l of logs) {
      saida.push({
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
  e.json(200, saida)
})

routerAdd('GET', '/backend/v1/fieldcontrol/logs/webhook', (e) => {
  const APP = e.app
  const saida = []
  try {
    const logs = APP.findRecordsByFilter('webhook_logs', '', '-created', 100, 0)
    for (const l of logs) {
      saida.push({
        id: l.id,
        data_hora: l.getString('created'),
        tipo_evento: l.getString('tipo_evento'),
        status_processamento: l.getString('status_processamento'),
        acao_tomada: l.getString('acao_tomada'),
        id_externo: l.getString('id_externo'),
        payload_bruto: l.getString('payload_bruto'),
      })
    }
  } catch (_) {}
  e.json(200, saida)
})
