//
// Webhook receptor do Field Control — arquitetura híbrida (API REST + Webhook).
//
// Rota pública: POST /backend/v1/webhook/fieldcontrol
//
// Alinhado à API oficial (developers.fieldcontrol.com.br/guides/webhooks):
//   - X-FieldControl-Event: order-created, order-updated, task-created,
//     task-updated, task-start-route, task-route-started, task-started,
//     task-completed, task-reported, employee-created, ticket-* …
//   - X-FieldControl-Delivery: identificador único do envio (idempotência —
//     um delivery já registrado em webhook_logs não é reprocessado).
//   - X-FieldControl-Account: identificador da conta (auditoria no log).
//   - Autenticação: HTTP Basic (usuário/senha configurados no modal) —
//     quando configurados, chamada sem Authorization: Basic responde 401;
//     quando vazios, aceita sem autenticação.
//
// O corpo é o próprio recurso, no mesmo formato da API: em task-* vem a
// atividade, em order-* vem a ordem de serviço. O ID pode vir em body.id,
// body.identifier ou aninhado (body.order.id / body.task.id).
//
// IMPORTANTE (JSVM do PocketBase): todo helper fica INLINE no callback, sem
// referências ao escopo de topo do arquivo (pool de VMs).
//

routerAdd('POST', '/backend/v1/webhook/fieldcontrol', (e) => {
  const APP = e.app
  const BASE = 'https://carchost.fieldcontrol.com.br'
  const USER_AGENT_PADRAO = 'KanbanFieldControl/1.0'
  const MAX_PAYLOAD = 8192

  // ---------- helpers inline ----------

  const tsDe = (raw) => {
    if (!raw) return 0
    const num = Number(raw)
    if (!isNaN(num) && num > 1000000000) return num < 10000000000 ? num : Math.floor(num / 1000)
    const ts = Date.parse(String(raw))
    return isNaN(ts) ? 0 : Math.floor(ts / 1000)
  }

  const limpar = (v) => String(v ?? '').replace(/"/g, '')

  const iniciaisDe = (nome) => {
    return String(nome || '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('')
  }

  const lerConfigWebhook = () => {
    let cfg = {}
    let usuario = ''
    let senha = ''
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
      usuario = reg.getString('valor') || ''
      const parsed = JSON.parse(reg.getString('config') || '{}')
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
    try {
      const regS = APP.findFirstRecordByFilter(
        'configuracoes',
        'chave = "field_control_webhook_senha"',
      )
      senha = regS.getString('valor') || ''
    } catch (_) {}
    return { cfg, usuario, senha }
  }

  const lerChaveApi = () => {
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      return reg.getString('valor') || ''
    } catch (_) {
      return ''
    }
  }

  const upsertTecnico = (idExterno, nome, ativo) => {
    if (!idExterno) return null
    let t = null
    try {
      t = APP.findFirstRecordByFilter('tecnicos', 'id_externo = "' + limpar(idExterno) + '"')
    } catch (_) {
      t = null
    }
    if (t) {
      if (nome) t.set('nome', nome)
      if (ativo !== null) t.set('ativo', Boolean(ativo))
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
      t.set('cargo', 'Técnico de Campo')
      t.set('jornada_horas', 8)
      t.set('ativo', ativo === null ? true : Boolean(ativo))
      APP.save(t)
      return t
    } catch (_) {
      return null
    }
  }

  // Upsert da ordem de serviço no formato da API oficial do Field Control.
  const upsertOrdem = (item, origem) => {
    const idExterno = String(item.id ?? item.identifier ?? '')
    if (!idExterno) return { acao: 'ignorado', motivo: 'sem id_externo' }

    // Colaborador responsável (employee.id, formato oficial).
    const emp = item.employee && typeof item.employee === 'object' ? item.employee : null
    let tecnicoId = ''
    if (emp && emp.id) {
      const regTec = upsertTecnico(String(emp.id), String(emp.name ?? ''), null)
      tecnicoId = regTec ? regTec.id : ''
    }

    const tsOrigem = tsDe(item.updatedAt ?? item.createdAt ?? null)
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
      if (item.identifier) alvo.set('numero', String(item.identifier))
      const desc = String(item.description ?? '')
      alvo.set('cliente', desc ? desc.slice(0, 120) : '—')
      alvo.set('categoria', String(item.service && item.service.name ? item.service.name : ''))
      alvo.set('status', String(item.status ?? ''))
      if (item.deadlineAt) {
        const data = String(item.deadlineAt).slice(0, 10)
        if (data) alvo.set('data', data)
      }
      const end = item.address ?? null
      if (end && typeof end === 'object') {
        const partes = [
          String(end.street ?? ''),
          String(end.number ?? ''),
          String(end.neighborhood ?? ''),
          String(end.city ?? ''),
        ].filter((p) => p)
        if (partes.length) alvo.set('endereco', partes.join(', '))
        if (end.coords && typeof end.coords === 'object') {
          alvo.set('latitude', Number(end.coords.latitude ?? 0) || 0)
          alvo.set('longitude', Number(end.coords.longitude ?? 0) || 0)
        }
      }
      alvo.set('origem_ultima_atualizacao', origem)
      alvo.set('atualizado_em_origem', tsOrigem ? new Date(tsOrigem * 1000).toISOString() : agora)
      alvo.set('atualizado_em_local', agora)
      APP.save(alvo)
    }

    if (existente) {
      const tsLocal = Date.parse(existente.getString('atualizado_em_origem') || '') / 1000 || 0
      if (tsOrigem && tsLocal && tsLocal > tsOrigem) {
        return { acao: 'ignorado', motivo: 'registro local mais recente (proteção de conflito)' }
      }
      aplicar(existente)
      return { acao: 'atualizado' }
    }

    const col = APP.findCollectionByNameOrId('ordens_servico')
    const nova = new Record(col)
    nova.set('id_externo', idExterno)
    nova.set('numero', String(item.identifier ?? ''))
    aplicar(nova)
    return { acao: 'criado' }
  }

  const registrarLog = (dados) => {
    try {
      const col = APP.findCollectionByNameOrId('webhook_logs')
      const r = new Record(col)
      r.set('tipo_evento', String(dados.tipo_evento || 'desconhecido').slice(0, 120))
      r.set('status_processamento', String(dados.status || 'recebido').slice(0, 60))
      r.set('acao_tomada', String(dados.acao || '').slice(0, 300))
      r.set('id_externo', String(dados.id_externo || '').slice(0, 120))
      r.set('payload_bruto', String(dados.bruto || '').slice(0, MAX_PAYLOAD))
      APP.save(r)
      return r
    } catch (_) {
      return null
    }
  }

  const encaminharExterna = (evento, cfg) => {
    if (!cfg.webhook_externa_ativa || !String(cfg.url_externa || '').trim()) return
    try {
      const corpo = {
        origem: 'dashboard-servicos-campo',
        tipo_evento: evento.tipo_evento,
        id_externo: evento.id_externo,
        status_processamento: evento.status,
        recebido_em: new Date().toISOString(),
        payload: evento.parsed ?? null,
      }
      const cabecalhos = { 'Content-Type': 'application/json' }
      if (String(cfg.token_externo || '').trim()) {
        cabecalhos['X-Webhook-Token'] = String(cfg.token_externo).trim()
      }
      $http.send({
        url: String(cfg.url_externa).trim(),
        method: 'POST',
        headers: cabecalhos,
        body: JSON.stringify(corpo),
        timeout: 10,
      })
    } catch (_) {}
  }

  // ---------- execução ----------

  const { cfg: cfgWh, usuario, senha } = lerConfigWebhook()

  // Webhook desativado por toggle (sem apagar as configurações).
  if (cfgWh.webhook_ativo === false) {
    e.json(200, { ok: false, motivo: 'webhook_desativado' })
    return
  }

  // ---------- Autenticação HTTP Basic (opcional) ----------
  // Com usuário e senha configurados: Authorization: Basic válido obrigatório
  // (401 caso contrário). Vazios: aceita sem autenticação.
  const headersRecebidos = {}
  try {
    for (const [k, v] of e.request.header) headersRecebidos[String(k).toLowerCase()] = String(v)
  } catch (_) {}
  const headerEvent = String(
    headersRecebidos['x-fieldcontrol-event'] ?? e.request.header.get('X-FieldControl-Event') ?? '',
  ).trim()
  const headerDelivery = String(
    headersRecebidos['x-fieldcontrol-delivery'] ??
      e.request.header.get('X-FieldControl-Delivery') ??
      '',
  ).trim()
  const headerAccount = String(
    headersRecebidos['x-fieldcontrol-account'] ??
      e.request.header.get('X-FieldControl-Account') ??
      '',
  ).trim()

  if (usuario && senha) {
    const autorizacao = String(headersRecebidos['authorization'] ?? '').trim()
    let valido = false
    if (autorizacao.toLowerCase().startsWith('basic ')) {
      const codificado = autorizacao.slice(6).trim()
      const esperado = usuario + ':' + senha
      try {
        // Base64 da JSVM: decodificação manual (charset padrão).
        const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
        let bits = 0
        let acumulado = 0
        let saida = ''
        for (const ch of codificado) {
          if (ch === '=') break
          const idx = ALFABETO.indexOf(ch)
          if (idx < 0) continue
          acumulado = (acumulado << 6) | idx
          bits += 6
          if (bits >= 8) {
            bits -= 8
            saida += String.fromCharCode((acumulado >> bits) & 0xff)
          }
        }
        valido = saida === esperado
      } catch (_) {
        valido = false
      }
    }
    if (!valido) {
      registrarLog({
        tipo_evento: 'rejeitado',
        status: 'erro_autenticacao',
        acao:
          'Basic Auth ausente ou inválido' +
          (headerDelivery ? ' (delivery ' + headerDelivery.slice(0, 60) + ')' : ''),
        bruto: '',
      })
      e.json(401, { ok: false, erro: 'autenticacao_invalida' })
      return
    }
  }

  let bruto = ''
  let body = {}
  try {
    bruto = String(e.request.body || '')
    body = JSON.parse(bruto || '{}')
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = { _lista: body }
  } catch (_) {
    body = {}
  }

  // ---------- Teste local (simulado — nenhum dado real alterado) ----------
  if (body.teste === true) {
    const evTeste = headerEvent || 'task-updated'
    registrarLog({
      tipo_evento: evTeste,
      status: 'ok_teste',
      acao:
        'Teste local processado com sucesso — formato Field Control reconhecido' +
        (headerDelivery ? ' (delivery ' + headerDelivery.slice(0, 60) + ')' : ''),
      bruto,
    })
    encaminharExterna(
      { tipo_evento: evTeste, id_externo: String(body.id ?? ''), status: 'ok_teste', parsed: body },
      cfgWh,
    )
    e.json(200, {
      ok: true,
      evento: evTeste,
      status: 'ok_teste',
      delivery: headerDelivery || null,
    })
    return
  }

  // ---------- Evento e ID no formato real do Field Control ----------
  // O evento vem SEMPRE no header X-FieldControl-Event; body.event só como
  // fallback em testes manuais. body.test também chegava em teste manual.
  const manualFallback =
    typeof body.event === 'string' && body.event
      ? body.event
      : typeof body.test === 'string' && body.test
        ? body.test
        : ''
  const tipoEvento = headerEvent || manualFallback || 'desconhecido'

  // ID do registro: body.id, body.identifier ou aninhado order.id/task.id.
  let idDoRegistro = ''
  for (const candidato of [body.id, body.identifier, body.order?.id, body.task?.id]) {
    if (candidato !== undefined && candidato !== null && String(candidato) !== '') {
      idDoRegistro = String(candidato)
      break
    }
  }
  const recurso = body.task && typeof body.task === 'object' ? body.task : body

  const eventoMapeado = /^(order|task|employee|ticket)-/.test(tipoEvento)

  // Idempotência por delivery oficial: já registrado em webhook_logs → não
  // reprocessa (responde 200 imediatamente). Sem delivery, segue o fluxo.
  if (headerDelivery) {
    let duplicado = false
    try {
      const logs = APP.findRecordsByFilter(
        'webhook_logs',
        'id_externo ~ "dlv:" && payload_bruto ~ "' + limpar(headerDelivery).slice(0, 60) + '"',
        '-created',
        1,
        0,
      )
      duplicado = logs.length > 0
    } catch (_) {
      duplicado = false
    }
    if (duplicado) {
      e.json(200, { ok: true, status: 'duplicado', delivery: headerDelivery })
      return
    }
  }

  const registrarComDelivery = (dados) => {
    const r = registrarLog(dados)
    if (r && headerDelivery) {
      try {
        r.set(
          'id_externo',
          ('dlv:' + headerDelivery + ' ' + (dados.id_externo || '')).slice(0, 120),
        )
        APP.save(r)
      } catch (_) {}
    }
    return r
  }

  // Evento fora do mapeamento (ex.: quotation-*, vehicle-*, comment-*).
  if (!eventoMapeado) {
    registrarComDelivery({
      tipo_evento: tipoEvento,
      status: 'pendente_mapeamento',
      acao:
        'Evento fora do mapeamento — reconciliação pela API REST recupera o dado' +
        (headerAccount ? ' (conta ' + headerAccount.slice(0, 60) + ')' : ''),
      id_externo: idDoRegistro,
      bruto,
    })
    encaminharExterna(
      {
        tipo_evento: tipoEvento,
        id_externo: idDoRegistro,
        status: 'pendente_mapeamento',
        parsed: body,
      },
      cfgWh,
    )
    e.json(200, { ok: true, status: 'pendente_mapeamento' })
    return
  }

  // Debounce/agrupamento: evento do mesmo id em até 10s não reprocessa agora
  // (a reconciliação periódica cobre qualquer diferença restante). Delivery
  // oficial NÃO passa pelo debounce (a idempotência já o protege).
  const idExterno = idDoRegistro || (recurso.id ? String(recurso.id) : '')
  if (!headerDelivery) {
    const chaveDebounce = 'wh_debounce_' + limpar(idExterno)
    const agoraMs = Date.now()
    let ultimoMs = 0
    try {
      const anterior = $cache.getString(chaveDebounce) || ''
      ultimoMs = Number(anterior) || 0
    } catch (_) {}
    if (ultimoMs && agoraMs - ultimoMs < 10000) {
      registrarLog({
        tipo_evento: tipoEvento,
        status: 'agrupado',
        acao: 'Evento agrupado (debounce 10s) — processado via reconciliação',
        id_externo: idExterno,
        bruto,
      })
      e.json(200, { ok: true, status: 'agrupado' })
      return
    }
    try {
      $cache.setString(chaveDebounce, String(agoraMs), 30)
    } catch (_) {}
  }

  // ---------- roteamento pelo evento ----------
  let statusFinal = 'processado'
  let resultado = { acao: 'ignorado', motivo: 'nenhum dado utilizável' }

  if (tipoEvento.startsWith('task-')) {
    // task-*: o corpo é a própria atividade (formato GET /tasks).
    // Enriquecimento: payload sem technician/coords → busca na API REST.
    let itemFinal = recurso
    let enriquecido = false
    const chave = lerChaveApi()
    const precisaEnriquecer =
      !recurso.employee || !recurso.coords || !recurso.scheduling || !recurso.description
    if (chave && precisaEnriquecer && idExterno) {
      try {
        const resposta = $http.send({
          url:
            BASE +
            '/tasks/' +
            encodeURIComponent(String(idExterno)) +
            '?include=order,employee,customer,service',
          method: 'GET',
          headers: {
            'X-Api-Key': chave,
            'User-Agent': USER_AGENT_PADRAO,
            Accept: 'application/json',
          },
          timeout: 20,
        })
        if (resposta.statusCode < 400) {
          const corpo = JSON.parse(resposta.raw)
          const detalhe =
            corpo && typeof corpo === 'object' && corpo.data && typeof corpo.data === 'object'
              ? corpo.data
              : corpo
          if (detalhe && typeof detalhe === 'object' && !Array.isArray(detalhe)) {
            itemFinal = detalhe
            enriquecido = true
          }
        }
      } catch (_) {}
    }

    // task-* atualiza a ordem vinculada (order.id do corpo da atividade).
    const idOrdem = String(
      (recurso.order && recurso.order.id) || (itemFinal.order && itemFinal.order.id) || '',
    )
    let ordem = null
    try {
      ordem = APP.findFirstRecordByFilter(
        'ordens_servico',
        'id_externo = "' + limpar(idOrdem) + '"',
      )
    } catch (_) {
      ordem = null
    }
    if (ordem) {
      const statusAtividade = String(recurso.status ?? itemFinal.status ?? '')
      if (statusAtividade) ordem.set('status', statusAtividade)
      const sched =
        itemFinal.scheduling && typeof itemFinal.scheduling === 'object'
          ? itemFinal.scheduling
          : null
      if (sched && sched.date) {
        ordem.set('data', String(sched.date).slice(0, 10))
        ordem.set('hora_inicio', String(sched.time ?? '').slice(0, 5) || '08:00')
      }
      ordem.set('origem_ultima_atualizacao', enriquecido ? 'webhook_api' : 'webhook')
      ordem.set('atualizado_em_local', new Date().toISOString())
      APP.save(ordem)
      resultado = { acao: 'atualizado', motivo: 'atividade aplicada à ordem ' + idOrdem }
    } else {
      // Sem a ordem em cache: registra e a reconciliação busca depois.
      resultado = { acao: 'ignorado', motivo: 'ordem não encontrada localmente (reconciliação)' }
      statusFinal = 'aguardando_reconciliacao'
    }
    if (enriquecido) statusFinal = 'enriquecido_api'
  } else if (tipoEvento.startsWith('employee-')) {
    // employee-created: atualiza o cadastro de técnicos.
    const emp = recurso
    const regTec = upsertTecnico(
      String(emp.id ?? ''),
      String(emp.name ?? ''),
      emp.isActive === undefined ? null : emp.isActive,
    )
    if (regTec) {
      resultado = { acao: 'criado', motivo: 'colaborador sincronizado' }
    } else {
      resultado = { acao: 'ignorado', motivo: 'colaborador sem id' }
      statusFinal = 'pendente_mapeamento'
    }
  } else {
    // order-*: o corpo é a própria ordem de serviço (formato GET /orders).
    const itemOrdem =
      recurso && typeof recurso === 'object' && (recurso.id || recurso.identifier) ? recurso : body
    resultado = upsertOrdem(itemOrdem, 'webhook')
    if (resultado.acao === 'ignorado') statusFinal = 'pendente_mapeamento'
  }

  const statusFim = statusFinal

  registrarComDelivery({
    tipo_evento: tipoEvento,
    status: statusFim,
    acao:
      resultado.motivo ||
      (resultado.acao === 'criado'
        ? 'OS criada por id_externo'
        : resultado.acao === 'atualizado'
          ? 'OS atualizada por id_externo'
          : 'ignorado'),
    id_externo: idExterno,
    bruto,
  })

  encaminharExterna(
    { tipo_evento: tipoEvento, id_externo: idExterno, status: statusFim, parsed: body },
    cfgWh,
  )

  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    const parsed = JSON.parse(reg.getString('config') || '{}')
    parsed.ultimo_evento = new Date().toISOString()
    reg.set('config', JSON.stringify(parsed))
    APP.save(reg)
  } catch (_) {}

  e.json(200, { ok: true, status: statusFim, acao: resultado.acao })
})
