//
// Field Control — jobs agendados de sincronização (Skip Cloud, pb_hooks).
//
// Dois jobs, aprovados pelo usuário (nunca 30s — risco de 429 na API do FC):
//   1. fc_tracking      '* * * * *'      — tracking/GPS leve (/employees/tracking)
//   2. fc_sync_completo '*/10 * * * *'   — sync completo (/orders, /employees,
//                                           /tasks + tracking) e resumo em sync_logs
//
// Trava anti-sobreposição: registro em "configuracoes" com chave
// "field_control_lock_tracking" / "field_control_lock_sync" e config JSON
// { "rodando": true, "desde": "<ISO>" }. Se uma execução anterior ainda está
// com rodando=true e desde < timeout, a nova execução é PULADA. Timeout de
// segurança libera lock órfão (tracking: 3 min; sync: 20 min).
//
// Regras da JSVM: ZERO declarações fora dos callbacks — no nível raiz só
// existem chamadas cronAdd. $os.sleep não existe: usa-se o sleep(ms) GLOBAL,
// somente em HTTP 429 com Retry-After <= 2s (igual à rota de sync).
// A X-Api-Key nunca é logada nem devolvida.
//

cronAdd('fc_tracking', '* * * * *', () => {
  const APP = $app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  const LOCK_CHAVE = 'field_control_lock_tracking'
  const LOCK_TIMEOUT_MIN = 3

  let CHAVE = ''
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    CHAVE = String(reg.getString('valor') || '')
  } catch (_) {
    CHAVE = ''
  }
  if (!CHAVE) return

  // ---------- trava anti-sobreposição ----------
  let lock = null
  try {
    lock = APP.findFirstRecordByFilter('configuracoes', 'chave = "' + LOCK_CHAVE + '"')
  } catch (_) {
    lock = null
  }
  const colCfg = APP.findCollectionByNameOrId('configuracoes')
  const agoraMs = Date.now()
  if (lock) {
    let rodando = false
    let desdeMs = 0
    try {
      const cfgLock = JSON.parse(lock.getString('config') || '{}')
      rodando = Boolean(cfgLock.rodando)
      desdeMs = Date.parse(String(cfgLock.desde || '')) || 0
    } catch (_) {
      rodando = false
    }
    if (rodando && agoraMs - desdeMs < LOCK_TIMEOUT_MIN * 60 * 1000) return
    lock.set('config', JSON.stringify({ rodando: true, desde: new Date().toISOString() }))
    try {
      APP.save(lock)
    } catch (_) {
      return
    }
  } else {
    lock = new Record(colCfg)
    lock.set('chave', LOCK_CHAVE)
    lock.set('config', JSON.stringify({ rodando: true, desde: new Date().toISOString() }))
    try {
      APP.save(lock)
    } catch (_) {
      return
    }
  }

  // ---------- tracking leve ----------
  let posicoesSalvas = 0
  let statusHttp = 0
  let erroMsg = ''
  let amostra = ''
  let resposta = null
  try {
    resposta = $http.send({
      url: BASE + '/employees/tracking',
      method: 'GET',
      headers: {
        'X-Api-Key': CHAVE,
        'User-Agent': 'KanbanFieldControl/1.0',
        Accept: 'application/json',
      },
      timeout: 30,
    })
    statusHttp = resposta.statusCode
    if (statusHttp === 429) {
      let espera = 2
      try {
        espera = Number(resposta.headers['Retry-After']) || 2
      } catch (_) {
        espera = 2
      }
      if (espera > 0 && espera <= 2) {
        sleep(espera * 1000)
        const resp2 = $http.send({
          url: BASE + '/employees/tracking',
          method: 'GET',
          headers: {
            'X-Api-Key': CHAVE,
            'User-Agent': 'KanbanFieldControl/1.0',
            Accept: 'application/json',
          },
          timeout: 30,
        })
        statusHttp = resp2.statusCode
      } else {
        erroMsg = 'Limite de requisições (429) — Retry-After ' + espera + 's; execução pulada'
        statusHttp = 429
      }
    }
    if (statusHttp >= 200 && statusHttp < 300 && erroMsg === '') {
      const dados = JSON.parse(resposta.raw)
      const lista = Array.isArray(dados) ? dados : Array.isArray(dados.items) ? dados.items : []
      if (lista.length > 0) amostra = JSON.stringify(lista[0]).slice(0, 1200)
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
        const c = pos.coords === undefined ? {} : pos.coords
        const la = Number(c.latitude === undefined ? 0 : c.latitude) || 0
        const lo = Number(c.longitude === undefined ? 0 : c.longitude) || 0
        const tsLeitura = String(
          pos.timestamp === undefined ? new Date().toISOString() : pos.timestamp,
        )
        // Deduplicação: pula se a última posição do técnico é idêntica e mais
        // recente que a leitura atual.
        let ultima = null
        try {
          const ultimas = APP.findRecordsByFilter(
            'posicoes_tecnicos',
            'tecnico = "' + tec.id + '"',
            '-timestamp_leitura',
            1,
            0,
          )
          ultima = ultimas.length > 0 ? ultimas[0] : null
        } catch (_) {
          ultima = null
        }
        if (ultima) {
          const mesmaPos =
            Number(ultima.getFloat('latitude')) === la &&
            Number(ultima.getFloat('longitude')) === lo
          const tsUltima = Date.parse(ultima.getString('timestamp_leitura') || '') || 0
          const tsNova = Date.parse(tsLeitura) || 0
          if (mesmaPos && tsNova && tsUltima >= tsNova) continue
        }
        try {
          const col = APP.findCollectionByNameOrId('posicoes_tecnicos')
          const novaPos = new Record(col)
          novaPos.set('tecnico', tec.id)
          novaPos.set('latitude', la)
          novaPos.set('longitude', lo)
          novaPos.set('timestamp_leitura', tsLeitura)
          novaPos.set('origem', 'cron_tracking')
          APP.save(novaPos)
          posicoesSalvas++
        } catch (_) {}
      }
    } else if (erroMsg === '') {
      erroMsg = 'HTTP ' + statusHttp + ': ' + String(resposta.raw || '').slice(0, 200)
    }
  } catch (erro) {
    erroMsg = 'Falha de rede: ' + String(erro)
  }

  // ---------- log do ciclo de tracking ----------
  try {
    const col = APP.findCollectionByNameOrId('sync_logs')
    const r = new Record(col)
    r.set('tipo', 'cron: tracking')
    r.set('status_http', Number(statusHttp) || 0)
    r.set('registros', posicoesSalvas)
    r.set('sucesso', erroMsg === '')
    r.set('ultimo_erro', String(erroMsg).slice(0, 500))
    r.set(
      'detalhe',
      JSON.stringify({
        endpoint: '/employees/tracking',
        origem: 'cron_fc_tracking',
        recebidos: posicoesSalvas,
        gravados: posicoesSalvas,
        amostra: amostra,
      }).slice(0, 19000),
    )
    APP.save(r)
  } catch (_) {}

  // ---------- poda de sync_logs (tracking a cada minuto acumula) ----------
  try {
    if (Number(APP.countRecordsByFilter('sync_logs', '')) > 3000) {
      const antigos = APP.findRecordsByFilter('sync_logs', '', '-created', 1000000, 3000)
      for (const antigo of antigos) {
        try {
          APP.delete(antigo)
        } catch (_) {}
      }
    }
  } catch (_) {}

  // ---------- libera a trava ----------
  try {
    lock.set('config', JSON.stringify({ rodando: false, desde: new Date().toISOString() }))
    APP.save(lock)
  } catch (_) {}
})

cronAdd('fc_sync_completo', '*/10 * * * *', () => {
  const APP = $app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  const LOCK_CHAVE = 'field_control_lock_sync'
  const LOCK_TIMEOUT_MIN = 20

  let CHAVE = ''
  let syncAtivo = true
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
    CHAVE = String(reg.getString('valor') || '')
    const cfg = JSON.parse(reg.getString('config') || '{}')
    syncAtivo = cfg.sync_ativo !== false
  } catch (_) {
    CHAVE = ''
    syncAtivo = true
  }
  if (!CHAVE || !syncAtivo) return

  // ---------- trava anti-sobreposição ----------
  let lock = null
  try {
    lock = APP.findFirstRecordByFilter('configuracoes', 'chave = "' + LOCK_CHAVE + '"')
  } catch (_) {
    lock = null
  }
  const colCfg = APP.findCollectionByNameOrId('configuracoes')
  const agoraMs = Date.now()
  if (lock) {
    let rodando = false
    let desdeMs = 0
    try {
      const cfgLock = JSON.parse(lock.getString('config') || '{}')
      rodando = Boolean(cfgLock.rodando)
      desdeMs = Date.parse(String(cfgLock.desde || '')) || 0
    } catch (_) {
      rodando = false
    }
    if (rodando && agoraMs - desdeMs < LOCK_TIMEOUT_MIN * 60 * 1000) return
    lock.set('config', JSON.stringify({ rodando: true, desde: new Date().toISOString() }))
    try {
      APP.save(lock)
    } catch (_) {
      return
    }
  } else {
    lock = new Record(colCfg)
    lock.set('chave', LOCK_CHAVE)
    lock.set('config', JSON.stringify({ rodando: true, desde: new Date().toISOString() }))
    try {
      APP.save(lock)
    } catch (_) {
      return
    }
  }

  const CAB = () => {
    return {
      'X-Api-Key': CHAVE,
      'User-Agent': 'KanbanFieldControl/1.0',
      Accept: 'application/json',
    }
  }

  // Mesmo mapeador do webhook: grava o status canônico do painel (agendada/
  // em_andamento/concluida/cancelada) para o sync não sobrescrever o que o
  // webhook mapeou com o status cru do FC.
  const mapearStatusFc = (bruto) => {
    const s = String(bruto === undefined || bruto === null ? '' : bruto)
      .trim()
      .toLowerCase()
    if (s === '') return ''
    if (
      s.indexOf('progress') >= 0 ||
      s === 'started' ||
      s === 'start' ||
      s.indexOf('andamento') >= 0 ||
      s === 'running'
    )
      return 'em_andamento'
    if (
      s === 'done' ||
      s === 'completed' ||
      s === 'complete' ||
      s.indexOf('conclu') >= 0 ||
      s === 'finished'
    )
      return 'concluida'
    if (s.indexOf('cancel') >= 0) return 'cancelada'
    if (
      s === 'scheduled' ||
      s === 'agendada' ||
      s === 'agendado' ||
      s === 'pending' ||
      s === 'pendente'
    )
      return 'agendada'
    return s.slice(0, 40)
  }

  const gravarLog = (endpoint, statusHttp, bruto, gravados, erroMsg, amostra) => {
    try {
      const col = APP.findCollectionByNameOrId('sync_logs')
      const r = new Record(col)
      r.set('tipo', 'cron endpoint: ' + String(endpoint || '').slice(0, 20))
      r.set('status_http', Number(statusHttp) || 0)
      r.set('registros', Number(gravados) || 0)
      r.set('sucesso', Number(statusHttp) >= 200 && Number(statusHttp) < 300 && !erroMsg)
      r.set('ultimo_erro', String(erroMsg || '').slice(0, 500))
      r.set(
        'detalhe',
        JSON.stringify({
          endpoint: String(endpoint || ''),
          origem: 'cron_fc_sync_completo',
          status_http: Number(statusHttp) || 0,
          recebidos: Number(bruto) || 0,
          gravados: Number(gravados) || 0,
          amostra: String(amostra || '').slice(0, 1200),
        }).slice(0, 19000),
      )
      APP.save(r)
    } catch (_) {}
  }

  // Paginação com proteção 429 (Retry-After <= 2s → sleep global; senão aborta
  // mantendo o progresso já gravado).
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
        } catch (_) {
          espera = 2
        }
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

  // ---------- 1. Ordens de serviço (/orders) ----------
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
        alvo.set('status', mapearStatusFc(item.status).slice(0, 40))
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
            const la = Number(end.coords.latitude === undefined ? 0 : end.coords.latitude) || 0
            const lo = Number(end.coords.longitude === undefined ? 0 : end.coords.longitude) || 0
            // Só grava coordenada plausível — 0,0 nunca sobrescreve coordenada boa.
            if ((la !== 0 || lo !== 0) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
              alvo.set('latitude', la)
              alvo.set('longitude', lo)
            }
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
  try {
    const colLog = APP.findCollectionByNameOrId('sync_logs')
    const logs = APP.findRecordsByFilter(
      'sync_logs',
      'tipo = "cron endpoint: /orders"',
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

  // ---------- 2. Colaboradores (/employees) ----------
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

  // ---------- 3. Atividades (/tasks) ----------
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
        const statusAtividade = mapearStatusFc(task.status)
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

  // ---------- 4. Tracking incluído no ciclo completo ----------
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
        origem: 'cron_fc_sync_completo',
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

  // ---------- libera a trava ----------
  try {
    lock.set('config', JSON.stringify({ rodando: false, desde: new Date().toISOString() }))
    APP.save(lock)
  } catch (_) {}
})
