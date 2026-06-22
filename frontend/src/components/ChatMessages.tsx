'use client';

import { useEffect, useRef } from 'react';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
}

interface ChatMessagesProps {
  messages: ChatMessage[];
}

export default function ChatMessages({ messages }: ChatMessagesProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div style={styles.emptyState}>
        <p style={styles.emptyText}>No messages yet. Start a conversation!</p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {messages.map((message) => (
        <div
          key={message.id}
          style={{
            ...styles.messageRow,
            justifyContent: message.role === 'user' ? 'flex-end' : 'flex-start',
          }}
        >
          <div
            style={{
              ...styles.messageBubble,
              ...(message.role === 'user' ? styles.userBubble : styles.assistantBubble),
            }}
          >
            {message.isLoading ? (
              <span style={styles.loadingIndicator}>●●●</span>
            ) : (
              <p style={styles.messageContent}>{message.content}</p>
            )}
            <span style={styles.timestamp}>
              {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>
      ))}
      <div ref={messagesEndRef} />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    padding: '16px',
  },
  emptyState: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  emptyText: {
    color: '#6b7280',
    fontSize: '14px',
  },
  messageRow: {
    display: 'flex',
    width: '100%',
  },
  messageBubble: {
    maxWidth: '70%',
    padding: '10px 14px',
    borderRadius: '12px',
    wordWrap: 'break-word',
  },
  userBubble: {
    backgroundColor: '#2563eb',
    color: '#ffffff',
    borderBottomRightRadius: '4px',
  },
  assistantBubble: {
    backgroundColor: '#f3f4f6',
    color: '#1f2937',
    borderBottomLeftRadius: '4px',
  },
  messageContent: {
    margin: 0,
    fontSize: '14px',
    lineHeight: '1.5',
    whiteSpace: 'pre-wrap',
  },
  timestamp: {
    display: 'block',
    fontSize: '11px',
    marginTop: '4px',
    opacity: 0.7,
  },
  loadingIndicator: {
    display: 'inline-block',
    fontSize: '14px',
    animation: 'pulse 1.5s infinite',
    letterSpacing: '2px',
  },
};
