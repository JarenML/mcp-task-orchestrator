import { describe, it, expect } from 'vitest';
import {
  CreateNoteInputSchema,
  UpdateNoteInputSchema,
  CreateTaskInputSchema,
  UpdateTaskInputSchema,
} from '../src/validation/schemas.js';

describe('CreateNoteInputSchema', () => {
  it('should accept valid input with all fields', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: 'My Note',
      content: 'Some content',
      tags: ['tag1', 'tag2'],
    });
    expect(result.success).toBe(true);
  });

  it('should accept valid input without tags', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: 'My Note',
      content: 'Some content',
    });
    expect(result.success).toBe(true);
  });

  it('should reject empty title', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: '',
      content: 'Some content',
    });
    expect(result.success).toBe(false);
  });

  it('should reject whitespace-only title', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: '   \t\n  ',
      content: 'Some content',
    });
    expect(result.success).toBe(false);
  });

  it('should reject title exceeding 200 characters', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: 'a'.repeat(201),
      content: 'Some content',
    });
    expect(result.success).toBe(false);
  });

  it('should accept title at exactly 200 characters', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: 'a'.repeat(200),
      content: 'Some content',
    });
    expect(result.success).toBe(true);
  });

  it('should reject missing content', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: 'My Note',
    });
    expect(result.success).toBe(false);
  });

  it('should accept empty content string', () => {
    const result = CreateNoteInputSchema.safeParse({
      title: 'My Note',
      content: '',
    });
    expect(result.success).toBe(true);
  });
});

describe('UpdateNoteInputSchema', () => {
  it('should accept partial update with title only', () => {
    const result = UpdateNoteInputSchema.safeParse({
      title: 'Updated Title',
    });
    expect(result.success).toBe(true);
  });

  it('should accept partial update with content only', () => {
    const result = UpdateNoteInputSchema.safeParse({
      content: 'Updated content',
    });
    expect(result.success).toBe(true);
  });

  it('should accept partial update with tags only', () => {
    const result = UpdateNoteInputSchema.safeParse({
      tags: ['new-tag'],
    });
    expect(result.success).toBe(true);
  });

  it('should accept empty object (no fields)', () => {
    const result = UpdateNoteInputSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('should reject whitespace-only title when provided', () => {
    const result = UpdateNoteInputSchema.safeParse({
      title: '   ',
    });
    expect(result.success).toBe(false);
  });

  it('should reject over-length title when provided', () => {
    const result = UpdateNoteInputSchema.safeParse({
      title: 'x'.repeat(201),
    });
    expect(result.success).toBe(false);
  });
});

describe('CreateTaskInputSchema', () => {
  it('should accept valid input with title and description', () => {
    const result = CreateTaskInputSchema.safeParse({
      title: 'My Task',
      description: 'Task description',
    });
    expect(result.success).toBe(true);
  });

  it('should accept valid input without description', () => {
    const result = CreateTaskInputSchema.safeParse({
      title: 'My Task',
    });
    expect(result.success).toBe(true);
  });

  it('should reject empty title', () => {
    const result = CreateTaskInputSchema.safeParse({
      title: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject whitespace-only title', () => {
    const result = CreateTaskInputSchema.safeParse({
      title: '  \t  ',
    });
    expect(result.success).toBe(false);
  });

  it('should reject title exceeding 200 characters', () => {
    const result = CreateTaskInputSchema.safeParse({
      title: 'a'.repeat(201),
    });
    expect(result.success).toBe(false);
  });
});

describe('UpdateTaskInputSchema', () => {
  it('should accept status completed', () => {
    const result = UpdateTaskInputSchema.safeParse({
      status: 'completed',
    });
    expect(result.success).toBe(true);
  });

  it('should reject status pending', () => {
    const result = UpdateTaskInputSchema.safeParse({
      status: 'pending',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing status', () => {
    const result = UpdateTaskInputSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject invalid status value', () => {
    const result = UpdateTaskInputSchema.safeParse({
      status: 'in-progress',
    });
    expect(result.success).toBe(false);
  });
});
