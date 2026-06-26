'use client';

import { useEffect, useState } from 'react';
import { getNotes, createNote, updateNote, deleteNote, Note } from '../../lib/bff-api';

// Tag color generation: hash tag string to pick from preset palette
const tagColors = ['#dbeafe', '#fce7f3', '#dcfce7', '#fef3c7', '#e0e7ff', '#f3e8ff'];
function getTagColor(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) hash = tag.charCodeAt(i) + ((hash << 5) - hash);
  return tagColors[Math.abs(hash) % tagColors.length];
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function truncateContent(content: string, maxLength = 120): string {
  if (content.length <= maxLength) return content;
  return content.slice(0, maxLength) + '…';
}

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createContent, setCreateContent] = useState('');
  const [createTags, setCreateTags] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Detail/edit view state
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    fetchNotes();
  }, []);

  async function fetchNotes() {
    try {
      setLoading(true);
      setError(null);
      const data = await getNotes();
      setNotes(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notes');
    } finally {
      setLoading(false);
    }
  }

  function parseTags(input: string): string[] {
    return input
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
  }

  async function handleCreate() {
    if (!createTitle.trim()) {
      setCreateError('Title is required');
      return;
    }
    try {
      setCreateLoading(true);
      setCreateError(null);
      const newNote = await createNote({
        title: createTitle.trim(),
        content: createContent,
        tags: parseTags(createTags),
      });
      setNotes((prev) => [newNote, ...prev]);
      setCreateTitle('');
      setCreateContent('');
      setCreateTags('');
      setShowCreateForm(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create note');
    } finally {
      setCreateLoading(false);
    }
  }

  function openDetail(note: Note) {
    setSelectedNote(note);
    setEditMode(false);
    setEditError(null);
  }

  function closeDetail() {
    setSelectedNote(null);
    setEditMode(false);
    setEditError(null);
  }

  function startEdit() {
    if (!selectedNote) return;
    setEditTitle(selectedNote.title);
    setEditContent(selectedNote.content);
    setEditTags(selectedNote.tags.join(', '));
    setEditMode(true);
    setEditError(null);
  }

  async function handleUpdate() {
    if (!selectedNote) return;
    if (!editTitle.trim()) {
      setEditError('Title is required');
      return;
    }
    try {
      setEditLoading(true);
      setEditError(null);
      const updated = await updateNote(selectedNote.id, {
        title: editTitle.trim(),
        content: editContent,
        tags: parseTags(editTags),
      });
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      setSelectedNote(updated);
      setEditMode(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update note');
    } finally {
      setEditLoading(false);
    }
  }

  async function handleDelete() {
    if (!selectedNote) return;
    const confirmed = window.confirm(`Are you sure you want to delete "${selectedNote.title}"?`);
    if (!confirmed) return;
    try {
      await deleteNote(selectedNote.id);
      setNotes((prev) => prev.filter((n) => n.id !== selectedNote.id));
      closeDetail();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to delete note');
    }
  }

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner} />
        <p style={styles.loadingText}>Loading notes...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.errorContainer}>
        <span style={styles.errorIcon}>⚠️</span>
        <h2 style={styles.errorTitle}>Unable to load notes</h2>
        <p style={styles.errorMessage}>{error}</p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <h1 style={styles.pageTitle}>Notes</h1>
        <button
          style={styles.newButton}
          onClick={() => setShowCreateForm(!showCreateForm)}
        >
          {showCreateForm ? 'Cancel' : '+ New Note'}
        </button>
      </div>

      {/* Create Form */}
      {showCreateForm && (
        <div style={styles.formCard}>
          <h2 style={styles.formTitle}>Create New Note</h2>
          {createError && <p style={styles.formError}>{createError}</p>}
          <div style={styles.formField}>
            <label style={styles.formLabel}>Title *</label>
            <input
              type="text"
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              placeholder="Note title"
              style={styles.input}
            />
          </div>
          <div style={styles.formField}>
            <label style={styles.formLabel}>Content</label>
            <textarea
              value={createContent}
              onChange={(e) => setCreateContent(e.target.value)}
              placeholder="Write your note content here..."
              style={styles.textarea}
              rows={5}
            />
          </div>
          <div style={styles.formField}>
            <label style={styles.formLabel}>Tags</label>
            <input
              type="text"
              value={createTags}
              onChange={(e) => setCreateTags(e.target.value)}
              placeholder="Separate tags with commas (e.g. work, ideas, urgent)"
              style={styles.input}
            />
            <span style={styles.formHint}>Separate tags with commas</span>
          </div>
          <div style={styles.formActions}>
            <button
              style={styles.saveButton}
              onClick={handleCreate}
              disabled={createLoading}
            >
              {createLoading ? 'Saving...' : 'Save'}
            </button>
            <button
              style={styles.cancelButton}
              onClick={() => {
                setShowCreateForm(false);
                setCreateError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {notes.length === 0 && !showCreateForm && (
        <div style={styles.emptyState}>
          <span style={styles.emptyIcon}>📝</span>
          <h2 style={styles.emptyTitle}>No notes yet</h2>
          <p style={styles.emptyMessage}>Click "New Note" to create your first note.</p>
        </div>
      )}

      {/* Notes Grid */}
      {notes.length > 0 && (
        <div style={styles.notesGrid}>
          {notes.map((note) => (
            <div
              key={note.id}
              style={styles.noteCard}
              onClick={() => openDetail(note)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') openDetail(note);
              }}
            >
              <h3 style={styles.noteCardTitle}>{note.title}</h3>
              {note.tags.length > 0 && (
                <div style={styles.tagsRow}>
                  {note.tags.map((tag) => (
                    <span
                      key={tag}
                      style={{ ...styles.tag, backgroundColor: getTagColor(tag) }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {note.content && (
                <p style={styles.noteCardPreview}>
                  {truncateContent(note.content)}
                </p>
              )}
              <span style={styles.noteCardDate}>{formatDate(note.createdAt)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {selectedNote && (
        <div style={styles.modalOverlay} onClick={closeDetail}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            {!editMode ? (
              <>
                <div style={styles.modalHeader}>
                  <h2 style={styles.modalTitle}>{selectedNote.title}</h2>
                  <button style={styles.modalClose} onClick={closeDetail}>
                    ✕
                  </button>
                </div>
                {selectedNote.tags.length > 0 && (
                  <div style={styles.tagsRow}>
                    {selectedNote.tags.map((tag) => (
                      <span
                        key={tag}
                        style={{ ...styles.tag, backgroundColor: getTagColor(tag) }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                <div style={styles.modalBody}>
                  <p style={styles.modalContentText}>
                    {selectedNote.content || 'No content'}
                  </p>
                </div>
                <div style={styles.modalMeta}>
                  <span>Created: {formatDate(selectedNote.createdAt)}</span>
                  <span>Updated: {formatDate(selectedNote.updatedAt)}</span>
                </div>
                {editError && <p style={styles.formError}>{editError}</p>}
                <div style={styles.modalActions}>
                  <button style={styles.editButton} onClick={startEdit}>
                    Edit
                  </button>
                  <button style={styles.deleteButton} onClick={handleDelete}>
                    Delete
                  </button>
                </div>
              </>
            ) : (
              <>
                <div style={styles.modalHeader}>
                  <h2 style={styles.modalTitle}>Edit Note</h2>
                  <button style={styles.modalClose} onClick={() => setEditMode(false)}>
                    ✕
                  </button>
                </div>
                {editError && <p style={styles.formError}>{editError}</p>}
                <div style={styles.formField}>
                  <label style={styles.formLabel}>Title *</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    style={styles.input}
                  />
                </div>
                <div style={styles.formField}>
                  <label style={styles.formLabel}>Content</label>
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    style={styles.textarea}
                    rows={8}
                  />
                </div>
                <div style={styles.formField}>
                  <label style={styles.formLabel}>Tags</label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="Separate tags with commas"
                    style={styles.input}
                  />
                  <span style={styles.formHint}>Separate tags with commas</span>
                </div>
                <div style={styles.formActions}>
                  <button
                    style={styles.saveButton}
                    onClick={handleUpdate}
                    disabled={editLoading}
                  >
                    {editLoading ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    style={styles.cancelButton}
                    onClick={() => setEditMode(false)}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: '1100px',
    margin: '0 auto',
  },

  // Header
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '20px',
  },
  pageTitle: {
    fontSize: '24px',
    fontWeight: 700,
    color: 'var(--color-text-primary)',
  },
  newButton: {
    padding: '10px 20px',
    backgroundColor: 'var(--color-primary)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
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

  // Empty state
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '300px',
    gap: '8px',
  },
  emptyIcon: {
    fontSize: '48px',
  },
  emptyTitle: {
    fontSize: '18px',
    fontWeight: 600,
    color: 'var(--color-text-primary)',
  },
  emptyMessage: {
    fontSize: '14px',
    color: 'var(--color-text-secondary)',
  },

  // Form card
  formCard: {
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    padding: '24px',
    marginBottom: '24px',
    boxShadow: 'var(--shadow-sm)',
  },
  formTitle: {
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--color-text-primary)',
    marginBottom: '16px',
  },
  formField: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    marginBottom: '16px',
  },
  formLabel: {
    fontSize: '13px',
    fontWeight: 500,
    color: 'var(--color-text-secondary)',
  },
  formHint: {
    fontSize: '12px',
    color: 'var(--color-text-muted)',
  },
  formError: {
    fontSize: '13px',
    color: 'var(--color-error)',
    marginBottom: '12px',
    padding: '8px 12px',
    backgroundColor: '#fef2f2',
    borderRadius: 'var(--radius-sm)',
    border: '1px solid #fecaca',
  },
  formActions: {
    display: 'flex',
    gap: '10px',
    marginTop: '8px',
  },
  input: {
    padding: '10px 12px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    fontSize: '14px',
    color: 'var(--color-text-primary)',
    backgroundColor: 'var(--color-bg-content)',
    outline: 'none',
    width: '100%',
  },
  textarea: {
    padding: '10px 12px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    fontSize: '14px',
    color: 'var(--color-text-primary)',
    backgroundColor: 'var(--color-bg-content)',
    outline: 'none',
    resize: 'vertical',
    width: '100%',
    lineHeight: 1.5,
  },
  saveButton: {
    padding: '10px 20px',
    backgroundColor: 'var(--color-primary)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  cancelButton: {
    padding: '10px 20px',
    backgroundColor: 'transparent',
    color: 'var(--color-text-secondary)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    fontWeight: 500,
    cursor: 'pointer',
  },

  // Notes grid
  notesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
    gap: '16px',
  },
  noteCard: {
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    padding: '20px',
    boxShadow: 'var(--shadow-sm)',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    transition: 'box-shadow 0.15s, border-color 0.15s',
  },
  noteCardTitle: {
    fontSize: '15px',
    fontWeight: 600,
    color: 'var(--color-text-primary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  noteCardPreview: {
    fontSize: '13px',
    color: 'var(--color-text-secondary)',
    lineHeight: 1.5,
    overflow: 'hidden',
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
  },
  noteCardDate: {
    fontSize: '12px',
    color: 'var(--color-text-muted)',
    marginTop: 'auto',
  },

  // Tags
  tagsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
  },
  tag: {
    fontSize: '11px',
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: '10px',
    color: '#1e293b',
  },

  // Modal
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '20px',
  },
  modalContent: {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    padding: '28px',
    maxWidth: '600px',
    width: '100%',
    maxHeight: '80vh',
    overflow: 'auto',
    boxShadow: 'var(--shadow-lg)',
  },
  modalHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: '16px',
    gap: '12px',
  },
  modalTitle: {
    fontSize: '20px',
    fontWeight: 700,
    color: 'var(--color-text-primary)',
    wordBreak: 'break-word',
  },
  modalClose: {
    background: 'none',
    border: 'none',
    fontSize: '20px',
    color: 'var(--color-text-muted)',
    cursor: 'pointer',
    padding: '4px',
    lineHeight: 1,
    flexShrink: 0,
  },
  modalBody: {
    marginTop: '16px',
    marginBottom: '16px',
  },
  modalContentText: {
    fontSize: '14px',
    color: 'var(--color-text-primary)',
    lineHeight: 1.7,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  modalMeta: {
    display: 'flex',
    gap: '16px',
    fontSize: '12px',
    color: 'var(--color-text-muted)',
    marginBottom: '16px',
    paddingTop: '12px',
    borderTop: '1px solid var(--color-border)',
  },
  modalActions: {
    display: 'flex',
    gap: '10px',
    paddingTop: '12px',
    borderTop: '1px solid var(--color-border)',
  },
  editButton: {
    padding: '8px 16px',
    backgroundColor: 'var(--color-primary)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  deleteButton: {
    padding: '8px 16px',
    backgroundColor: 'transparent',
    color: 'var(--color-error)',
    border: '1px solid var(--color-error)',
    borderRadius: 'var(--radius-md)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
};
