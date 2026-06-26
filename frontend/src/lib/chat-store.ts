import { ChatMessage } from '../components/ChatMessages';

/**
 * Module-level store for chat state.
 * Since Next.js App Router keeps the layout mounted across navigations,
 * module-level variables persist across page transitions within the same
 * browser session. This allows the chat to preserve its state when
 * navigating away and back.
 */

let messages: ChatMessage[] = [];
let sessionId: string | undefined;

export function getMessages(): ChatMessage[] {
  return messages;
}

export function setMessages(msgs: ChatMessage[]): void {
  messages = msgs;
}

export function getSessionId(): string | undefined {
  return sessionId;
}

export function setSessionId(id: string | undefined): void {
  sessionId = id;
}
