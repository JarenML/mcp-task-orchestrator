'use client';

import { useEffect, useState } from 'react';
import { getDashboard, DashboardResponse } from '../../lib/bff-api';

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function truncateContent(content: string, maxLength = 100): string {
  if (content.length <= maxLength) return content;
  return content.slice(0, maxLength) + '…';
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchDashboard() {
      try {
        setLoading(true);
        setError(null);
        const response = await getDashboard();
        if (!cancelled) {
          setData(response);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load dashboard');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchDashboard();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner} />
        <p style={styles.loadingText}>Loading dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.errorContainer}>
        <span style={styles.errorIcon}>⚠️</span>
        <h2 style={styles.errorTitle}>Unable to load dashboard</h2>
        <p style={styles.errorMessage}>{error}</p>
      </div>
    );
  }

  if (!data) return null;

  const summaryCards = [
    { icon: '📋', label: 'Total Tasks', value: data.tasks.total },
    { icon: '⏳', label: 'Pending Tasks', value: data.tasks.pending },
    { icon: '✅', label: 'Completed Tasks', value: data.tasks.completed },
    { icon: '📝', label: 'Total Notes', value: data.notes.total },
  ];

  return (
    <div style={styles.container}>
      <h1 style={styles.pageTitle}>Dashboard</h1>

      {/* Warning banner when Task API is unavailable */}
      {!data.tasks.available && (
        <div style={styles.warningBanner} role="alert">
          <span style={styles.warningIcon}>⚠️</span>
          <span style={styles.warningText}>
            Task service is currently unavailable. Task data may be outdated.
          </span>
        </div>
      )}

      {/* Summary Cards */}
      <div style={styles.cardsGrid}>
        {summaryCards.map((card) => (
          <div key={card.label} style={styles.card}>
            <span style={styles.cardIcon}>{card.icon}</span>
            <div style={styles.cardInfo}>
              <span style={styles.cardLabel}>{card.label}</span>
              <span style={styles.cardValue}>{card.value}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Recent sections */}
      <div style={styles.sectionsGrid}>
        {/* Recent Tasks */}
        <section style={styles.section}>
          <h2 style={styles.sectionTitle}>Recent Tasks</h2>
          {data.tasks.recent.length === 0 ? (
            <p style={styles.emptyText}>No tasks yet</p>
          ) : (
            <ul style={styles.list}>
              {data.tasks.recent.map((task) => (
                <li key={task.id} style={styles.listItem}>
                  <div style={styles.listItemMain}>
                    <span style={styles.listItemTitle}>{task.title}</span>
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
                  </div>
                  <span style={styles.listItemDate}>{formatDate(task.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Notes */}
        <section style={styles.section}>
          <h2 style={styles.sectionTitle}>Recent Notes</h2>
          {data.notes.recent.length === 0 ? (
            <p style={styles.emptyText}>No notes yet</p>
          ) : (
            <ul style={styles.list}>
              {data.notes.recent.map((note) => (
                <li key={note.id} style={styles.listItem}>
                  <div style={styles.listItemMain}>
                    <span style={styles.listItemTitle}>{note.title}</span>
                  </div>
                  {note.content && (
                    <p style={styles.notePreview}>
                      {truncateContent(note.content)}
                    </p>
                  )}
                  <span style={styles.listItemDate}>{formatDate(note.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}


const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: '1100px',
    margin: '0 auto',
  },
  pageTitle: {
    fontSize: '24px',
    fontWeight: 700,
    color: 'var(--color-text-primary)',
    marginBottom: '20px',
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

  // Error
  errorContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '300px',
    gap: '8px',
  },
  errorIcon: {
    fontSize: '32px',
  },
  errorTitle: {
    fontSize: '18px',
    fontWeight: 600,
    color: 'var(--color-text-primary)',
  },
  errorMessage: {
    fontSize: '14px',
    color: 'var(--color-text-secondary)',
  },

  // Warning banner
  warningBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 16px',
    backgroundColor: '#fef3c7',
    border: '1px solid #f59e0b',
    borderRadius: 'var(--radius-md)',
    marginBottom: '20px',
  },
  warningIcon: {
    fontSize: '18px',
    flexShrink: 0,
  },
  warningText: {
    fontSize: '14px',
    color: '#92400e',
    fontWeight: 500,
  },

  // Summary cards
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '16px',
    marginBottom: '32px',
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    padding: '20px',
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-sm)',
  },
  cardIcon: {
    fontSize: '28px',
    flexShrink: 0,
  },
  cardInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  cardLabel: {
    fontSize: '13px',
    color: 'var(--color-text-secondary)',
    fontWeight: 500,
  },
  cardValue: {
    fontSize: '24px',
    fontWeight: 700,
    color: 'var(--color-text-primary)',
  },

  // Sections grid
  sectionsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))',
    gap: '24px',
  },
  section: {
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    padding: '20px',
    boxShadow: 'var(--shadow-sm)',
  },
  sectionTitle: {
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--color-text-primary)',
    marginBottom: '16px',
    paddingBottom: '12px',
    borderBottom: '1px solid var(--color-border)',
  },
  emptyText: {
    fontSize: '14px',
    color: 'var(--color-text-muted)',
    textAlign: 'center',
    padding: '24px 0',
  },

  // List items
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  listItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    padding: '12px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--color-bg-hover)',
  },
  listItemMain: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  listItemTitle: {
    fontSize: '14px',
    fontWeight: 500,
    color: 'var(--color-text-primary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flex: 1,
  },
  listItemDate: {
    fontSize: '12px',
    color: 'var(--color-text-muted)',
  },

  // Status badges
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

  // Note preview
  notePreview: {
    fontSize: '13px',
    color: 'var(--color-text-secondary)',
    lineHeight: 1.4,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
};
