export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export type AppView =
  | 'chat'
  | 'explore'
  | 'voice'
  | 'memory'
  | 'tasks'
  | 'settings';

export type MemoryCategory =
  | 'preference'
  | 'communication'
  | 'project'
  | 'goal'
  | 'instruction'
  | 'context'
  | 'personal';

export interface AttachmentMeta {
  id: string;
  original_name: string;
  extension: string;
  mime_type: string;
  size_bytes: number;
  is_image: boolean;
  summary_hint: string;
  page_count?: number | null;
  metadata?: Record<string, unknown>;
}

export interface WebSource {
  title: string;
  url: string;
  snippet?: string;
  provider?: string;
}

export interface ToolEvent {
  name: string;
  args: Record<string, unknown>;
  ok?: boolean;
}

export interface MemorySuggestion {
  content: string;
  category: MemoryCategory;
  importance: number;
}

export interface NlpMeta {
  primary_intent: string;
  intents: string[];
  entities: Record<string, string[]>;
  context_references: string[];
  language_hint: string;
  suggests_web_search: boolean;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments: AttachmentMeta[];
  sources: WebSource[];
  tool_events: ToolEvent[];
  nlp_meta?: NlpMeta | null;
  memory_suggestions?: MemorySuggestion[];
  error?: string | null;
  created_at: string;
  streaming?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  pinned: boolean;
  message_count: number;
  created_at: string;
  updated_at: string;
  messages?: Message[];
}

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  importance: number;
  approved: boolean;
  source_conversation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'done';
  category: string;
  due_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  notes: string;
  remind_at: string;
  timezone: string;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  active: boolean;
  triggered_at?: string | null;
  acknowledged: boolean;
  task_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Preferences {
  user_name: string;
  theme: 'dark' | 'light' | 'system';
  gemini_model: string;
  temperature: number;
  max_output_tokens: number;
  system_instructions: string;
  memory_enabled: boolean;
  auto_suggest_memory: boolean;
  voice_name: string;
  voice_rate: number;
  voice_language: string;
  auto_speak_in_voice_mode: boolean;
  orb_renderer: 'auto' | '3d' | 'css';
  timezone: string;
  use_search_grounding: boolean;
}

export interface ModelOption {
  id: string;
  name: string;
  description: string;
  supports_vision: boolean;
  supports_tools: boolean;
}

export interface KeysStatus {
  gemini: { configured: boolean; hint: string | null };
  tavily: { configured: boolean; hint: string | null };
  serper: { configured: boolean; hint: string | null };
}

export interface SettingsBundle {
  preferences: Preferences;
  keys: KeysStatus;
  allow_runtime_key_update: boolean;
  available_models: ModelOption[];
  search: {
    active_provider: string;
    tavily_configured: boolean;
    serper_configured: boolean;
    gemini_grounding_enabled: boolean;
  };
  max_upload_mb: number;
}

export interface StellaDesktopBridge {
  isDesktop: boolean;
  platform: string;
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  notify: (title: string, body: string) => void;
  getDesktopPrefs: () => Promise<{ launchAtLogin: boolean; minimizeToTray: boolean; globalShortcut: string; backendUrl?: string }>;
  setDesktopPrefs: (prefs: Partial<{ launchAtLogin: boolean; minimizeToTray: boolean }>) => Promise<{ launchAtLogin: boolean; minimizeToTray: boolean; globalShortcut: string }>;
  onToggleVoice: (cb: () => void) => () => void;
  onNewChat: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    stellaDesktop?: StellaDesktopBridge;
  }
}
