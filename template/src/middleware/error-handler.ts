import { ErrorRequestHandler } from 'express';
import { HttpError } from '../utils/http-error';

// Não envia stack trace, URI, credenciais ou detalhes internos ao consumidor da API.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  void _next;
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ erro: err.message });
    return;
  }

  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({ erro: 'JSON inválido no corpo da requisição.' });
    return;
  }

  console.error('Falha interna ao processar requisição.');
  res.status(500).json({ erro: 'Erro interno do servidor.' });
};
