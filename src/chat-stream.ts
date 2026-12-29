import { ChatError, networkFailure } from './chat-errors.ts';
import type { ChatSource } from './chat-history.ts';

// Retaining nodes would also retain focus, a pressed link or a selection across paints.
function hasInteraction(body: HTMLElement) {
  const doc = body.ownerDocument;
  if (body.contains(doc.activeElement) || body.matches(':active')) return true;
  const selection = doc.getSelection();
  if (!selection) return false;
  const { rangeCount } = selection;
  if (rangeCount === 1 && selection.isCollapsed) return body.contains(selection.anchorNode);
  for (let i = 0; i < rangeCount; i++) {
    if (selection.getRangeAt(i).intersectsNode(body)) return true;
  }
  return false;
}

/** Reuse completed blocks for one streaming answer. Each sources event replaces the array. */
export function createMarkdownStream(markdown: (text: string, sources: ChatSource[]) => Node[]) {
  let prefix = '';
  let kept = 0;
  let previousSources: ChatSource[] | undefined;

  return (body: HTMLElement, text: string, sources: ChatSource[]) => {
    // Outside code fences a blank line ends both lists and paragraphs. Keep the last
    // visible block in the tail so each paint still recreates the streaming caret.
    // Recreate Markdown links on each paint to reset their hover underline transition.
    const split =
      text.includes('```') || text.includes('](') ? -1 : text.trimEnd().lastIndexOf('\n\n');
    const complete = split < 0 || hasInteraction(body) ? '' : text.slice(0, split + 2);
    if (sources !== previousSources || !complete.startsWith(prefix)) {
      prefix = '';
      kept = 0;
    }

    const added = complete === prefix ? [] : markdown(complete.slice(prefix.length), sources);
    const tail = markdown(text.slice(complete.length), sources);
    if (kept) {
      while (body.childNodes.length > kept) body.lastChild!.remove();
      body.append(...added, ...tail);
    } else body.replaceChildren(...added, ...tail);
    kept += added.length;
    prefix = complete;
    previousSources = sources;
  };
}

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
