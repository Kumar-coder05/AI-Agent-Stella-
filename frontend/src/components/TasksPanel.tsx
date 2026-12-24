import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Circle,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import type { ReminderItem, TaskItem } from '../types';

interface TasksPanelProps {
  tasks: TaskItem[];
  reminders: ReminderItem[];
  timezone: string;
  onRefresh: () => void;
  onTestNotify: () => void;
}

const PRIORITY_STYLE: Record<TaskItem['priority'], string> = {
  urgent: 'bg-rose-500/18 text-rose-300 border-rose-500/35',
  high: 'bg-amber-500/18 text-amber-300 border-amber-500/35',
  medium: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  low: 'bg-slate-500/15 text-slate-300 border-slate-500/25',
};

export const TasksPanel: React.FC<TasksPanelProps> = ({
  tasks,
  reminders,
  timezone,
  onRefresh,
  onTestNotify,
}) => {
  const [tab, setTab] = useState<'tasks' | 'reminders'>('tasks');
  const [taskFilter, setTaskFilter] = useState<'all' | 'active' | 'done'>('all');

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskItem['priority']>('medium');
  const [taskDue, setTaskDue] = useState('');
  const [taskCategory, setTaskCategory] = useState('General');

  // Reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remDateTime, setRemDateTime] = useState('');
  const [remRecurrence, setRemRecurrence] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none');
  const [remNotes, setRemNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const notifStatus =
    typeof window !== 'undefined' && window.stellaDesktop
      ? 'Desktop native notifications enabled'
      : typeof Notification === 'undefined'
      ? 'Browser notifications unsupported'
      : Notification.permission === 'granted'
      ? 'Browser notifications allowed'
      : Notification.permission === 'denied'
      ? 'Browser notifications blocked'
      : 'Browser notifications not enabled yet';

  const handleRequestPermission = async () => {
    if (window.stellaDesktop) {
      onTestNotify();
      return;
    }
    if (typeof Notification !== 'undefined') {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') onTestNotify();
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setError(null);
    try {
      await api.createTask({
        title: taskTitle.trim(),
        priority: taskPriority,
        category: taskCategory,
        due_at: taskDue ? new Date(taskDue).toISOString() : null,
      });
      setTaskTitle('');
      setTaskDue('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    }
  };

  const handleToggleTask = async (task: TaskItem) => {
    await api.updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
    onRefresh();
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDateTime) {
      setError('Please enter both a reminder title and a date/time.');
      return;
    }
    setError(null);
    try {
      await api.createReminder({
        title: remTitle.trim(),
        remind_at: new Date(remDateTime).toISOString(),
        timezone,
        recurrence: remRecurrence,
        notes: remNotes.trim(),
      });
      setRemTitle('');
      setRemDateTime('');
      setRemNotes('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule reminder.');
    }
  };

  const visibleTasks = tasks.filter((t) => {
    if (taskFilter === 'active') return t.status !== 'done';
    if (taskFilter === 'done') return t.status === 'done';
    return true;
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-5xl mx-auto w-full"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-semibold flex items-center gap-2.5">
            <CalendarClock className="w-6 h-6 text-[#38BDF8]" />
            <span>Tasks &amp; Reminders</span>
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Persistent tasks and real background-scheduled reminders ({timezone}).
          </p>
        </div>

        <button
          onClick={handleRequestPermission}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium glass-card hover:border-[var(--accent-blue)] transition self-start"
        >
          <BellRing className="w-3.5 h-3.5 text-[#38BDF8]" />
          {notifStatus}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-5">
        <button
          onClick={() => setTab('tasks')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition border ${
            tab === 'tasks'
              ? 'bg-[rgba(139,92,246,0.18)] border-[rgba(139,92,246,0.4)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-glass-hover)]'
          }`}
        >
          Tasks ({tasks.filter((t) => t.status !== 'done').length} open)
        </button>
        <button
          onClick={() => setTab('reminders')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition border ${
            tab === 'reminders'
              ? 'bg-[rgba(56,189,248,0.16)] border-[rgba(56,189,248,0.38)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-glass-hover)]'
          }`}
        >
          Reminders ({reminders.filter((r) => r.active).length} active)
        </button>
      </div>

      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {tab === 'tasks' ? (
        <div className="space-y-5">
          <form onSubmit={handleAddTask} className="glass-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Add a new task…"
              className="sm:col-span-5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent-violet)]"
            />
            <select
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as TaskItem['priority'])}
              className="sm:col-span-2 px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
            <input
              type="datetime-local"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="sm:col-span-3 px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
            />
            <button
              type="submit"
              className="sm:col-span-2 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#7C3AED] to-[#0EA5E9] hover:brightness-110 transition"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
            <input
              type="text"
              value={taskCategory}
              onChange={(e) => setTaskCategory(e.target.value)}
              placeholder="Category (e.g. Study, Work)"
              className="sm:col-span-4 px-3 py-1.5 rounded-lg bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
            />
            <div className="sm:col-span-8 flex items-center justify-end gap-1.5">
              {(['all', 'active', 'done'] as const).map((f) => (
                <button
                  type="button"
                  key={f}
                  onClick={() => setTaskFilter(f)}
                  className={`px-2.5 py-1 rounded-full text-xs capitalize transition ${
                    taskFilter === f
                      ? 'bg-[rgba(139,92,246,0.2)] text-[#C4B5FD]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </form>

          {visibleTasks.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center text-sm text-[var(--text-muted)]">
              No tasks here yet. Ask Stella to plan your day or add a task above.
            </div>
          ) : (
            <div className="space-y-2.5 pb-8">
              {visibleTasks.map((t) => (
                <div
                  key={t.id}
                  className={`glass-card rounded-2xl p-4 flex items-start gap-3 ${t.status === 'done' ? 'opacity-65' : ''}`}
                >
                  <button
                    onClick={() => handleToggleTask(t)}
                    className="mt-0.5 text-[#38BDF8] hover:scale-110 transition shrink-0"
                    aria-label={t.status === 'done' ? 'Mark incomplete' : 'Mark complete'}
                  >
                    {t.status === 'done' ? <CheckCircle2 className="w-5 h-5 text-emerald-400" /> : <Circle className="w-5 h-5" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-medium ${t.status === 'done' ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}`}>
                      {t.title}
                    </div>
                    {t.description && <p className="text-xs text-[var(--text-muted)] mt-0.5">{t.description}</p>}
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border font-semibold ${PRIORITY_STYLE[t.priority]}`}>
                        {t.priority}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-glass-hover)] text-[var(--text-secondary)]">
                        {t.category}
                      </span>
                      {t.due_at && (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Due {new Date(t.due_at).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      await api.deleteTask(t.id);
                      onRefresh();
                    }}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-glass-hover)]"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <form onSubmit={handleAddReminder} className="glass-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="e.g., Study Java fundamentals"
              className="sm:col-span-5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent-blue)]"
            />
            <input
              type="datetime-local"
              value={remDateTime}
              onChange={(e) => setRemDateTime(e.target.value)}
              className="sm:col-span-3 px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
            />
            <select
              value={remRecurrence}
              onChange={(e) => setRemRecurrence(e.target.value as 'none' | 'daily' | 'weekly' | 'monthly')}
              className="sm:col-span-2 px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
            >
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#8B5CF6] hover:brightness-110 transition"
            >
              <Bell className="w-4 h-4" />
              Schedule
            </button>
            <input
              type="text"
              value={remNotes}
              onChange={(e) => setRemNotes(e.target.value)}
              placeholder="Optional notes…"
              className="sm:col-span-12 px-3 py-1.5 rounded-lg bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-xs"
            />
          </form>

          {reminders.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center text-sm text-[var(--text-muted)]">
              No reminders scheduled. Try asking Stella: &ldquo;Remind me to study Java tomorrow at 7 PM.&rdquo;
            </div>
          ) : (
            <div className="space-y-2.5 pb-8">
              {reminders.map((r) => (
                <div
                  key={r.id}
                  className={`glass-card rounded-2xl p-4 flex items-center justify-between gap-3 ${
                    r.triggered_at && !r.acknowledged ? 'border-[rgba(56,189,248,0.6)] bg-[rgba(56,189,248,0.08)]' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Bell className={`w-5 h-5 mt-0.5 shrink-0 ${r.active ? 'text-[#38BDF8]' : 'text-[var(--text-muted)]'}`} />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)]">{r.title}</div>
                      {r.notes && <p className="text-xs text-[var(--text-muted)] mt-0.5">{r.notes}</p>}
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-[var(--text-secondary)]">
                        <span>{new Date(r.remind_at).toLocaleString()} ({r.timezone})</span>
                        {r.recurrence !== 'none' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[rgba(139,92,246,0.16)] text-[#C4B5FD] text-[10px]">
                            <Repeat className="w-3 h-3" /> {r.recurrence}
                          </span>
                        )}
                        <span className={`text-[10px] px-2 py-0.5 rounded-full ${r.active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-500/20 text-slate-300'}`}>
                          {r.active ? 'Scheduled' : r.acknowledged ? 'Done' : 'Triggered'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {r.triggered_at && !r.acknowledged && (
                      <button
                        onClick={async () => {
                          await api.updateReminder(r.id, { acknowledged: true });
                          onRefresh();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#38BDF8]/20 text-[#38BDF8] text-xs font-medium hover:bg-[#38BDF8]/30"
                      >
                        Dismiss
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        await api.deleteReminder(r.id);
                        onRefresh();
                      }}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400"
                      aria-label="Delete reminder"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};
