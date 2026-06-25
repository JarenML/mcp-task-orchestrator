# Agentic System Architecture

## Overview

Full-stack AI assistant for task management using the Model Context Protocol (MCP). The user interacts via chat, the LLM decides when to use tools, and tools persist data to a database.

```mermaid
graph LR
    A[Frontend<br/>Next.js :3000] -->|POST /api/chat| B[Backend<br/>Orchestrator :3001]
    B -->|SSE stream| A
    B -->|Streamable HTTP| C[MCP Server<br/>Tools :3003]
    C -->|HTTP| D[REST API<br/>CRUD :3002]
    D -->|Read/Write| E[(SQLite)]
    B -->|OpenAI API| F[LLM<br/>Groq / OpenAI]
```

## Component Architecture

```mermaid
graph TB
    subgraph Frontend ["Frontend (Next.js :3000)"]
        P[page.tsx] --> CM[ChatMessages]
        P --> CI[ChatInput]
        P --> API[api.ts<br/>SSE Client]
    end

    subgraph Backend ["Backend (Express :3001)"]
        APP[app.ts<br/>Middleware + routing]
        APP --> HEALTH[routes/health.ts<br/>GET /api/health, /api/status]
        APP --> CHAT[routes/chat.ts<br/>POST /api/chat]
        CHAT --> ORCH[orchestrator/<br/>orchestrator.ts]
        ORCH --> LLM[orchestrator/<br/>llm-client.ts]
        ORCH --> MCP[orchestrator/<br/>mcp-client.ts]
        ORCH --> SESS[orchestrator/<br/>session.ts]
        ORCH --> LOG[orchestrator/<br/>logger.ts]
    end

    subgraph MCPServer ["MCP Server (Express :3003)"]
        IDX[index.ts<br/>Tool definitions] --> APIC[api-client.ts]
    end

    subgraph RESTAPI ["REST API (Express :3002)"]
        ROUTES[routes/tasks.ts] --> DB[database.ts<br/>SQLite + WAL]
        SWAGGER[swagger.ts<br/>/docs]
    end

    API -->|HTTP + SSE| APP
    MCP -->|Streamable HTTP| IDX
    APIC -->|HTTP| ROUTES
```

## Request Flow (with tool calls)

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend
    participant BE as Backend
    participant LLM as LLM (Groq)
    participant MCP as MCP Server
    participant API as REST API
    participant DB as SQLite

    U->>FE: "Create a task called Buy groceries"
    FE->>BE: POST /api/chat {message, sessionId}
    BE->>BE: Get/create session, add user msg

    BE->>LLM: chat(history, tools) [non-streaming]
    LLM-->>BE: tool_calls: [{create_task, {title: "Buy groceries"}}]

    BE->>MCP: callTool("create_task", {title: "Buy groceries"})
    MCP->>API: POST /tasks {title: "Buy groceries"}
    API->>DB: INSERT INTO tasks...
    DB-->>API: OK
    API-->>MCP: {id, title, status: "pending"}
    MCP-->>BE: "Task created with ID: abc-123"

    BE->>LLM: chatStream(history + tool result) [streaming]
    loop Token by token
        LLM-->>BE: token
        BE-->>FE: SSE event: token
        FE-->>U: Display text progressively
    end
    LLM-->>BE: [DONE]
    BE-->>FE: SSE event: done {sessionId}
```

## Request Flow (no tool calls)

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend
    participant BE as Backend
    participant LLM as LLM (Groq)

    U->>FE: "Explain AI in 5 paragraphs"
    FE->>BE: POST /api/chat {message, sessionId}
    BE->>BE: Get/create session, add user msg
    BE->>BE: Check tools available?

    alt No tools (MCP disconnected)
        BE->>LLM: chatStream(history) [streaming]
    else Tools available, LLM doesn't use them
        BE->>LLM: chat(history, tools) [non-streaming]
        LLM-->>BE: text response (no tool_calls)
        BE->>LLM: chatStream(history) [streaming re-call]
    end

    loop Token by token
        LLM-->>BE: token
        BE-->>FE: SSE event: token
        FE-->>U: Display text progressively
    end
    BE-->>FE: SSE event: done {sessionId}
```

## Streaming Strategy

```mermaid
flowchart TD
    A[User sends message] --> B{Tools available?}
    B -->|No| C[chatStream directly<br/>Real-time streaming]
    B -->|Yes| D[chat non-streaming<br/>Detect tool_calls]
    D --> E{LLM used tools?}
    E -->|Yes| F[Execute tools via MCP]
    F --> G[chatStream final response<br/>Real-time streaming]
    E -->|No| H[chatStream re-call<br/>Real-time streaming]

    C --> I[SSE tokens to frontend]
    G --> I
    H --> I
```

## Data Model

```mermaid
erDiagram
    TASKS {
        TEXT id PK "UUID"
        TEXT title "1-255 chars, NOT NULL"
        TEXT description "nullable"
        TEXT status "pending | completed"
        TEXT created_at "ISO timestamp"
        TEXT completed_at "nullable ISO timestamp"
    }

    SESSIONS {
        TEXT id PK "UUID"
        JSON messages "array of LLMMessage"
        DATE createdAt
        DATE lastActivity
    }
```

> Note: Sessions are stored in-memory (Map), not in SQLite.

## MCP Tools

```mermaid
graph LR
    subgraph Tools["MCP Server Tools"]
        T1[create_task<br/>title, description?]
        T2[list_tasks<br/>no params]
        T3[complete_task<br/>taskId]
    end

    T1 -->|POST /tasks| API[(REST API)]
    T2 -->|GET /tasks| API
    T3 -->|PATCH /tasks/:id| API
```

## Session Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Created: First message (no sessionId)
    Created --> Active: Messages exchanged
    Active --> Active: More messages
    Active --> Lost: Backend restarts
    Active --> Orphaned: Frontend refreshes (loses sessionId)

    note right of Lost: In-memory Map cleared
    note right of Orphaned: Session exists in backend<br/>but frontend can't reference it
```

## Tech Stack

| Category | Technology |
|----------|-----------|
| Language | TypeScript (ESM modules) |
| Monorepo | npm workspaces |
| Frontend | Next.js 14, React 18 |
| Backend | Express 4 |
| Database | SQLite (better-sqlite3, WAL mode) |
| LLM | OpenAI-compatible API (Groq) |
| Protocol | Model Context Protocol (MCP) SDK |
| Validation | Zod |
| Testing | Vitest, fast-check, supertest, @testing-library/react |
| Build | tsc, tsx (dev) |
| Runtime | Node.js >= 18 (native fetch) |

## Configuration

| Variable | Service | Description |
|----------|---------|-------------|
| LLM_API_KEY | Backend | LLM provider API key |
| LLM_MODEL | Backend | Model to use (e.g. llama-3.3-70b-versatile) |
| LLM_BASE_URL | Backend | LLM API base URL |
| MCP_SERVER_URL | Backend | MCP Server URL |
| BACKEND_PORT | Backend | Backend port |
| MCP_SERVER_PORT | MCP Server | MCP Server port |
| CUSTOM_API_BASE_URL | MCP Server | REST API URL |
| DATABASE_PATH | API | Path to SQLite file |
| API_PORT | API | REST API port |
| NEXT_PUBLIC_BACKEND_URL | Frontend | Backend URL (browser-accessible) |

## Design Decisions

1. **MCP as tool abstraction layer:** New tools can be added without modifying the backend — just add them to the MCP Server.

2. **Dual streaming strategy:** Non-streaming for tool_call detection (tool_calls can't be reliably parsed from a partial stream), streaming for user-facing responses.

3. **Stateless MCP Server:** Each request creates a new MCP server instance. Simplifies concurrency.

4. **SQLite with WAL:** Excellent read performance for a single node, no separate database server needed.

5. **In-memory sessions:** Simplicity over durability. Appropriate for development and single-user use.

6. **SSE over WebSockets:** Simpler to implement; unidirectional (server → client) is sufficient for response streaming.
