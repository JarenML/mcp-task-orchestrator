'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import ChatMessages, { ChatMessage } from '../../components/ChatMessages';
import ChatInput from '../../components/ChatInput';
import { sendMessage } from '../../lib/api';
import {
  getMessages,
  setMessages,
  getSessionId,
  setSessionId,
} from '../../lib/chat-store';

export default function ChatPage() {
  const [messages, setLocalMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const initializedRef = useRef(false);

  // Load persisted state from the module-level store on mount
  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      const stored = getMessages();
      if (stored.length > 0) {
        setLocalMessages(stored);
      }
    }
  }, []);

  // Persist messages to the module-level store whenever they change
  useEffect(() => {
    if (initializedRef.current) {
      setMessages(messages);
    }
  }, [messages]);

  const handleSend = useCallback((text: string) => {
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      timestamp: new Date(),
    };

    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isLoading: true,
    };

    setLocalMessages((prev) => [...prev, userMessage, assistantMessage]);
    setIsStreaming(true);

    const assistantId = assistantMessage.id;

    sendMessage(text, getSessionId(), {
      onToken: (token: string) => {
        setLocalMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? { ...msg, content: msg.content + token, isLoading: false }
              : msg
          )
        );
      },
      onDone: (newSessionId: string) => {
        setSessionId(newSessionId);
        setIsStreaming(false);
      },
      onError: (error: string) => {
        setLocalMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? {
                  ...msg,
                  content: `Error: ${error}`,
                  isLoading: false,
                }
              : msg
          )
        );
        setIsStreaming(false);
      },
    });
  }, []);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h1 style={styles.heading}>Chat</h1>
        <p style={styles.subtitle}>AI-powered assistant</p>
      </div>
      <div style={styles.messagesArea}>
        <ChatMessages messages={messages} />
      </div>
      <div style={styles.inputArea}>
        <ChatInput onSend={handleSend} disabled={isStreaming} />
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: 'calc(100vh - 48px)',
    maxHeight: 'calc(100vh - 48px)',
    margin: '-24px',
  },
  header: {
    padding: '16px 24px 8px',
    borderBottom: '1px solid #e5e7eb',
    flexShrink: 0,
  },
  heading: {
    margin: 0,
    fontSize: '20px',
    fontWeight: 600,
    color: '#1f2937',
  },
  subtitle: {
    margin: '4px 0 0',
    fontSize: '13px',
    color: '#6b7280',
  },
  messagesArea: {
    flex: 1,
    overflowY: 'auto',
    minHeight: 0,
  },
  inputArea: {
    padding: '12px 24px',
    borderTop: '1px solid #e5e7eb',
    backgroundColor: '#ffffff',
    flexShrink: 0,
  },
};
