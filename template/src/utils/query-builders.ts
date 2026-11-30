import mongoose, { FilterQuery } from 'mongoose';
import { HttpError } from './http-error';

const MAX_TERMO_LENGTH = 100;
const ALLOWED_MODES = new Set(['and', 'e', 'or', 'ou']);

/** Escapa metacaracteres de expressão regular para evitar ReDoS e padrões inválidos. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertQueryString(value: unknown, paramName: string): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, `Parâmetro ${paramName} possui formato inválido.`);
  }
  return value.trim();
}

function parseNonNegativeNumber(value: unknown, paramName: string): number {
  const raw = assertQueryString(value, paramName);
  if (raw === '') {
    throw new HttpError(400, `Parâmetro ${paramName} não pode ser vazio.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um número não negativo.`);
  }
  return num;
}

function parseBooleanString(value: unknown, paramName: string): boolean {
  const normalized = assertQueryString(value, paramName).toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new HttpError(400, `Parâmetro ${paramName} deve ser "true" ou "false".`);
}

/**
 * Constrói filtro MongoDB seguro exclusivamente a partir de parâmetros permitidos,
 * convertendo tipos explicitamente e bloqueando operadores ou chaves com "$" / ".".
 */
export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    throw new HttpError(400, 'Parâmetros de consulta inválidos.');
  }

  for (const [key, val] of Object.entries(query)) {
    if (key.startsWith('$') || key.includes('.')) {
      throw new HttpError(400, 'Operadores MongoDB não são permitidos na consulta.');
    }
    if (val !== undefined && typeof val !== 'string') {
      throw new HttpError(400, `Parâmetro ${key} possui formato inválido.`);
    }
  }

  const conditions: FilterQuery<unknown>[] = [];

  if (query.ativo !== undefined) {
    conditions.push({ ativo: parseBooleanString(query.ativo, 'ativo') });
  }

  if (query.categoriaId !== undefined) {
    const categoriaId = assertQueryString(query.categoriaId, 'categoriaId');
    if (!mongoose.Types.ObjectId.isValid(categoriaId)) {
      throw new HttpError(400, 'Parâmetro categoriaId inválido.');
    }
    conditions.push({ categoriaId: new mongoose.Types.ObjectId(categoriaId) });
  }

  if (query.estoqueMax !== undefined) {
    const estoqueMax = parseNonNegativeNumber(query.estoqueMax, 'estoqueMax');
    conditions.push({ estoque: { $lte: estoqueMax } });
  }

  const hasPrecoMin = query.precoMin !== undefined;
  const hasPrecoGt = query.precoGt !== undefined;
  const hasPrecoMax = query.precoMax !== undefined;

  if (hasPrecoMin || hasPrecoGt || hasPrecoMax) {
    const precoMin = hasPrecoMin ? parseNonNegativeNumber(query.precoMin, 'precoMin') : undefined;
    const precoGt = hasPrecoGt ? parseNonNegativeNumber(query.precoGt, 'precoGt') : undefined;
    const precoMax = hasPrecoMax ? parseNonNegativeNumber(query.precoMax, 'precoMax') : undefined;

    if (precoMin !== undefined && precoMax !== undefined && precoMin > precoMax) {
      throw new HttpError(400, 'Parâmetro precoMin não pode ser maior que precoMax.');
    }
    if (precoGt !== undefined && precoMax !== undefined && precoGt >= precoMax) {
      throw new HttpError(400, 'Parâmetro precoGt deve ser menor que precoMax.');
    }

    const precoFilter: Record<string, number> = {};
    if (precoMin !== undefined) precoFilter.$gte = precoMin;
    if (precoGt !== undefined) precoFilter.$gt = precoGt;
    if (precoMax !== undefined) precoFilter.$lte = precoMax;

    conditions.push({ preco: precoFilter });
  }

  if (query.termo !== undefined) {
    const rawTermo = assertQueryString(query.termo, 'termo');
    if (rawTermo.length > MAX_TERMO_LENGTH) {
      throw new HttpError(400, `Parâmetro termo deve ter no máximo ${MAX_TERMO_LENGTH} caracteres.`);
    }
    if (rawTermo.length > 0) {
      const escaped = escapeRegex(rawTermo);
      conditions.push({
        $or: [
          { nome: { $regex: escaped, $options: 'i' } },
          { descricao: { $regex: escaped, $options: 'i' } },
        ],
      });
    }
  }

  if (query.somenteComDescricao !== undefined) {
    const onlyWithDescription = parseBooleanString(
      query.somenteComDescricao,
      'somenteComDescricao',
    );
    if (onlyWithDescription) {
      conditions.push({ descricao: { $exists: true, $ne: '' } });
    } else {
      conditions.push({ $or: [{ descricao: { $exists: false } }, { descricao: '' }] });
    }
  }

  let modo = 'and';
  if (query.modo !== undefined) {
    modo = assertQueryString(query.modo, 'modo').toLowerCase();
    if (!ALLOWED_MODES.has(modo)) {
      throw new HttpError(400, 'Parâmetro modo deve ser "and", "e", "or" ou "ou".');
    }
  }

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return modo === 'or' || modo === 'ou' ? { $or: conditions } : { $and: conditions };
}
