import mongoose from 'mongoose';
import { Category } from '../models/category.model';
import { Product } from '../models/product.model';
import { HttpError } from '../utils/http-error';
import { buildPaginationMeta, parsePagination } from '../utils/pagination';
import { buildProductFilter } from '../utils/query-builders';

export { buildProductFilter };

const CREATE_ALLOWED_FIELDS = new Set([
  'nome',
  'descricao',
  'preco',
  'estoque',
  'ativo',
  'categoriaId',
  'tags',
]);

const UPDATE_ALLOWED_FIELDS = new Set([
  'nome',
  'descricao',
  'preco',
  'ativo',
  'tags',
  'categoriaId',
  'estoqueDelta',
]);

function assertPlainObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Corpo da requisição deve ser um objeto JSON válido.');
  }
  return value as Record<string, unknown>;
}

function assertNoMongoOperators(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoMongoOperators(item);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        throw new HttpError(400, 'Operadores ou chaves reservadas do MongoDB não são permitidos.');
      }
      assertNoMongoOperators(nested);
    }
  }
}

function assertAllowedKeys(payload: Record<string, unknown>, allowed: Set<string>): void {
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) {
      throw new HttpError(400, `Campo não permitido: ${key}.`);
    }
  }
}

function validateObjectId(id: string, label = 'ID'): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `${label} inválido.`);
  }
}

async function ensureCategoryExists(categoriaId: string): Promise<void> {
  validateObjectId(categoriaId, 'categoriaId');
  const exists = await Category.exists({ _id: categoriaId });
  if (!exists) {
    throw new HttpError(404, 'Categoria não encontrada.');
  }
}

function validateNome(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Campo nome deve ser uma string.');
  }
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    throw new HttpError(400, 'Campo nome deve ter entre 2 e 100 caracteres.');
  }
  return trimmed;
}

function validateDescricao(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Campo descricao deve ser uma string.');
  }
  const trimmed = value.trim();
  if (trimmed.length > 500) {
    throw new HttpError(400, 'Campo descricao deve ter no máximo 500 caracteres.');
  }
  return trimmed;
}

function validatePreco(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new HttpError(400, 'Campo preco deve ser um número não negativo.');
  }
  return value;
}

function validateEstoque(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, 'Campo estoque deve ser um número inteiro não negativo.');
  }
  return value;
}

function validateAtivo(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new HttpError(400, 'Campo ativo deve ser booleano.');
  }
  return value;
}

function validateTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'Campo tags deve ser um array de strings.');
  }
  if (value.length > 20) {
    throw new HttpError(400, 'Campo tags permite no máximo 20 itens.');
  }
  const normalized: string[] = [];
  for (const tag of value) {
    if (typeof tag !== 'string') {
      throw new HttpError(400, 'Todos os itens de tags devem ser strings.');
    }
    const clean = tag.trim().toLowerCase();
    if (clean.length === 0 || clean.length > 40) {
      throw new HttpError(400, 'Cada tag deve ter entre 1 e 40 caracteres.');
    }
    normalized.push(clean);
  }
  return normalized;
}

function isMongooseValidationError(err: unknown): err is mongoose.Error.ValidationError {
  return err instanceof mongoose.Error.ValidationError;
}

// TODO 2 – ALUNO: criação e consulta por ID.
export async function createProduct(data: Record<string, unknown>) {
  const payload = assertPlainObject(data);
  assertNoMongoOperators(payload);
  assertAllowedKeys(payload, CREATE_ALLOWED_FIELDS);

  if (payload.nome === undefined || payload.preco === undefined || payload.estoque === undefined || payload.categoriaId === undefined) {
    throw new HttpError(400, 'Campos obrigatórios: nome, preco, estoque e categoriaId.');
  }
  if (typeof payload.categoriaId !== 'string') {
    throw new HttpError(400, 'categoriaId inválido.');
  }

  await ensureCategoryExists(payload.categoriaId);

  const documentToCreate: Record<string, unknown> = {
    nome: validateNome(payload.nome),
    preco: validatePreco(payload.preco),
    estoque: validateEstoque(payload.estoque),
    categoriaId: payload.categoriaId,
    ativo: payload.ativo !== undefined ? validateAtivo(payload.ativo) : true,
    tags: payload.tags !== undefined ? validateTags(payload.tags) : [],
  };

  const descricao = validateDescricao(payload.descricao);
  if (descricao !== undefined) {
    documentToCreate.descricao = descricao;
  }

  try {
    return await Product.create(documentToCreate);
  } catch (err) {
    if (isMongooseValidationError(err)) {
      throw new HttpError(400, 'Dados inválidos para criação do produto.');
    }
    throw err;
  }
}

export async function getProductById(id: string) {
  validateObjectId(id, 'ID do produto');

  const product = await Product.findById(id).populate('categoriaId', 'nome descricao');
  if (!product) {
    throw new HttpError(404, 'Produto não encontrado.');
  }
  return product;
}

// TODO 4 – ALUNO: update com $set e $inc (quando estoqueDelta for informado) e exclusão/desativação.
export async function updateProduct(id: string, data: Record<string, unknown>) {
  validateObjectId(id, 'ID do produto');
  const payload = assertPlainObject(data);
  assertNoMongoOperators(payload);
  assertAllowedKeys(payload, UPDATE_ALLOWED_FIELDS);

  const setFields: Record<string, unknown> = {};

  if (payload.nome !== undefined) {
    setFields.nome = validateNome(payload.nome);
  }
  if (payload.descricao !== undefined) {
    setFields.descricao = validateDescricao(payload.descricao);
  }
  if (payload.preco !== undefined) {
    setFields.preco = validatePreco(payload.preco);
  }
  if (payload.ativo !== undefined) {
    setFields.ativo = validateAtivo(payload.ativo);
  }
  if (payload.tags !== undefined) {
    setFields.tags = validateTags(payload.tags);
  }
  if (payload.categoriaId !== undefined) {
    if (typeof payload.categoriaId !== 'string') {
      throw new HttpError(400, 'categoriaId inválido.');
    }
    await ensureCategoryExists(payload.categoriaId);
    setFields.categoriaId = payload.categoriaId;
  }

  let estoqueDelta: number | undefined;
  if (payload.estoqueDelta !== undefined) {
    if (typeof payload.estoqueDelta !== 'number' || !Number.isInteger(payload.estoqueDelta)) {
      throw new HttpError(400, 'Campo estoqueDelta deve ser um número inteiro.');
    }
    estoqueDelta = payload.estoqueDelta;
  }

  if (Object.keys(setFields).length === 0 && estoqueDelta === undefined) {
    throw new HttpError(400, 'Informe ao menos um campo válido para atualização.');
  }

  const updateDoc: Record<string, unknown> = {};
  if (Object.keys(setFields).length > 0) {
    updateDoc.$set = setFields;
  }
  if (estoqueDelta !== undefined && estoqueDelta !== 0) {
    updateDoc.$inc = { estoque: estoqueDelta };
  }

  try {
    if (estoqueDelta !== undefined && estoqueDelta < 0) {
      // Condição atômica garante que o estoque nunca fique negativo em atualizações concorrentes.
      const updated = await Product.findOneAndUpdate(
        { _id: id, estoque: { $gte: Math.abs(estoqueDelta) } },
        updateDoc,
        { new: true, runValidators: true },
      );
      if (!updated) {
        const exists = await Product.exists({ _id: id });
        if (!exists) {
          throw new HttpError(404, 'Produto não encontrado.');
        }
        throw new HttpError(400, 'Estoque insuficiente: não é permitido estoque negativo.');
      }
      return updated;
    }

    if (Object.keys(updateDoc).length > 0) {
      const updated = await Product.findByIdAndUpdate(id, updateDoc, {
        new: true,
        runValidators: true,
      });
      if (!updated) {
        throw new HttpError(404, 'Produto não encontrado.');
      }
      return updated;
    }

    const existing = await Product.findById(id);
    if (!existing) {
      throw new HttpError(404, 'Produto não encontrado.');
    }
    return existing;
  } catch (err) {
    if (isMongooseValidationError(err)) {
      throw new HttpError(400, 'Dados inválidos para atualização do produto.');
    }
    throw err;
  }
}

export async function deleteProduct(id: string) {
  validateObjectId(id, 'ID do produto');

  const deactivated = await Product.findByIdAndUpdate(
    id,
    { $set: { ativo: false } },
    { new: true, runValidators: true },
  );
  if (!deactivated) {
    throw new HttpError(404, 'Produto não encontrado.');
  }

  return {
    mensagem: 'Produto desativado com sucesso.',
    produto: deactivated,
  };
}

// TODO 5 – ALUNO: paginação, limit máximo 50 e ordenação estável.
export async function listProducts(query: Record<string, unknown>) {
  const filter = buildProductFilter(query);
  const { page, limit, skip, sort } = parsePagination(query.page, query.limit);

  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('categoriaId', 'nome descricao'),
    Product.countDocuments(filter),
  ]);

  return {
    items,
    ...buildPaginationMeta(page, limit, total),
  };
}

// TODO 6 – ALUNO: pipeline de agregação executado 100% no MongoDB.
export async function stockByCategory() {
  return Product.aggregate([
    { $match: { ativo: true } },
    {
      $group: {
        _id: '$categoriaId',
        quantidadeProdutos: { $sum: 1 },
        totalUnidadesEstoque: { $sum: '$estoque' },
        valorTotalEstoque: { $sum: { $multiply: ['$preco', '$estoque'] } },
      },
    },
    {
      $lookup: {
        from: 'categories',
        localField: '_id',
        foreignField: '_id',
        as: 'categoria',
      },
    },
    {
      $unwind: {
        path: '$categoria',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        _id: 0,
        categoriaId: '$_id',
        categoriaNome: { $ifNull: ['$categoria.nome', 'Sem categoria'] },
        quantidadeProdutos: 1,
        totalUnidadesEstoque: 1,
        valorTotalEstoque: { $round: ['$valorTotalEstoque', 2] },
      },
    },
    { $sort: { valorTotalEstoque: -1, categoriaNome: 1 } },
  ]);
}
