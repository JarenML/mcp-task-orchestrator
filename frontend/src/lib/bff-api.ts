/**
 * BFF API client module.
 * Provides typed functions for communicating with the BFF backend
 * for notes CRUD, tasks list/create/complete, and dashboard fetch.
 */

const BASE_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';

// --- Types ---

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteInput {
  title: string;
  content: string;
  tags?: string[];
}

export interface UpdateNoteInput {
  title?: string;
  content?: string;
  tags?: string[];
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: string;
  createdAt: string;
  completedAt?: string;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
}

export interface DashboardResponse {
  notes: {
    total: number;
    recent: Note[];
  };
  tasks: {
    total: number;
    pending: number;
    completed: number;
    recent: Task[];
    available: boolean;
  };
}

// --- Internal helpers ---

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
    },
    ...options,
  });

  if (!response.ok) {
    let message = `Request failed: ${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (body.error) {
        message = body.error;
        if (body.details) {
          message += `: ${typeof body.details === 'string' ? body.details : JSON.stringify(body.details)}`;
        }
      }
    } catch {
      // Use default message if body parsing fails
    }
    throw new Error(message);
  }

  // 204 No Content has no body
  if (response.status === 204) {
    return undefined as unknown as T;
  }

  return response.json() as Promise<T>;
}

// --- Notes API ---

export async function createNote(input: CreateNoteInput): Promise<Note> {
  return request<Note>('/api/notes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function getNotes(): Promise<Note[]> {
  return request<Note[]>('/api/notes');
}

export async function getNoteById(id: string): Promise<Note> {
  return request<Note>(`/api/notes/${id}`);
}

export async function updateNote(id: string, input: UpdateNoteInput): Promise<Note> {
  return request<Note>(`/api/notes/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteNote(id: string): Promise<void> {
  return request<void>(`/api/notes/${id}`, {
    method: 'DELETE',
  });
}

// --- Tasks API ---

export async function getTasks(): Promise<Task[]> {
  return request<Task[]>('/api/tasks');
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  return request<Task>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function completeTask(id: string): Promise<Task> {
  return request<Task>(`/api/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'completed' }),
  });
}

// --- Dashboard API ---

export async function getDashboard(): Promise<DashboardResponse> {
  return request<DashboardResponse>('/api/dashboard');
}
