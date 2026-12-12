import { ChatError, networkFailure } from './chat-errors.ts';

/** The Worker sends one JSON line per event. Only its first done completes the answer. */
export async function readChatStream(
  body: NonNullable<Response['body']>,
  signal: AbortSignal,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  const reader = body.pipeThrough(new TextDecoderStream(), { signal }).getReader();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read().catch(networkFailure);
      signal.throwIfAborted();
      if (done) throw new ChatError('protocol');
      buffer += value;
      for (let end = buffer.indexOf('\n\n'); end !== -1; end = buffer.indexOf('\n\n')) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event = /^event: (.+)$/m.exec(block)?.[1];
        if (!event) continue;
        const data = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? '') as unknown;
        if (event === 'done') return;
        if (event === 'error') throw new ChatError((data as { code?: unknown } | null)?.code);
        onEvent(event, data);
      }
    }
  } finally {
    // Do not wait for a stalled connection to close after a terminal event.
    void reader.cancel().catch(() => undefined);
  }
}
