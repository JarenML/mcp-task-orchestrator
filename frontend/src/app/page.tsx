'use client';

import { useState, useCallback } from 'react';
import ChatMessages, { ChatMessage } from '@/components/ChatMessages';
import ChatInput from '@/components/ChatInput';
import { sendMessage } from '@/lib/api';

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addMessage = useCallback((message: ChatMessage) => {
    setMessages((prev) => [...prev, message]);
  }, []);

  const updateMessage = useCallback((id: string, updates: Partial<ChatMessage>) => {
    setMessages((prev) =>
      prev.map((msg) => (msg.id === id ? { ...msg, ...updates } : msg))
    );
  }, []);

  const removeMessage = useCallback((id: string) => {
    setMessages((prev) => prev.filter((msg) => msg.id !== id));
  }, []);

  const handleSend = useCallback(async (message: string) => {
    setError(null);

    // Add user message immediately
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: message,
      timestamp: new Date(),
    };
    addMessage(userMessage);

    // Add loading assistant message
    const assistantMessageId = crypto.randomUUID();
    const loadingMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isLoading: true,
    };
    addMessage(loadingMessage);
    setIsLoading(true);

    let accumulatedContent = '';

    await sendMessage(message, sessionId, {
      onToken: (text: string) => {
        accumulatedContent += text;
        updateMessage(assistantMessageId, {
          content: accumulatedContent,
          isLoading: false,
        });
      },
      onDone: (returnedSessionId: string) => {
        setSessionId(returnedSessionId);
        setIsLoading(false);
        if (!accumulatedContent) {
          updateMessage(assistantMessageId, { isLoading: false });
        }
      },
      onError: (errorMsg: string) => {
        removeMessage(assistantMessageId);
        setError(errorMsg);
        setIsLoading(false);
      },
    });
  }, [sessionId, addMessage, updateMessage, removeMessage]);

  return (
    <main style={styles.main}>
      <header style={styles.header}>
        <h1 style={styles.title}>MCP AI Assistant</h1>
      </header>

      {error && (
        <div style={styles.errorBanner} role="alert">
          <span style={styles.errorText}>{error}</span>
          <button
            style={styles.errorDismiss}
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      <div style={styles.messagesArea}>
        <ChatMessages messages={messages} />
      </div>

      <div style={styles.inputArea}>
        <ChatInput onSend={handleSend} disabled={isLoading} />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  main: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    maxWidth: '800px',
    margin: '0 auto',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  header: {
    padding: '16px',
    borderBottom: '1px solid #e5e7eb',
  },
  title: {
    margin: 0,
    fontSize: '20px',
    fontWeight: 600,
    color: '#1f2937',
  },
  errorBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 16px',
    backgroundColor: '#fef2f2',
    borderBottom: '1px solid #fecaca',
  },
  errorText: {
    color: '#dc2626',
    fontSize: '14px',
  },
  errorDismiss: {
    background: 'none',
    border: 'none',
    color: '#dc2626',
    cursor: 'pointer',
    fontSize: '16px',
    padding: '4px 8px',
  },
  messagesArea: {
    flex: 1,
    overflowY: 'auto',
  },
  inputArea: {
    padding: '16px',
    borderTop: '1px solid #e5e7eb',
  },
};
