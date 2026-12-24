import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Brain, Info, Pause, Pencil, Play, Plus, Search, ShieldCheck, Trash2, Check, X } from 'lucide-react';
import { api } from '../services/api';
import type { MemoryCategory, MemoryItem } from '../types';

interface MemoryCenterProps {
  memories: MemoryItem[];
  memoryEnabled: boolean;
  onToggleMemoryEnabled: (enabled: boolean) => void;
  onRefresh: () => void;
}

const CATEGORIES: { id: MemoryCategory | 'all'; label: string; color: string }[] = [
  { id: 'all', label: 'All', color: 'text-[var(--text-primary)]' },
  { id: 'preference', label: 'Preferences', color: 'text-[#C4B5FD]' },
  { id: 'communication', label: 'Communication', color: 'text-[#38BDF8]' },
  { id: 'project', label: 'Projects', color: 'text-emerald-300' },
  { id: 'goal', label: 'Goals', color: 'text-amber-300' },
  { id: 'instruction', label: 'Instructions', color: 'text-violet-300' },
  { id: 'context', label: 'Context', color: 'text-sky-300' },
  { id: 'personal', label: 'Personal', color: 'text-pink-300' },
];

export const MemoryCenter: React.FC<MemoryCenterProps> = ({
  memories,
  memoryEnabled,
  onToggleMemoryEnabled,
  onRefresh,
}) => {
  const [filterCat, setFilterCat] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCat, setNewCat] = useState<MemoryCategory>('preference');
  const [newImportance, setNewImportance] = useState(3);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = memories.filter((m) => {
    if (filterCat !== 'all' && m.category !== filterCat) return false;
    if (search.trim() && !m.content.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await api.createMemory({
        content: newContent.trim(),
        category: newCat,
        importance: newImportance,
        approved: true,
      });
      setNewContent('');
      if (res.potential_conflicts?.length) {
        setNotice(`Memory saved. Note: ${res.potential_conflicts.length} similar memory already exists — review below to avoid conflicts.`);
      } else {
        setNotice('Memory saved to your long-term store.');
      }
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save memory.');
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editText.trim()) return;
    setError(null);
    try {
      await api.updateMemory(id, { content: editText.trim() });
      setEditingId(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update memory.');
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteMemory(id);
    onRefresh();
  };

  const handleClearAll = async () => {
    if (!window.confirm('Delete ALL stored long-term memories? Conversation history will not be deleted.')) return;
    await api.clearMemories();
    onRefresh();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-5xl mx-auto w-full"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-semibold flex items-center gap-2.5">
            <Brain className="w-6 h-6 text-[#C4B5FD]" />
            <span>Memory Center</span>
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Long-term context Stella remembers across conversations — separate from chat history.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => onToggleMemoryEnabled(!memoryEnabled)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
              memoryEnabled
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
            }`}
          >
            {memoryEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {memoryEnabled ? 'Memory Active — Pause' : 'Memory Paused — Resume'}
          </button>
          {memories.length > 0 && (
            <button
              onClick={handleClearAll}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/25 hover:bg-rose-500/20 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* How memory works notice */}
      <div className="glass-card rounded-2xl p-4 mb-6 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#38BDF8] shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--text-secondary)] leading-relaxed space-y-1">
          <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
            How Stella uses memory <Info className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          </div>
          <p>
            Only approved memories are retrieved and shared with Gemini during chats so Stella remembers your style, ongoing projects, and goals.
            Sensitive items like passwords, API keys, payment cards, and SSNs are automatically blocked.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-[rgba(56,189,248,0.12)] border border-[rgba(56,189,248,0.3)] text-xs text-[#38BDF8]">
          {notice}
        </div>
      )}

      {/* Add new memory form */}
      <form onSubmit={handleAdd} className="glass-panel rounded-2xl p-4 mb-6 space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Add Memory</div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="e.g., I prefer concise Python code examples with type hints."
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-violet)]"
          />
          <select
            value={newCat}
            onChange={(e) => setNewCat(e.target.value as MemoryCategory)}
            className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <select
            value={newImportance}
            onChange={(e) => setNewImportance(Number(e.target.value))}
            aria-label="Importance level"
            className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>Priority {n}/5</option>
            ))}
          </select>
          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#7C3AED] to-[#0EA5E9] hover:brightness-110 transition shrink-0"
          >
            <Plus className="w-4 h-4" />
            Save
          </button>
        </div>
      </form>

      {/* Filter & search bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setFilterCat(c.id)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                filterCat === c.id
                  ? 'bg-[rgba(139,92,246,0.18)] border-[rgba(139,92,246,0.4)] text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-60">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter memories…"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-violet)]"
          />
        </div>
      </div>

      {/* Memory list */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <Brain className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3 opacity-50" />
          <div className="text-sm font-medium text-[var(--text-primary)]">No stored memories yet</div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Add one above, or tell Stella &ldquo;Remember that…&rdquo; in chat to review and save useful context.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-8">
          {filtered.map((mem) => (
            <div key={mem.id} className="glass-card rounded-2xl p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-[rgba(139,92,246,0.16)] text-[#C4B5FD]">
                  {mem.category}
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-[var(--text-muted)] mr-1">P{mem.importance}</span>
                  <button
                    onClick={() => {
                      setEditingId(mem.id);
                      setEditText(mem.content);
                    }}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    aria-label="Edit memory"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(mem.id)}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-rose-400"
                    aria-label="Delete memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editingId === mem.id ? (
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveEdit(mem.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--accent-violet)] text-sm focus:outline-none"
                  />
                  <button onClick={() => handleSaveEdit(mem.id)} className="p-1.5 text-emerald-400" aria-label="Save edit">
                    <Check className="w-4 h-4" />
                  </button>
                  <button onClick={() => setEditingId(null)} className="p-1.5 text-[var(--text-muted)]" aria-label="Cancel edit">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">{mem.content}</p>
              )}

              <div className="text-[10px] text-[var(--text-muted)] mt-auto pt-1">
                Updated {new Date(mem.updated_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
};
