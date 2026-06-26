# Design Document: Backend BFF

## Overview

This design transforms the existing backend service (port 3001) into a full Backend-for-Frontend (BFF) layer. The BFF will:

1. **Own a Notes CRUD API** backed by a local SQLite database (`better-sqlite3`)
2. **Proxy all task operations** to the external Task API service (the existing `api/` package on port 3002)
3. **Aggregate dashboard data** from both sources into a single endpoint
4. **Serve a unified API surface** so the frontend communicates exclusively with the BFF

The frontend will be redesigned from a single-view chat app into a multi-view application with sidebar navigation (Dashboard, Tasks, Notes, Chat).

The existing orchestrator/chat functionality remains unchanged — the BFF additions sit alongside it as new route modules.

## Architecture

```mermaid
graph TB
    subgraph Frontend ["Frontend (Next.js :3000)"]
        SHELL[App Shell + Sidebar]
        DASH[Dashboard View]
        TASKS_V[Tasks View]
        NOTES_V[Notes View]
        CHAT_V[Chat View]
        SHELL --> DASH
        SHELL --> TASKS_V
        SHELL --> NOTES_V
        SHELL --> CHAT_V
    end

    subgraph BFF ["BFF Backend (Express :3001)"]
        APP[app.ts - Middleware + Routing]
        APP --> NOTES_R[routes/notes.ts]
        APP --> TASK_P[routes/tasks-proxy.ts]
        APP --> DASH_R[routes/dashboard.ts]
        APP --> CHAT_R[routes/chat.ts - existing]
        APP --> HEALTH_R[routes/health.ts - existing]
        
        NOTES_R --> NOTES_DB_MOD[notes-database.ts]
        TASK_P --> TASK_CLIENT[task-api-client.ts]
        DASH_R --> NOTES_DB_MOD
        DASH_R --> TASK_CLIENT
    end

    subgraph TaskAPI ["Task API (Express :3002)"]
        TASK_ROUTES[routes/tasks.ts]
        TASK_ROUTES --> TASK_DB[(SQLite - tasks.db)]
    end

    NOTES_DB_MOD --> NOTES_DB[(SQLite - notes.db)]

    Frontend -->|All requests| BFF
    TASK_CLIENT -->|HTTP proxy| TaskAPI
```

### Request Flow — Notes CRUD

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant BFF as BFF (:3001)
    participant DB as Notes SQLite

    FE->>BFF: POST /api/notes {title, content, tags}
    BFF->>BFF: Validate with Zod
    BFF->>DB: INSERT INTO notes...
    DB-->>BFF: OK
    BFF-->>FE: 201 {id, title, content, tags, createdAt, updatedAt}
```

### Request Flow — Task Proxy

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant BFF as BFF (:3001)
    participant API as Task API (:3002)

    FE->>BFF: POST /api/tasks {title, description}
    BFF->>BFF: Validate with Zod
    BFF->>API: POST /tasks {title, description}
    API-->>BFF: 201 {task}
    BFF-->>FE: 201 {task}

    Note over BFF,API: On error/timeout → 502 or translated error
```

### Request Flow — Dashboard Aggregation

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant BFF as BFF (:3001)
    participant DB as Notes SQLite
    participant API as Task API (:3002)

    FE->>BFF: GET /api/dashboard
    par Fetch notes
        BFF->>DB: SELECT count, recent 5
        DB-->>BFF: notes data
    and Fetch tasks
        BFF->>API: GET /tasks
        API-->>BFF: tasks list (or timeout)
    end
    BFF->>BFF: Aggregate in memory
    BFF-->>FE: {notesCount, taskCounts, recentNotes, recentTasks, tasksAvailable}
```

## Components and Interfaces

### Backend (BFF) — New Modules

| Module | Responsibility |
|--------|---------------|
| `src/notes-database.ts` | SQLite initialization, schema, and query functions for notes |
| `src/routes/notes.ts` | Express router for Notes CRUD endpoints |
| `src/task-api-client.ts` | HTTP client wrapping fetch calls to the Task API |
| `src/routes/tasks-proxy.ts` | Express router that validates and proxies task requests |
| `src/routes/dashboard.ts` | Express router for the dashboard aggregation endpoint |
| `src/middleware/error-handler.ts` | Global error handler enforcing consistent error format |
| `src/middleware/request-logger.ts` | Request logging middleware with duration tracking |
| `src/validation/schemas.ts` | Shared Zod schemas for notes and task proxy validation |

### Key Interfaces

```typescript
// --- Notes ---

interface Note {
  id: string;          // UUID v4
  title: string;       // 1-200 chars
  content: string;     // Markdown
  tags: string[];      // Default: []
  createdAt: string;   // ISO 8601
  updatedAt: string;   // ISO 8601
}

interface CreateNoteInput {
  title: string;
  content: string;
  tags?: string[];
}

interface UpdateNoteInput {
  title?: string;
  content?: string;
  tags?: string[];
}

// --- Task Proxy ---

interface CreateTaskInput {
  title: string;
  description?: string;
}

interface UpdateTaskInput {
  status: 'completed';
}

// --- Dashboard ---

interface DashboardResponse {
  notes: {
    total: number;
    recent: Note[];  // max 5, ordered by createdAt desc
  };
  tasks: {
    total: number;
    pending: number;
    completed: number;
    recent: Task[];  // max 5, ordered by createdAt desc
    available: boolean;
  };
}

// --- Error Format ---

interface ErrorResponse {
  error: string;
  details: string | object;
}

// --- Task API Client ---

interface TaskApiClientConfig {
  baseUrl: string;     // from TASK_API_URL env var, default http://localhost:3002
  timeoutMs: number;   // default 5000
}
```

### Updated Configuration

```typescript
interface Config {
  // Existing
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  mcpServerUrl: string;
  backendPort: number;
  // New
  notesDbPath: string;       // NOTES_DB_PATH (required)
  taskApiUrl: string;        // TASK_API_URL (default: http://localhost:3002)
  taskApiTimeoutMs: number;  // TASK_API_TIMEOUT_MS (default: 5000)
}
```

### Frontend — New Components

| Component | Responsibility |
|-----------|---------------|
| `src/components/AppShell.tsx` | Layout with sidebar navigation and content area |
| `src/components/Sidebar.tsx` | Navigation links with active state highlighting |
| `src/app/dashboard/page.tsx` | Dashboard view with summary cards and recent items |
| `src/app/tasks/page.tsx` | Tasks management view with create/complete actions |
| `src/app/notes/page.tsx` | Notes view with card grid, create/edit/delete |
| `src/app/chat/page.tsx` | Existing chat interface relocated to its own route |
| `src/lib/bff-api.ts` | API client for notes, tasks, and dashboard endpoints |

## Data Models

### Notes Table Schema (SQLite)

```sql
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 200),
  content TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',  -- JSON array of strings
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_notes_created_at ON notes(created_at DESC);
```

Notes:
- `tags` is stored as a JSON string and parsed/serialized in the database module
- `better-sqlite3` is synchronous, matching the existing pattern in the `api/` package
- WAL journal mode is enabled for concurrent read performance

### Entity Relationship

```mermaid
erDiagram
    NOTES {
        TEXT id PK "UUID v4"
        TEXT title "1-200 chars, NOT NULL"
        TEXT content "Markdown, NOT NULL, default ''"
        TEXT tags "JSON array, default '[]'"
        TEXT created_at "ISO timestamp"
        TEXT updated_at "ISO timestamp"
    }

    TASKS {
        TEXT id PK "UUID (owned by Task API)"
        TEXT title "1-255 chars, NOT NULL"
        TEXT description "nullable"
        TEXT status "pending | completed"
        TEXT created_at "ISO timestamp"
        TEXT completed_at "nullable"
    }
```

> Notes are owned by the BFF's SQLite database. Tasks are owned by the Task API — the BFF only proxies.


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Note creation round-trip

*For any* valid note input (title 1-200 non-whitespace chars, any content string, optional tags array), creating the note via POST and then retrieving it by the returned ID via GET SHALL produce a note with matching title, content, and tags, a valid UUID as id, and valid ISO timestamps for createdAt and updatedAt. When tags are not provided in the input, the retrieved note SHALL have tags as an empty array.

**Validates: Requirements 1.1, 1.3, 2.1, 2.2**

### Property 2: Note list ordering invariant

*For any* sequence of note creations, a GET to `/api/notes` SHALL return all notes ordered by createdAt descending — that is, for every adjacent pair (notes[i], notes[i+1]) in the response, notes[i].createdAt >= notes[i+1].createdAt.

**Validates: Requirements 1.2**

### Property 3: Non-existent ID returns 404

*For any* randomly generated UUID that was never used to create a note, both GET `/api/notes/:id` and DELETE `/api/notes/:id` SHALL return a 404 status with a response body containing an "error" field.

**Validates: Requirements 1.4, 1.7**

### Property 4: Partial update preserves unmodified fields

*For any* existing note and any subset of updatable fields (title, content, tags) provided in a PATCH request, the returned note SHALL have the provided fields updated to the new values while all other fields (except updatedAt) remain unchanged. The updatedAt timestamp SHALL be greater than or equal to the original updatedAt.

**Validates: Requirements 1.5, 2.5**

### Property 5: Delete removes note

*For any* note that has been successfully created, after a DELETE request returns 204, a subsequent GET for that note's ID SHALL return 404.

**Validates: Requirements 1.6**

### Property 6: Whitespace-only title rejection

*For any* string composed entirely of whitespace characters (spaces, tabs, newlines) or the empty string, attempting to create a note with that string as the title SHALL be rejected with HTTP 400 and a response body in the standard error format.

**Validates: Requirements 2.3**

### Property 7: Over-length title rejection

*For any* string with length greater than 200 characters, attempting to create a note with that string as the title SHALL be rejected with HTTP 400 and a response body in the standard error format.

**Validates: Requirements 2.4**

### Property 8: Task proxy forwards and returns upstream response

*For any* valid task request (POST with valid title, GET list, or PATCH with valid status), when the Task_API responds successfully, the BFF SHALL return the same HTTP status code and the same response body that the Task_API returned.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 9: Task proxy error translation

*For any* HTTP error response (4xx or 5xx) from the Task_API, the BFF SHALL return the same HTTP status code but transform the body into the consistent error format `{ error: string, details: string | object }`.

**Validates: Requirements 4.4**

### Property 10: Task proxy validation rejects invalid payloads

*For any* request body that does not conform to the expected Zod schema for task creation or update, the BFF SHALL reject it with HTTP 400 in the standard error format WITHOUT forwarding the request to the Task_API.

**Validates: Requirements 4.6**

### Property 11: Dashboard recent items limit

*For any* number of notes in the database (0 to N) and any number of tasks returned by the Task_API (0 to M), the dashboard response SHALL contain at most 5 recent notes and at most 5 recent tasks, and the items SHALL be the most recently created from each source.

**Validates: Requirements 6.1, 6.4**

### Property 12: Error format invariant

*For any* request that triggers an error in the BFF (validation failure, not found, upstream error), the response body SHALL conform to the shape `{ error: string, details: string | object }` where error is a non-empty string.

**Validates: Requirements 7.1, 7.3**

### Property 13: Request log format

*For any* HTTP request processed by the BFF, the request log entry SHALL contain: a valid ISO timestamp, the HTTP method, the request path, the response status code (as a number), and the duration in milliseconds (as a non-negative number).

**Validates: Requirements 8.1**

## Error Handling

### Error Categories and Responses

| Scenario | Status | Error Field | Details Field |
|----------|--------|-------------|---------------|
| Malformed JSON body | 400 | "Malformed JSON" | Parser error message (string) |
| Zod validation failure | 400 | "Validation failed" | Array of `{field, message}` objects |
| Note not found | 404 | "Note not found" | `"No note found with id: {id}"` |
| Task not found (from proxy) | 404 | "Task not found" | Upstream message |
| Task API error (4xx) | Same as upstream | Translated message | Upstream details or message |
| Task API unreachable/timeout | 502 | "Upstream service unavailable" | `"Task API at {url} is not responding"` |
| Unhandled server error | 500 | "Internal server error" | Generic message (no stack traces in production) |

### Error Handling Strategy

1. **Validation errors** are caught at the route level by Zod `safeParse` before any database or HTTP call
2. **Database errors** (better-sqlite3 throws synchronously) are caught in route handlers and returned as 500
3. **Proxy errors** use a try/catch around the fetch call:
   - Network failures and timeouts → 502
   - Non-2xx upstream responses → translate status and body to standard format
4. **Global error handler** middleware catches anything unhandled and returns 500 in standard format
5. **Dashboard graceful degradation**: Task fetch errors are caught independently — notes portion still returns with `tasks.available: false`

### Middleware Stack Order

```
1. Request logger (start timer)
2. JSON body parser
3. Malformed JSON error handler
4. CORS headers
5. Routes (notes, tasks-proxy, dashboard, chat, health)
6. Global error handler (catch-all)
```

## Testing Strategy

### Property-Based Testing

This feature is well-suited for property-based testing because:
- The Notes CRUD operations are pure data transformations with clear input/output behavior
- The proxy forwarding logic has universal properties (faithfully forwards, translates errors)
- Validation logic must reject all invalid inputs across a large input space
- The dashboard aggregation has invariants (limits, ordering) that hold for all data sizes

**Library**: `fast-check` (already a devDependency in the backend package)

**Configuration**: Each property test runs a minimum of 100 iterations.

**Tag format**: Each test is tagged with a comment: `// Feature: backend-bff, Property {N}: {title}`

### Test Structure

```
backend/__tests__/
├── notes-database.test.ts      // Unit: DB module functions
├── notes-routes.test.ts        // Integration: Notes CRUD via supertest
├── task-api-client.test.ts     // Unit: HTTP client with mocked fetch
├── tasks-proxy.test.ts         // Integration: Proxy routes via supertest + mock upstream
├── dashboard.test.ts           // Integration: Dashboard aggregation
├── error-handling.test.ts      // Integration: Error format consistency
├── request-logger.test.ts      // Unit: Log format verification
├── validation.test.ts          // Property: Zod schema validation
└── properties/
    ├── notes-crud.property.ts  // PBT: Properties 1-7
    ├── task-proxy.property.ts  // PBT: Properties 8-10
    ├── dashboard.property.ts   // PBT: Property 11
    └── errors.property.ts      // PBT: Properties 12-13
```

### Unit Tests (Example-Based)

- Database initialization with/without existing file (Req 3.3)
- Missing `NOTES_DB_PATH` causes exit (Req 3.4)
- WAL mode enabled on initialization (Req 3.2)
- Task API default URL when env var unset (Req 5.2)
- Task API timeout configuration (Req 5.3)
- Task API unreachable → 502 (Req 4.5)
- Dashboard graceful degradation when tasks unavailable (Req 6.3)
- Malformed JSON → 400 "Malformed JSON" (Req 7.2)
- Upstream request logging separate from client request (Req 8.2)

### Frontend Tests

- App shell renders sidebar with all navigation links (Req 9.1)
- Active navigation item highlighted (Req 9.2)
- Responsive layout at <768px (Req 9.4)
- Dashboard is default view (Req 10.1)
- Tasks view optimistic updates and revert (Req 11.4)
- Notes view confirmation on delete (Req 12.5)
- Chat view preserves session across navigation (Req 13.2)

### Integration Tests

- Full round-trip: Frontend → BFF → Task API for task operations
- Full round-trip: Frontend → BFF → Notes SQLite for note operations
- Dashboard endpoint with both sources available and one unavailable
