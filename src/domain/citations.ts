export interface VerifiedCitation {
  verified: boolean;
  lineStart: number | null;
  lineEnd: number | null;
}

/**
 * Verifies that an extracted source quote appears verbatim in the raw quote document
 * and computes its 1-indexed line range. Never trusts unverified quotes.
 */
export function verifyCitation(rawText: string, sourceQuote: string | null): VerifiedCitation {
  if (!sourceQuote) {
    return { verified: false, lineStart: null, lineEnd: null };
  }

  const trimmedQuote = sourceQuote.trim();
  if (trimmedQuote.length === 0) {
    return { verified: false, lineStart: null, lineEnd: null };
  }

  const normalizedRaw = rawText.replace(/\r\n/g, '\n');
  const normalizedQuote = trimmedQuote.replace(/\r\n/g, '\n');
  const index = normalizedRaw.indexOf(normalizedQuote);

  if (index === -1) {
    return { verified: false, lineStart: null, lineEnd: null };
  }

  const prefix = normalizedRaw.slice(0, index);
  const lineStart = prefix.split('\n').length;
  const quoteLineSpan = normalizedQuote.split('\n').length - 1;
  const lineEnd = lineStart + quoteLineSpan;

  return {
    verified: true,
    lineStart,
    lineEnd,
  };
}
