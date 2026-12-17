//
// Migração 0004 — Coleções normalizadas do fluxo híbrido (API REST + Webhook).
// Fonte única de verdade: proxy da API REST e endpoint do webhook leem/gravam
// nestas coleções. Numeração sequencial às migrações anteriores (0001–0003).
//
migrate(
  (app) => {
    const garantirColecao = (nome, fnCriar, fnCompletar) => {
      let existente = null
      try {
        existente = app.findCollectionByNameOrId(nome)
      } catch (_) {
        existente = null
      }
      if (existente) {
        if (fnCompletar) fnCompletar(existente)
        app.save(existente)
        return existente
      }
      const nova = fnCriar()
      app.save(nova)
      return nova
    }

    // ---------- tecnicos ----------
    garantirColecao(
      'tecnicos',
      () =>
        new Collection({
          name: 'tecnicos',
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'id_externo', type: 'text', required: true, min: 1, max: 128 },
            { name: 'nome', type: 'text', required: true, max: 200 },
            { name: 'iniciais', type: 'text', max: 8 },
            { name: 'cargo', type: 'text', max: 120 },
            { name: 'jornada_horas', type: 'number', min: 0, max: 24 },
            { name: 'ativo', type: 'bool' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_tecnicos_id_externo ON tecnicos (id_externo)'],
        }),
      (col) => {
        if (!col.fields.getByName('id_externo'))
          col.fields.add(new TextField({ name: 'id_externo', required: true, min: 1, max: 128 }))
        if (!col.fields.getByName('nome'))
          col.fields.add(new TextField({ name: 'nome', required: true, max: 200 }))
        if (!col.fields.getByName('iniciais'))
          col.fields.add(new TextField({ name: 'iniciais', max: 8 }))
        if (!col.fields.getByName('cargo'))
          col.fields.add(new TextField({ name: 'cargo', max: 120 }))
        if (!col.fields.getByName('jornada_horas'))
          col.fields.add(new NumberField({ name: 'jornada_horas', min: 0, max: 24 }))
        if (!col.fields.getByName('ativo')) col.fields.add(new BoolField({ name: 'ativo' }))
        col.listRule = ''
        col.viewRule = ''
        col.createRule = null
        col.updateRule = null
        col.deleteRule = null
      },
    )

    // ---------- ordens_servico ----------
    const idTecnicos = app.findCollectionByNameOrId('tecnicos').id
    garantirColecao(
      'ordens_servico',
      () =>
        new Collection({
          name: 'ordens_servico',
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'id_externo', type: 'text', required: true, min: 1, max: 128 },
            { name: 'numero', type: 'text', max: 64 },
            { name: 'cliente', type: 'text', max: 200 },
            { name: 'categoria', type: 'text', max: 80 },
            { name: 'status', type: 'text', max: 40 },
            {
              name: 'tecnico',
              type: 'relation',
              collectionId: idTecnicos,
              maxSelect: 1,
            },
            { name: 'data', type: 'date' },
            { name: 'hora_inicio', type: 'text', max: 8 },
            { name: 'duracao_estimada_horas', type: 'number', min: 0, max: 24 },
            { name: 'endereco', type: 'text', max: 500 },
            { name: 'latitude', type: 'number' },
            { name: 'longitude', type: 'number' },
            { name: 'origem_ultima_atualizacao', type: 'text', max: 20 },
            { name: 'atualizado_em_origem', type: 'date' },
            { name: 'atualizado_em_local', type: 'date' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: [
            'CREATE UNIQUE INDEX idx_ordens_id_externo ON ordens_servico (id_externo)',
            'CREATE INDEX idx_ordens_data ON ordens_servico (data)',
          ],
        }),
      (col) => {
        const add = (f) => {
          if (!col.fields.getByName(f.name)) col.fields.add(f)
        }
        add(new TextField({ name: 'id_externo', required: true, min: 1, max: 128 }))
        add(new TextField({ name: 'numero', max: 64 }))
        add(new TextField({ name: 'cliente', max: 200 }))
        add(new TextField({ name: 'categoria', max: 80 }))
        add(new TextField({ name: 'status', max: 40 }))
        add(
          new RelationField({
            name: 'tecnico',
            collectionId: idTecnicos,
            maxSelect: 1,
          }),
        )
        add(new DateField({ name: 'data' }))
        add(new TextField({ name: 'hora_inicio', max: 8 }))
        add(new NumberField({ name: 'duracao_estimada_horas', min: 0, max: 24 }))
        add(new TextField({ name: 'endereco', max: 500 }))
        add(new NumberField({ name: 'latitude' }))
        add(new NumberField({ name: 'longitude' }))
        add(new TextField({ name: 'origem_ultima_atualizacao', max: 20 }))
        add(new DateField({ name: 'atualizado_em_origem' }))
        add(new DateField({ name: 'atualizado_em_local' }))
        col.listRule = ''
        col.viewRule = ''
        col.createRule = null
        col.updateRule = null
        col.deleteRule = null
      },
    )

    // ---------- posicoes_tecnicos ----------
    garantirColecao(
      'posicoes_tecnicos',
      () =>
        new Collection({
          name: 'posicoes_tecnicos',
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            {
              name: 'tecnico',
              type: 'relation',
              collectionId: idTecnicos,
              cascadeDelete: true,
              maxSelect: 1,
            },
            { name: 'latitude', type: 'number' },
            { name: 'longitude', type: 'number' },
            { name: 'timestamp_leitura', type: 'date' },
            { name: 'origem', type: 'text', max: 40 },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: [
            'CREATE INDEX idx_posicoes_tecnico_ts ON posicoes_tecnicos (tecnico, timestamp_leitura)',
          ],
        }),
    )

    // ---------- metas_capacidade ----------
    garantirColecao(
      'metas_capacidade',
      () =>
        new Collection({
          name: 'metas_capacidade',
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'categoria', type: 'text', required: true, max: 80 },
            { name: 'meta_horas_dia', type: 'number', min: 0, max: 24 },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_metas_categoria ON metas_capacidade (categoria)'],
        }),
    )

    // ---------- sync_logs ----------
    garantirColecao(
      'sync_logs',
      () =>
        new Collection({
          name: 'sync_logs',
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'tipo', type: 'text', required: true, max: 40 },
            { name: 'status_http', type: 'number' },
            { name: 'registros', type: 'number' },
            { name: 'sucesso', type: 'bool' },
            { name: 'ultimo_erro', type: 'text', max: 500 },
            { name: 'detalhe', type: 'json', maxSize: 20000 },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: ['CREATE INDEX idx_sync_logs_created ON sync_logs (created)'],
        }),
    )

    // ---------- webhook_logs ----------
    garantirColecao(
      'webhook_logs',
      () =>
        new Collection({
          name: 'webhook_logs',
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'tipo_evento', type: 'text', max: 80 },
            { name: 'status_processamento', type: 'text', max: 40 },
            { name: 'acao_tomada', type: 'text', max: 250 },
            { name: 'id_externo', type: 'text', max: 128 },
            { name: 'payload_bruto', type: 'json', maxSize: 40000 },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
          ],
          indexes: ['CREATE INDEX idx_webhook_logs_created ON webhook_logs (created)'],
        }),
    )
  },
  (app) => {
    const nomes = [
      'ordens_servico',
      'tecnicos',
      'posicoes_tecnicos',
      'metas_capacidade',
      'sync_logs',
      'webhook_logs',
    ]
    for (const n of nomes) {
      try {
        app.delete(app.findCollectionByNameOrId(n))
      } catch (_) {}
    }
  },
)
