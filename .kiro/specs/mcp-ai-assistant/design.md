# Design Document: MCP AI Assistant

## Overview

This document defines the technical design for a full-stack AI assistant application focused on task management. The system allows users to interact via a chat interface, with an LLM deciding when to invoke task management tools through the Model Context Protocol (MCP).

The architecture follows a layered approach:
1. **Frontend (Chat_UI)**: React/Next.js application providing a conversational interface
2. **Backend**: Node.js service acting as MCP Client with Grok (xAI) LLM integration for orchestration
3. **MCP Server**: Independent HTTP service exposing task management tools via the MCP protocol (Streamable HTTP transport)
4. **Custom API**: Node.js/Express REST service managing task persistence
5. **Database**: SQLite for lightweight, file-based task storage

Key design decisions:
- **MCP over direct API calls**: Using the Model Context Protocol standardizes tool discovery and execution, making the system extensible for future tools without modifying the backend orchestration logic.
- **Separate API layer**: The Custom API is decoupled from the MCP Server to allow independent scaling, testing, and potential reuse by other clients.
- **SQLite over PostgreSQL**: For a single-user task management assistant, SQLite provides zero-configuration persistence with adequate performance.
- **Streamable HTTP transport for MCP**: The MCP Server runs as an independent HTTP service exposing a POST /mcp endpoint. The Backend connects to it via `StreamableHTTPClientTransport`, enabling independent deployment, restarts, and scalability without process coupling.

## Architecture

```mermaid
graph TD
    subgraph "Frontend"
        A[Chat_UI - Next.js]
    end

    subgraph "Backend Service"
        B[Express Server]
        C[LLM Client]
        D[MCP Client - StreamableHTTPClientTransport]
        E[Session Manager]
    end

    subgraph "MCP Server Service (HTTP, port 3003)"
        F[Express + StreamableHTTPServerTransport]
        G[Tool Registry]
        H[API Client]
    end

    subgraph "API Service"
        I[Express REST API]
        J[Task Controller]
        K[Database Layer]
    end

    subgraph "Storage"
        L[(SQLite Database)]
    end

    A -->|HTTP POST /api/chat| B
    B --> C
    B --> E
    C -->|Messages + Tools| LLM[Grok API - xAI]
    LLM -->|Text or Tool_Call| C
    C -->|Tool_Call| D
    D -->|HTTP POST /mcp JSON-RPC 2.0| F
    F --> G
    G --> H
    H -->|HTTP| I
    I --> J
    J --> K
    K --> L
```

### Communication Protocols

| Connection | Protocol | Format |
|---|---|---|
| Chat_UI → Backend | HTTP/1.1 | JSON (streaming via SSE) |
| Backend → LLM (Grok) | HTTPS | OpenAI-compatible API (xAI) |
| Backend → MCP Server | HTTP POST /mcp | JSON-RPC 2.0 (MCP Streamable HTTP transport) |
| MCP Server → Custom API | HTTP/1.1 | REST JSON |
| Custom API → Database | File I/O | SQLite driver |

### Process Model

```mermaid
sequenceDiagram
    participant User
    participant ChatUI
    participant Backend
    participant LLM
    participant MCPServer
    participant API
    participant DB

    Note over MCPServer: Running as independent HTTP service on port 3003

    User->>ChatUI: Type message
    ChatUI->>Backend: POST /api/chat {message}
    Backend->>Backend: Add to session history
    Backend->>LLM: Send messages + tool definitions
    
    alt LLM returns text response
        LLM-->>Backend: Text content
        Backend-->>ChatUI: SSE stream response
        ChatUI-->>User: Display assistant message
    else LLM returns tool_call
        LLM-->>Backend: tool_call(name, args)
        Backend->>MCPServer: HTTP POST /mcp (JSON-RPC call_tool)
        MCPServer->>API: HTTP request (POST/GET/PATCH)
        API->>DB: SQL query
        DB-->>API: Result
        API-->>MCPServer: JSON response
        MCPServer-->>Backend: JSON-RPC result (HTTP response)
        Backend->>LLM: Send tool result for final response
        LLM-->>Backend: Final text response
        Backend-->>ChatUI: SSE stream response
        ChatUI-->>User: Display assistant message
    end
```

## Components and Interfaces

### 1. Chat_UI (Frontend)

**Technology**: Next.js 14+ (App Router), React 18+, TypeScript

**Responsibilities**:
- Render chat message history
- Capture user input and send to backend
- Display streaming responses from backend
- Show loading indicators during processing
- Handle connection errors gracefully

**Key Interfaces**:

```typescript
// POST /api/chat request
interface ChatRequest {
  message: string;
  sessionId?: string;
}

// SSE stream events from backend
interface ChatStreamEvent {
  type: 'token' | 'done' | 'error';
  data: string;
}

// Message display model
interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
}
```

### 2. Backend Service

**Technology**: Node.js, Express, TypeScript, `@modelcontextprotocol/sdk` (MCP Client via `StreamableHTTPClientTransport`)

**Responsibilities**:
- Receive chat messages from frontend
- Manage conversation session history
- Send messages to LLM with available tool definitions
- Execute tool calls via MCP Client
- Stream responses back to frontend
- Handle errors and timeouts

**Key Interfaces**:

```typescript
// Express route handler
// POST /api/chat
interface ChatEndpoint {
  request: ChatRequest;
  response: ReadableStream; // SSE
}

// LLM integration
interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

// Session storage (in-memory)
interface Session {
  id: string;
  messages: LLMMessage[];
  createdAt: Date;
  lastActivity: Date;
}
```

### 3. MCP Server

**Technology**: Node.js, Express, TypeScript, `@modelcontextprotocol/sdk` (McpServer via `StreamableHTTPServerTransport`), Zod

**Responsibilities**:
- Run as an independent HTTP service on its own port (default 3003)
- Expose a POST /mcp endpoint for Streamable HTTP transport
- Register task management tools with JSON schema definitions
- Validate incoming tool parameters using Zod schemas
- Execute tool actions by calling the Custom API
- Return structured results or error messages

**Key Interfaces**:

```typescript
// Tool definitions (registered with McpServer)
// Tool: create_task
{
  name: "create_task",
  description: "Create a new task with a title and optional description",
  inputSchema: {
    title: z.string().min(1).describe("The title of the task"),
    description: z.string().optional().describe("Optional task description")
  }
}

// Tool: list_tasks
{
  name: "list_tasks",
  description: "List all tasks with their current status",
  inputSchema: {} // No required parameters
}

// Tool: complete_task
{
  name: "complete_task",
  description: "Mark a task as completed by its ID",
  inputSchema: {
    taskId: z.string().describe("The ID of the task to complete")
  }
}

// Tool response format (MCP protocol)
interface ToolResponse {
  content: Array<{
    type: 'text';
    text: string;
  }>;
  isError?: boolean;
}
```

### 4. Custom API

**Technology**: Node.js, Express, TypeScript, better-sqlite3

**Responsibilities**:
- Expose RESTful endpoints for task CRUD operations
- Validate request bodies
- Manage database schema initialization
- Provide health check endpoint

**Key Interfaces**:

```typescript
// POST /tasks
interface CreateTaskRequest {
  title: string;
  description?: string;
}
interface CreateTaskResponse {
  id: string;
  title: string;
  description: string | null;
  status: 'pending';
  createdAt: string; // ISO 8601
  completedAt: null;
}

// GET /tasks
interface ListTasksResponse {
  tasks: Task[];
}

// PATCH /tasks/:id
interface UpdateTaskRequest {
  status: 'completed';
}
interface UpdateTaskResponse {
  id: string;
  title: string;
  description: string | null;
  status: 'completed';
  createdAt: string;
  completedAt: string; // ISO 8601
}

// GET /health
interface HealthResponse {
  status: 'ok' | 'error';
  database: 'connected' | 'disconnected';
  timestamp: string;
}

// Error response format
interface ErrorResponse {
  error: string;
  details?: string;
}
```

## Data Models

### Task Entity

```typescript
interface Task {
  id: string;          // UUID v4
  title: string;       // 1-255 characters
  description: string | null;
  status: 'pending' | 'completed';
  createdAt: string;   // ISO 8601 timestamp
  completedAt: string | null; // ISO 8601 timestamp, set on completion
}
```

### Database Schema (SQLite)

```sql
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 255),
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC);
```

### Session Model (In-Memory)

```typescript
interface SessionStore {
  sessions: Map<string, Session>;
  
  getOrCreate(sessionId?: string): Session;
  addMessage(sessionId: string, message: LLMMessage): void;
  getHistory(sessionId: string): LLMMessage[];
}
```

Sessions are stored in-memory. They are ephemeral and lost on server restart, which is acceptable for a single-user assistant.

### Tool Call Log Entry

```typescript
interface ToolCallLog {
  timestamp: string;       // ISO 8601
  toolName: string;
  parameters: Record<string, unknown>;
  result: 'success' | 'error';
  durationMs: number;
  errorMessage?: string;
}
```

### Environment Configuration

```
# Backend
LLM_API_KEY=<xai-api-key>
LLM_MODEL=grok-3
LLM_BASE_URL=https://api.x.ai/v1
MCP_SERVER_URL=http://localhost:3003/mcp
BACKEND_PORT=3001

# MCP Server
MCP_SERVER_PORT=3003
CUSTOM_API_BASE_URL=http://localhost:3002

# Custom API
DATABASE_PATH=./data/tasks.db
API_PORT=3002

# Frontend
NEXT_PUBLIC_BACKEND_URL=http://localhost:3001
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Message history integrity

*For any* message (either user-originated or assistant-originated), when added to the conversation state, it SHALL appear in the message history array and the total count SHALL increase by one.

**Validates: Requirements 1.2, 1.3**

### Property 2: Message chronological ordering

*For any* set of messages with timestamps in a session, the Chat_UI SHALL display them in non-decreasing chronological order (oldest first).

**Validates: Requirements 1.5**

### Property 3: Empty input rejection

*For any* string composed entirely of whitespace characters (including the empty string), the Chat_UI SHALL reject submission and leave the message history unchanged.

**Validates: Requirements 1.6**

### Property 4: LLM invocation includes tools and message

*For any* user message received by the Backend, the LLM SHALL be called with a message array containing that message and a tools array containing all discovered MCP tools.

**Validates: Requirements 3.1**

### Property 5: Tool call extraction

*For any* well-formed LLM response containing a tool_call, the Backend SHALL correctly extract the tool name as a non-empty string and the arguments as a valid JSON object.

**Validates: Requirements 3.2**

### Property 6: Text response passthrough

*For any* LLM response that contains no tool_calls, the Backend SHALL forward the text content to the Chat_UI without modification.

**Validates: Requirements 3.3**

### Property 7: Session history accumulation

*For any* sequence of N messages exchanged in a session, the session history SHALL contain exactly N entries, and each subsequent LLM invocation SHALL include all previous messages in order.

**Validates: Requirements 3.4**

### Property 8: MCP tool call serialization

*For any* tool name and parameter object, the MCP_Client SHALL serialize them into a valid JSON-RPC call_tool request that the MCP_Server can parse.

**Validates: Requirements 4.3**

### Property 9: Tool result incorporation into LLM context

*For any* tool execution result, the Backend SHALL add it to the LLM message array as a message with role "tool" and the correct tool_call_id before requesting the final response.

**Validates: Requirements 4.4**

### Property 10: create_task round trip

*For any* valid title (1-255 non-whitespace characters) and optional description, invoking create_task through the MCP Server SHALL result in a POST to /tasks and return a response containing a non-empty task ID.

**Validates: Requirements 5.2**

### Property 11: list_tasks returns complete task data

*For any* set of tasks stored in the database, invoking list_tasks SHALL return all tasks, and each task in the response SHALL include title, status, and creation date fields.

**Validates: Requirements 5.4**

### Property 12: complete_task targets correct resource

*For any* valid task ID, invoking complete_task SHALL result in a PATCH request to /tasks/{id} where {id} matches the provided ID, and return a success confirmation.

**Validates: Requirements 5.6**

### Property 13: API error propagation

*For any* HTTP error response (4xx or 5xx) from the Custom_API, the MCP_Server SHALL return a tool response with isError=true and a text message describing the failure cause.

**Validates: Requirements 5.7**

### Property 14: Schema validation rejects invalid parameters

*For any* tool invocation where parameters do not conform to the defined Zod schema (wrong types, missing required fields, constraint violations), the MCP_Server SHALL reject the call before handler execution and return an error response detailing which fields are invalid.

**Validates: Requirements 6.3, 6.4**

### Property 15: Tool error forwarding to LLM

*For any* tool execution that results in an error, the Backend SHALL send the error information to the LLM as a tool result message so the LLM can generate an explanatory response.

**Validates: Requirements 7.1**

### Property 16: Tool call logging completeness

*For any* tool call executed by the Backend (whether successful or failed), the system SHALL produce a log entry containing: timestamp, tool name, execution duration, and result status.

**Validates: Requirements 7.3**

### Property 17: Task creation API contract

*For any* valid POST /tasks request with a title string (1-255 chars), the Custom_API SHALL return HTTP 201 with a response body containing: a UUID id, the submitted title, status "pending", a valid ISO 8601 createdAt, and completedAt as null.

**Validates: Requirements 8.5**

### Property 18: Task listing order invariant

*For any* set of tasks in the database, GET /tasks SHALL return them ordered by createdAt descending (newest first).

**Validates: Requirements 8.6**

### Property 19: Task completion state transition

*For any* existing task with status "pending", a PATCH /tasks/:id with status "completed" SHALL change the task's status to "completed" and set completedAt to a valid ISO 8601 timestamp.

**Validates: Requirements 8.7**

### Property 20: Non-existent task returns 404

*For any* UUID that does not correspond to an existing task, PATCH /tasks/:id SHALL return HTTP 404 with a descriptive error message.

**Validates: Requirements 8.8**

### Property 21: Malformed JSON returns 400

*For any* request body that is not valid JSON, the Custom_API SHALL return HTTP 400 with an error response detailing the parsing failure.

**Validates: Requirements 8.9**

### Property 22: Missing environment variable halts startup

*For any* required environment variable that is undefined at service startup, the service SHALL log a descriptive error naming the missing variable and exit with a non-zero code.

**Validates: Requirements 9.5**

## Error Handling

### Error Categories and Responses

| Layer | Error Type | Handling Strategy | User Impact |
|---|---|---|---|
| Chat_UI | Network failure | Display error banner, offer retry | "Connection lost. Retrying..." |
| Backend | LLM unavailable | Return 503 with message | "Assistant temporarily unavailable" |
| Backend | LLM invalid response | Log, return generic error | "Something went wrong. Please try again." |
| Backend | Request timeout (>30s) | Abort, notify user | "Request timed out. Please try again." |
| Backend | MCP Server unreachable | Retry 3x, then notify | "Task tools unavailable temporarily" |
| MCP Server | Parameter validation | Return isError with details | LLM explains what went wrong |
| MCP Server | API call failure | Return isError with description | LLM explains the API error |
| Custom API | Invalid JSON body | Return 400 | Error propagated through MCP → LLM |
| Custom API | Resource not found | Return 404 | LLM explains task not found |
| Custom API | Database error | Return 500, log details | LLM explains internal error |

### Retry Strategy

```typescript
interface RetryConfig {
  maxAttempts: 3;
  intervalMs: 5000;
  backoffMultiplier: 1; // linear retry for MCP HTTP connection
}
```

The MCP Client uses linear retry (3 attempts, 5-second intervals) when the MCP Server is unreachable via HTTP. No retry is applied to individual tool calls or LLM requests (they fail fast to respect the 30-second timeout).

### Timeout Configuration

| Operation | Timeout | Behavior on Timeout |
|---|---|---|
| Overall request processing | 30s | Cancel and return timeout error to user |
| LLM API call | 25s | Fail, return error to user |
| MCP tool execution | 15s | Fail, report tool error to LLM |
| Custom API request | 10s | Fail, MCP Server returns error |

### Graceful Degradation

When the MCP Server is unavailable (HTTP connection refused or timeout):
1. Backend continues to function as a text-only chat assistant
2. LLM is called without tools in the function definition
3. User is informed that task management features are temporarily unavailable

## Testing Strategy

### Test Framework Selection

- **Unit/Integration tests**: Vitest (fast, TypeScript-native, compatible with all components)
- **Property-based tests**: fast-check (JavaScript/TypeScript PBT library)
- **API integration tests**: supertest (HTTP assertion library for Express)
- **Frontend tests**: React Testing Library + Vitest

### Dual Testing Approach

**Unit Tests** focus on:
- Specific examples demonstrating correct behavior
- Integration points between components (mocked)
- Edge cases: empty inputs, boundary values, malformed data
- Error scenarios: timeouts, connection failures, invalid responses

**Property-Based Tests** focus on:
- Universal properties that hold for all valid inputs
- Comprehensive input coverage through randomized generation
- Each property test runs **minimum 100 iterations**
- Each test is tagged with: `Feature: mcp-ai-assistant, Property {number}: {property_text}`

### Test Organization by Component

```
frontend/
  __tests__/
    ChatUI.test.tsx          # Properties 1-3 (message state management)
    ChatInput.test.tsx       # Property 3 (empty input rejection)

backend/
  __tests__/
    orchestrator.test.ts     # Properties 4-9 (LLM + MCP orchestration)
    session.test.ts          # Property 7 (session accumulation)
    logging.test.ts          # Property 16 (tool call logging)
    config.test.ts           # Property 22 (env var validation)

mcp-server/
  __tests__/
    tools.test.ts            # Properties 10-14 (tool execution + validation)
    validation.test.ts       # Property 14 (schema validation)

api/
  __tests__/
    tasks.test.ts            # Properties 17-21 (REST API contract)
    health.test.ts           # Health endpoint example tests
```

### Property Test Configuration (fast-check)

```typescript
import fc from 'fast-check';

// Global configuration for all property tests
const PBT_CONFIG = {
  numRuns: 100,        // Minimum iterations per property
  verbose: true,       // Show counterexamples on failure
  seed: undefined,     // Random seed (set for reproducibility in CI)
};
```

### Integration Test Strategy

Integration tests verify component boundaries with real (or near-real) dependencies:
- **Backend ↔ MCP Server**: Start MCP Server as HTTP service, test tool discovery and execution via Streamable HTTP transport
- **MCP Server ↔ Custom API**: Run real Express API with in-memory SQLite, test full tool flow
- **Custom API ↔ Database**: Use real SQLite with test database file
- **End-to-End**: Full flow from HTTP request to database write and back (LLM mocked)

### CI Pipeline

```yaml
# Test execution order
1. Lint (eslint) - all components
2. Type check (tsc --noEmit) - all components
3. Unit + Property tests (vitest --run) - parallel per component
4. Integration tests - sequential (requires running services)
```
