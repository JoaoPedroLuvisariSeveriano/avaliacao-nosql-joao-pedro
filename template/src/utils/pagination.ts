import { PaginationMeta } from '../types/api';
import { HttpError } from './http-error';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;

export interface ParsedPagination {
  page: number;
  limit: number;
  skip: number;
  sort: { createdAt: -1; _id: -1 };
}

function parsePositiveInt(value: unknown, fieldName: string, defaultValue: number): number {
  if (value === undefined || value === '') {
    return defaultValue;
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new HttpError(400, `Parâmetro ${fieldName} deve ser um inteiro maior ou igual a 1.`);
  }
  const normalized = String(value).trim();
  if (!/^\d+$/.test(normalized)) {
    throw new HttpError(400, `Parâmetro ${fieldName} deve ser um inteiro maior ou igual a 1.`);
  }
  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new HttpError(400, `Parâmetro ${fieldName} deve ser um inteiro maior ou igual a 1.`);
  }
  return parsed;
}

/**
 * Interpreta e limita parâmetros de paginação (page >= 1, 1 <= limit <= 50)
 * com ordenação estável por createdAt e _id.
 *
 * Paginação por cursor (keyset) é preferível à paginação por offset (skip/limit)
 * em coleções grandes (onde valores altos de skip degradam a leitura por varrer e
 * descartar documentos) e em bases com inserções/remoções concorrentes (onde
 * o deslocamento de offset provoca itens duplicados ou pulados entre páginas).
 */
export function parsePagination(pageParam?: unknown, limitParam?: unknown): ParsedPagination {
  const page = parsePositiveInt(pageParam, 'page', DEFAULT_PAGE);
  const requestedLimit = parsePositiveInt(limitParam, 'limit', DEFAULT_LIMIT);
  const limit = Math.min(requestedLimit, MAX_LIMIT);
  const skip = (page - 1) * limit;

  return {
    page,
    limit,
    skip,
    sort: { createdAt: -1, _id: -1 },
  };
}

/** Calcula os metadados de paginação para a resposta da listagem. */
export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}
