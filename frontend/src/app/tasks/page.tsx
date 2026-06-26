'use client';

import { useEffect, useState } from 'react';
import { getTasks, createTask, completeTask, Task, CreateTaskInput } from '../../lib/bff-api';

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    async function fetchTasks() {
      try {
        setLoading(true);
        setError(null);
        const result = await getTasks();
        if (!cancelled) {
          setTasks(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load tasks');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchTasks();
    return () => { cancelled = true; };
  }, []);

  async function handleCreate() {
    if (!formTitle.trim()) return;

    const input: CreateTaskInput = {
      title: formTitle.trim(),
      ...(formDescription.trim() && { description: formDescription.trim() }),
    };

    // Optimistic: add a temporary task to the list
    const tempId = `temp-${Date.now()}`;
    const optimisticTask: Task = {
      id: tempId,
      title: input.title,
      description: input.description,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    setTasks((prev) => [optimisticTask, ...prev]);
    setShowForm(false);
    setFormTitle('');
    setFormDescription('');
    setCreating(true);
    setError(null);

    try {
      const created = await createTask(input);
      // Replace the optimistic task with the real one
      setTasks((prev) => prev.map((t) => (t.id === tempId ? created : t)));
    } catch (err) {
      // Revert optimistic update
      setTasks((prev) => prev.filter((t) => t.id !== tempId));
      setError(err instanceof Error ? err.message : 'Failed to create task');
    } finally {
      setCreating(false);
    }
  }

  async function handleComplete(taskId: string) {
    // Optimistic: mark as completed immediately
    const previousTasks = [...tasks];
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, status: 'completed', completedAt: new Date().toISOString() }
          : t
      )
    );
    setCompletingIds((prev) => new Set(prev).add(taskId));
    setError(null);

    try {
      const updated = await completeTask(taskId);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    } catch (err) {
      // Revert optimistic update
      setTasks(previousTasks);
      setError(err instanceof Error ? err.message : 'Failed to complete task');
    } finally {
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }
  }

  function handleCancel() {
    setShowForm(false);
    setFormTitle('');
    setFormDescription('');
  }

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner} />
        <p style={styles.loadingText}>Loading tasks...</p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Error Banner */}
      {error && (
        <div style={styles.errorBanner} role="alert">
          <span style={styles.errorBannerIcon}>⚠️</span>
          <span style={styles.errorBannerText}>{error}</span>
          <button
            style={styles.errorDismiss}
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {/* Page Header */}
      <div style={styles.header}>
        <h1 style={styles.pageTitle}>Tasks</h1>
        {!showForm && (
          <button style={styles.newTaskButton} onClick={() => setShowForm(true)}>
            + New Task
          </button>
        )}
      </div>

      {/* Inline Create Form */}
      {showForm && (
        <div style={styles.formContainer}>
          <div style={styles.formField}>
            <label style={styles.formLabel} htmlFor="task-title">
              Title <span style={styles.required}>*</span>
            </label>
            <input
              id="task-title"
              type="text"
              style={styles.formInput}
              placeholder="Enter task title"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div style={styles.formField}>
            <label style={styles.formLabel} htmlFor="task-description">
              Description
            </label>
            <textarea
              id="task-description"
              style={styles.formTextarea}
              placeholder="Optional description"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              rows={3}
            />
          </div>
          <div style={styles.formActions}>
            <button
              style={styles.createButton}
              onClick={handleCreate}
              disabled={!formTitle.trim() || creating}
            >
              {creating ? 'Creating...' : 'Create'}
            </button>
            <button style={styles.cancelButton} onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Task List */}
      {tasks.length === 0 ? (
        <div style={styles.emptyState}>
          <span style={styles.emptyIcon}>📋</span>
          <p style={styles.emptyText}>No tasks yet</p>
          <p style={styles.emptySubtext}>Click "New Task" to create your first task</p>
        </div>
      ) : (
        <ul style={styles.taskList}>
          {tasks.map((task) => (
            <li key={task.id} style={styles.taskItem}>
              <div style={styles.taskMain}>
                <span style={styles.taskTitle}>{task.title}</span>
                <div style={styles.taskRight}>
                  <span
                    style={{
                      ...styles.badge,
                      ...(task.status === 'completed'
                        ? styles.badgeCompleted
                        : styles.badgePending),
                    }}
                  >
                    {task.status}
                  </span>
                  {task.status === 'pending' && (
                    <button
                      style={styles.completeButton}
                      onClick={() => handleComplete(task.id)}
                      disabled={completingIds.has(task.id)}
                    >
                      {completingIds.has(task.id) ? 'Completing...' : 'Complete'}
                    </button>
                  )}
                </div>
              </div>
              <span style={styles.taskDate}>{formatDate(task.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}


const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: '900px',
    margin: '0 auto',
  },

  // Loading
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '300px',
    gap: '16px',
  },
  spinner: {
    width: '36px',
    height: '36px',
    border: '3px solid var(--color-border)',
    borderTopColor: 'var(--color-primary)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  loadingText: {
    color: 'var(--color-text-secondary)',
    fontSize: '14px',
  },

  // Error Banner
  errorBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 16px',
    backgroundColor: '#fef2f2',
    border: '1px solid var(--color-error)',
    borderRadius: 'var(--radius-md)',
    marginBottom: '20px',
  },
  errorBannerIcon: {
    fontSize: '18px',
    flexShrink: 0,
  },
  errorBannerText: {
    fontSize: '14px',
    color: '#991b1b',
    fontWeight: 500,
    flex: 1,
  },
  errorDismiss: {
    background: 'none',
    border: 'none',
    fontSize: '20px',
    color: '#991b1b',
    cursor: 'pointer',
    padding: '0 4px',
    lineHeight: 1,
  },

  // Header
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '24px',
  },
  pageTitle: {
    fontSize: '24px',
    fontWeight: 700,
    color: 'var(--color-text-primary)',
  },
  newTaskButton: {
    padding: '8px 16px',
    backgroundColor: 'var(--color-primary)',
    color: '#ffffff',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    fontWeight: 500,
    cursor: 'pointer',
  },

  // Form
  formContainer: {
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    padding: '20px',
    marginBottom: '24px',
    boxShadow: 'var(--shadow-sm)',
  },
  formField: {
    marginBottom: '16px',
  },
  formLabel: {
    display: 'block',
    fontSize: '13px',
    fontWeight: 600,
    color: 'var(--color-text-secondary)',
    marginBottom: '6px',
  },
  required: {
    color: 'var(--color-error)',
  },
  formInput: {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    fontSize: '14px',
    color: 'var(--color-text-primary)',
    backgroundColor: 'var(--color-bg-content)',
    outline: 'none',
  },
  formTextarea: {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    fontSize: '14px',
    color: 'var(--color-text-primary)',
    backgroundColor: 'var(--color-bg-content)',
    outline: 'none',
    resize: 'vertical' as const,
  },
  formActions: {
    display: 'flex',
    gap: '10px',
  },
  createButton: {
    padding: '8px 16px',
    backgroundColor: 'var(--color-primary)',
    color: '#ffffff',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    fontWeight: 500,
    cursor: 'pointer',
  },
  cancelButton: {
    padding: '8px 16px',
    backgroundColor: 'transparent',
    color: 'var(--color-text-secondary)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    fontWeight: 500,
    cursor: 'pointer',
  },

  // Empty State
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '60px 20px',
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-sm)',
  },
  emptyIcon: {
    fontSize: '40px',
    marginBottom: '12px',
  },
  emptyText: {
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--color-text-primary)',
  },
  emptySubtext: {
    fontSize: '14px',
    color: 'var(--color-text-muted)',
    marginTop: '4px',
  },

  // Task List
  taskList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  taskItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '14px 16px',
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-sm)',
  },
  taskMain: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  },
  taskTitle: {
    fontSize: '14px',
    fontWeight: 500,
    color: 'var(--color-text-primary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flex: 1,
  },
  taskRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexShrink: 0,
  },
  taskDate: {
    fontSize: '12px',
    color: 'var(--color-text-muted)',
  },

  // Status Badges
  badge: {
    fontSize: '11px',
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: '10px',
    textTransform: 'capitalize',
    flexShrink: 0,
  },
  badgePending: {
    backgroundColor: '#fef3c7',
    color: '#92400e',
  },
  badgeCompleted: {
    backgroundColor: '#dcfce7',
    color: '#166534',
  },

  // Complete Button
  completeButton: {
    padding: '4px 10px',
    backgroundColor: 'var(--color-success)',
    color: '#ffffff',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    fontSize: '12px',
    fontWeight: 500,
    cursor: 'pointer',
  },
};
