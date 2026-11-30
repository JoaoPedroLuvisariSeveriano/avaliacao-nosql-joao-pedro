import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/utils/http-error';
import { buildPaginationMeta, parsePagination } from '../src/utils/pagination';
import { buildProductFilter, escapeRegex } from '../src/utils/query-builders';

describe('parsePagination', () => {
  it('usa valores padrão e ordenação estável', () => {
    const result = parsePagination();
    expect(result).toEqual({
      page: 1,
      limit: 10,
      skip: 0,
      sort: { createdAt: -1, _id: -1 },
    });
  });

  it('limita estritamente o parâmetro limit ao máximo de 50', () => {
    const result = parsePagination('2', '100');
    expect(result.page).toBe(2);
    expect(result.limit).toBe(50);
    expect(result.skip).toBe(50);
  });

  it('rejeita page ou limit inválidos com HttpError 400', () => {
    expect(() => parsePagination('0', '10')).toThrow(HttpError);
    expect(() => parsePagination('1', '-5')).toThrow(HttpError);
    expect(() => parsePagination('abc', '10')).toThrow(HttpError);
  });

  it('calcula metadados corretamente', () => {
    expect(buildPaginationMeta(2, 5, 16)).toEqual({
      page: 2,
      limit: 5,
      total: 16,
      totalPages: 4,
    });
  });
});

describe('buildProductFilter', () => {
  it('constrói filtro de igualdade booleana e comparação', () => {
    expect(buildProductFilter({ ativo: 'true' })).toEqual({ ativo: true });
    expect(buildProductFilter({ estoqueMax: '10' })).toEqual({ estoque: { $lte: 10 } });
  });

  it('constrói intervalo de preço e valida limites', () => {
    expect(buildProductFilter({ precoMin: '100', precoMax: '500' })).toEqual({
      preco: { $gte: 100, $lte: 500 },
    });
    expect(() => buildProductFilter({ precoMin: '600', precoMax: '100' })).toThrow(HttpError);
    expect(() => buildProductFilter({ precoMin: '-1' })).toThrow(HttpError);
  });

  it('escapa caracteres especiais de regex no termo', () => {
    const escaped = escapeRegex('usb.*+?^$()[]{}|\\');
    expect(escaped).toBe('usb\\.\\*\\+\\?\\^\\$\\(\\)\\[\\]\\{\\}\\|\\\\');
    const filter = buildProductFilter({ termo: 'usb.*' });
    expect(filter).toEqual({
      $or: [
        { nome: { $regex: 'usb\\.\\*', $options: 'i' } },
        { descricao: { $regex: 'usb\\.\\*', $options: 'i' } },
      ],
    });
  });

  it('combina múltiplas condições com $and por padrão e $or quando modo=ou', () => {
    expect(buildProductFilter({ ativo: 'true', precoMin: '100' })).toEqual({
      $and: [{ ativo: true }, { preco: { $gte: 100 } }],
    });
    expect(buildProductFilter({ ativo: 'true', precoMin: '100', modo: 'ou' })).toEqual({
      $or: [{ ativo: true }, { preco: { $gte: 100 } }],
    });
  });

  it('constrói filtro $exists para somenteComDescricao', () => {
    expect(buildProductFilter({ somenteComDescricao: 'true' })).toEqual({
      descricao: { $exists: true, $ne: '' },
    });
  });

  it('converte categoriaId válido em ObjectId e rejeita inválido', () => {
    const validId = new mongoose.Types.ObjectId().toString();
    const filter = buildProductFilter({ categoriaId: validId }) as { categoriaId: mongoose.Types.ObjectId };
    expect(filter.categoriaId).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(filter.categoriaId.toString()).toBe(validId);
    expect(() => buildProductFilter({ categoriaId: 'invalido' })).toThrow(HttpError);
  });

  it('bloqueia tentativas de NoSQL Injection na query', () => {
    expect(() => buildProductFilter({ $where: '1===1' })).toThrow(HttpError);
    expect(() => buildProductFilter({ ativo: { $ne: false } })).toThrow(HttpError);
  });
});
