# Requirements Document

## Introduction

The backend service needs to become a proper Backend-for-Frontend (BFF) layer that serves the frontend with a unified API surface. It will provide its own Notes CRUD API backed by a local SQLite database, proxy all task operations through to the external Task API service, and offer a dashboard endpoint that aggregates data from both sources. The frontend will exclusively communicate with this BFF — never directly with the Task API.

The frontend will be redesigned into an attractive, multi-view application with a sidebar navigation, a dashboard view, a tasks management view, a notes view, and the existing chat as one more section — not the sole UI.

## Glossary

- **BFF**: The backend Express service acting as the Backend-for-Frontend layer, running on port 3001
- **Task_API**: The external REST API service (the `api/` package) that owns task data and runs at a configurable URL
- **Notes_Database**: The SQLite database owned by the BFF for storing notes, separate from the Task API's database
- **Task_Proxy**: The module within the BFF that forwards task requests to the Task_API via HTTP
- **Note**: A user-created record with title, content (markdown), tags, and timestamps
- **Task**: A record managed by the Task_API with title, description, status, and timestamps
- **Dashboard_Aggregator**: The component that fetches data from both Notes_Database and Task_API and merges the results in memory
- **TASK_API_URL**: The environment variable that configures the base URL of the external Task_API
- **App_Shell**: The frontend layout structure including sidebar navigation, header, and content area
- **Dashboard_View**: The default view showing summary cards and recent items from tasks and notes
- **Tasks_View**: The view where users manually create, view, and complete tasks
- **Notes_View**: The view where users create, edit, view, and delete notes
- **Chat_View**: The view containing the existing AI chat assistant interface

## Requirements

### Requirement 1: Notes CRUD API

**User Story:** As a frontend developer, I want a Notes API on the BFF, so that the frontend can create, read, update, and delete notes without needing a separate service.

#### Acceptance Criteria

1. WHEN a POST request is sent to `/api/notes` with a valid title and content, THE BFF SHALL create a new note with a generated UUID, timestamps, and return it with status 201
2. WHEN a GET request is sent to `/api/notes`, THE BFF SHALL return all notes ordered by creation date descending
3. WHEN a GET request is sent to `/api/notes/:id` with a valid note ID, THE BFF SHALL return the matching note
4. WHEN a GET request is sent to `/api/notes/:id` with a non-existent ID, THE BFF SHALL return a 404 error with a descriptive message
5. WHEN a PATCH request is sent to `/api/notes/:id` with valid fields, THE BFF SHALL update only the provided fields and return the updated note
6. WHEN a DELETE request is sent to `/api/notes/:id` with a valid ID, THE BFF SHALL remove the note and return status 204
7. WHEN a DELETE request is sent to `/api/notes/:id` with a non-existent ID, THE BFF SHALL return a 404 error

### Requirement 2: Note Data Model

**User Story:** As a developer, I want notes to have a well-defined schema, so that data integrity is maintained and validation is consistent.

#### Acceptance Criteria

1. THE BFF SHALL store each note with the fields: id (UUID), title (string, 1-200 chars), content (string, markdown), tags (array of strings), createdAt (ISO timestamp), and updatedAt (ISO timestamp)
2. WHEN a note is created without tags, THE BFF SHALL default the tags field to an empty array
3. WHEN a note creation request has an empty or whitespace-only title, THE BFF SHALL reject it with a 400 validation error
4. WHEN a note creation request has a title exceeding 200 characters, THE BFF SHALL reject it with a 400 validation error
5. WHEN a note is updated, THE BFF SHALL set the updatedAt timestamp to the current time

### Requirement 3: Notes Database

**User Story:** As a system operator, I want notes stored in a dedicated SQLite database, so that note data is isolated from task data and managed independently.

#### Acceptance Criteria

1. THE BFF SHALL use a SQLite database with better-sqlite3 for note storage, configured via a `NOTES_DB_PATH` environment variable
2. THE BFF SHALL enable WAL journal mode on the notes database for concurrent read performance
3. WHEN the BFF starts and the notes database does not exist, THE BFF SHALL create the database file and schema automatically
4. WHEN the `NOTES_DB_PATH` environment variable is missing, THE BFF SHALL log an error and exit with a non-zero code

### Requirement 4: Task Proxy API

**User Story:** As a frontend developer, I want to manage tasks through the BFF, so that the frontend has a single backend to communicate with and benefits from consistent validation and error handling.

#### Acceptance Criteria

1. WHEN a POST request is sent to `/api/tasks` with valid task data, THE Task_Proxy SHALL forward the request to the Task_API and return the created task with status 201
2. WHEN a GET request is sent to `/api/tasks`, THE Task_Proxy SHALL forward the request to the Task_API and return the list of tasks
3. WHEN a PATCH request is sent to `/api/tasks/:id` with valid update data, THE Task_Proxy SHALL forward the request to the Task_API and return the updated task
4. WHEN the Task_API returns an error response, THE Task_Proxy SHALL translate it into the BFF's consistent error format and return the appropriate HTTP status code
5. WHEN the Task_API is unreachable or times out, THE Task_Proxy SHALL return a 502 error with a message indicating the upstream service is unavailable
6. THE Task_Proxy SHALL validate incoming request bodies using Zod schemas before forwarding to the Task_API

### Requirement 5: Task Proxy Configuration

**User Story:** As a system operator, I want the task proxy's upstream URL to be configurable, so that I can point the BFF at different task API environments.

#### Acceptance Criteria

1. THE BFF SHALL read the `TASK_API_URL` environment variable to determine the base URL of the Task_API
2. WHEN `TASK_API_URL` is not set, THE BFF SHALL default to `http://localhost:3002`
3. THE Task_Proxy SHALL use a configurable timeout (default 5000ms) for requests to the Task_API

### Requirement 6: Dashboard Aggregation Endpoint

**User Story:** As a frontend developer, I want a single dashboard endpoint that returns summary data from both notes and tasks, so that the frontend can display an overview without multiple API calls.

#### Acceptance Criteria

1. WHEN a GET request is sent to `/api/dashboard`, THE Dashboard_Aggregator SHALL return a combined response containing note counts, task counts, recent notes, and recent tasks
2. THE Dashboard_Aggregator SHALL fetch notes from the Notes_Database and tasks from the Task_API independently with no cross-database relations
3. WHEN the Task_API is unreachable during a dashboard request, THE Dashboard_Aggregator SHALL return the notes portion with a flag indicating tasks are unavailable rather than failing the entire request
4. THE Dashboard_Aggregator SHALL limit recent items to the 5 most recently created notes and 5 most recently created tasks

### Requirement 7: Consistent Error Format

**User Story:** As a frontend developer, I want all BFF error responses to follow a consistent format, so that client-side error handling is predictable.

#### Acceptance Criteria

1. THE BFF SHALL return all error responses in the format: `{ "error": string, "details": string | object }`
2. WHEN a request body contains malformed JSON, THE BFF SHALL return a 400 error with an "error" field set to "Malformed JSON"
3. WHEN a Zod validation fails, THE BFF SHALL return a 400 error with field-level detail in the "details" field

### Requirement 8: Request Logging

**User Story:** As a system operator, I want all BFF requests logged, so that I can monitor traffic and troubleshoot issues.

#### Acceptance Criteria

1. THE BFF SHALL log each request with timestamp, HTTP method, path, response status code, and duration in milliseconds
2. WHEN the Task_Proxy forwards a request to the Task_API, THE BFF SHALL log the upstream request and response status separately from the client-facing request log

### Requirement 9: Frontend Application Shell and Navigation

**User Story:** As a user, I want an attractive multi-view application with clear navigation, so that I can access tasks, notes, the dashboard, and the chat assistant from a single interface.

#### Acceptance Criteria

1. THE Frontend SHALL display a sidebar navigation with links to: Dashboard, Tasks, Notes, and Chat
2. THE Frontend SHALL highlight the currently active navigation item
3. THE Frontend SHALL use a modern, clean visual design with consistent spacing, colors, and typography
4. THE Frontend SHALL be responsive — the sidebar collapses to a top bar or hamburger menu on screens narrower than 768px
5. THE Frontend SHALL include a global CSS reset and a cohesive color palette (dark sidebar, light content area)

### Requirement 10: Dashboard View

**User Story:** As a user, I want a dashboard overview when I open the app, so that I can see at a glance my recent activity across tasks and notes.

#### Acceptance Criteria

1. THE Dashboard View SHALL be the default view shown when the application loads
2. THE Dashboard View SHALL display summary cards showing: total tasks, pending tasks, completed tasks, and total notes
3. THE Dashboard View SHALL display a "Recent Tasks" list showing the 5 most recently created tasks with title, status badge, and creation date
4. THE Dashboard View SHALL display a "Recent Notes" list showing the 5 most recently created notes with title, truncated content preview, and creation date
5. WHEN the backend's Task_API is unavailable, THE Dashboard View SHALL show a warning banner in the tasks section instead of failing completely

### Requirement 11: Tasks Management View

**User Story:** As a user, I want to create, view, and complete tasks manually from the UI, so that I can manage my tasks without relying on the chat assistant.

#### Acceptance Criteria

1. THE Tasks View SHALL display all tasks in a list with columns: title, status (badge), creation date
2. THE Tasks View SHALL provide a "New Task" button that opens an inline form or modal to create a task with title and optional description
3. WHEN a task has status "pending", THE Tasks View SHALL show a "Complete" button that marks the task as completed via the BFF
4. THE Tasks View SHALL update the list optimistically after create/complete actions and revert on error
5. THE Tasks View SHALL display loading states during API calls and error messages when operations fail

### Requirement 12: Notes Management View

**User Story:** As a user, I want to create, edit, view, and delete notes from the UI, so that I have a personal knowledge base alongside my tasks.

#### Acceptance Criteria

1. THE Notes View SHALL display all notes in a card grid or list with title, tags, and a truncated content preview
2. THE Notes View SHALL provide a "New Note" button that opens a form with title, content (textarea), and tags (comma-separated input)
3. WHEN a note card is clicked, THE Notes View SHALL show the full note content with an edit and delete option
4. THE Notes View SHALL allow editing a note's title, content, and tags inline or in a modal
5. WHEN the delete button is clicked, THE Notes View SHALL ask for confirmation before deleting the note
6. THE Notes View SHALL display tags as colored badges on each note card

### Requirement 13: Chat View

**User Story:** As a user, I want the existing chat assistant accessible as one view within the app, so that I can use the AI when needed alongside manual tools.

#### Acceptance Criteria

1. THE Chat View SHALL contain the existing chat interface (message list + input) without functional changes
2. THE Chat View SHALL preserve session state when navigating away and back
3. THE Chat View SHALL be accessible from the sidebar navigation like any other view

