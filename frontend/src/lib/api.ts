const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';

export interface StreamCallbacks {
  onToken: (text: string) => void;
  onDone: (sessionId: string) => void;
  onError: (error: string) => void;
}

interface ParsedSSEEvent {
  type: string;
  data: string;
}

function parseSSEEvents(chunk: string): ParsedSSEEvent[] {
  const events: ParsedSSEEvent[] = [];
  const rawEvents = chunk.split('\n\n');

  for (const rawEvent of rawEvents) {
    if (!rawEvent.trim()) continue;

    let type = '';
    const dataLines: string[] = [];

    const lines = rawEvent.split('\n');
    for (const line of lines) {
      if (line.startsWith('event:')) {
        type = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        // SSE spec: strip exactly one leading space after "data:" if present
        const value = line.slice('data:'.length);
        dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
      }
    }

    if (type || dataLines.length > 0) {
      events.push({ type, data: dataLines.join('\n') });
    }
  }

  return events;
}

export async function sendMessage(
  message: string,
  sessionId: string | undefined,
  callbacks: StreamCallbacks
): Promise<void> {
  try {
    const response = await fetch(`${BACKEND_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, sessionId }),
    });

    if (!response.ok) {
      callbacks.onError(`Server error: ${response.status} ${response.statusText}`);
      return;
    }

    if (!response.body) {
      callbacks.onError('No response body received');
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Process complete events (separated by double newline)
      const parts = buffer.split('\n\n');
      // Keep the last part as it may be incomplete
      buffer = parts.pop() || '';

      for (const part of parts) {
        if (!part.trim()) continue;

        const events = parseSSEEvents(part + '\n\n');
        for (const event of events) {
          switch (event.type) {
            case 'token':
              callbacks.onToken(event.data);
              break;
            case 'done': {
              const doneData = tryParseJSON(event.data);
              const returnedSessionId = doneData?.sessionId || event.data;
              callbacks.onDone(returnedSessionId);
              break;
            }
            case 'error':
              callbacks.onError(event.data || 'Unknown error from server');
              break;
          }
        }
      }
    }

    // Process any remaining buffer
    if (buffer.trim()) {
      const events = parseSSEEvents(buffer + '\n\n');
      for (const event of events) {
        switch (event.type) {
          case 'token':
            callbacks.onToken(event.data);
            break;
          case 'done': {
            const doneData = tryParseJSON(event.data);
            const returnedSessionId = doneData?.sessionId || event.data;
            callbacks.onDone(returnedSessionId);
            break;
          }
          case 'error':
            callbacks.onError(event.data || 'Unknown error from server');
            break;
        }
      }
    }
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Connection failed';
    callbacks.onError(errorMessage);
  }
}

function tryParseJSON(str: string): Record<string, string> | null {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}
