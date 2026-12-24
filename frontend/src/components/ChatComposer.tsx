import React, { useRef, useState } from 'react';
import {
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Send,
  Square,
  AudioLines,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type { AttachmentMeta } from '../types';

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  isListening: boolean;
  onToggleMic: () => void;
  onOpenVoiceMode: () => void;
  webSearchEnabled: boolean;
  onToggleWebSearch: () => void;
  attachments: AttachmentMeta[];
  onAddAttachment: (att: AttachmentMeta) => void;
  onRemoveAttachment: (id: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ChatComposer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  isListening,
  onToggleMic,
  onOpenVoiceMode,
  webSearchEnabled,
  onToggleWebSearch,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  disabled,
  placeholder = 'Ask Stella anything, attach a file, or speak naturally…',
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [uploading, setUploading] = useState<{ name: string; pct: number }[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    setUploadError(null);
    const files = Array.from(fileList).slice(0, 5);
    for (const file of files) {
      setUploading((prev) => [...prev, { name: file.name, pct: 0 }]);
      try {
        const meta = await api.uploadFile(file, (pct) => {
          setUploading((prev) => prev.map((u) => (u.name === file.name ? { ...u, pct } : u)));
        });
        onAddAttachment(meta);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `Failed to upload ${file.name}`);
      } finally {
        setUploading((prev) => prev.filter((u) => u.name !== file.name));
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const autoResize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  return (
    <div
      className="w-full max-w-4xl mx-auto px-3 sm:px-6 pb-4 pt-2"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.pptx,.json,.py,.js,.ts,.tsx,.java,.c,.cpp,.sql,.html,.css,.xml,.yaml,.yml,.png,.jpg,.jpeg,.webp,.gif"
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {uploadError && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-2">
          <span>{uploadError}</span>
          <button onClick={() => setUploadError(null)} aria-label="Dismiss upload error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main floating glass input shell */}
      <div
        className={`glass-panel gradient-border rounded-2xl transition-all duration-200 ${
          dragActive ? 'ring-2 ring-[#38BDF8] bg-[rgba(56,189,248,0.08)]' : ''
        }`}
      >
        {/* Attached files preview bar */}
        {(attachments.length > 0 || uploading.length > 0) && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl bg-[var(--bg-glass-hover)] border border-[var(--border-subtle)] text-xs max-w-[240px]"
              >
                {att.is_image ? (
                  <img
                    src={api.fileRawUrl(att.id)}
                    alt={att.original_name}
                    className="w-7 h-7 rounded-md object-cover border border-[var(--border-subtle)] shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-md bg-[rgba(139,92,246,0.18)] flex items-center justify-center shrink-0">
                    <FileText className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-[var(--text-primary)]">{att.original_name}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {att.extension.replace('.', '').toUpperCase()} · {formatBytes(att.size_bytes)}
                  </div>
                </div>
                <button
                  onClick={() => onRemoveAttachment(att.id)}
                  className="p-1 rounded-md hover:bg-white/10 text-[var(--text-muted)] hover:text-rose-400 transition"
                  aria-label={`Remove ${att.original_name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            {uploading.map((u) => (
              <div
                key={u.name}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[rgba(56,189,248,0.1)] border border-[rgba(56,189,248,0.28)] text-xs"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
                <span className="truncate max-w-[140px]">{u.name}</span>
                <span className="text-[#38BDF8] font-mono text-[10px]">{u.pct}%</span>
              </div>
            ))}
          </div>
        )}

        {/* Text input */}
        <div className="px-4 pt-3 pb-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              autoResize(e.target);
            }}
            onKeyDown={handleKeyDown}
            placeholder={dragActive ? 'Drop files or images here to analyze…' : placeholder}
            disabled={disabled}
            aria-label="Message Stella"
            className="w-full resize-none bg-transparent text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-relaxed max-h-[180px]"
          />
        </div>

        {/* Bottom action bar */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass-hover)] transition"
              title="Attach document (PDF, DOCX, TXT, CSV, XLSX, PPTX, code)"
              aria-label="Attach file"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass-hover)] transition"
              title="Upload image"
              aria-label="Upload image"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleWebSearch}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition border ${
                webSearchEnabled
                  ? 'bg-[rgba(56,189,248,0.16)] text-[#38BDF8] border-[rgba(56,189,248,0.4)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass-hover)] border-transparent'
              }`}
              title="Toggle live web search"
              aria-pressed={webSearchEnabled}
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMic}
              className={`p-2 rounded-xl transition ${
                isListening
                  ? 'bg-[#38BDF8] text-[#080A12] shadow-[0_0_20px_rgba(56,189,248,0.55)] animate-pulse'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass-hover)]'
              }`}
              title={isListening ? 'Stop listening' : 'Voice dictation'}
              aria-label={isListening ? 'Stop listening' : 'Start voice input'}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenVoiceMode}
              className="p-2 rounded-xl text-[#C4B5FD] hover:bg-[rgba(139,92,246,0.18)] transition"
              title="Open immersive Voice Mode"
              aria-label="Open voice workspace"
            >
              <AudioLines className="w-4 h-4" />
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="flex items-center justify-center w-9 h-9 rounded-xl bg-rose-500/90 hover:bg-rose-500 text-white transition shadow-lg"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={disabled || (!value.trim() && attachments.length === 0)}
                className="flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#38BDF8] text-white disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-110 active:scale-95 transition shadow-[0_4px_18px_rgba(139,92,246,0.38)]"
                title="Send message (Enter)"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-1.5 text-center text-[10.5px] text-[var(--text-muted)]">
        Stella can make mistakes. Verify important details. Press <kbd className="px-1 py-0.5 rounded bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-[9.5px]">Enter</kbd> to send · <kbd className="px-1 py-0.5 rounded bg-[var(--bg-glass)] border border-[var(--border-subtle)] text-[9.5px]">Shift+Enter</kbd> for new line
      </div>
    </div>
  );
};
