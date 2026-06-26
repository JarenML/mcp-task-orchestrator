# Implementation Plan: Backend BFF

## Overview

Transform the existing backend service into a full Backend-for-Frontend (BFF) layer with Notes CRUD API (SQLite), Task proxy to the external Task API, Dashboard aggregation endpoint, and a redesigned multi-view frontend with sidebar navigation. All code is TypeScript — Express on the backend, Next.js on the frontend.

## Tasks

- [x] 1. Set up BFF infrastructure and shared modules
  - [x] 1.1 Update backend configuration to include new BFF environment variables
    - Add `notesDbPath`, `taskApiUrl`, and `taskApiTimeoutMs` to the `Config` interface in `backend/src/config.ts`
    - Add `NOTES_DB_PATH` as required (exit if missing), `TASK_API_URL` with default `http://localhost:3002`, `TASK_API_TIMEOUT_MS` with default `5000`
    - Update `.env.example` with the new variables
    - _Requirements: 3.4, 5.1, 5.2, 5.3_

  - [x] 1.2 Create Zod validation schemas
    - Create `backend/src/validation/schemas.ts` with Zod schemas for `CreateNoteInput`, `UpdateNoteInput`, `CreateTaskInput`, `UpdateTaskInput`
    - Title validation: 1-200 chars, reject whitespace-only
    - _Requirements: 2.1, 2.3, 2.4, 4.6_

  - [x] 1.3 Create error handler middleware
    - Create `backend/src/middleware/error-handler.ts` with global error handler returning `{ error: string, details: string | object }`
    - Handle malformed JSON with "Malformed JSON" error message
    - Handle Zod validation failures with field-level details
    - _Requirements: 7.1, 7.2, 7.3_

  - [x] 1.4 Create request logger middleware
    - Create `backend/src/middleware/request-logger.ts` that logs timestamp, method, path, status code, and duration in milliseconds
    - _Requirements: 8.1_

  - [ ]* 1.5 Write unit tests for validation schemas
    - Test valid and invalid inputs for all Zod schemas
    - Test whitespace-only title rejection, over-length title rejection
    - _Requirements: 2.3, 2.4, 4.6_

- [x] 2. Implement Notes database layer
  - [x] 2.1 Create notes database module
    - Create `backend/src/notes-database.ts` using `better-sqlite3`
    - Implement schema creation (notes table with id, title, content, tags, created_at, updated_at)
    - Enable WAL journal mode
    - Implement CRUD functions: `createNote`, `getAllNotes`, `getNoteById`, `updateNote`, `deleteNote`
    - Store tags as JSON string, parse/serialize in the module
    - Add `better-sqlite3` and `@types/better-sqlite3` as dependencies
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 2.1, 2.2, 2.5, 3.1, 3.2, 3.3_

  - [ ]* 2.2 Write property test for note creation round-trip
    - **Property 1: Note creation round-trip**
    - **Validates: Requirements 1.1, 1.3, 2.1, 2.2**

  - [ ]* 2.3 Write property test for note list ordering
    - **Property 2: Note list ordering invariant**
    - **Validates: Requirements 1.2**

  - [ ]* 2.4 Write property test for non-existent ID returns 404
    - **Property 3: Non-existent ID returns 404**
    - **Validates: Requirements 1.4, 1.7**

  - [ ]* 2.5 Write property test for partial update preserves unmodified fields
    - **Property 4: Partial update preserves unmodified fields**
    - **Validates: Requirements 1.5, 2.5**

  - [ ]* 2.6 Write property test for delete removes note
    - **Property 5: Delete removes note**
    - **Validates: Requirements 1.6**

- [x] 3. Implement Notes CRUD routes
  - [x] 3.1 Create notes router
    - Create `backend/src/routes/notes.ts` with Express router
    - POST `/api/notes` — validate with Zod, create note, return 201
    - GET `/api/notes` — return all notes ordered by createdAt desc
    - GET `/api/notes/:id` — return note or 404
    - PATCH `/api/notes/:id` — validate, update provided fields, return updated note
    - DELETE `/api/notes/:id` — delete note, return 204 or 404
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.3, 2.4_

  - [ ]* 3.2 Write property test for whitespace-only title rejection
    - **Property 6: Whitespace-only title rejection**
    - **Validates: Requirements 2.3**

  - [ ]* 3.3 Write property test for over-length title rejection
    - **Property 7: Over-length title rejection**
    - **Validates: Requirements 2.4**

- [x] 4. Checkpoint - Notes API complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement Task API proxy
  - [x] 5.1 Create task API client
    - Create `backend/src/task-api-client.ts` with HTTP client wrapping `fetch` calls to the Task API
    - Implement methods: `createTask`, `getTasks`, `updateTask`
    - Handle timeouts using `AbortController` with configurable timeout
    - Handle network errors and translate upstream error responses
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3_

  - [x] 5.2 Create tasks proxy router
    - Create `backend/src/routes/tasks-proxy.ts` with Express router
    - POST `/api/tasks` — validate with Zod, forward to Task API, return 201
    - GET `/api/tasks` — forward to Task API, return list
    - PATCH `/api/tasks/:id` — validate with Zod, forward to Task API, return updated task
    - Handle upstream errors: translate to consistent error format, 502 on timeout/unreachable
    - Log upstream requests separately from client requests
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 8.2_

  - [ ]* 5.3 Write property test for task proxy forwards upstream response
    - **Property 8: Task proxy forwards and returns upstream response**
    - **Validates: Requirements 4.1, 4.2, 4.3**

  - [ ]* 5.4 Write property test for task proxy error translation
    - **Property 9: Task proxy error translation**
    - **Validates: Requirements 4.4**

  - [ ]* 5.5 Write property test for task proxy validation rejects invalid payloads
    - **Property 10: Task proxy validation rejects invalid payloads**
    - **Validates: Requirements 4.6**

- [x] 6. Implement Dashboard aggregation endpoint
  - [x] 6.1 Create dashboard router
    - Create `backend/src/routes/dashboard.ts` with Express router
    - GET `/api/dashboard` — fetch notes from DB and tasks from Task API in parallel
    - Limit recent items to 5 each, ordered by createdAt desc
    - Graceful degradation: if Task API fails, return notes portion with `tasks.available: false`
    - Return combined response matching `DashboardResponse` interface
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [ ]* 6.2 Write property test for dashboard recent items limit
    - **Property 11: Dashboard recent items limit**
    - **Validates: Requirements 6.1, 6.4**

- [x] 7. Wire BFF routes into the application
  - [x] 7.1 Update app.ts to register all new routes and middleware
    - Update `backend/src/app.ts` to add request logger middleware, malformed JSON handler, notes router, tasks-proxy router, dashboard router, and global error handler
    - Follow middleware stack order from design: request logger → JSON parser → malformed JSON handler → CORS → routes → global error handler
    - Update `AppDependencies` interface and `index.ts` to pass notes database and config
    - _Requirements: 7.1, 8.1_

  - [ ]* 7.2 Write property test for error format invariant
    - **Property 12: Error format invariant**
    - **Validates: Requirements 7.1, 7.3**

  - [ ]* 7.3 Write property test for request log format
    - **Property 13: Request log format**
    - **Validates: Requirements 8.1**

- [x] 8. Checkpoint - BFF backend complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Redesign frontend application shell
  - [x] 9.1 Create AppShell layout and Sidebar components
    - Create `frontend/src/components/AppShell.tsx` — layout with sidebar and content area
    - Create `frontend/src/components/Sidebar.tsx` — navigation links (Dashboard, Tasks, Notes, Chat) with active state highlighting
    - Dark sidebar, light content area, consistent spacing and typography
    - Responsive: sidebar collapses to top bar/hamburger on screens < 768px
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x] 9.2 Update root layout to use AppShell
    - Update `frontend/src/app/layout.tsx` to wrap children with `AppShell`
    - Add global CSS reset and cohesive color palette
    - _Requirements: 9.3, 9.5_

  - [x] 9.3 Create BFF API client module
    - Create `frontend/src/lib/bff-api.ts` with typed functions for notes CRUD, tasks list/create/complete, and dashboard fetch
    - _Requirements: 10.2, 11.1, 12.1_

- [x] 10. Implement Dashboard view
  - [x] 10.1 Create Dashboard page
    - Create `frontend/src/app/dashboard/page.tsx` as the default view
    - Display summary cards: total tasks, pending tasks, completed tasks, total notes
    - Display "Recent Tasks" list (5 items) with title, status badge, creation date
    - Display "Recent Notes" list (5 items) with title, truncated content preview, creation date
    - Show warning banner when Task API is unavailable
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

  - [x] 10.2 Update root page to redirect to dashboard
    - Update `frontend/src/app/page.tsx` to redirect to `/dashboard` so it becomes the default view
    - _Requirements: 10.1_

- [x] 11. Implement Tasks management view
  - [x] 11.1 Create Tasks page
    - Create `frontend/src/app/tasks/page.tsx`
    - Display all tasks in a list with title, status badge, creation date
    - "New Task" button with inline form or modal for title and optional description
    - "Complete" button on pending tasks that marks them completed via BFF
    - Optimistic updates with revert on error
    - Loading states during API calls and error messages on failure
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

- [x] 12. Implement Notes management view
  - [x] 12.1 Create Notes page
    - Create `frontend/src/app/notes/page.tsx`
    - Display notes in card grid with title, tags (colored badges), and truncated content preview
    - "New Note" button with form for title, content textarea, and tags (comma-separated input)
    - Click note card to show full content with edit and delete options
    - Edit note inline or in modal (title, content, tags)
    - Delete with confirmation dialog
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

- [x] 13. Relocate Chat view
  - [x] 13.1 Create Chat page at dedicated route
    - Create `frontend/src/app/chat/page.tsx` with existing chat interface (message list + input)
    - Preserve session state when navigating away and back (lift state to layout or use context)
    - Accessible from sidebar navigation
    - _Requirements: 13.1, 13.2, 13.3_

- [x] 14. Final checkpoint - Full integration
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The backend uses TypeScript with Express, better-sqlite3, and Zod
- The frontend uses TypeScript with Next.js 14 (App Router) and React 18
- `fast-check` is already a devDependency in the backend package for property-based testing

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4"] },
    { "id": 1, "tasks": ["1.5", "2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3", "5.1", "9.1"] },
    { "id": 4, "tasks": ["5.2", "9.2", "9.3"] },
    { "id": 5, "tasks": ["5.3", "5.4", "5.5", "6.1"] },
    { "id": 6, "tasks": ["6.2", "7.1"] },
    { "id": 7, "tasks": ["7.2", "7.3", "10.1", "10.2"] },
    { "id": 8, "tasks": ["11.1", "12.1", "13.1"] }
  ]
}
```
