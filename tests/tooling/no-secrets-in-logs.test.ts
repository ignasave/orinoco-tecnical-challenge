import type OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { OpenAiQuoteExtractor } from '../../src/llm/extractor.js';
import { redactSecrets } from '../../src/llm/redact.js';

describe('security: no secrets in logs or errors', () => {
  it('redacts API keys and bearer tokens from arbitrary strings', () => {
    const fakeKey = 'sk-proj-superSecretKeyValue1234567890';
    const raw = `401 Unauthorized for Authorization: Bearer ${fakeKey} while calling OpenAI`;
    const clean = redactSecrets(raw, [fakeKey]);

    expect(clean).not.toContain(fakeKey);
    expect(clean).toContain('[REDACTED]');
  });

  it('never leaks the configured OPENAI_API_KEY to console output when the SDK fails', async () => {
    const fakeKey = 'sk-test-never-leak-this-987654321';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const fakeClient = {
      chat: {
        completions: {
          create: vi
            .fn()
            .mockRejectedValue(
              new Error(`Upstream 401: header Authorization: Bearer ${fakeKey} rejected`),
            ),
        },
      },
    } as unknown as OpenAI;

    const extractor = new OpenAiQuoteExtractor({ apiKey: fakeKey, client: fakeClient });
    const result = await extractor.extract(
      'Potencia: 1.200 kW COP. Precio: USD 185.000. Entrega: 21 días. Garantía: 12 meses.',
    );

    expect(result.mode).toBe('deterministic');
    expect(result.warning).toBe('LLM_FALLBACK_USED');
    expect(warnSpy).toHaveBeenCalledTimes(1);

    const logged = warnSpy.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).not.toContain(fakeKey);
    expect(logged).toContain('[REDACTED]');

    warnSpy.mockRestore();
  });
});
