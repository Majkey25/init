import { MAX_CHAT_BYTES } from './chat-file.ts';
import type { ChatTurn } from './chat-history.ts';

const MAX_TURNS = 12;
const MAX_CHARS = 30_000;
export const MAX_ASSISTANT = 6000;

function fitsByteLimit(body: string): boolean {
  // UTF-8 uses one to three bytes per UTF-16 code unit, or four for a surrogate pair.
  if (body.length * 3 <= MAX_CHAT_BYTES) return true;
  if (body.length > MAX_CHAT_BYTES) return false;

  const encoder = new TextEncoder();
  const buffer = new Uint8Array(64 * 1024);
  let bytes = 0;
  for (let offset = 0; offset < body.length; ) {
    // Include the next code unit so a surrogate pair at the buffer edge stays intact.
    const input = body.slice(offset, offset + buffer.length + 1);
    const { read, written } = encoder.encodeInto(input, buffer);
    bytes += written;
    if (bytes > MAX_CHAT_BYTES) return false;
    offset += read;
  }
  return true;
}

export function chatRequestBody(lang: 'cs' | 'en', turns: readonly ChatTurn[]): string {
  const messages = turns
    .filter((turn) => turn.content.trim() || turn.images?.length || turn.files?.length)
    .slice(-MAX_TURNS)
    .map(({ role, content, images, files }) => ({
      role,
      content: content.slice(0, MAX_ASSISTANT),
      ...(images?.length ? { images } : {}),
      ...(files?.length ? { files } : {}),
    }));

  let chars = messages.reduce((sum, m) => sum + m.content.length, 0);
  while (messages.length > 1 && chars > MAX_CHARS) chars -= messages.shift()!.content.length;

  for (;;) {
    const body = JSON.stringify({ lang, messages });
    // Keep the latest turn even if the Worker will reject it.
    if (messages.length <= 1 || fitsByteLimit(body)) return body;
    messages.shift();
  }
}
