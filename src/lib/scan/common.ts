/**
 * Shared pieces for reading documents with Claude: receipts (src/lib/receipts) and
 * filed Modelo 130 forms (src/lib/tax/modelo130Scan). Used by the app and by the
 * scanning server, so keep it free of React Native imports.
 */
import type Anthropic from '@anthropic-ai/sdk';

export const SCAN_MODEL = 'claude-opus-5-5';

/** A photo (JPEG/PNG/WebP) or a PDF, as base64. */
export type ScanFile = {
  base64: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
};

export const SCAN_MEDIA_TYPES: ScanFile['mediaType'][] = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export class ScanError extends Error {
  constructor(
    message: string,
    readonly kind: 'not-a-match' | 'unreadable' | 'auth' | 'network' | 'limit' | 'server' | 'consent',
  ) {
    super(message);
  }
}

/** The content block for a file: an image, or a PDF document. */
export function fileBlock(file: ScanFile): Anthropic.Beta.BetaContentBlockParam {
  if (file.mediaType === 'application/pdf')
    return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.base64 } };
  return { type: 'image', source: { type: 'base64', media_type: file.mediaType, data: file.base64 } };
}

/** A structured-output extraction request for one file. */
export function extractionRequest(
  file: ScanFile,
  system: string,
  schema: Record<string, unknown>,
  ask: string,
): Anthropic.Beta.MessageCreateParamsNonStreaming {
  return {
    model: SCAN_MODEL,
    max_tokens: 16000,
    // Reading a document is a simple extraction, so low effort keeps the cost per scan down.
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    // If a request is ever declined by a safety check, the API retries it on another model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content: [fileBlock(file), { type: 'text', text: ask }] }],
  };
}

export type ScanMessage = Pick<Anthropic.Beta.BetaMessage, 'content' | 'stop_reason'>;

/** The JSON text of a response, or a ScanError fit for the user. */
export function messageJson(message: ScanMessage): unknown {
  if (message.stop_reason === 'refusal') throw new ScanError("This file couldn't be read. Try another one.", 'unreadable');
  if (message.stop_reason === 'max_tokens') throw new ScanError('This file is too long to read in one go.', 'unreadable');
  const text = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new ScanError("The file couldn't be read. Try a sharper photo.", 'unreadable');
  }
}

/** Whole cents from a number the model returned. */
export const toCents = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
