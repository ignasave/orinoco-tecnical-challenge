import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import {
  CreateDecisionInputSchema,
  CreateQuoteInputSchema,
  LocaleSchema,
  UpdateDraftInputSchema,
  UpdateRfqInputSchema,
} from '../contracts/index.js';
import { AppError } from '../services/errors.js';
import type { TriageService } from '../services/triage.service.js';

export function buildServer(service: TriageService): FastifyInstance {
  const app = Fastify({ logger: false });

  void app.register(cors, { origin: true });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request payload.',
          details: { issues: error.issues },
        },
      });
    }

    return reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error.',
      },
    });
  });

  app.get('/api/health', async () => ({ status: 'ok' }));

  app.get('/api/workspace', async () => {
    return service.getWorkspace();
  });

  app.post('/api/quotes', async (request, reply) => {
    const input = CreateQuoteInputSchema.parse(request.body);
    const query = request.query as { locale?: string };
    const locale = LocaleSchema.safeParse(query.locale).data ?? 'es';
    const result = await service.ingestQuote(input, locale);
    return reply.status(201).send(result);
  });

  app.post('/api/decisions', async (request, reply) => {
    const input = CreateDecisionInputSchema.parse(request.body);
    const decision = await service.recordDecision(input);
    return reply.status(201).send({ decision });
  });

  app.patch('/api/drafts/:id', async (request) => {
    const params = request.params as { id: string };
    const input = UpdateDraftInputSchema.parse(request.body);
    const draft = await service.updateDraft(params.id, input);
    return { draft };
  });

  app.get('/api/report', async (request) => {
    const query = request.query as { locale?: string };
    const locale = LocaleSchema.safeParse(query.locale).data ?? 'es';
    return service.getReport(locale);
  });

  app.patch('/api/rfq', async (request) => {
    const input = UpdateRfqInputSchema.parse(request.body);
    return service.updateRfqConfig(input);
  });

  app.post('/api/reset', async () => {
    return service.resetWorkspace();
  });

  return app;
}
