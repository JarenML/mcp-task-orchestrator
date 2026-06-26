import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Request, Response } from 'express';
import { requestLogger } from '../src/middleware/request-logger.js';

describe('requestLogger middleware', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  function createMockReqRes(method: string, path: string) {
    const req = { method, path } as Request;

    const listeners: Record<string, Function[]> = {};
    const res = {
      statusCode: 200,
      on(event: string, cb: Function) {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(cb);
        return this;
      },
      emit(event: string) {
        (listeners[event] || []).forEach((cb) => cb());
      },
    } as unknown as Response & { emit: (event: string) => void };

    return { req, res };
  }

  it('should call next immediately', () => {
    const { req, res } = createMockReqRes('GET', '/api/notes');
    const next = vi.fn();

    requestLogger(req, res, next);

    expect(next).toHaveBeenCalledOnce();
  });

  it('should log on response finish', () => {
    const { req, res } = createMockReqRes('GET', '/api/notes');
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    expect(consoleSpy).toHaveBeenCalledOnce();
  });

  it('should log with valid ISO timestamp', () => {
    const { req, res } = createMockReqRes('POST', '/api/tasks');
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    const logMessage = consoleSpy.mock.calls[0][0] as string;
    const timestamp = logMessage.split(' ')[0];
    expect(new Date(timestamp).toISOString()).toBe(timestamp);
  });

  it('should log HTTP method', () => {
    const { req, res } = createMockReqRes('DELETE', '/api/notes/123');
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    const logMessage = consoleSpy.mock.calls[0][0] as string;
    expect(logMessage).toContain('DELETE');
  });

  it('should log request path', () => {
    const { req, res } = createMockReqRes('GET', '/api/dashboard');
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    const logMessage = consoleSpy.mock.calls[0][0] as string;
    expect(logMessage).toContain('/api/dashboard');
  });

  it('should log response status code', () => {
    const { req, res } = createMockReqRes('POST', '/api/notes');
    res.statusCode = 201;
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    const logMessage = consoleSpy.mock.calls[0][0] as string;
    expect(logMessage).toContain('201');
  });

  it('should log duration in milliseconds format', () => {
    const { req, res } = createMockReqRes('GET', '/api/notes');
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    const logMessage = consoleSpy.mock.calls[0][0] as string;
    // Should end with something like "0ms" or "1ms"
    expect(logMessage).toMatch(/\d+ms$/);
  });

  it('should produce log matching expected format', () => {
    const { req, res } = createMockReqRes('GET', '/api/notes');
    res.statusCode = 200;
    const next = vi.fn();

    requestLogger(req, res, next);
    res.emit('finish');

    const logMessage = consoleSpy.mock.calls[0][0] as string;
    // Format: <ISO timestamp> <METHOD> <PATH> <STATUS> <DURATION>ms
    const pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z \w+ \/\S* \d{3} \d+ms$/;
    expect(logMessage).toMatch(pattern);
  });
});
