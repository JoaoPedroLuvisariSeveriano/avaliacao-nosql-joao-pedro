# Evidências do estudante

Nome: João Pedro Luvisari Severiano  
Turma: DSM - 3º semestre (FATEC Jacareí)  
Data: 30/11/2026  

---

## 1. API e CRUD
- **Health Check (`GET /api/health`)**: HTTP `200` — `{ "status": "ok", "database": true }`
- **POST (`POST /api/products`)**:
  - Produto válido com `categoriaId` real (`Periféricos`): HTTP `201` — retornou documento criado com `_id`, `createdAt`, `updatedAt`, `nome: "Monitor 24 Teste P2"`, `preco: 899.9`, `estoque: 10`, `ativo: true`.
  - Validações de entrada: preço negativo -> HTTP `400`; estoque não inteiro -> HTTP `400`; `categoriaId` inválido -> HTTP `400`; `categoriaId` inexistente -> HTTP `404`; payload com operador `$where` -> HTTP `400`.
- **GET por ID (`GET /api/products/:id`)**:
  - ID válido: HTTP `200` — retornou produto com `categoriaId` populado (`nome`, `descricao`).
  - ID inválido (`abc-invalido`): HTTP `400`.
  - ID inexistente (`000000000000000000000000`): HTTP `404`.
- **PATCH (`PATCH /api/products/:id`)**:
  - Atualização com `{ "preco": 950, "estoqueDelta": -2, "descricao": "Monitor atualizado" }` usando `$set` e `$inc`: HTTP `200` — `preco: 950`, `estoque: 8`, `descricao: "Monitor atualizado"`.
  - Bloqueio de estoque negativo (`{ "estoqueDelta": -9999 }`): HTTP `400` — `{ "erro": "Estoque insuficiente: não é permitido estoque negativo." }` (garantido atomicamente via `estoque: { $gte: Math.abs(estoqueDelta) }`).
- **DELETE (`DELETE /api/products/:id`)**:
  - Desativação lógica preservando histórico: HTTP `200` — `produto.ativo: false`.

---

## 2. Operadores
- **Igualdade**: `GET /api/products?ativo=true` -> HTTP `200` (13 documentos ativos no teste com produto criado; 12 no conjunto base), usando igualdade booleana `{ ativo: true }`.
- **Comparação/intervalo**:
  - `GET /api/products?estoqueMax=10` -> HTTP `200` (`$lte: 10`, 10 itens).
  - `GET /api/products?precoMin=100&precoMax=500` -> HTTP `200` (`$gte: 100, $lte: 500`, 6 itens).
- **Regex**:
  - `GET /api/products?termo=usb` -> HTTP `200` (4 itens encontrados, busca case-insensitive com `$regex` e `$options: "i"` em `nome` e `descricao`).
  - `GET /api/products?termo=usb.*+?^$()` -> HTTP `200` (0 itens, metacaracteres escapados com segurança sem erro de regex ou ReDoS).
- **Operadores lógicos**:
  - `GET /api/products?ativo=true&precoMin=100` (`$and` padrão) -> HTTP `200` (10 itens atendendo ambas as condições).
  - `GET /api/products?ativo=true&precoMin=100&modo=ou` (`$or`) -> HTTP `200` (16 itens atendendo ao menos uma das condições).
- **`$exists`**:
  - `GET /api/products?somenteComDescricao=true` -> HTTP `200` (`{ descricao: { $exists: true, $ne: "" } }`, 17 itens).

---

## 3. Paginação e aggregation
- **Parâmetros de paginação testados**:
  - `GET /api/products?page=1&limit=5` -> HTTP `200`: `{ page: 1, limit: 5, total: 17, totalPages: 4, items: [...] (5 itens) }`.
  - `GET /api/products?page=1&limit=100` -> HTTP `200`: `{ page: 1, limit: 50, total: 17, totalPages: 1 }` (comprovando teto estrito `MAX_LIMIT = 50`).
  - Ordenação estável aplicada: `{ createdAt: -1, _id: -1 }`.
- **Resultado do relatório por categoria (`GET /api/reports/stock-by-category`)**:
  - Pipeline executado 100% no MongoDB (`$match` -> `$group` -> `$lookup` -> `$unwind` -> `$project` com `$round` -> `$sort`), HTTP `200`:
  ```json
  [
    {
      "categoriaId": "6b0e09c0d16ee22840eda1c2",
      "categoriaNome": "Informática",
      "quantidadeProdutos": 3,
      "totalUnidadesEstoque": 16,
      "valorTotalEstoque": 66500
    },
    {
      "categoriaId": "6b0e09c0d16ee22840eda1c5",
      "categoriaNome": "Armazenamento",
      "quantidadeProdutos": 3,
      "totalUnidadesEstoque": 91,
      "valorTotalEstoque": 18380
    },
    {
      "categoriaId": "6b0e09c0d16ee22840eda1c3",
      "categoriaNome": "Periféricos",
      "quantidadeProdutos": 3,
      "totalUnidadesEstoque": 62,
      "valorTotalEstoque": 14959
    },
    {
      "categoriaId": "6b0e09c0d16ee22840eda1c4",
      "categoriaNome": "Áudio",
      "quantidadeProdutos": 3,
      "totalUnidadesEstoque": 46,
      "valorTotalEstoque": 6947.5
    }
  ]
  ```

---

## 4. Segurança e monitoramento
- **Como as credenciais são protegidas**:
  - O arquivo `.env` está listado no `.gitignore` (assim como `node_modules/`, `dist/` e `backup/`), nunca sendo versionado.
  - Em documentação e exemplos utiliza-se URI mascarada (`mongodb+srv://<usuario>:<senha>@<cluster>/avaliacao_nosql_dsm`) ou URI local de teste (`mongodb://127.0.0.1:27017/avaliacao_nosql_dsm`).
  - A aplicação não imprime `MONGODB_URI` nos logs (`src/config/database.ts`) e o `errorHandler` (`src/middleware/error-handler.ts`) jamais retorna stack traces, URIs ou detalhes internos nas respostas HTTP.
  - Em ambiente de produção, recomenda-se usuário MongoDB com privilégio mínimo (`readWrite` restrito apenas ao banco da aplicação).
- **Validações/filtros permitidos**:
  - Whitelist estrita de campos no `POST` (`nome`, `descricao`, `preco`, `estoque`, `ativo`, `categoriaId`, `tags`) e no `PATCH` (mesmos campos + `estoqueDelta`), além de whitelist explícita de query params (`ativo`, `categoriaId`, `estoqueMax`, `precoMin`, `precoMax`, `precoGt`, `termo`, `somenteComDescricao`, `modo`, `page`, `limit`).
  - Bloqueio recursivo de chaves iniciadas com `$` ou contendo `.`, rejeição de valores não-string na query string (ex.: `?ativo[$ne]=false` -> HTTP `400`), limite de 100 caracteres e escape de regex no parâmetro `termo`.
- **Índices criados em `products`**:
  - `{ categoriaId: 1, ativo: 1 }` (`categoriaId_1_ativo_1`)
  - `{ ativo: 1, preco: 1 }` (`ativo_1_preco_1`)
- **Monitoramento com `explain("executionStats")`** para `db.products.find({ ativo: true, preco: { $gte: 100, $lte: 1000 } }).explain("executionStats")`:
  - **Antes dos índices (`COLLSCAN`)**:
    - Estágio/plano: `COLLSCAN`
    - `nReturned`: `6`
    - `executionTimeMillis`: `0`
    - `totalDocsExamined / totalKeysExamined`: `16` / `0` (varreu todos os 16 documentos da coleção)
  - **Depois dos índices (`IXSCAN` com `ativo_1_preco_1`)**:
    - Estágio/plano: `FETCH` -> `IXSCAN` (índice `ativo_1_preco_1`)
    - `nReturned`: `6`
    - `executionTimeMillis`: `17`
    - `totalDocsExamined / totalKeysExamined`: `6` / `6` (examinou exatamente os 6 documentos e 6 chaves correspondentes ao intervalo indexado)

---

## 5. Backup e restauração
- **Comando de backup**:
  ```bash
  mongodump --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm" --out="./backup"
  ```
  (Em ambiente Atlas com autenticação, usar `mongodb+srv://<usuario>:<senha>@<cluster>/avaliacao_nosql_dsm` sem expor credenciais no repositório.)
  Arquivos gerados em `./backup/avaliacao_nosql_dsm/`: `categories.bson`, `categories.metadata.json`, `products.bson`, `products.metadata.json`, `prelude.json`.
- **Comando de restauração**:
  ```bash
  mongorestore --drop --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_restore" ./backup/avaliacao_nosql_dsm
  ```
- **Como confirmou a restauração**:
  - Saída do `mongorestore`: `20 document(s) restored successfully. 0 document(s) failed to restore.`
  - Consulta direta ao banco de destino `avaliacao_nosql_dsm_restore` confirmando `categories`: `4` documentos, `products`: `16` documentos e restauração integral dos índices (`_id_`, `categoriaId_1_ativo_1`, `ativo_1_preco_1`).
