/**
 * Tool call logging for the Backend orchestration layer.
 * Logs every tool call with timestamp, tool name, parameters, result, duration, and errors.
 */

/**
 * Represents a single tool call log entry.
 */
export interface ToolCallLog {
  timestamp: string;       // ISO 8601
  toolName: string;
  parameters: Record<string, unknown>;
  result: 'success' | 'error';
  durationMs: number;
  errorMessage?: string;
}

const DEFAULT_MAX_LOGS = 1000;

/**
 * Logger that records tool call executions in-memory and outputs them to console.
 * Provides retrieval of recent logs for debugging purposes.
 */
export class ToolCallLogger {
  private logs: ToolCallLog[] = [];
  private readonly maxLogs: number;

  constructor(maxLogs: number = DEFAULT_MAX_LOGS) {
    this.maxLogs = maxLogs;
  }

  /**
   * Records a tool call log entry.
   * Outputs the entry to console in structured JSON format and stores it in-memory.
   */
  logToolCall(entry: ToolCallLog): void {
    this.logs.push(entry);

    // Evict oldest entries if we exceed the max
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(this.logs.length - this.maxLogs);
    }

    // Output structured log to console
    const logLine = {
      level: entry.result === 'error' ? 'error' : 'info',
      type: 'tool_call',
      ...entry,
    };

    if (entry.result === 'error') {
      console.error(JSON.stringify(logLine));
    } else {
      console.log(JSON.stringify(logLine));
    }
  }

  /**
   * Returns recent log entries for debugging.
   * @param count - Number of recent entries to return. Defaults to 10.
   */
  getRecentLogs(count: number = 10): ToolCallLog[] {
    if (count <= 0) {
      return [];
    }
    return this.logs.slice(-count);
  }

  /**
   * Returns the total number of logged entries.
   */
  getLogCount(): number {
    return this.logs.length;
  }

  /**
   * Clears all stored log entries.
   */
  clear(): void {
    this.logs = [];
  }
}
