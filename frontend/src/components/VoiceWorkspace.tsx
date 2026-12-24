import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Mic, MicOff, Pause, Play, Square, Volume2 } from 'lucide-react';
import { StellaOrb } from './orb/StellaOrb';
import type { OrbState } from '../types';

interface VoiceWorkspaceProps {
  orbState: OrbState;
  orbRenderer: 'auto' | '3d' | 'css';
  audioLevel: number;
  isListening: boolean;
  isSpeaking: boolean;
  isPaused: boolean;
  sttSupported: boolean;
  ttsSupported: boolean;
  transcript: string;
  interimTranscript: string;
  lastAssistantReply: string;
  voiceError: string | null;
  voiceLanguage: string;
  voiceRate: number;
  voiceName: string;
  voices: SpeechSynthesisVoice[];
  onStartListening: () => void;
  onStopListening: () => void;
  onStopSpeaking: () => void;
  onTogglePauseSpeaking: () => void;
  onUpdateVoicePrefs: (patch: { voice_language?: string; voice_rate?: number; voice_name?: string }) => void;
  onBackToChat: () => void;
}

const LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'te-IN', label: 'Telugu' },
  { code: 'ta-IN', label: 'Tamil' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'ja-JP', label: 'Japanese' },
  { code: 'ko-KR', label: 'Korean' },
];

export const VoiceWorkspace: React.FC<VoiceWorkspaceProps> = ({
  orbState,
  orbRenderer,
  audioLevel,
  isListening,
  isSpeaking,
  isPaused,
  sttSupported,
  ttsSupported,
  transcript,
  interimTranscript,
  lastAssistantReply,
  voiceError,
  voiceLanguage,
  voiceRate,
  voiceName,
  voices,
  onStartListening,
  onStopListening,
  onStopSpeaking,
  onTogglePauseSpeaking,
  onUpdateVoicePrefs,
  onBackToChat,
}) => {
  const statusLabel = {
    idle: 'Ready when you are',
    listening: 'Listening…',
    thinking: 'Thinking…',
    speaking: 'Speaking…',
    error: 'Needs attention',
  }[orbState];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col h-full w-full overflow-y-auto px-4 sm:px-8 py-6"
    >
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={onBackToChat}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-glass-hover)] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Chat
        </button>
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <span
            className={`w-2 h-2 rounded-full ${
              isListening
                ? 'bg-[#38BDF8] animate-pulse'
                : isSpeaking
                ? 'bg-[#8B5CF6] animate-pulse'
                : orbState === 'error'
                ? 'bg-rose-400'
                : 'bg-emerald-400'
            }`}
          />
          <span>{sttSupported ? 'Live Mic Ready' : 'STT Unsupported in Browser'}</span>
        </div>
      </div>

      {/* Central immersive orb */}
      <div className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full text-center py-4">
        <div className="relative flex items-center justify-center mb-4">
          <StellaOrb state={orbState} size={270} audioLevel={audioLevel} rendererMode={orbRenderer} />
        </div>

        <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-semibold tracking-tight mb-1">
          <span className="stella-gradient-text">{statusLabel}</span>
        </h2>

        {/* Live waveform bars tied to actual audioLevel */}
        <div className="h-9 flex items-center justify-center gap-1.5 my-3" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, idx) => {
            const center = 8.5;
            const weight = 1 - Math.abs(idx - center) / 10;
            const h = isListening || isSpeaking
              ? Math.max(6, Math.min(34, 6 + audioLevel * 32 * weight + (Math.sin(idx * 0.9) * 3 * audioLevel)))
              : 4;
            return (
              <span
                key={idx}
                className="w-1 rounded-full transition-all duration-75"
                style={{
                  height: `${h}px`,
                  background: isListening
                    ? '#38BDF8'
                    : isSpeaking
                    ? 'linear-gradient(to top, #8B5CF6, #38BDF8)'
                    : 'rgba(148,163,184,0.3)',
                }}
              />
            );
          })}
        </div>

        {/* Live transcript & Stella's reply */}
        <div className="w-full min-h-[84px] glass-card rounded-2xl p-4 sm:p-5 text-left space-y-2 mb-5">
          {(transcript || interimTranscript) ? (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#38BDF8] font-semibold mb-0.5">You</div>
              <p className="text-sm text-[var(--text-primary)]">
                {transcript} <span className="text-[var(--text-muted)] italic">{interimTranscript}</span>
              </p>
            </div>
          ) : null}
          {lastAssistantReply ? (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#C4B5FD] font-semibold mb-0.5">Stella</div>
              <p className="text-sm text-[var(--text-secondary)] line-clamp-4">{lastAssistantReply}</p>
            </div>
          ) : !transcript && !interimTranscript ? (
            <p className="text-sm text-[var(--text-muted)] text-center py-3">
              Tap the microphone below and speak naturally. Stella will listen, think, and respond aloud.
            </p>
          ) : null}
        </div>

        {voiceError && (
          <div className="w-full mb-4 px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
            {voiceError}
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-center gap-4 mb-8">
          <button
            onClick={isListening ? onStopListening : onStartListening}
            className={`w-16 h-16 rounded-full flex items-center justify-center transition transform active:scale-95 ${
              isListening
                ? 'bg-[#38BDF8] text-[#080A12] shadow-[0_0_38px_rgba(56,189,248,0.65)]'
                : 'bg-gradient-to-br from-[#8B5CF6] to-[#38BDF8] text-white shadow-[0_0_34px_rgba(139,92,246,0.48)] hover:brightness-110'
            }`}
            aria-label={isListening ? 'Stop listening' : 'Start talking to Stella'}
          >
            {isListening ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
          </button>

          {isSpeaking && (
            <>
              <button
                onClick={onTogglePauseSpeaking}
                className="w-12 h-12 rounded-full glass-card flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--accent-violet)]"
                aria-label={isPaused ? 'Resume speech' : 'Pause speech'}
              >
                {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
              </button>
              <button
                onClick={onStopSpeaking}
                className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300 hover:bg-rose-500/30 transition"
                title="Interrupt Stella"
                aria-label="Interrupt spoken response"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            </>
          )}
        </div>

        {/* Inline voice settings */}
        <div className="w-full glass-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">Language</label>
            <select
              value={voiceLanguage}
              onChange={(e) => onUpdateVoicePrefs({ voice_language: e.target.value })}
              className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Voice {ttsSupported ? `(${voices.length})` : '(Unavailable)'}
            </label>
            <select
              value={voiceName}
              onChange={(e) => onUpdateVoicePrefs({ voice_name: e.target.value })}
              disabled={!ttsSupported}
              className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
            >
              <option value="">Auto (Warm female preferred)</option>
              {voices.map((v) => (
                <option key={`${v.name}-${v.lang}`} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
              <span className="flex items-center gap-1"><Volume2 className="w-3 h-3" /> Speed</span>
              <span className="font-mono text-[#38BDF8]">{voiceRate.toFixed(1)}×</span>
            </label>
            <input
              type="range"
              min="0.6"
              max="1.8"
              step="0.1"
              value={voiceRate}
              onChange={(e) => onUpdateVoicePrefs({ voice_rate: parseFloat(e.target.value) })}
              className="w-full accent-[#8B5CF6] mt-1.5"
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
};
