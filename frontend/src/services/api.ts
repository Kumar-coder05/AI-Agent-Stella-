import type {
  AttachmentMeta,
  Conversation,
  MemoryCategory,
  MemoryItem,
  Preferences,
  ReminderItem,
  SettingsBundle,
  TaskItem,
  WebSource,
} from '../types';

export const API_BASE =
  (typeof window !== 'undefined' &&
    ((window as unknown as { __STELLA_API_BASE__?: string }).__STELLA_API_BASE__ ||
      (window.location.protocol === 'file:' ? 'http://127.0.0.1:8000' : ''))) ||
  '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      detail = data.detail || data.message || detail;
    } catch {
      // ignore non-JSON
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  health: () => request<{ status: string; gemini: { configured: boolean; model: string }; search: { active_provider: string }; max_upload_mb: number }>('/api/health'),

  // Conversations
  listConversations: (search?: string) =>
    request<{ conversations: Conversation[] }>(`/api/conversations${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createConversation: (title?: string) =>
    request<Conversation>('/api/conversations', { method: 'POST', body: JSON.stringify({ title }) }),
  getConversation: (id: string) => request<Conversation>(`/api/conversations/${id}`),
  updateConversation: (id: string, data: { title?: string; pinned?: boolean }) =>
    request<Conversation>(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteConversation: (id: string) => request<{ deleted: boolean }>(`/api/conversations/${id}`, { method: 'DELETE' }),
  exportConversation: (id: string, format: 'markdown' | 'json' = 'markdown') =>
    request<{ filename?: string; content?: string } & Record<string, unknown>>(`/api/conversations/${id}/export?format=${format}`),

  // Memories
  listMemories: (category?: string, search?: string) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (search) params.set('search', search);
    const q = params.toString();
    return request<{ memory_enabled: boolean; memories: MemoryItem[] }>(`/api/memories${q ? `?${q}` : ''}`);
  },
  createMemory: (payload: { content: string; category: MemoryCategory; importance?: number; approved?: boolean; source_conversation_id?: string }) =>
    request<{ memory: MemoryItem; potential_conflicts: MemoryItem[] }>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMemory: (id: string, payload: Partial<Pick<MemoryItem, 'content' | 'category' | 'importance' | 'approved'>>) =>
    request<MemoryItem>(`/api/memories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMemory: (id: string) => request<{ deleted: boolean }>(`/api/memories/${id}`, { method: 'DELETE' }),
  clearMemories: () => request<{ deleted_count: number }>('/api/memories', { method: 'DELETE' }),

  // Tasks
  listTasks: (status?: string) => request<{ tasks: TaskItem[] }>(`/api/tasks${status ? `?status=${status}` : ''}`),
  createTask: (payload: Partial<TaskItem> & { title: string }) =>
    request<TaskItem>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  updateTask: (id: string, payload: Partial<TaskItem>) =>
    request<TaskItem>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteTask: (id: string) => request<{ deleted: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  // Reminders
  listReminders: () => request<{ reminders: ReminderItem[] }>('/api/reminders'),
  createReminder: (payload: { title: string; remind_at: string; timezone: string; recurrence?: string; notes?: string }) =>
    request<ReminderItem>('/api/reminders', { method: 'POST', body: JSON.stringify(payload) }),
  updateReminder: (id: string, payload: Partial<ReminderItem>) =>
    request<ReminderItem>(`/api/reminders/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteReminder: (id: string) => request<{ deleted: boolean }>(`/api/reminders/${id}`, { method: 'DELETE' }),

  // Files
  uploadFile: (file: File, onProgress?: (pct: number) => void): Promise<AttachmentMeta> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/files/upload`);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error('Invalid upload response from server.'));
          }
        } else {
          try {
            const err = JSON.parse(xhr.responseText);
            reject(new Error(err.detail || `Upload failed (${xhr.status})`));
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        }
      };
      xhr.onerror = () => reject(new Error('Network error during file upload.'));
      const form = new FormData();
      form.append('file', file);
      xhr.send(form);
    }),
  deleteFile: (id: string) => request<{ deleted: boolean }>(`/api/files/${id}`, { method: 'DELETE' }),
  fileRawUrl: (id: string) => `${API_BASE}/api/files/${id}/raw`,

  // Search
  webSearch: (query: string, maxResults = 6) =>
    request<{ query: string; provider: string; results: WebSource[]; error: string | null }>('/api/search', {
      method: 'POST',
      body: JSON.stringify({ query, max_results: maxResults }),
    }),

  // Settings
  getSettings: () => request<SettingsBundle>('/api/settings'),
  listLiveModels: () => request<{ models: SettingsBundle['available_models'] }>('/api/settings/models'),
  testGemini: (model?: string) =>
    request<{ ok: boolean; model: string | null; latency_ms: number | null; reply?: string; error: string | null }>(
      '/api/settings/test-gemini',
      { method: 'POST', body: JSON.stringify(model ? { model } : {}) }
    ),
  updatePreferences: (payload: Partial<Preferences>) =>
    request<{ preferences: Preferences }>('/api/settings/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  saveApiKey: (provider: 'gemini' | 'tavily' | 'serper', apiKey: string, persistToEnv = true) =>
    request<{ updated: boolean; provider: string; keys: SettingsBundle['keys'] }>('/api/settings/api-key', {
      method: 'POST',
      body: JSON.stringify({ provider, api_key: apiKey, persist_to_env: persistToEnv }),
    }),
};

export interface StreamHandlers {
  onMeta?: (data: { conversation_id: string; user_message: unknown; nlp_meta: unknown; memory_suggestions: unknown[] }) => void;
  onStatus?: (data: { status: string; detail?: string }) => void;
  onToken?: (text: string) => void;
  onToolCall?: (data: { name: string; args: Record<string, unknown> }) => void;
  onToolResult?: (data: { name: string; result: unknown; sources?: WebSource[] }) => void;
  onSources?: (sources: WebSource[]) => void;
  onError?: (message: string, code?: string) => void;
  onDone?: (data: { conversation_id: string; assistant_message: unknown; memory_suggestions: unknown[] }) => void;
}

export async function streamChat(
  payload: {
    conversation_id?: string | null;
    message: string;
    file_ids?: string[];
    use_web_search?: boolean;
    use_memory?: boolean;
    voice_mode?: boolean;
    language?: string;
    timezone?: string;
  },
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Chat stream failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || msg;
    } catch {
      // ignore
    }
    handlers.onError?.(msg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatch = (rawBlock: string) => {
    const lines = rawBlock.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n'));
      switch (eventName) {
        case 'meta': handlers.onMeta?.(parsed); break;
        case 'status': handlers.onStatus?.(parsed); break;
        case 'token': handlers.onToken?.(parsed.text || ''); break;
        case 'tool_call': handlers.onToolCall?.(parsed); break;
        case 'tool_result': handlers.onToolResult?.(parsed); break;
        case 'sources': handlers.onSources?.(parsed.sources || []); break;
        case 'error': handlers.onError?.(parsed.message || 'Unknown error', parsed.code); break;
        case 'done': handlers.onDone?.(parsed); break;
      }
    } catch {
      // ignore malformed chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx: number;
    while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (block) dispatch(block);
    }
  }
  if (buffer.trim()) dispatch(buffer.trim());
}
