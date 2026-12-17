//
// Oculta o campo 'valor' da coleção 'configuracoes' — onde fica a chave de API
// do Field Control — para que nenhuma leitura via API (regras públicas vazias
// da coleção) possa devolver a chave ao frontend. A chave passa a ser lida e
// escrita APENAS por hooks server-side (pb_hooks), que rodam como superusuário
// e enxergam campos ocultos.
// Adiciona também 'config' (preferências não sensíveis: user_agent, intervalo).
//
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('configuracoes')
    if (!collection.fields.getByName('config')) {
      collection.fields.add(new TextField({ name: 'config' }))
    }
    const valor = collection.fields.getByName('valor')
    if (valor) {
      valor.hidden = true
    }
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('configuracoes')
    const valor = collection.fields.getByName('valor')
    if (valor) {
      valor.hidden = false
    }
    const config = collection.fields.getByName('config')
    if (config) {
      collection.fields.removeByName('config')
    }
    app.save(collection)
  },
)
