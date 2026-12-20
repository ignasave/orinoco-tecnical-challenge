import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

describe('architecture: ESLint layer boundaries', () => {
  const eslint = new ESLint({ cwd: process.cwd() });

  const forbiddenDomainImports = [
    "import React from 'react';",
    "import Fastify from 'fastify';",
    "import { sqliteTable } from 'drizzle-orm/sqlite-core';",
    "import { createClient } from '@libsql/client';",
    "import OpenAI from 'openai';",
    "import { TriageService } from '../services/triage.service.js';",
    "import { buildServer } from '../server/app.js';",
  ];

  it('rejects infrastructure and framework imports inside src/domain', async () => {
    const virtualFile = path.resolve(process.cwd(), 'src/domain/__boundary_probe__.ts');
    for (const stmt of forbiddenDomainImports) {
      const results = await eslint.lintText(`${stmt}\nexport const probe = 1;\n`, {
        filePath: virtualFile,
      });
      const ruleIds = results.flatMap((r) => r.messages.map((m) => m.ruleId));
      expect(ruleIds, `Expected ESLint to reject: ${stmt}`).toContain('no-restricted-imports');
    }
  });

  const forbiddenWebImports = [
    "import Fastify from 'fastify';",
    "import { createClient } from '@libsql/client';",
    "import OpenAI from 'openai';",
    "import { TriageService } from '../services/triage.service.js';",
  ];

  it('rejects backend, DB, and LLM imports inside src/web', async () => {
    const virtualFile = path.resolve(process.cwd(), 'src/web/__boundary_probe__.ts');
    for (const stmt of forbiddenWebImports) {
      const results = await eslint.lintText(`${stmt}\nexport const probe = 1;\n`, {
        filePath: virtualFile,
      });
      const ruleIds = results.flatMap((r) => r.messages.map((m) => m.ruleId));
      expect(ruleIds, `Expected ESLint to reject: ${stmt}`).toContain('no-restricted-imports');
    }
  });
});
