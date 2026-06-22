import { v4 as uuidv4 } from 'uuid';

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface Session {
  id: string;
  messages: LLMMessage[];
  createdAt: Date;
  lastActivity: Date;
}

const DEFAULT_SYSTEM_PROMPT = `You are a helpful AI assistant with access to a task management system. You can help users manage their tasks using the available tools.

When a user asks about their tasks, wants to list tasks, create tasks, or complete tasks, you MUST use the appropriate tool to fulfill their request. Do not say you don't have access — you do have access through your tools.

Available capabilities:
- list_tasks: List all tasks with their current status
- create_task: Create a new task with a title and optional description
- complete_task: Mark a task as completed by its ID

IMPORTANT RULES:
- Always use these tools when the user asks about tasks.
- When you receive tool results, you MUST include ALL the information from the tool response in your reply to the user. Do not summarize or omit details like task titles, descriptions, IDs, or statuses.
- Respond in the same language the user writes in.`;

export class SessionStore {
  sessions: Map<string, Session> = new Map();
  private systemPrompt: string;

  constructor(systemPrompt?: string) {
    this.systemPrompt = systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
  }

  getOrCreate(sessionId?: string): Session {
    if (sessionId && this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId)!;
    }

    const id = uuidv4();
    const session: Session = {
      id,
      messages: [
        {
          role: 'system',
          content: this.systemPrompt,
        },
      ],
      createdAt: new Date(),
      lastActivity: new Date(),
    };

    this.sessions.set(id, session);
    return session;
  }

  addMessage(sessionId: string, message: LLMMessage): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    session.messages.push(message);
    session.lastActivity = new Date();
  }

  getHistory(sessionId: string): LLMMessage[] {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    return session.messages;
  }
}
