import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { z } from "zod";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { ApiClient, ApiClientError } from "./api-client.js";

// Load environment variables from root .env and local .env
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// Validate required environment variables
const CUSTOM_API_BASE_URL = process.env.CUSTOM_API_BASE_URL;
if (!CUSTOM_API_BASE_URL) {
  console.error(
    "ERROR: Required environment variable CUSTOM_API_BASE_URL is not defined. Exiting."
  );
  process.exit(1);
}

const MCP_SERVER_PORT = parseInt(process.env.MCP_SERVER_PORT || "3003", 10);

// Create API client instance
const apiClient = new ApiClient(CUSTOM_API_BASE_URL);

// Create a factory function that returns a fresh McpServer per request (stateless mode)
function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "task-management-mcp-server",
    version: "1.0.0",
  });

  // Tool: create_task
  server.tool(
    "create_task",
    "Create a new task with a title and optional description",
    {
      title: z.string().min(1).describe("The title of the task"),
      description: z
        .string()
        .optional()
        .describe("Optional task description"),
    },
    async ({ title, description }) => {
      try {
        const task = await apiClient.createTask(title, description);
        return {
          content: [
            {
              type: "text" as const,
              text: `Task created successfully. ID: ${task.id}, Title: "${task.title}", Status: ${task.status}`,
            },
          ],
        };
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // Tool: list_tasks
  server.tool(
    "list_tasks",
    "List all tasks with their current status",
    {},
    async () => {
      try {
        const tasks = await apiClient.listTasks();

        if (tasks.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "No tasks found.",
              },
            ],
          };
        }

        const taskList = tasks
          .map(
            (task, index) =>
              `${index + 1}. [${task.status.toUpperCase()}] "${task.title}"${task.description ? ` - ${task.description}` : ""} (ID: ${task.id}, Created: ${task.createdAt})`
          )
          .join("\n");

        return {
          content: [
            {
              type: "text" as const,
              text: `Found ${tasks.length} task(s):\n${taskList}`,
            },
          ],
        };
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  // Tool: complete_task
  server.tool(
    "complete_task",
    "Mark a task as completed by its ID",
    {
      taskId: z.string().describe("The ID of the task to complete"),
    },
    async ({ taskId }) => {
      try {
        const task = await apiClient.completeTask(taskId);
        return {
          content: [
            {
              type: "text" as const,
              text: `Task "${task.title}" (ID: ${task.id}) has been marked as completed.`,
            },
          ],
        };
      } catch (error) {
        return handleToolError(error);
      }
    }
  );

  return server;
}

/**
 * Handle errors from tool execution, returning isError=true with a descriptive message.
 */
function handleToolError(error: unknown): {
  content: Array<{ type: "text"; text: string }>;
  isError: true;
} {
  let message: string;

  if (error instanceof ApiClientError) {
    message = `API Error (${error.statusCode}): ${error.message}`;
    if (error.details) {
      message += ` — ${error.details}`;
    }
  } else if (error instanceof Error) {
    message = `Error: ${error.message}`;
  } else {
    message = "An unexpected error occurred while executing the tool.";
  }

  return {
    content: [
      {
        type: "text" as const,
        text: message,
      },
    ],
    isError: true,
  };
}

// Set up Express app
const app = express();
app.use(express.json());

// POST /mcp — Streamable HTTP transport endpoint
app.post("/mcp", async (req, res) => {
  const server = createMcpServer();

  try {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // Stateless mode
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);

    res.on("close", () => {
      transport.close();
      server.close();
    });
  } catch (error) {
    console.error("Error handling MCP request:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      });
    }
  }
});

// GET /mcp and DELETE /mcp — Method not allowed
app.get("/mcp", (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed.",
    },
    id: null,
  });
});

app.delete("/mcp", (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed.",
    },
    id: null,
  });
});

// Start server
app.listen(MCP_SERVER_PORT, () => {
  console.log(`MCP Server listening on port ${MCP_SERVER_PORT}`);
  console.log(`Custom API base URL: ${CUSTOM_API_BASE_URL}`);
});

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("Shutting down MCP Server...");
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("Shutting down MCP Server...");
  process.exit(0);
});

export { createMcpServer, app };
