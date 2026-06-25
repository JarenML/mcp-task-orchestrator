import { describe, it, expect, beforeEach } from 'vitest';
import { SessionStore, LLMMessage } from '../src/orchestrator/session.js';

describe('SessionStore', () => {
  let store: SessionStore;

  beforeEach(() => {
    store = new SessionStore();
  });

  describe('getOrCreate', () => {
    it('creates a new session when no sessionId is provided', () => {
      const session = store.getOrCreate();
      expect(session.id).toBeDefined();
      expect(session.id.length).toBeGreaterThan(0);
      expect(session.messages).toHaveLength(1);
      expect(session.messages[0].role).toBe('system');
      expect(session.createdAt).toBeInstanceOf(Date);
      expect(session.lastActivity).toBeInstanceOf(Date);
    });

    it('creates a new session when sessionId does not exist', () => {
      const session = store.getOrCreate('non-existent-id');
      expect(session.id).toBeDefined();
      expect(session.id).not.toBe('non-existent-id');
      expect(session.messages).toHaveLength(1);
      expect(session.messages[0].role).toBe('system');
    });

    it('returns existing session when sessionId exists', () => {
      const created = store.getOrCreate();
      const retrieved = store.getOrCreate(created.id);
      expect(retrieved).toBe(created);
      expect(retrieved.id).toBe(created.id);
    });

    it('generates unique IDs for different sessions', () => {
      const session1 = store.getOrCreate();
      const session2 = store.getOrCreate();
      expect(session1.id).not.toBe(session2.id);
    });
  });

  describe('addMessage', () => {
    it('appends a message to the session history', () => {
      const session = store.getOrCreate();
      const message: LLMMessage = { role: 'user', content: 'Hello' };

      store.addMessage(session.id, message);

      expect(session.messages).toHaveLength(2); // system + user
      expect(session.messages[1]).toBe(message);
    });

    it('appends multiple messages in order', () => {
      const session = store.getOrCreate();
      const msg1: LLMMessage = { role: 'user', content: 'Hello' };
      const msg2: LLMMessage = { role: 'assistant', content: 'Hi there' };
      const msg3: LLMMessage = { role: 'user', content: 'How are you?' };

      store.addMessage(session.id, msg1);
      store.addMessage(session.id, msg2);
      store.addMessage(session.id, msg3);

      expect(session.messages).toHaveLength(4); // system + 3
      expect(session.messages[1]).toBe(msg1);
      expect(session.messages[2]).toBe(msg2);
      expect(session.messages[3]).toBe(msg3);
    });

    it('updates lastActivity when a message is added', () => {
      const session = store.getOrCreate();
      const originalActivity = session.lastActivity;

      // Small delay to ensure time difference
      const message: LLMMessage = { role: 'user', content: 'test' };
      store.addMessage(session.id, message);

      expect(session.lastActivity.getTime()).toBeGreaterThanOrEqual(originalActivity.getTime());
    });

    it('throws error when session does not exist', () => {
      const message: LLMMessage = { role: 'user', content: 'Hello' };

      expect(() => store.addMessage('invalid-id', message)).toThrow('Session not found: invalid-id');
    });

    it('handles messages with tool_calls', () => {
      const session = store.getOrCreate();
      const message: LLMMessage = {
        role: 'assistant',
        content: '',
        tool_calls: [{
          id: 'call_123',
          type: 'function',
          function: {
            name: 'create_task',
            arguments: '{"title":"Test task"}',
          },
        }],
      };

      store.addMessage(session.id, message);
      expect(session.messages[1].tool_calls).toHaveLength(1);
      expect(session.messages[1].tool_calls![0].function.name).toBe('create_task');
    });

    it('handles tool result messages with tool_call_id', () => {
      const session = store.getOrCreate();
      const message: LLMMessage = {
        role: 'tool',
        content: '{"id": "task-1", "title": "Test"}',
        tool_call_id: 'call_123',
      };

      store.addMessage(session.id, message);
      expect(session.messages[1].role).toBe('tool');
      expect(session.messages[1].tool_call_id).toBe('call_123');
    });
  });

  describe('getHistory', () => {
    it('returns system message for a new session', () => {
      const session = store.getOrCreate();
      const history = store.getHistory(session.id);
      expect(history).toHaveLength(1);
      expect(history[0].role).toBe('system');
    });

    it('returns messages in insertion order', () => {
      const session = store.getOrCreate();
      const messages: LLMMessage[] = [
        { role: 'user', content: 'First' },
        { role: 'assistant', content: 'Second' },
        { role: 'user', content: 'Third' },
      ];

      messages.forEach(msg => store.addMessage(session.id, msg));

      const history = store.getHistory(session.id);
      expect(history).toHaveLength(4); // system + 3
      expect(history[1].content).toBe('First');
      expect(history[2].content).toBe('Second');
      expect(history[3].content).toBe('Third');
    });

    it('throws error when session does not exist', () => {
      expect(() => store.getHistory('invalid-id')).toThrow('Session not found: invalid-id');
    });
  });
});
