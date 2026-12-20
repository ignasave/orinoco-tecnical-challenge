/**
 * Redacts configured API keys and bearer tokens from error messages or logs.
 * Prevents accidental credential leaks when upstream SDKs echo request headers.
 */
export function redactSecrets(input: string, secrets: Array<string | undefined>): string {
  let sanitized = input;
  for (const secret of secrets) {
    if (secret && secret.trim().length > 0) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }
  sanitized = sanitized.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  sanitized = sanitized.replace(/sk-[A-Za-z0-9_-]{10,}/g, '[REDACTED_KEY]');
  return sanitized;
}
