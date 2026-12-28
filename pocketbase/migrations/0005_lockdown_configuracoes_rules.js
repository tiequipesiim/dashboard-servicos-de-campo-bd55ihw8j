//
// Item 5 da auditoria de segurança — fecha a leitura da coleção 'configuracoes'
// pela API pública do PocketBase.
//
// Antes: TODAS as regras (list/view/create/update/delete) eram "" — string
// vazia em PocketBase = acesso PÚBLICO (nem exige login). Isso permitia listar
// registros da coleção por qualquer um. O campo 'valor' (onde fica a chave de
// API do Field Control, registro "field_control_api") já estava hidden desde
// 0003, mas 'chave'/'config' continuavam legíveis (e 'create'/'update'
// públicos permitiam sobrescrever a chave e as travas dos crons).
//
// Depois: regras = null (somente superusuário). Os hooks (fieldcontrol.pb.js,
// webhook.pb.js, fieldcontrol-jobs.pb.js) usam APP.findFirstRecordByFilter /
// new Record(col) com o app de superusuário — imunes a regras de API — e
// continuam lendo/escrevendo 'valor' normalmente. O frontend nunca acessa
// 'configuracoes' direto: toda a tela de configurações passa pelas rotas
// /backend/v1/fieldcontrol/* (status, config, sync, webhook-config), então o
// painel segue mostrando "configurado: sim/não" e o botão "Sincronizar agora"
// continua acionável, sem expor a chave.
//
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('configuracoes')
    collection.listRule = null
    collection.viewRule = null
    collection.createRule = null
    collection.updateRule = null
    collection.deleteRule = null
    // Segunda camada: mantém o campo do segredo oculto na API (idempotente).
    const valor = collection.fields.getByName('valor')
    if (valor) {
      valor.hidden = true
    }
    app.save(collection)
  },
  (app) => {
    // Reverte ao estado anterior às regras públicas ("" = público).
    const collection = app.findCollectionByNameOrId('configuracoes')
    collection.listRule = ''
    collection.viewRule = ''
    collection.createRule = ''
    collection.updateRule = ''
    collection.deleteRule = ''
    const valor = collection.fields.getByName('valor')
    if (valor) {
      valor.hidden = false
    }
    app.save(collection)
  },
)
