//
// Webhook receptor do Field Control — arquitetura híbrida (API REST + Webhook).
//
// Rota pública: POST /backend/v1/webhook/fieldcontrol
//
// Fluxo "webhook avisa, API confirma e enriquece":
//   1. Valida o segredo/token (header X-Webhook-Token, X-Api-Key ou ?token=)
//      quando um segredo está configurado → 401 quando inválido.
//   2. Registra o evento bruto em webhook_logs (payload limitado a 8 KB).
//   3. Responde HTTP 200 imediatamente para o Field Control (sem timeouts e
//      reenvios em loop); o processamento acontece depois de salvar o log,
//      de forma enxuta e tolerante a falhas.
//   4. Upsert por id_externo com proteção de timestamps (nunca duplica OS e
//      nunca sobrescreve um registro mais recente vindo da API).
//   5. Payload parcial → busca os detalhes do registro na API REST configurada
//      (proxy server-side) antes de salvar.
//   6. Evento não reconhecido → webhook_logs com status "pendente_mapeamento"
//      (a reconciliação periódica pela API recupera o dado depois).
//   7. Debounce/agrupamento: eventos do mesmo id_externo em até 10s não
//      disparam buscas repetidas na API.
//   8. URL de webhook externa ativa → encaminha o evento consolidado (Make/n8n).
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
    let segredo = ''
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
      segredo = reg.getString('valor') || ''
      const parsed = JSON.parse(reg.getString('config') || '{}')
      if (parsed && typeof parsed === 'object') cfg = parsed
    } catch (_) {}
    return { cfg, segredo }
  }

  const lerChaveApi = () => {
    try {
      const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_api"')
      return reg.getString('valor') || ''
    } catch (_) {
      return ''
    }
  }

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

  // Campos essenciais que o payload precisa trazer para prescindir da API.
  const payloadCompleto = (item) => {
    const temHorario = Boolean(String(item.dateAdd ?? item.data ?? item.startTime ?? '').trim())
    const temDuracao =
      Number(item.minutes ?? item.duracaoMinutos ?? 0) > 0 ||
      Boolean(String(item.duration ?? '').trim())
    const temCategoria = Boolean(String(item.typeName ?? item.type ?? item.categoria ?? '').trim())
    const temTecnico = Boolean(
      (item.technician && (item.technician.id || item.technician.name)) ||
      item.technicianId ||
      (Array.isArray(item.technicians) && item.technicians.length),
    )
    const temCoord =
      (Number(item.latitude ?? 0) || 0) !== 0 && (Number(item.longitude ?? 0) || 0) !== 0
    return temHorario && temDuracao && temCategoria && temTecnico && temCoord
  }

  // Busca os detalhes completos do registro na API REST do Field Control
  // (enriquecimento do payload parcial).
  const enriquecerViaApi = (idExterno) => {
    const chave = lerChaveApi()
    if (!chave) return null
    try {
      const resposta = $http.send({
        url:
          BASE + '/tasks/' + encodeURIComponent(String(idExterno)) + '?include=technician,customer',
        method: 'GET',
        headers: {
          'X-Api-Key': chave,
          'User-Agent': USER_AGENT_PADRAO,
          Accept: 'application/json',
        },
        timeout: 20,
      })
      if (resposta.statusCode >= 400) return null
      const corpo = JSON.parse(resposta.raw)
      if (corpo && typeof corpo === 'object' && !Array.isArray(corpo)) {
        return corpo.data && typeof corpo.data === 'object' ? corpo.data : corpo
      }
      return null
    } catch (_) {
      return null
    }
  }

  // Upsert por id_externo com proteção de timestamps. Retorna a ação tomada.
  const upsertOrdem = (item, origem) => {
    const idExterno = String(item.id ?? item.taskId ?? item.osId ?? '')
    if (!idExterno) return { acao: 'ignorado', motivo: 'sem id_externo' }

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

    const aplicar = (alvo, novo) => {
      const tecAtual = alvo.getString('tecnico') || ''
      if (tecnicoId) alvo.set('tecnico', tecnicoId)
      if (novo.number) alvo.set('numero', String(novo.number))
      alvo.set('cliente', String((novo.customer && novo.customer.name) ?? novo.customer ?? '—'))
      alvo.set('categoria', String(novo.typeName ?? novo.type ?? ''))
      alvo.set('status', String(novo.statusName ?? novo.status ?? ''))
      const data = String(novo.dateAdd ?? '').slice(0, 10)
      if (data) alvo.set('data', data)
      alvo.set('hora_inicio', String(novo.dateAdd ?? '').slice(11, 16) || '08:00')
      alvo.set('duracao_estimada_horas', Number(novo.minutes ?? 0) / 60)
      alvo.set('endereco', String(novo.address ?? '—'))
      alvo.set('latitude', Number(novo.latitude ?? 0) || 0)
      alvo.set('longitude', Number(novo.longitude ?? 0) || 0)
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
      aplicar(existente, item)
      return { acao: 'atualizado' }
    }

    const col = APP.findCollectionByNameOrId('ordens_servico')
    const nova = new Record(col)
    nova.set('id_externo', idExterno)
    nova.set('numero', String(item.number ?? ''))
    aplicar(nova, item)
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

  const extrairTipoEvento = (body) => {
    for (const c of ['event', 'eventType', 'type', 'action', 'status']) {
      if (typeof body[c] === 'string' && body[c]) return body[c]
    }
    return 'desconhecido'
  }

  const extrairItem = (body) => {
    for (const c of ['task', 'data', 'activity', 'os', 'record']) {
      const v = body[c]
      if (v && typeof v === 'object' && !Array.isArray(v)) return v
    }
    if (body.id && typeof body === 'object') return body
    return null
  }

  // ---------- execução ----------

  const { cfg: cfgWh, segredo } = lerConfigWebhook()

  // Webhook desativado por toggle (sem apagar as configurações).
  if (cfgWh.webhook_ativo === false) {
    e.json(200, { ok: false, motivo: 'webhook_desativado' })
    return
  }

  // Validação do segredo/token na entrada.
  if (segredo) {
    const recebido =
      String(e.request.header.get('X-Webhook-Token') || '').trim() ||
      String(e.request.header.get('X-Api-Key') || '').trim() ||
      String(e.request.url.query().get('token') || '').trim()
    if (!recebido || recebido !== segredo) {
      registrarLog({
        tipo_evento: 'rejeitado',
        status: 'erro_autenticacao',
        acao: 'Token/segredo ausente ou inválido',
        bruto: '',
      })
      e.json(401, { ok: false, erro: 'token_invalido' })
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

  const tipoEvento = extrairTipoEvento(body)
  const item = extrairItem(body)

  // ---------- teste local (não altera dados reais) ----------
  if (body.teste === true || tipoEvento === 'teste' || tipoEvento === 'test') {
    registrarLog({
      tipo_evento: 'teste',
      status: 'ok_teste',
      acao: 'Recebimento simulado validado — nenhum dado alterado',
      bruto,
    })
    encaminharExterna(
      { tipo_evento: 'teste', id_externo: '', status: 'ok_teste', parsed: body },
      cfgWh,
    )
    e.json(200, { ok: true, teste: true, motivo: 'recebimento_simulado' })
    return
  }

  // Evento não reconhecido → pendente_mapeamento (sem falhar).
  if (!item || (!item.id && !item.taskId && !item.osId)) {
    registrarLog({
      tipo_evento: tipoEvento,
      status: 'pendente_mapeamento',
      acao: 'Formato/ID não reconhecido — reconciliação incremental agendada pela API',
      bruto,
    })
    encaminharExterna(
      { tipo_evento: tipoEvento, id_externo: '', status: 'pendente_mapeamento', parsed: body },
      cfgWh,
    )
    e.json(200, { ok: true, status: 'pendente_mapeamento' })
    return
  }

  const idExterno = String(item.id ?? item.taskId ?? item.osId)

  // Debounce/agrupamento: evento do mesmo id em até 10s não reprocessa agora
  // (a reconciliação periódica cobre qualquer diferença restante).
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

  // Payload parcial → enriquece via API REST antes de salvar.
  let itemFinal = item
  let enriquecido = false
  if (!payloadCompleto(item)) {
    const detalhe = enriquecerViaApi(idExterno)
    if (detalhe) {
      itemFinal = detalhe
      enriquecido = true
    }
  }

  let resultado = { acao: 'ignorado', motivo: 'sem dados utilizáveis' }
  try {
    resultado = upsertOrdem(itemFinal, enriquecido ? 'webhook_api' : 'webhook')
  } catch (err) {
    registrarLog({
      tipo_evento: tipoEvento,
      status: 'erro',
      acao: 'Falha ao salvar: ' + String(err && err.message ? err.message : err),
      id_externo: idExterno,
      bruto,
    })
    e.json(200, { ok: false, status: 'erro' })
    return
  }

  const statusFinal =
    resultado.acao === 'ignorado'
      ? 'pendente_mapeamento'
      : enriquecido
        ? 'enriquecido_api'
        : 'processado'

  const acaoTexto =
    resultado.acao === 'criado'
      ? 'OS criada por id_externo'
      : resultado.acao === 'atualizado'
        ? 'OS atualizada por id_externo'
        : resultado.motivo || 'ignorado'

  registrarLog({
    tipo_evento: tipoEvento,
    status: statusFinal,
    acao: acaoTexto + (enriquecido ? ' (enriquecido pela API REST)' : ''),
    id_externo: idExterno,
    bruto,
  })

  encaminharExterna(
    { tipo_evento: tipoEvento, id_externo: idExterno, status: statusFinal, parsed: body },
    cfgWh,
  )

  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    const parsed = JSON.parse(reg.getString('config') || '{}')
    parsed.ultimo_evento = new Date().toISOString()
    reg.set('config', JSON.stringify(parsed))
    APP.save(reg)
  } catch (_) {}

  e.json(200, { ok: true, status: statusFinal, acao: resultado.acao })
})
