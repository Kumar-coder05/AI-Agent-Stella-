import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Brain,
  CalendarClock,
  Check,
  Code2,
  ExternalLink,
  FileText,
  Globe,
  Lightbulb,
  Maximize2,
  Mic,
  Minus,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { api, API_BASE, streamChat } from './services/api';
import { useVoice } from './hooks/useVoice';
import { StellaOrb } from './components/orb/StellaOrb';
import { Sidebar, MobileMenuButton } from './components/Sidebar';
import { MarkdownMessage } from './components/MarkdownMessage';
import { ChatComposer } from './components/ChatComposer';
import { VoiceWorkspace } from './components/VoiceWorkspace';
import { MemoryCenter } from './components/MemoryCenter';
import { TasksPanel } from './components/TasksPanel';
import { ExploreView } from './components/ExploreView';
import { SettingsView } from './components/SettingsView';
import type {
  AppView,
  AttachmentMeta,
  Conversation,
  MemoryItem,
  MemorySuggestion,
  Message,
  OrbState,
  Preferences,
  ReminderItem,
  SettingsBundle,
  TaskItem,
  ToolEvent,
  WebSource,
} from './types';

const SUGGESTION_CARDS = [
  {
    title: 'Explain something',
    subtitle: 'Break down quantum entanglement simply',
    prompt: 'Explain quantum entanglement in simple everyday language with a clear analogy.',
    icon: <Lightbulb className="w-4 h-4 text-[#C4B5FD]" />,
  },
  {
    title: 'Help me code',
    subtitle: 'Build or debug with clean examples',
    prompt: 'Write a clean FastAPI rate limiter middleware in Python and explain how it works.',
    icon: <Code2 className="w-4 h-4 text-[#38BDF8]" />,
  },
  {
    title: 'Analyze a document',
    subtitle: 'Summarize PDFs, Excel, or slides',
    prompt: 'What file formats can I upload to you, and how should I ask questions about a spreadsheet or PDF?',
    icon: <FileText className="w-4 h-4 text-[#8B5CF6]" />,
  },
  {
    title: 'Search the web',
    subtitle: 'Research live information with sources',
    prompt: 'Search the web for the latest advancements in AI personal agents and share key highlights with links.',
    icon: <Globe className="w-4 h-4 text-sky-300" />,
    webSearch: true,
  },
  {
    title: 'Plan my day',
    subtitle: 'Create priorities, tasks, and schedules',
    prompt: 'Help me plan a focused 4-hour deep work and study schedule with breaks.',
    icon: <CalendarClock className="w-4 h-4 text-emerald-300" />,
  },
  {
    title: 'Start a voice conversation',
    subtitle: 'Speak naturally with Stella',
    prompt: '__VOICE__',
    icon: <Mic className="w-4 h-4 text-[#38BDF8]" />,
  },
];

function formatToolLabel(ev: ToolEvent): string {
  const map: Record<string, string> = {
    web_search: 'Web search',
    create_task: 'Created task',
    list_tasks: 'Checked tasks',
    create_reminder: 'Scheduled reminder',
    list_reminders: 'Checked reminders',
    save_memory: 'Saved memory',
    recall_memories: 'Recalled memories',
    calculate: 'Calculation',
    get_current_datetime: 'Checked time',
  };
  return map[ev.name] || ev.name;
}

export function App() {
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settingsBundle, setSettingsBundle] = useState<SettingsBundle | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const [savedSuggestionKeys, setSavedSuggestionKeys] = useState<Set<string>>(new Set());
  const [dueToast, setDueToast] = useState<ReminderItem | null>(null);
  const [mousePos, setMousePos] = useState({ x: 50, y: 30 });

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sendMessageRef = useRef<(textOverride?: string, opts?: { voice?: boolean; forceSearch?: boolean }) => Promise<void>>(async () => {});
  const newChatRef = useRef<() => void>(() => {});

  const prefs: Preferences = settingsBundle?.preferences ?? {
    user_name: 'Friend',
    theme: 'dark',
    gemini_model: 'gemini-3.7-flash',
    temperature: 0.7,
    max_output_tokens: 4096,
    system_instructions: '',
    memory_enabled: true,
    auto_suggest_memory: true,
    voice_name: '',
    voice_rate: 1.0,
    voice_language: 'en-US',
    auto_speak_in_voice_mode: true,
    orb_renderer: 'auto',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    use_search_grounding: false,
  };

  // Voice hook wired directly to real chat sending
  const voice = useVoice({
    language: prefs.voice_language,
    voiceName: prefs.voice_name,
    rate: prefs.voice_rate,
    onFinalTranscript: (spokenText) => {
      if (activeView === 'voice') {
        void sendMessageRef.current(spokenText, { voice: true });
      } else {
        setInput((prev) => (prev ? `${prev} ${spokenText}` : spokenText));
      }
    },
  });

  // Compute genuine orb state from real app events
  const orbState: OrbState = useMemo(() => {
    if (voice.isListening) return 'listening';
    if (voice.isSpeaking) return 'speaking';
    if (isStreaming) return 'thinking';
    if (lastError || voice.error || backendOffline) return 'error';
    return 'idle';
  }, [voice.isListening, voice.isSpeaking, voice.error, isStreaming, lastError, backendOffline]);

  // Theme application
  useEffect(() => {
    const apply = (mode: Preferences['theme']) => {
      const root = document.documentElement;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const effectiveDark = mode === 'dark' || (mode === 'system' && prefersDark);
      root.classList.toggle('dark', effectiveDark);
      root.classList.toggle('light', !effectiveDark);
    };
    apply(prefs.theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (prefs.theme === 'system') apply('system');
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [prefs.theme]);

  // Initial load from backend
  const refreshSettings = useCallback(async () => {
    try {
      const bundle = await api.getSettings();
      setSettingsBundle(bundle);
      setBackendOffline(false);
    } catch {
      setBackendOffline(true);
    }
  }, []);

  const refreshConversations = useCallback(async (q?: string) => {
    try {
      const res = await api.listConversations(q);
      setConversations(res.conversations);
    } catch {
      // handled via backendOffline
    }
  }, []);

  const refreshMemories = useCallback(async () => {
    try {
      const res = await api.listMemories();
      setMemories(res.memories);
    } catch {
      // ignore
    }
  }, []);

  const refreshProductivity = useCallback(async () => {
    try {
      const [tRes, rRes] = await Promise.all([api.listTasks(), api.listReminders()]);
      setTasks(tRes.tasks);
      setReminders(rRes.reminders);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshSettings();
    void refreshConversations();
    void refreshMemories();
    void refreshProductivity();
  }, [refreshSettings, refreshConversations, refreshMemories, refreshProductivity]);

  // Search conversations debounce
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshConversations(searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, refreshConversations]);

  // Subscribe to real-time SSE reminder notifications
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource(`${API_BASE}/api/reminders/events`);
      es.addEventListener('reminder_due', (ev) => {
        try {
          const rem = JSON.parse((ev as MessageEvent).data) as ReminderItem;
          setDueToast(rem);
          void refreshProductivity();
          if (window.stellaDesktop) {
            window.stellaDesktop.notify(`Stella Reminder: ${rem.title}`, rem.notes || 'Scheduled reminder is due now.');
          } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(`Stella Reminder: ${rem.title}`, { body: rem.notes || 'Due now' });
          }
        } catch {
          // ignore malformed event
        }
      });
    } catch {
      // ignore if SSE unavailable
    }
    return () => {
      es?.close();
    };
  }, [refreshProductivity]);

  // Desktop global shortcut listeners
  useEffect(() => {
    if (!window.stellaDesktop) return;
    const offVoice = window.stellaDesktop.onToggleVoice(() => {
      setActiveView('voice');
      void voice.startListening();
    });
    const offNew = window.stellaDesktop.onNewChat(() => {
      newChatRef.current();
    });
    return () => {
      offVoice();
      offNew();
    };
  }, [voice.startListening]);

  // Keyboard shortcut Ctrl/Cmd + N for new chat
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !e.shiftKey) {
        e.preventDefault();
        newChatRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamStatus]);

  const handleUpdatePrefs = useCallback(async (patch: Partial<Preferences>) => {
    try {
      const res = await api.updatePreferences(patch);
      setSettingsBundle((prev) => (prev ? { ...prev, preferences: res.preferences } : prev));
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Failed to save preferences.');
    }
  }, []);

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    voice.stopSpeaking();
    setActiveConversationId(null);
    setMessages([]);
    setAttachments([]);
    setInput('');
    setLastError(null);
    setStreamStatus(null);
    setActiveView('chat');
  }, [voice]);

  useEffect(() => {
    newChatRef.current = handleNewChat;
  }, [handleNewChat]);

  const handleSelectConversation = useCallback(async (id: string) => {
    try {
      const conv = await api.getConversation(id);
      setActiveConversationId(conv.id);
      setMessages(conv.messages || []);
      setActiveView('chat');
      setLastError(null);
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Failed to load conversation.');
    }
  }, []);

  const handleStopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setStreamStatus(null);
  }, []);

  const handleSendMessage = useCallback(
    async (textOverride?: string, opts?: { voice?: boolean; forceSearch?: boolean }) => {
      const text = (textOverride !== undefined ? textOverride : input).trim();
      const attachedNow = textOverride !== undefined ? [] : [...attachments];
      if ((!text && attachedNow.length === 0) || isStreaming) return;

      const finalText = text || 'Please analyze the attached file(s).';
      setLastError(null);
      voice.setError(null);
      voice.stopSpeaking();
      if (textOverride === undefined) {
        setInput('');
        setAttachments([]);
      }
      setIsStreaming(true);
      setStreamStatus('Thinking…');

      const tempUserId = `tmp-u-${Date.now()}`;
      const tempAsstId = `tmp-a-${Date.now()}`;

      const optimisticUser: Message = {
        id: tempUserId,
        conversation_id: activeConversationId || 'pending',
        role: 'user',
        content: finalText,
        attachments: attachedNow,
        sources: [],
        tool_events: [],
        created_at: new Date().toISOString(),
      };
      const optimisticAsst: Message = {
        id: tempAsstId,
        conversation_id: activeConversationId || 'pending',
        role: 'assistant',
        content: '',
        attachments: [],
        sources: [],
        tool_events: [],
        created_at: new Date().toISOString(),
        streaming: true,
      };

      setMessages((prev) => [...prev, optimisticUser, optimisticAsst]);

      const ctrl = new AbortController();
      abortRef.current = ctrl;

      let accumulated = '';
      let latestSources: WebSource[] = [];
      let latestTools: ToolEvent[] = [];
      let latestSuggestions: MemorySuggestion[] = [];

      try {
        await streamChat(
          {
            conversation_id: activeConversationId,
            message: finalText,
            file_ids: attachedNow.map((a) => a.id),
            use_web_search: opts?.forceSearch ?? webSearchEnabled,
            use_memory: prefs.memory_enabled,
            voice_mode: Boolean(opts?.voice || activeView === 'voice'),
            language: prefs.voice_language,
            timezone: prefs.timezone,
          },
          {
            onMeta: (data) => {
              setActiveConversationId(data.conversation_id);
              latestSuggestions = (data.memory_suggestions || []) as MemorySuggestion[];
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempUserId ? { ...(data.user_message as Message) } : m
                )
              );
            },
            onStatus: (s) => {
              setStreamStatus(s.detail || 'Thinking…');
            },
            onToolCall: (tc) => {
              setStreamStatus(`Using ${formatToolLabel({ name: tc.name, args: tc.args })}…`);
              latestTools = [...latestTools, { name: tc.name, args: tc.args }];
              setMessages((prev) =>
                prev.map((m) => (m.id === tempAsstId ? { ...m, tool_events: latestTools } : m))
              );
            },
            onToolResult: (tr) => {
              if (tr.name === 'create_task' || tr.name === 'create_reminder') {
                void refreshProductivity();
              }
              if (tr.name === 'save_memory') {
                void refreshMemories();
              }
            },
            onSources: (srcs) => {
              latestSources = srcs;
              setMessages((prev) =>
                prev.map((m) => (m.id === tempAsstId ? { ...m, sources: latestSources } : m))
              );
            },
            onToken: (chunk) => {
              setStreamStatus(null);
              accumulated += chunk;
              setMessages((prev) =>
                prev.map((m) => (m.id === tempAsstId ? { ...m, content: accumulated } : m))
              );
            },
            onError: (msg) => {
              setLastError(msg);
              setStreamStatus(null);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAsstId ? { ...m, error: msg, streaming: false } : m
                )
              );
            },
            onDone: (data) => {
              const saved = data.assistant_message as Message;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAsstId
                    ? { ...saved, memory_suggestions: latestSuggestions, streaming: false }
                    : m
                )
              );
              setStreamStatus(null);
              void refreshConversations(searchQuery);
              if ((opts?.voice || activeView === 'voice') && prefs.auto_speak_in_voice_mode && saved.content) {
                voice.speak(saved.content);
              }
            },
          },
          ctrl.signal
        );
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          const msg = err instanceof Error ? err.message : 'Connection error.';
          setLastError(msg);
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAsstId ? { ...m, error: msg, streaming: false } : m))
          );
        }
      } finally {
        setIsStreaming(false);
        setStreamStatus(null);
        abortRef.current = null;
      }
    },
    [
      input,
      attachments,
      isStreaming,
      activeConversationId,
      webSearchEnabled,
      prefs.memory_enabled,
      prefs.voice_language,
      prefs.timezone,
      prefs.auto_speak_in_voice_mode,
      activeView,
      voice,
      refreshConversations,
      refreshMemories,
      refreshProductivity,
      searchQuery,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = handleSendMessage;
  }, [handleSendMessage]);

  const handleSaveSuggestion = async (s: MemorySuggestion) => {
    const key = `${s.category}:${s.content}`;
    try {
      await api.createMemory({
        content: s.content,
        category: s.category,
        importance: s.importance,
        approved: true,
        source_conversation_id: activeConversationId || undefined,
      });
      setSavedSuggestionKeys((prev) => new Set(prev).add(key));
      void refreshMemories();
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Could not save memory.');
    }
  };

  const handleExportConversation = async (id: string) => {
    try {
      const res = await api.exportConversation(id, 'markdown');
      const blob = new Blob([res.content || ''], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'stella-conversation.md';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Failed to export conversation.');
    }
  };

  const lastAssistantReply = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && messages[i].content) {
        return messages[i].content;
      }
    }
    return '';
  }, [messages]);

  const handleTestNotify = () => {
    const title = 'STELLA Notification Test';
    const body = 'Notifications are active and ready for your scheduled reminders.';
    if (window.stellaDesktop) {
      window.stellaDesktop.notify(title, body);
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  };

  const geminiConfigured = settingsBundle?.keys?.gemini?.configured ?? true;

  return (
    <div
      className="relative flex h-screen w-screen overflow-hidden stella-grain"
      onMouseMove={(e) => {
        if (window.innerWidth > 768) {
          setMousePos({
            x: (e.clientX / window.innerWidth) * 100,
            y: (e.clientY / window.innerHeight) * 100,
          });
        }
      }}
    >
      {/* Ambient mesh & subtle mouse-following illumination */}
      <div className="stella-mesh" aria-hidden="true" />
      <div
        className="fixed inset-0 pointer-events-none z-0 transition-opacity duration-500 hidden md:block"
        style={{
          background: `radial-gradient(560px circle at ${mousePos.x}% ${mousePos.y}%, rgba(139, 92, 246, 0.085), transparent 65%)`,
        }}
        aria-hidden="true"
      />

      {/* Left sidebar */}
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        userName={prefs.user_name}
        searchQuery={searchQuery}
        memoryCount={memories.length}
        pendingTasksCount={tasks.filter((t) => t.status !== 'done').length}
        onSearchChange={setSearchQuery}
        onSelectView={setActiveView}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onRenameConversation={async (id, title) => {
          await api.updateConversation(id, { title });
          void refreshConversations(searchQuery);
        }}
        onPinConversation={async (id, pinned) => {
          await api.updateConversation(id, { pinned });
          void refreshConversations(searchQuery);
        }}
        onDeleteConversation={async (id) => {
          await api.deleteConversation(id);
          if (activeConversationId === id) handleNewChat();
          void refreshConversations(searchQuery);
        }}
        onExportConversation={handleExportConversation}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main content area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 h-full">
        {/* Top bar (also draggable window chrome on Electron) */}
        <header className="h-14 shrink-0 px-3 sm:px-5 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 backdrop-blur-md app-drag-region">
          <div className="flex items-center gap-2 app-no-drag min-w-0">
            <MobileMenuButton onClick={() => setMobileMenuOpen(true)} />
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  backendOffline
                    ? 'bg-rose-400'
                    : orbState === 'listening'
                    ? 'bg-[#38BDF8] animate-pulse'
                    : orbState === 'thinking' || orbState === 'speaking'
                    ? 'bg-[#8B5CF6] animate-pulse'
                    : 'bg-emerald-400'
                }`}
              />
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                {backendOffline
                  ? 'Backend offline'
                  : activeView === 'chat'
                  ? prefs.gemini_model
                  : activeView.charAt(0).toUpperCase() + activeView.slice(1)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 app-no-drag">
            <button
              onClick={() =>
                void handleUpdatePrefs({ theme: prefs.theme === 'light' ? 'dark' : 'light' })
              }
              className="p-2 rounded-xl hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
              title="Toggle theme"
              aria-label="Toggle dark or light theme"
            >
              {prefs.theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {window.stellaDesktop && (
              <div className="flex items-center ml-2 pl-2 border-l border-[var(--border-subtle)] gap-0.5">
                <button
                  onClick={() => window.stellaDesktop?.minimize()}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Minimize window"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => window.stellaDesktop?.maximize()}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-glass-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Maximize window"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => window.stellaDesktop?.close()}
                  className="p-1.5 rounded-lg hover:bg-rose-500/80 text-[var(--text-muted)] hover:text-white transition"
                  aria-label="Close window"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Backend / API Key status banner */}
        {!geminiConfigured && settingsBundle && activeView === 'chat' && (
          <div className="mx-3 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                Google Gemini API key not set. Add <code className="font-mono">GEMINI_API_KEY</code> in{' '}
                <code className="font-mono">backend/.env</code> or Settings to enable live AI responses.
              </span>
            </div>
            <button
              onClick={() => setActiveView('settings')}
              className="shrink-0 px-3 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 font-medium transition"
            >
              Configure
            </button>
          </div>
        )}

        {/* Active view body */}
        <main className="flex-1 min-h-0 flex flex-col">
          {activeView === 'voice' && (
            <VoiceWorkspace
              orbState={orbState}
              orbRenderer={prefs.orb_renderer}
              audioLevel={voice.audioLevel}
              isListening={voice.isListening}
              isSpeaking={voice.isSpeaking}
              isPaused={voice.isPaused}
              sttSupported={voice.sttSupported}
              ttsSupported={voice.ttsSupported}
              transcript={voice.transcript}
              interimTranscript={voice.interimTranscript}
              lastAssistantReply={lastAssistantReply}
              voiceError={voice.error || lastError}
              voiceLanguage={prefs.voice_language}
              voiceRate={prefs.voice_rate}
              voiceName={prefs.voice_name}
              voices={voice.voices}
              onStartListening={() => void voice.startListening()}
              onStopListening={voice.stopListening}
              onStopSpeaking={voice.stopSpeaking}
              onTogglePauseSpeaking={voice.togglePauseSpeaking}
              onUpdateVoicePrefs={(patch) => void handleUpdatePrefs(patch)}
              onBackToChat={() => {
                voice.stopListening();
                setActiveView('chat');
              }}
            />
          )}

          {activeView === 'memory' && (
            <MemoryCenter
              memories={memories}
              memoryEnabled={prefs.memory_enabled}
              onToggleMemoryEnabled={(enabled) => void handleUpdatePrefs({ memory_enabled: enabled })}
              onRefresh={() => void refreshMemories()}
            />
          )}

          {activeView === 'tasks' && (
            <TasksPanel
              tasks={tasks}
              reminders={reminders}
              timezone={prefs.timezone}
              onRefresh={() => void refreshProductivity()}
              onTestNotify={handleTestNotify}
            />
          )}

          {activeView === 'explore' && (
            <ExploreView
              onNavigate={setActiveView}
              onLaunchPrompt={(prompt, enableSearch) => {
                if (enableSearch) setWebSearchEnabled(true);
                setActiveView('chat');
                void handleSendMessage(prompt, { forceSearch: enableSearch });
              }}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              bundle={settingsBundle}
              voices={voice.voices}
              onPreferencesChange={handleUpdatePrefs}
              onRefreshBundle={refreshSettings}
            />
          )}

          {activeView === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto px-3 sm:px-6">
                {messages.length === 0 ? (
                  /* Welcome Dashboard */
                  <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4 }}
                    className="max-w-4xl mx-auto flex flex-col items-center justify-center min-h-full py-8 text-center"
                  >
                    <div className="mb-3">
                      <StellaOrb
                        state={orbState}
                        size={196}
                        audioLevel={voice.audioLevel}
                        rendererMode={prefs.orb_renderer}
                      />
                    </div>
                    <h1 className="font-[var(--font-display)] text-3xl sm:text-4xl font-semibold tracking-tight mb-2">
                      Hello, I&apos;m <span className="stella-gradient-text">Stella.</span>
                    </h1>
                    <p className="text-sm sm:text-base text-[var(--text-muted)] max-w-lg mb-8">
                      Your intelligent companion, ready to help you think, create, and explore.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full text-left">
                      {SUGGESTION_CARDS.map((card) => (
                        <button
                          key={card.title}
                          onClick={() => {
                            if (card.prompt === '__VOICE__') {
                              setActiveView('voice');
                              void voice.startListening();
                            } else {
                              if (card.webSearch) setWebSearchEnabled(true);
                              void handleSendMessage(card.prompt, { forceSearch: card.webSearch });
                            }
                          }}
                          className="glass-card rounded-2xl p-4 flex flex-col gap-2 group hover:-translate-y-0.5 transition text-left"
                        >
                          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-[var(--border-subtle)] flex items-center justify-center">
                            {card.icon}
                          </div>
                          <div>
                            <div className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[#C4B5FD] transition">
                              {card.title}
                            </div>
                            <div className="text-xs text-[var(--text-muted)] mt-0.5">{card.subtitle}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                ) : (
                  /* Active Conversation Thread */
                  <div className="max-w-4xl mx-auto py-6 space-y-6">
                    {messages.map((msg) => (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22 }}
                        className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        {msg.role === 'assistant' && (
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#38BDF8] flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_16px_rgba(139,92,246,0.4)]">
                            <Sparkles className="w-4 h-4 text-white" />
                          </div>
                        )}

                        <div
                          className={`min-w-0 ${
                            msg.role === 'user'
                              ? 'max-w-[85%] sm:max-w-[72%] rounded-2xl rounded-tr-sm px-4 py-3 bg-gradient-to-br from-[#7C3AED]/28 to-[#0EA5E9]/22 border border-[rgba(139,92,246,0.34)]'
                              : 'flex-1 max-w-full'
                          }`}
                        >
                          {/* Attachments preview */}
                          {msg.attachments?.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2.5">
                              {msg.attachments.map((att) =>
                                att.is_image ? (
                                  <img
                                    key={att.id}
                                    src={api.fileRawUrl(att.id)}
                                    alt={att.original_name}
                                    className="max-h-48 rounded-xl border border-[var(--border-subtle)] object-contain bg-black/20"
                                  />
                                ) : (
                                  <div
                                    key={att.id}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-glass-hover)] border border-[var(--border-subtle)] text-xs"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-[#C4B5FD]" />
                                    <span className="truncate max-w-[200px]">{att.original_name}</span>
                                  </div>
                                )
                              )}
                            </div>
                          )}

                          {/* Tool activity chips */}
                          {msg.role === 'assistant' && msg.tool_events?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              {msg.tool_events.map((te, i) => (
                                <span
                                  key={`${te.name}-${i}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[rgba(56,189,248,0.12)] border border-[rgba(56,189,248,0.28)] text-[10.5px] text-[#38BDF8]"
                                >
                                  <Wrench className="w-3 h-3" />
                                  {formatToolLabel(te)}
                                </span>
                              ))}
                            </div>
                          )}

                          {msg.role === 'user' ? (
                            <p className="text-[14.5px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                              {msg.content}
                            </p>
                          ) : msg.error ? (
                            <div className="rounded-xl px-4 py-3 bg-rose-500/12 border border-rose-500/30 text-sm text-rose-200 flex items-start gap-2.5">
                              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                              <div>
                                <div className="font-medium text-rose-300 text-xs mb-0.5">Unable to complete request</div>
                                <div className="text-xs leading-relaxed">{msg.error}</div>
                              </div>
                            </div>
                          ) : msg.content ? (
                            <MarkdownMessage
                              content={msg.content}
                              onExplainCode={(code, lang) =>
                                void handleSendMessage(`Explain this ${lang || ''} code step by step:\n\`\`\`${lang}\n${code}\n\`\`\``)
                              }
                            />
                          ) : (
                            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-1.5">
                              <span className="inline-flex gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] animate-bounce" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#A78BFA] animate-bounce [animation-delay:0.15s]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] animate-bounce [animation-delay:0.3s]" />
                              </span>
                              <span>{streamStatus || 'Thinking…'}</span>
                            </div>
                          )}

                          {/* Web source citations */}
                          {msg.role === 'assistant' && msg.sources?.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {msg.sources.slice(0, 6).map((src, idx) => (
                                <a
                                  key={`${src.url}-${idx}`}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-glass)] border border-[var(--border-subtle)] hover:border-[var(--accent-blue)] text-[11px] text-[var(--text-secondary)] max-w-[260px] transition"
                                >
                                  <ExternalLink className="w-3 h-3 text-[#38BDF8] shrink-0" />
                                  <span className="truncate">{src.title || src.url}</span>
                                </a>
                              ))}
                            </div>
                          )}

                          {/* Consent-based memory suggestion chips */}
                          {msg.role === 'assistant' && msg.memory_suggestions && msg.memory_suggestions.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {msg.memory_suggestions.map((s) => {
                                const key = `${s.category}:${s.content}`;
                                const saved = savedSuggestionKeys.has(key);
                                return (
                                  <button
                                    key={key}
                                    onClick={() => !saved && void handleSaveSuggestion(s)}
                                    disabled={saved}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border transition ${
                                      saved
                                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                        : 'bg-[rgba(139,92,246,0.12)] border-[rgba(139,92,246,0.32)] text-[#C4B5FD] hover:bg-[rgba(139,92,246,0.22)]'
                                    }`}
                                  >
                                    {saved ? <Check className="w-3 h-3" /> : <Brain className="w-3 h-3" />}
                                    <span>{saved ? 'Saved to memory' : `Remember: "${s.content.slice(0, 44)}${s.content.length > 44 ? '…' : ''}"`}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Message actions for assistant */}
                          {msg.role === 'assistant' && msg.content && !msg.streaming && (
                            <div className="flex items-center gap-1 mt-2">
                              <button
                                onClick={() => (voice.isSpeaking ? voice.stopSpeaking() : voice.speak(msg.content))}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[var(--text-muted)] hover:text-[#38BDF8] hover:bg-[var(--bg-glass-hover)] transition"
                                aria-label={voice.isSpeaking ? 'Stop speaking' : 'Read aloud'}
                              >
                                {voice.isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                                <span>{voice.isSpeaking ? 'Stop' : 'Speak'}</span>
                              </button>
                              <button
                                onClick={() => {
                                  const idx = messages.findIndex((m) => m.id === msg.id);
                                  const prevUser = messages.slice(0, idx).reverse().find((m) => m.role === 'user');
                                  if (prevUser) void handleSendMessage(prevUser.content);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[var(--text-muted)] hover:text-[#C4B5FD] hover:bg-[var(--bg-glass-hover)] transition"
                                aria-label="Regenerate response"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Regenerate</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              <ChatComposer
                value={input}
                onChange={setInput}
                onSend={() => void handleSendMessage()}
                onStop={handleStopGeneration}
                isStreaming={isStreaming}
                isListening={voice.isListening}
                onToggleMic={() => (voice.isListening ? voice.stopListening() : void voice.startListening())}
                onOpenVoiceMode={() => {
                  setActiveView('voice');
                  void voice.startListening();
                }}
                webSearchEnabled={webSearchEnabled}
                onToggleWebSearch={() => setWebSearchEnabled((v) => !v)}
                attachments={attachments}
                onAddAttachment={(att) => setAttachments((prev) => [...prev, att])}
                onRemoveAttachment={(id) => {
                  setAttachments((prev) => prev.filter((a) => a.id !== id));
                  void api.deleteFile(id).catch(() => {});
                }}
              />
            </>
          )}
        </main>
      </div>

      {/* Real-time due reminder toast */}
      <AnimatePresence>
        {dueToast && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-20 right-5 z-50 w-80 glass-panel gradient-border rounded-2xl p-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[rgba(56,189,248,0.2)] flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4 text-[#38BDF8]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">Reminder Due</div>
                <div className="text-sm font-medium text-[var(--text-primary)] mt-0.5">{dueToast.title}</div>
                {dueToast.notes && <div className="text-xs text-[var(--text-muted)] mt-0.5">{dueToast.notes}</div>}
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={async () => {
                      await api.updateReminder(dueToast.id, { acknowledged: true });
                      setDueToast(null);
                      void refreshProductivity();
                    }}
                    className="px-3 py-1 rounded-lg bg-[#38BDF8] text-[#080A12] text-xs font-semibold"
                  >
                    Dismiss
                  </button>
                  <button
                    onClick={() => {
                      setDueToast(null);
                      setActiveView('tasks');
                    }}
                    className="px-3 py-1 rounded-lg glass-card text-xs"
                  >
                    View
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
