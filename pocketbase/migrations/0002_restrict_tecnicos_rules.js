migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('tecnicos')
    // Apenas usuários autenticados podem listar/ver técnicos.
    // Se os registros forem específicos de cada usuário (campo 'dono'),
    // restringe também à propriedade.
    collection.listRule = '@request.auth.id != "" && (dono = "" || dono = @request.auth.id)'
    collection.viewRule = '@request.auth.id != "" && (dono = "" || dono = @request.auth.id)'
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('tecnicos')
    collection.listRule = ''
    collection.viewRule = ''
    app.save(collection)
  },
)
