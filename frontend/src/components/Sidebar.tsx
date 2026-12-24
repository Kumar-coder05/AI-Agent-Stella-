import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Brain,
  CheckSquare,
  Compass,
  Download,
  Menu,
  MessageSquarePlus,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AppView, Conversation } from '../types';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: AppView;
  collapsed: boolean;
  mobileOpen: boolean;
  userName: string;
  searchQuery: string;
  memoryCount: number;
  pendingTasksCount: number;
  onSearchChange: (q: string) => void;
  onSelectView: (view: AppView) => void;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onPinConversation: (id: string, pinned: boolean) => void;
  onDeleteConversation: (id: string) => void;
  onExportConversation: (id: string) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

function groupConversationsByDate(convs: Conversation[]) {
  const pinned = convs.filter((c) => c.pinned);
  const regular = convs.filter((c) => !c.pinned);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 86_400_000;

  const groups: { label: string; items: Conversation[] }[] = [
    { label: 'Pinned', items: pinned },
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Previous 7 days', items: [] },
    { label: 'Older', items: [] },
  ];

  for (const c of regular) {
    const t = new Date(c.updated_at).getTime();
    if (t >= startOfToday) groups[1].items.push(c);
    else if (t >= startOfToday - oneDay) groups[2].items.push(c);
    else if (t >= startOfToday - 7 * oneDay) groups[3].items.push(c);
    else groups[4].items.push(c);
  }
  return groups.filter((g) => g.items.length > 0);
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConversationId,
  activeView,
  collapsed,
  mobileOpen,
  userName,
  searchQuery,
  memoryCount,
  pendingTasksCount,
  onSearchChange,
  onSelectView,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onPinConversation,
  onDeleteConversation,
  onExportConversation,
  onToggleCollapse,
  onCloseMobile,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const grouped = useMemo(() => groupConversationsByDate(conversations), [conversations]);

  const navItems: { id: AppView; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'explore', label: 'Explore', icon: <Compass className="w-4 h-4" /> },
    { id: 'voice', label: 'Voice Mode', icon: <Mic className="w-4 h-4" /> },
    { id: 'memory', label: 'Memory Center', icon: <Brain className="w-4 h-4" />, badge: memoryCount || undefined },
    { id: 'tasks', label: 'Tasks & Reminders', icon: <CheckSquare className="w-4 h-4" />, badge: pendingTasksCount || undefined },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const startRename = (c: Conversation) => {
    setEditingId(c.id);
    setEditTitle(c.title);
  };

  const commitRename = () => {
    if (editingId && editTitle.trim()) {
      onRenameConversation(editingId, editTitle.trim());
    }
    setEditingId(null);
  };

  const content = (isMobileDrawer: boolean) => {
    const narrow = collapsed && !isMobileDrawer;
    return (
      <div className="flex flex-col h-full w-full glass-panel border-r border-y-0 border-l-0 select-none">
        {/* Brand header */}
        <div className={`flex items-center ${narrow ? 'justify-center px-2' : 'justify-between px-4'} h-16 shrink-0 border-b border-[var(--border-subtle)]`}>
          {!narrow && (
            <button
              onClick={onNewChat}
              className="flex items-center gap-2.5 group focus:outline-none"
              aria-label="Go to Stella home"
            >
              <div className="relative w-8 h-8 rounded-full flex items-center justify-center bg-gradient-to-br from-[#8B5CF6] to-[#38BDF8] shadow-[0_0_20px_rgba(139,92,246,0.45)] group-hover:scale-105 transition-transform">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div className="text-left">
                <div className="font-[var(--font-display)] font-semibold tracking-wider text-sm text-[var(--text-primary)]">
                  STELLA
                </div>
                <div className="text-[10px] text-[var(--text-muted)] -mt-0.5">Personal AI Agent</div>
              </div>
            </button>
          )}
          {isMobileDrawer ? (
            <button
              onClick={onCloseMobile}
              className="p-2 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onToggleCollapse}
              className="p-2 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
              aria-label={narrow ? 'Expand sidebar' : 'Collapse sidebar'}
              title={narrow ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {narrow ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* New chat button */}
        <div className={`p-3 ${narrow ? 'px-2' : ''}`}>
          <button
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className={`w-full flex items-center ${narrow ? 'justify-center px-0' : 'justify-center gap-2 px-3'} py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#7C3AED] to-[#0EA5E9] hover:brightness-110 active:scale-[0.99] transition shadow-[0_8px_24px_rgba(139,92,246,0.28)]`}
            title="New chat (Ctrl+N)"
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            {!narrow && <span>New Chat</span>}
          </button>
        </div>

        {/* Primary nav links */}
        <nav className={`px-2.5 space-y-0.5 ${narrow ? 'flex flex-col items-center' : ''}`} aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectView(item.id);
                  onCloseMobile();
                }}
                title={narrow ? item.label : undefined}
                className={`w-full flex items-center ${narrow ? 'justify-center w-10 h-10 p-0' : 'justify-between px-3 py-2'} rounded-xl text-sm transition ${
                  active
                    ? 'bg-[rgba(139,92,246,0.16)] text-[var(--text-primary)] border border-[rgba(139,92,246,0.34)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass-hover)] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className={active ? 'text-[#C4B5FD]' : ''}>{item.icon}</span>
                  {!narrow && <span className="font-medium">{item.label}</span>}
                </span>
                {!narrow && item.badge !== undefined && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[rgba(56,189,248,0.15)] text-[#38BDF8] font-medium">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Search + recent conversations */}
        {!narrow && (
          <div className="flex-1 flex flex-col min-h-0 mt-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="px-3 mb-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search chats…"
                  aria-label="Search conversations"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-violet)] transition"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
              {grouped.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                  {searchQuery ? 'No matching conversations.' : 'Your conversations will appear here.'}
                </div>
              ) : (
                grouped.map((group) => (
                  <div key={group.label}>
                    <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {group.label}
                    </div>
                    <div className="space-y-0.5">
                      {group.items.map((c) => {
                        const selected = activeView === 'chat' && activeConversationId === c.id;
                        return (
                          <div
                            key={c.id}
                            className={`group flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs transition cursor-pointer ${
                              selected
                                ? 'bg-[rgba(56,189,248,0.14)] text-[var(--text-primary)] border border-[rgba(56,189,248,0.28)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-glass-hover)] border border-transparent'
                            }`}
                            onClick={() => {
                              if (editingId !== c.id) {
                                onSelectConversation(c.id);
                                onCloseMobile();
                              }
                            }}
                          >
                            {c.pinned && <Pin className="w-3 h-3 text-[#C4B5FD] shrink-0" />}
                            {editingId === c.id ? (
                              <input
                                autoFocus
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                onBlur={commitRename}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename();
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="flex-1 bg-[var(--bg-elevated)] border border-[var(--accent-violet)] rounded px-1.5 py-0.5 text-xs focus:outline-none"
                              />
                            ) : (
                              <span className="flex-1 truncate font-medium">{c.title}</span>
                            )}
                            {editingId !== c.id && (
                              <div
                                className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  onClick={() => onPinConversation(c.id, !c.pinned)}
                                  className="p-1 rounded hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[#C4B5FD]"
                                  title={c.pinned ? 'Unpin' : 'Pin'}
                                  aria-label={c.pinned ? 'Unpin conversation' : 'Pin conversation'}
                                >
                                  <Pin className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => startRename(c)}
                                  className="p-1 rounded hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  title="Rename"
                                  aria-label="Rename conversation"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => onExportConversation(c.id)}
                                  className="p-1 rounded hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[#38BDF8]"
                                  title="Export Markdown"
                                  aria-label="Export conversation"
                                >
                                  <Download className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => onDeleteConversation(c.id)}
                                  className="p-1 rounded hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-rose-400"
                                  title="Delete"
                                  aria-label="Delete conversation"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Profile footer */}
        <div className={`mt-auto border-t border-[var(--border-subtle)] p-3 ${narrow ? 'flex justify-center px-2' : ''}`}>
          <button
            onClick={() => {
              onSelectView('settings');
              onCloseMobile();
            }}
            className={`flex items-center gap-2.5 w-full ${narrow ? 'justify-center' : 'px-2 py-1.5'} rounded-xl hover:bg-[var(--bg-glass-hover)] transition text-left`}
            title="Profile & Settings"
          >
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#8B5CF6]/40 to-[#38BDF8]/40 border border-[var(--border-accent)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)] shrink-0">
              {(userName || 'S').slice(0, 1).toUpperCase()}
            </div>
            {!narrow && (
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[var(--text-primary)] truncate">{userName || 'Friend'}</div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">Local workspace</div>
              </div>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 68 : 276 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="hidden md:flex h-full shrink-0 z-20"
      >
        {content(false)}
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="fixed inset-y-0 left-0 w-[280px] max-w-[85vw] z-50 md:hidden"
            >
              {content(true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

export const MobileMenuButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    onClick={onClick}
    className="md:hidden p-2 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-secondary)]"
    aria-label="Open navigation menu"
  >
    <Menu className="w-5 h-5" />
  </button>
);
