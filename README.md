# Agentic System — MCP AI Assistant

A full-stack AI assistant for task management using the Model Context Protocol (MCP). Users interact via a chat interface powered by Grok (xAI), which can automatically invoke task management tools through a standardized MCP Server.

## Architecture

```
Frontend (Next.js) → Backend (Node.js + MCP Client + LLM) → MCP Server (HTTP) → Custom API → SQLite
```

| Component | Port | Description |
|-----------|------|-------------|
| Frontend | 3000 | React/Next.js chat interface |
| Backend | 3001 | LLM orchestration + MCP Client |
| MCP Server | 3003 | Exposes task tools via MCP protocol |
| Custom API | 3002 | REST API for task persistence |

## Prerequisites

- Node.js >= 18.0.0
- npm >= 9.0.0

## Installation

1. Clone the repository and install all dependencies from the root:

```bash
npm install
```

This installs dependencies for all workspaces (frontend, backend, mcp-server, api).

2. Copy the environment file and fill in your values:

```bash
cp .env.example .env
```

At minimum, set `LLM_API_KEY` to your xAI API key. The other defaults work for local development.

## Running the Services

Start each service in a separate terminal. They should be started in the following order:

### 1. Custom API (port 3002)

```bash
cd api
npm run dev
```

### 2. MCP Server (port 3003)

```bash
cd mcp-server
npm run dev
```

### 3. Backend (port 3001)

```bash
cd backend
npm run dev
```

### 4. Frontend (port 3000)

```bash
cd frontend
npm run dev
```

Once all services are running, open http://localhost:3000 in your browser.

## Project Structure

```
agentic-system/
├── api/                  # Custom REST API with SQLite database
├── backend/              # LLM orchestration + MCP Client
├── frontend/             # Next.js chat interface
├── mcp-server/           # MCP Server exposing task tools
├── package.json          # Root workspace configuration
├── tsconfig.base.json    # Shared TypeScript settings
├── .env.example          # Environment variable documentation
└── README.md             # This file
```

## Available Scripts

From the root directory:

| Command | Description |
|---------|-------------|
| `npm install` | Install all workspace dependencies |
| `npm run build` | Build all workspaces |
| `npm test` | Run tests across all workspaces |
| `npm run lint` | Lint all workspaces |

Each workspace also has its own scripts:

| Command | Description |
|---------|-------------|
| `npm run dev` | Start in development mode with hot reload |
| `npm run build` | Build for production |
| `npm start` | Start production build |
| `npm test` | Run tests |

## Environment Variables

See [.env.example](./.env.example) for the full list with descriptions. Key variables:

| Variable | Service | Description |
|----------|---------|-------------|
| `LLM_API_KEY` | Backend | xAI API key for Grok |
| `LLM_MODEL` | Backend | LLM model name (default: grok-3) |
| `LLM_BASE_URL` | Backend | xAI API base URL |
| `MCP_SERVER_URL` | Backend | MCP Server endpoint URL |
| `BACKEND_PORT` | Backend | Port for Backend service |
| `MCP_SERVER_PORT` | MCP Server | Port for MCP Server |
| `CUSTOM_API_BASE_URL` | MCP Server | Custom API base URL |
| `DATABASE_PATH` | API | Path to SQLite database file |
| `API_PORT` | API | Port for Custom API |
| `NEXT_PUBLIC_BACKEND_URL` | Frontend | Backend URL (browser-accessible) |

## Testing

Run all tests:

```bash
npm test
```

Run tests for a specific workspace:

```bash
cd api && npm test
cd backend && npm test
cd mcp-server && npm test
cd frontend && npm test
```

## License

Private — All rights reserved.
