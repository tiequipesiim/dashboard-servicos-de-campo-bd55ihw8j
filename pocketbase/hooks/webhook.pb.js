//
// Webhook receptor do Field Control — Skip Cloud (PocketBase pb_hooks).
//
// Rota pública: POST /backend/v1/webhook/fieldcontrol
//   (contrato consumido por src/services/integracaoHibrida.ts — testarWebhookLocal)
//
// Eventos reconhecidos via header X-FieldControl-Event (fallback body.event
// apenas para testes manuais): order-created, order-updated, task-created,
// task-updated, task-start-route, task-route-started, task-started,
// task-completed, task-reported, employee-created, ticket-*.
//
// Idempotência: X-FieldControl-Delivery — se o delivery já existe em
// webhook_logs, responde 200 sem reprocessar.
// Auditoria: X-FieldControl-Account gravado no log.
//
// Autenticação HTTP Basic opcional: usuário/senha salvos APENAS no servidor
// (coleção configuracoes, chave "field_control_webhook", config JSON:
// usuario_wh/senha_wh — nunca devolvidos em nenhuma resposta). Vazios =
// aceita sem Authorization; preenchidos = exige Basic válido (401 se não).
// Compatibilidade: o que a tela chama de "Segredo" pode vir como
// "usuario:senha" (ou só usuário) — lido como par Basic.
//
// O corpo bruto é lido com toString(e.request.body) — o corpo chega como
// reader (Go) e String(reader) direta produzia "[object Object]", o que
// quebrava o JSON.parse e a extração do ID ("sem ID no payload").
// NUNCA usar sleep: validar, salvar/logar e responder 200 imediatamente.
// Payload bruto é limitado e rotacionado em webhook_logs.
//
// REGRAS DA JSVM: ZERO declarações fora dos callbacks — no nível raiz deste
// arquivo só existem chamadas routerAdd. Nada de function/const/let/var no
// topo, nem URLs nem helpers. Código repetido literalmente dentro do callback.
//

routerAdd('POST', '/backend/v1/webhook/fieldcontrol', (e) => {
  const APP = e.app
  let BRUTO = ''
  try {
    BRUTO = String(toString(e.request.body) || '')
  } catch (_) {
    BRUTO = ''
  }
  if (String(BRUTO).trim() === '' || String(BRUTO).indexOf('[object ') === 0) {
    // Fallback: corpo já interpretado pelo requestInfo (uso interno do roteador).
    try {
      const info = e.requestInfo()
      if (info && info.body && typeof info.body === 'object') {
        if (Object.keys(info.body).length > 0) BRUTO = JSON.stringify(info.body)
      }
    } catch (_) {}
  }

  // ---------- 1. Autenticação Basic opcional ----------
  let usuario = ''
  let senha = ''
  let webhookAtivo = true
  try {
    const reg = APP.findFirstRecordByFilter('configuracoes', 'chave = "field_control_webhook"')
    const cfg = JSON.parse(reg.getString('config') || '{}')
    usuario = String(cfg.usuario_wh === undefined ? '' : cfg.usuario_wh).trim()
    senha = String(cfg.senha_wh === undefined ? '' : cfg.senha_wh).trim()
    webhookAtivo = cfg.webhook_ativo !== false
  } catch (_) {}
  if (usuario !== '' || senha !== '') {
    let autorizacao = ''
    try {
      autorizacao = String(e.request.header.get('Authorization') || '')
    } catch (_) {
      autorizacao = ''
    }
    let valido = false
    if (autorizacao.toLowerCase().indexOf('basic ') === 0) {
      try {
        const decodificado = $security.unbase64(autorizacao.slice(6).trim())
        const separador = decodificado.indexOf(':')
        const userOk =
          separador >= 0
            ? decodificado.slice(0, separador) === usuario
            : usuario === '' && senha === ''
        const senhaOk = separador >= 0 ? decodificado.slice(separador + 1) === senha : true
        valido = userOk && senhaOk && (separador >= 0 || usuario === '')
      } catch (_) {
        valido = false
      }
    }
    if (!valido) {
      e.json(401, { ok: false, erro: 'Autenticação inválida (Basic Auth exigido).' })
      return
    }
  }
  if (!webhookAtivo) {
    e.json(200, { ok: true, ignorado: 'Processamento do webhook desativado.' })
    return
  }

  // ---------- 2. Idempotência por X-FieldControl-Delivery ----------
  let delivery = ''
  try {
    delivery = String(e.request.header.get('X-FieldControl-Delivery') || '').trim()
  } catch (_) {
    delivery = ''
  }
  if (delivery !== '') {
    let duplicado = false
    try {
      const existentes = APP.findRecordsByFilter(
        'webhook_logs',
        'payload_bruto ~ "' + delivery.replace(/"/g, '') + '"',
        '-created',
        1,
        0,
      )
      duplicado = existentes.length > 0
    } catch (_) {
      duplicado = false
    }
    if (duplicado) {
      e.json(200, {
        ok: true,
        duplicado: true,
        mensagem: 'Delivery já processado — ignorado (idempotência).',
      })
      return
    }
  }

  // ---------- 3. Parse do corpo ----------
  let corpo = null
  try {
    corpo = JSON.parse(BRUTO)
  } catch (_) {
    corpo = null
  }
  let evento = ''
  try {
    evento = String(e.request.header.get('X-FieldControl-Event') || '').trim()
  } catch (_) {
    evento = ''
  }
  let conta = ''
  try {
    conta = String(e.request.header.get('X-FieldControl-Account') || '').trim()
  } catch (_) {
    conta = ''
  }
  if (evento === '' && corpo && typeof corpo === 'object' && corpo.event) {
    evento = String(corpo.event).trim()
  }

  let idExterno = ''
  let recurso = null
  let tipoRecurso = ''
  if (corpo && typeof corpo === 'object') {
    const candidatos = [
      corpo.order,
      corpo.task,
      corpo.employee,
      corpo.ticket,
      corpo.data,
      corpo.record,
      corpo.payload,
      corpo,
    ]
    for (const candidato of candidatos) {
      if (!candidato || typeof candidato !== 'object') continue
      const idCand = String(candidato.id === undefined || candidato.id === null ? '' : candidato.id)
      const idAlt = String(
        candidato.identifier === undefined || candidato.identifier === null
          ? ''
          : candidato.identifier,
      )
      if (idCand || idAlt) {
        recurso = candidato
        idExterno = idCand || idAlt
        tipoRecurso =
          corpo.order === candidato
            ? 'order'
            : corpo.task === candidato
              ? 'task'
              : corpo.employee === candidato
                ? 'employee'
                : corpo.ticket === candidato
                  ? 'ticket'
                  : corpo.data === candidato
                    ? 'data'
                    : corpo.record === candidato
                      ? 'record'
                      : 'body'
        break
      }
    }
  }

  // ---------- 4. Log do recebimento (payload bruto limitado) ----------
  let logWebhook = null
  try {
    const colLog = APP.findCollectionByNameOrId('webhook_logs')
    logWebhook = new Record(colLog)
    logWebhook.set('tipo_evento', evento === '' ? 'desconhecido' : evento.slice(0, 80))
    logWebhook.set('status_processamento', 'recebido')
    logWebhook.set(
      'acao_tomada',
      'Recebido via webhook' +
        (conta ? ' (account: ' + conta.slice(0, 40) + ')' : '') +
        (delivery ? ' (delivery: ' + delivery.slice(0, 60) + ')' : ''),
    )
    logWebhook.set('id_externo', idExterno.slice(0, 128))
    logWebhook.set('payload_bruto', (BRUTO || '{}').slice(0, 38000))
    APP.save(logWebhook)
  } catch (_) {
    logWebhook = null
  }

  const concluirLog = (status, acao) => {
    try {
      if (!logWebhook) return
      logWebhook.set('status_processamento', String(status || '').slice(0, 40))
      logWebhook.set('acao_tomada', String(acao || '').slice(0, 250))
      APP.save(logWebhook)
    } catch (_) {}
  }

  // ---------- 5. Identificar o evento e o recurso ----------
  const eventoLc = evento.toLowerCase()
  const ehTeste = eventoLc === '' && BRUTO === JSON.stringify({ teste: true })
  if (delivery !== '' && logWebhook) {
    try {
      const brutoAtual = logWebhook.getString('payload_bruto') || ''
      if (brutoAtual.indexOf(delivery) < 0) {
        logWebhook.set(
          'payload_bruto',
          (
            brutoAtual.slice(0, 37000) +
            (brutoAtual ? ', ' : '') +
            '"__delivery":"' +
            delivery.slice(0, 120) +
            '"'
          ).slice(0, 38000),
        )
        APP.save(logWebhook)
      }
    } catch (_) {}
  }
  if (ehTeste) {
    concluirLog('teste_ok', 'Teste manual recebido — nenhum dado alterado.')
    e.json(200, { ok: true, teste: true })
    return
  }

  let resultado = 'pendente_mapeamento'
  let acao = 'Formato/ID não reconhecido — reconciliação incremental pela API REST.'

  if (idExterno && recurso) {
    // ---------- 5a. order-created / order-updated ----------
    if (eventoLc.indexOf('order-') === 0 || tipoRecurso === 'order') {
      resultado = 'aplicado'
      acao = 'Ordem ' + idExterno + ' recebida — sincronização REST reconciliará os campos.'
      try {
        let ordem = null
        try {
          ordem = APP.findFirstRecordByFilter(
            'ordens_servico',
            'id_externo = "' + idExterno.replace(/"/g, '') + '"',
          )
        } catch (_) {
          ordem = null
        }
        const col = APP.findCollectionByNameOrId('ordens_servico')
        if (!ordem) {
          ordem = new Record(col)
          ordem.set('id_externo', idExterno)
        }
        const dados = recurso
        ordem.set(
          'numero',
          String(dados.identifier === undefined ? '' : dados.identifier).slice(0, 64),
        )
        if (dados.customer && dados.customer.name)
          ordem.set('cliente', String(dados.customer.name).slice(0, 200))
        if (dados.service && dados.service.name)
          ordem.set('categoria', String(dados.service.name).slice(0, 80))
        if (dados.status) ordem.set('status', String(dados.status).slice(0, 40))
        if (dados.address && typeof dados.address === 'object') {
          const partes = [
            String(dados.address.street === undefined ? '' : dados.address.street),
            String(dados.address.number === undefined ? '' : dados.address.number),
            String(dados.address.city === undefined ? '' : dados.address.city),
          ].filter((p) => {
            return p
          })
          if (partes.length) ordem.set('endereco', partes.join(', ').slice(0, 500))
          if (dados.address.coords && typeof dados.address.coords === 'object') {
            ordem.set(
              'latitude',
              Number(
                dados.address.coords.latitude === undefined ? 0 : dados.address.coords.latitude,
              ) || 0,
            )
            ordem.set(
              'longitude',
              Number(
                dados.address.coords.longitude === undefined ? 0 : dados.address.coords.longitude,
              ) || 0,
            )
          }
        }
        ordem.set('origem_ultima_atualizacao', 'webhook')
        ordem.set('atualizado_em_local', new Date().toISOString())
        APP.save(ordem)
        acao = 'Ordem ' + idExterno + ' criada/atualizada a partir do webhook.'
        resultado = 'aplicado'
      } catch (erro) {
        resultado = 'erro_aplicacao'
        acao = 'Erro ao aplicar order: ' + String(erro).slice(0, 150)
      }
    }
    // ---------- 5b. task-* ----------
    else if (eventoLc.indexOf('task-') === 0 || tipoRecurso === 'task') {
      resultado = 'aplicado'
      acao = 'Atividade ' + idExterno + ' recebida.'
      try {
        const idOrdemExt = String(recurso.order && recurso.order.id ? recurso.order.id : '')
        let ordem = null
        if (idOrdemExt) {
          try {
            ordem = APP.findFirstRecordByFilter(
              'ordens_servico',
              'id_externo = "' + idOrdemExt.replace(/"/g, '') + '"',
            )
          } catch (_) {
            ordem = null
          }
        }
        if (ordem) {
          if (recurso.status) ordem.set('status', String(recurso.status).slice(0, 40))
          const sched =
            recurso.scheduling && typeof recurso.scheduling === 'object' ? recurso.scheduling : null
          if (sched && sched.date) {
            ordem.set('data', String(sched.date).slice(0, 10))
            if (sched.time) ordem.set('hora_inicio', String(sched.time).slice(0, 8))
          }
          const durMin = Number(recurso.duration === undefined ? 0 : recurso.duration) || 0
          if (durMin > 0) ordem.set('duracao_estimada_horas', Math.min(24, durMin / 60))
          ordem.set('origem_ultima_atualizacao', 'webhook')
          ordem.set('atualizado_em_local', new Date().toISOString())
          const empId = String(recurso.employee && recurso.employee.id ? recurso.employee.id : '')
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
          acao = 'Atividade ' + idExterno + ' aplicada à ordem ' + idOrdemExt + '.'
          resultado = 'aplicado'
        } else {
          resultado = 'reconciliacao_api'
          acao =
            'Atividade ' +
            idExterno +
            ' sem ordem local (' +
            (idOrdemExt || 'sem order.id') +
            ') — reconciliação incremental pela API REST.'
        }
        resultado = resultado === 'aplicado' ? 'aplicado' : resultado
      } catch (erro) {
        resultado = 'erro_aplicacao'
        acao = 'Erro ao aplicar task ' + idExterno + ': ' + String(erro).slice(0, 150)
      }
    }
    // ---------- 5c. employee-created / employee-updated ----------
    else if (eventoLc.indexOf('employee-') === 0 || tipoRecurso === 'employee') {
      resultado = 'aplicado'
      acao = 'Colaborador ' + idExterno + ' recebido.'
      try {
        let tecnico = null
        try {
          tecnico = APP.findFirstRecordByFilter(
            'tecnicos',
            'id_externo = "' + idExterno.replace(/"/g, '') + '"',
          )
        } catch (_) {
          tecnico = null
        }
        const colTec = APP.findCollectionByNameOrId('tecnicos')
        if (!tecnico) {
          tecnico = new Record(colTec)
          tecnico.set('id_externo', idExterno)
        }
        const nome = String(
          recurso.name === undefined || recurso.name === null || recurso.name === ''
            ? 'Técnico ' + idExterno
            : recurso.name,
        )
        tecnico.set('nome', nome.slice(0, 200))
        if (!tecnico.getString('iniciais')) {
          const iniciais = nome
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => {
              return p[0] === undefined ? '' : String(p[0]).toUpperCase()
            })
            .join('')
          tecnico.set('iniciais', iniciais)
        }
        tecnico.set('ativo', recurso.isActive === undefined ? true : Boolean(recurso.isActive))
        APP.save(tecnico)
        acao = 'Colaborador ' + idExterno + ' criado/atualizado a partir do webhook.'
        resultado = 'aplicado'
      } catch (erro) {
        resultado = 'erro_aplicacao'
        acao = 'Erro ao aplicar employee: ' + String(erro).slice(0, 150)
      }
    }
    // ---------- 5d. ticket-* e outros eventos não mapeados ----------
    else if (eventoLc.indexOf('ticket-') === 0 || tipoRecurso === 'ticket') {
      resultado = 'pendente_mapeamento'
      acao = 'Evento ticket-* recebido — payload bruto guardado para mapeamento futuro.'
    }
    // ---------- 5e. evento reconhecido sem handler ----------
    else {
      resultado = 'pendente_mapeamento'
      acao = 'Evento ' + evento.slice(0, 60) + ' sem handler — payload bruto guardado.'
    }
  } else if (evento !== '') {
    resultado = 'pendente_mapeamento'
    acao = 'Evento ' + evento.slice(0, 60) + ' sem ID no payload — guardado para análise.'
  }

  concluirLog(resultado, acao)

  // ---------- 6. Rotação: manter no máximo 500 logs de webhook ----------
  let totalLogs = 0
  try {
    totalLogs = Number(APP.countRecordsByFilter('webhook_logs', '')) || 0
  } catch (_) {
    totalLogs = 0
  }
  if (totalLogs > 500) {
    let antigos = []
    try {
      antigos = APP.findRecordsByFilter('webhook_logs', '', '-created', 1000000, 500)
    } catch (_) {
      antigos = []
    }
    for (const antigo of antigos) {
      try {
        APP.delete(antigo)
      } catch (_) {}
    }
  }

  e.json(200, { ok: true, evento: evento, id_externo: idExterno, status: resultado })
})
