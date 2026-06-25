import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiClient, ApiClientError } from "../src/api-client.js";

const BASE_URL = "http://localhost:3001";

function mockFetchResponse(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: () => Promise.resolve(body),
  });
}

describe("ApiClient", () => {
  let client: ApiClient;

  beforeEach(() => {
    client = new ApiClient(BASE_URL);
    vi.restoreAllMocks();
  });

  describe("constructor", () => {
    it("removes trailing slashes from baseUrl", () => {
      const c = new ApiClient("http://localhost:3001///");
      // We verify indirectly by checking that a request hits the right URL
      const fetchMock = mockFetchResponse({ tasks: [] });
      vi.stubGlobal("fetch", fetchMock);
      c.listTasks();
      expect(fetchMock).toHaveBeenCalledWith(
        "http://localhost:3001/tasks",
        expect.anything()
      );
    });
  });

  describe("createTask", () => {
    it("sends a POST request with title and returns the created task", async () => {
      const task = {
        id: "1",
        title: "Test task",
        description: null,
        status: "pending",
        createdAt: "2026-01-01T00:00:00Z",
        completedAt: null,
      };
      vi.stubGlobal("fetch", mockFetchResponse(task, 201));

      const result = await client.createTask("Test task");

      expect(result).toEqual(task);
      expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Test task" }),
      });
    });

    it("includes description in the body when provided", async () => {
      const task = {
        id: "2",
        title: "Task",
        description: "A description",
        status: "pending",
        createdAt: "2026-01-01T00:00:00Z",
        completedAt: null,
      };
      vi.stubGlobal("fetch", mockFetchResponse(task, 201));

      await client.createTask("Task", "A description");

      expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Task", description: "A description" }),
      });
    });

    it("throws ApiClientError on non-ok response with JSON error body", async () => {
      vi.stubGlobal(
        "fetch",
        mockFetchResponse({ error: "Title is required", details: "validation" }, 400)
      );

      await expect(client.createTask("")).rejects.toThrow(ApiClientError);
      await expect(client.createTask("")).rejects.toMatchObject({
        message: "Title is required",
        statusCode: 400,
        details: "validation",
      });
    });

    it("throws ApiClientError with status text when error body is not JSON", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        json: () => Promise.reject(new Error("not json")),
      }));

      await expect(client.createTask("x")).rejects.toThrow(ApiClientError);
      await expect(client.createTask("x")).rejects.toMatchObject({
        statusCode: 500,
      });
    });
  });

  describe("listTasks", () => {
    it("sends a GET request and returns the tasks array", async () => {
      const tasks = [
        { id: "1", title: "One", description: null, status: "pending", createdAt: "2026-01-01T00:00:00Z", completedAt: null },
      ];
      vi.stubGlobal("fetch", mockFetchResponse({ tasks }));

      const result = await client.listTasks();

      expect(result).toEqual(tasks);
      expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/tasks`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
    });

    it("returns an empty array when no tasks exist", async () => {
      vi.stubGlobal("fetch", mockFetchResponse({ tasks: [] }));

      const result = await client.listTasks();
      expect(result).toEqual([]);
    });
  });

  describe("completeTask", () => {
    it("sends a PATCH request and returns the updated task", async () => {
      const task = {
        id: "1",
        title: "Done",
        description: null,
        status: "completed",
        createdAt: "2026-01-01T00:00:00Z",
        completedAt: "2026-01-02T00:00:00Z",
      };
      vi.stubGlobal("fetch", mockFetchResponse(task));

      const result = await client.completeTask("1");

      expect(result).toEqual(task);
      expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/tasks/1`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
    });

    it("throws ApiClientError when task is not found", async () => {
      vi.stubGlobal(
        "fetch",
        mockFetchResponse({ error: "Task not found" }, 404)
      );

      await expect(client.completeTask("nonexistent")).rejects.toThrow(ApiClientError);
      await expect(client.completeTask("nonexistent")).rejects.toMatchObject({
        statusCode: 404,
        message: "Task not found",
      });
    });
  });
});
