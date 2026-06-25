import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ToolCallLogger, ToolCallLog } from '../src/orchestrator/logger.js';

describe('ToolCallLogger', () => {
  let logger: ToolCallLogger;

  beforeEach(() => {
    logger = new ToolCallLogger();
    vi.restoreAllMocks();
  });

  describe('logToolCall', () => {
    it('stores a successful tool call entry', () => {
      const entry: ToolCallLog = {
        timestamp: new Date().toISOString(),
        toolName: 'create_task',
        parameters: { title: 'Test task' },
        result: 'success',
        durationMs: 150,
      };

      logger.logToolCall(entry);

      const logs = logger.getRecentLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toEqual(entry);
    });

    it('stores an error tool call entry with errorMessage', () => {
      const entry: ToolCallLog = {
        timestamp: new Date().toISOString(),
        toolName: 'complete_task',
        parameters: { taskId: 'abc-123' },
        result: 'error',
        durationMs: 45,
        errorMessage: 'Task not found',
      };

      logger.logToolCall(entry);

      const logs = logger.getRecentLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0].result).toBe('error');
      expect(logs[0].errorMessage).toBe('Task not found');
    });

    it('outputs successful entries to console.log as JSON', () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const entry: ToolCallLog = {
        timestamp: '2024-01-01T00:00:00.000Z',
        toolName: 'list_tasks',
        parameters: {},
        result: 'success',
        durationMs: 80,
      };

      logger.logToolCall(entry);

      expect(logSpy).toHaveBeenCalledOnce();
      const parsed = JSON.parse(logSpy.mock.calls[0][0] as string);
      expect(parsed.level).toBe('info');
      expect(parsed.type).toBe('tool_call');
      expect(parsed.toolName).toBe('list_tasks');
      expect(parsed.durationMs).toBe(80);
    });

    it('outputs error entries to console.error as JSON', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const entry: ToolCallLog = {
        timestamp: '2024-01-01T00:00:00.000Z',
        toolName: 'create_task',
        parameters: { title: 'X' },
        result: 'error',
        durationMs: 200,
        errorMessage: 'Connection refused',
      };

      logger.logToolCall(entry);

      expect(errorSpy).toHaveBeenCalledOnce();
      const parsed = JSON.parse(errorSpy.mock.calls[0][0] as string);
      expect(parsed.level).toBe('error');
      expect(parsed.type).toBe('tool_call');
      expect(parsed.errorMessage).toBe('Connection refused');
    });

    it('stores multiple entries in order', () => {
      const entries: ToolCallLog[] = [
        { timestamp: '2024-01-01T00:00:01.000Z', toolName: 'create_task', parameters: { title: 'A' }, result: 'success', durationMs: 10 },
        { timestamp: '2024-01-01T00:00:02.000Z', toolName: 'list_tasks', parameters: {}, result: 'success', durationMs: 20 },
        { timestamp: '2024-01-01T00:00:03.000Z', toolName: 'complete_task', parameters: { taskId: '1' }, result: 'error', durationMs: 30, errorMessage: 'Not found' },
      ];

      vi.spyOn(console, 'log').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});

      entries.forEach(e => logger.logToolCall(e));

      const logs = logger.getRecentLogs(10);
      expect(logs).toHaveLength(3);
      expect(logs[0].toolName).toBe('create_task');
      expect(logs[1].toolName).toBe('list_tasks');
      expect(logs[2].toolName).toBe('complete_task');
    });

    it('evicts oldest entries when maxLogs is exceeded', () => {
      const smallLogger = new ToolCallLogger(3);
      vi.spyOn(console, 'log').mockImplementation(() => {});

      for (let i = 0; i < 5; i++) {
        smallLogger.logToolCall({
          timestamp: new Date().toISOString(),
          toolName: `tool_${i}`,
          parameters: {},
          result: 'success',
          durationMs: i * 10,
        });
      }

      const logs = smallLogger.getRecentLogs(10);
      expect(logs).toHaveLength(3);
      expect(logs[0].toolName).toBe('tool_2');
      expect(logs[1].toolName).toBe('tool_3');
      expect(logs[2].toolName).toBe('tool_4');
    });
  });

  describe('getRecentLogs', () => {
    it('returns empty array when no logs exist', () => {
      expect(logger.getRecentLogs()).toEqual([]);
    });

    it('returns all logs when count exceeds stored logs', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      logger.logToolCall({ timestamp: '2024-01-01T00:00:00.000Z', toolName: 'test', parameters: {}, result: 'success', durationMs: 5 });

      const logs = logger.getRecentLogs(100);
      expect(logs).toHaveLength(1);
    });

    it('returns most recent N logs', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});

      for (let i = 0; i < 5; i++) {
        logger.logToolCall({ timestamp: `2024-01-0${i + 1}T00:00:00.000Z`, toolName: `tool_${i}`, parameters: {}, result: 'success', durationMs: i });
      }

      const logs = logger.getRecentLogs(2);
      expect(logs).toHaveLength(2);
      expect(logs[0].toolName).toBe('tool_3');
      expect(logs[1].toolName).toBe('tool_4');
    });

    it('defaults to 10 entries', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});

      for (let i = 0; i < 15; i++) {
        logger.logToolCall({ timestamp: new Date().toISOString(), toolName: `tool_${i}`, parameters: {}, result: 'success', durationMs: i });
      }

      const logs = logger.getRecentLogs();
      expect(logs).toHaveLength(10);
      expect(logs[0].toolName).toBe('tool_5');
    });

    it('returns empty array when count is 0 or negative', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      logger.logToolCall({ timestamp: new Date().toISOString(), toolName: 'test', parameters: {}, result: 'success', durationMs: 5 });

      expect(logger.getRecentLogs(0)).toEqual([]);
      expect(logger.getRecentLogs(-1)).toEqual([]);
    });
  });

  describe('getLogCount', () => {
    it('returns 0 for new logger', () => {
      expect(logger.getLogCount()).toBe(0);
    });

    it('returns correct count after logging', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      logger.logToolCall({ timestamp: new Date().toISOString(), toolName: 'test', parameters: {}, result: 'success', durationMs: 5 });
      logger.logToolCall({ timestamp: new Date().toISOString(), toolName: 'test2', parameters: {}, result: 'success', durationMs: 10 });

      expect(logger.getLogCount()).toBe(2);
    });
  });

  describe('clear', () => {
    it('removes all stored logs', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      logger.logToolCall({ timestamp: new Date().toISOString(), toolName: 'test', parameters: {}, result: 'success', durationMs: 5 });

      logger.clear();

      expect(logger.getLogCount()).toBe(0);
      expect(logger.getRecentLogs()).toEqual([]);
    });
  });
});
