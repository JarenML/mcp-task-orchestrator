# Implementation Plan: MCP AI Assistant

## Overview

This plan implements a full-stack AI assistant for task management using the Model Context Protocol. The implementation proceeds bottom-up: database/API layer first, then MCP Server, then Backend orchestration, and finally the Frontend Chat UI. Each layer is wired to the previous one before moving forward, ensuring no orphaned code.

## Tasks

- [x] 1. Set up project structure and shared configuration
  - [x] 1.1 Create monorepo directory structure and root configuration
    - Create root `package.json` with workspaces for `frontend/`, `backend/`, `mcp-server/`, `api/`
    - Create `tsconfig.base.json` with shared TypeScript settings (strict mode, ES2022 target)
    - Create `.env.example` documenting all required environment variables with descriptions
    - Create root `README.md` with installation and execution instructions for all components
    - _Requirements: 9.6, 10.1, 10.2, 10.3_

  - [x] 1.2 Initialize the Custom API package (`api/`)
    - Create `api/package.json` with dependencies: express, better-sqlite3, uuid, zod, dotenv
    - Create `api/tsconfig.json` extending base config
    - Add dev dependencies: vitest, supertest, fast-check, @types/express, @types/better-sqlite3, tsx
    - Add scripts: `dev`, `build`, `start`, `test`
    - _Requirements: 8.1, 10.3, 10.4_

  - [x] 1.3 Initialize the MCP Server package (`mcp-server/`)
    - Create `mcp-server/package.json` with dependencies: @modelcontextprotocol/sdk, express, zod, dotenv
    - Create `mcp-server/tsconfig.json` extending base config
    - Add dev dependencies: vitest, fast-check, tsx, @types/express
    - Add scripts: `dev`, `build`, `start`, `test`
    - _Requirements: 10.3_

  - [x] 1.4 Initialize the Backend package (`backend/`)
    - Create `backend/package.json` with dependencies: express, @modelcontextprotocol/sdk, dotenv, uuid
    - Create `backend/tsconfig.json` extending base config
    - Add dev dependencies: vitest, fast-check, tsx, @types/express
    - Add scripts: `dev`, `build`, `start`, `test`
    - _Requirements: 10.3_

  - [x] 1.5 Initialize the Frontend package (`frontend/`)
    - Create `frontend/` using Next.js 14+ App Router with TypeScript
    - Create `frontend/package.json` with dependencies: next, react, react-dom
    - Add dev dependencies: vitest, @testing-library/react, fast-check, jsdom
    - Add scripts: `dev`, `build`, `start`, `test`
    - _Requirements: 10.3_

- [x] 2. Implement Custom API (database and REST endpoints)
  - [x] 2.1 Implement database layer with schema initialization
    - Create `api/src/database.ts` with better-sqlite3 initialization
    - Implement `initializeDatabase()` that creates the `tasks` table if not exists with columns: id (TEXT PK), title (TEXT NOT NULL, 1-255 chars), description (TEXT), status (TEXT NOT NULL DEFAULT 'pending'), created_at (TEXT NOT NULL), completed_at (TEXT)
    - Create indexes on `status` and `created_at DESC`
    - Read `DATABASE_PATH` from environment variable
    - _Requirements: 8.4, 8.5, 10.5, 10.6_

  - [x] 2.2 Implement environment variable validation for Custom API
    - Create `api/src/config.ts` that reads and validates all required env vars (DATABASE_PATH, API_PORT)
    - If a required variable is missing, log descriptive error naming the variable and exit with non-zero code
    - _Requirements: 9.4, 9.5_

  - [x] 2.3 Implement task controller and REST endpoints
    - Create `api/src/routes/tasks.ts` with Express router
    - Implement `POST /tasks`: validate body with Zod (title required 1-255 chars, description optional), create task with UUID, status "pending", createdAt timestamp, return 201 with full task object
    - Implement `GET /tasks`: return all tasks ordered by created_at DESC
    - Implement `PATCH /tasks/:id`: validate body (status: "completed"), update task status and set completedAt, return 404 if not found
    - Handle malformed JSON body → return 400 with parse error details
    - _Requirements: 8.3, 8.5, 8.6, 8.7, 8.8, 8.9_

  - [x] 2.4 Implement health endpoint and Express app setup
    - Create `api/src/app.ts` with Express app configuration (JSON middleware, error handling)
    - Implement `GET /health` returning service status and database connectivity
    - Create `api/src/index.ts` as entry point: validate config, initialize database, start server
    - _Requirements: 8.1, 8.2, 8.10_

  - [x]* 2.5 Write property tests for Custom API task endpoints
    - **Property 17: Task creation API contract** — For any valid POST /tasks with title 1-255 chars, verify HTTP 201 with UUID id, submitted title, status "pending", valid ISO 8601 createdAt, completedAt null
    - **Property 18: Task listing order invariant** — For any set of tasks, GET /tasks returns them ordered by createdAt descending
    - **Property 19: Task completion state transition** — For any pending task, PATCH with status "completed" changes status and sets completedAt to valid ISO 8601
    - **Property 20: Non-existent task returns 404** — For any UUID not in database, PATCH returns HTTP 404
    - **Property 21: Malformed JSON returns 400** — For any invalid JSON body, return HTTP 400
    - **Validates: Requirements 8.5, 8.6, 8.7, 8.8, 8.9**

  - [x]* 2.6 Write property test for environment variable validation
    - **Property 22: Missing environment variable halts startup** — For any required env var that is undefined, service logs error naming the variable and exits non-zero
    - **Validates: Requirements 9.5**

- [x] 3. Checkpoint - Custom API verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement MCP Server (tool definitions and API client)
  - [x] 4.1 Implement MCP Server entry point and tool registry
    - Create `mcp-server/src/index.ts` using `@modelcontextprotocol/sdk` McpServer with `StreamableHTTPServerTransport`
    - Set up Express app with POST /mcp endpoint handling Streamable HTTP transport
    - Read `CUSTOM_API_BASE_URL` and `MCP_SERVER_PORT` (default 3003) from environment, validate presence (exit with error if missing)
    - Register three tools: `create_task`, `list_tasks`, `complete_task` with JSON schema definitions and Zod validation
    - _Requirements: 5.1, 5.3, 5.5, 6.1, 6.2, 9.3, 9.4_

  - [x] 4.2 Implement tool handlers with Custom API integration
    - Create `mcp-server/src/api-client.ts` with HTTP client for Custom API
    - Implement `create_task` handler: validate params (title required, description optional), POST to /tasks, return task ID in text response
    - Implement `list_tasks` handler: GET /tasks, format and return task list as text
    - Implement `complete_task` handler: validate params (taskId required), PATCH /tasks/:id, return confirmation
    - Handle API errors: catch HTTP 4xx/5xx, return isError=true with descriptive message
    - _Requirements: 5.2, 5.4, 5.6, 5.7, 6.3, 6.4_

  - [x]* 4.3 Write property tests for MCP Server tools
    - **Property 10: create_task round trip** — For any valid title (1-255 non-whitespace chars) and optional description, create_task returns a non-empty task ID
    - **Property 11: list_tasks returns complete task data** — For any set of stored tasks, list_tasks returns all tasks with title, status, and creation date
    - **Property 12: complete_task targets correct resource** — For any valid task ID, complete_task PATCH targets /tasks/{id} matching the provided ID
    - **Property 13: API error propagation** — For any HTTP error from Custom API, MCP Server returns isError=true with descriptive text
    - **Property 14: Schema validation rejects invalid parameters** — For any params not conforming to Zod schema, MCP Server rejects before handler execution
    - **Validates: Requirements 5.2, 5.4, 5.6, 5.7, 6.3, 6.4**

- [x] 5. Checkpoint - MCP Server verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement Backend (LLM orchestration and MCP client)
  - [x] 6.1 Implement Backend configuration and environment validation
    - Create `backend/src/config.ts` validating: LLM_API_KEY, LLM_MODEL, LLM_BASE_URL, MCP_SERVER_URL, BACKEND_PORT
    - Exit with descriptive error if any required variable is missing
    - _Requirements: 9.1, 9.2, 9.5_

  - [x] 6.2 Implement session manager (in-memory conversation history)
    - Create `backend/src/session.ts` with SessionStore class
    - Implement `getOrCreate(sessionId?)`: return existing session or create new with UUID
    - Implement `addMessage(sessionId, message)`: append LLMMessage to session history
    - Implement `getHistory(sessionId)`: return ordered message array
    - _Requirements: 3.4_

  - [x] 6.3 Implement MCP Client connection and tool discovery
    - Create `backend/src/mcp-client.ts` using `@modelcontextprotocol/sdk` Client with `StreamableHTTPClientTransport`
    - Connect to MCP Server at the URL specified in MCP_SERVER_URL (e.g., http://localhost:3003/mcp)
    - On connection, call `listTools()` to discover available tools and cache their definitions
    - Implement reconnection logic: 3 retries with 5-second intervals when MCP Server is unreachable
    - Expose `callTool(name, args)` method for tool execution with 15s timeout
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.6_

  - [x] 6.4 Implement LLM client with xAI/Grok integration
    - Create `backend/src/llm-client.ts` with OpenAI-compatible API client for xAI
    - Implement `chat(messages, tools)`: send messages and tool definitions to Grok, return response
    - Parse response: extract text content or tool_calls (name + arguments JSON)
    - Apply 25s timeout on LLM API calls
    - Handle invalid LLM responses: log error, throw descriptive exception
    - _Requirements: 3.1, 3.2, 3.3, 3.5_

  - [x] 6.5 Implement orchestrator (chat endpoint with tool loop)
    - Create `backend/src/orchestrator.ts` combining session, LLM client, and MCP client
    - Implement chat flow: add user message to session → call LLM with history + tools → if tool_call, execute via MCP client → add tool result to context → call LLM again for final response
    - Stream final text response back via SSE
    - Apply 30s overall timeout, cancel and notify on exceed
    - Handle MCP unavailable: call LLM without tools, inform user task features are unavailable
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.3, 4.4, 7.1, 7.4_

  - [x] 6.6 Implement tool call logging
    - Create `backend/src/logger.ts` with ToolCallLog functionality
    - Log every tool call with: timestamp, tool name, parameters, result (success/error), duration in ms, error message if applicable
    - _Requirements: 7.3_

  - [x] 6.7 Implement Express server with SSE chat endpoint
    - Create `backend/src/app.ts` with Express configuration
    - Implement `POST /api/chat` endpoint: accept `{ message, sessionId? }`, initiate orchestrator, respond with SSE stream
    - Set proper SSE headers (Content-Type: text/event-stream, Connection: keep-alive)
    - Create `backend/src/index.ts` as entry point: validate config, initialize MCP client, start server
    - _Requirements: 2.2, 2.3, 2.5_

  - [x]* 6.8 Write property tests for Backend orchestration
    - **Property 4: LLM invocation includes tools and message** — For any user message, LLM is called with message array containing that message and tools array with all MCP tools
    - **Property 5: Tool call extraction** — For any well-formed LLM response with tool_call, Backend extracts non-empty tool name and valid JSON arguments
    - **Property 6: Text response passthrough** — For any LLM response without tool_calls, Backend forwards text content without modification
    - **Property 7: Session history accumulation** — For any sequence of N messages, session contains exactly N entries in order
    - **Property 8: MCP tool call serialization** — For any tool name and parameter object, MCP Client serializes valid JSON-RPC call_tool request
    - **Property 9: Tool result incorporation into LLM context** — For any tool result, Backend adds it as role "tool" message with correct tool_call_id
    - **Property 15: Tool error forwarding to LLM** — For any tool error, Backend sends error info to LLM as tool result message
    - **Property 16: Tool call logging completeness** — For any tool call, system produces log with timestamp, tool name, duration, result status
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 4.3, 4.4, 7.1, 7.3**

- [x] 7. Checkpoint - Backend verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement Frontend (Chat UI)
  - [x] 8.1 Implement chat message state management and display
    - Create `frontend/src/app/page.tsx` as main chat page component
    - Create `frontend/src/components/ChatMessages.tsx` rendering message history in chronological order
    - Implement ChatMessage interface: id, role (user/assistant), content, timestamp, isLoading
    - Maintain messages state array, append new messages on send and receive
    - _Requirements: 1.3, 1.5_

  - [x] 8.2 Implement chat input with validation and submission
    - Create `frontend/src/components/ChatInput.tsx` with text input and send button
    - Reject empty/whitespace-only messages: prevent submission, keep focus on input
    - On valid submit: add user message to state immediately, clear input, call backend
    - _Requirements: 1.1, 1.2, 1.6_

  - [x] 8.3 Implement backend communication with SSE streaming
    - Create `frontend/src/lib/api.ts` with chat API client
    - Implement `sendMessage(message, sessionId?)`: POST to /api/chat, parse SSE stream
    - Handle stream events: accumulate tokens into assistant message, handle done/error events
    - Show loading indicator while waiting for response
    - Handle connection errors: display error banner to user
    - _Requirements: 2.1, 2.4, 2.5, 1.4_

  - [x]* 8.4 Write property tests for Frontend chat state
    - **Property 1: Message history integrity** — For any message added to conversation state, it appears in history and count increases by one
    - **Property 2: Message chronological ordering** — For any set of messages with timestamps, display in non-decreasing chronological order
    - **Property 3: Empty input rejection** — For any whitespace-only string, submission is rejected and history remains unchanged
    - **Validates: Requirements 1.2, 1.3, 1.5, 1.6**

- [x] 9. Integration and wiring
  - [x] 9.1 Wire end-to-end: Frontend → Backend → MCP Server → API → Database
    - Verify Frontend NEXT_PUBLIC_BACKEND_URL points to Backend
    - Verify Backend MCP_SERVER_URL points to MCP Server HTTP endpoint (http://localhost:3003/mcp)
    - Verify MCP Server CUSTOM_API_BASE_URL points to Custom API
    - Verify MCP Server MCP_SERVER_PORT is configured (default 3003)
    - Verify Custom API DATABASE_PATH is configured
    - Update `.env.example` with all final values
    - Test full flow: user sends "create a task called Test" → task appears in database
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.7_

  - [x]* 9.2 Write integration tests for full tool execution flow
    - Test Backend connecting to MCP Server via Streamable HTTP and discovering tools
    - Test tool execution from Backend through MCP Server to API (LLM mocked)
    - Test error propagation from API through MCP Server to Backend
    - Test graceful degradation when MCP Server is unavailable (HTTP connection refused)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 7.1, 7.2_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- TypeScript is used across all components as specified in the design
- The implementation proceeds bottom-up (API → MCP Server → Backend → Frontend) so each layer can be tested against real dependencies

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5"] },
    { "id": 2, "tasks": ["2.1", "2.2"] },
    { "id": 3, "tasks": ["2.3", "2.4"] },
    { "id": 4, "tasks": ["2.5", "2.6"] },
    { "id": 5, "tasks": ["4.1"] },
    { "id": 6, "tasks": ["4.2"] },
    { "id": 7, "tasks": ["4.3"] },
    { "id": 8, "tasks": ["6.1", "6.2"] },
    { "id": 9, "tasks": ["6.3", "6.4"] },
    { "id": 10, "tasks": ["6.5", "6.6"] },
    { "id": 11, "tasks": ["6.7"] },
    { "id": 12, "tasks": ["6.8"] },
    { "id": 13, "tasks": ["8.1"] },
    { "id": 14, "tasks": ["8.2", "8.3"] },
    { "id": 15, "tasks": ["8.4"] },
    { "id": 16, "tasks": ["9.1"] },
    { "id": 17, "tasks": ["9.2"] }
  ]
}
```
