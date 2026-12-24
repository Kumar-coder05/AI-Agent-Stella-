import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Cpu, KeyRound, Laptop, Loader2, Moon, Palette, RefreshCw, Shield, Sun, Monitor, Volume2, Zap } from 'lucide-react';
import { api } from '../services/api';
import type { ModelOption, Preferences, SettingsBundle } from '../types';

interface SettingsViewProps {
  bundle: SettingsBundle | null;
  voices: SpeechSynthesisVoice[];
  onPreferencesChange: (patch: Partial<Preferences>) => Promise<void>;
  onRefreshBundle: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  bundle,
  voices,
  onPreferencesChange,
  onRefreshBundle,
}) => {
  const prefs = bundle?.preferences;
  const [geminiKey, setGeminiKey] = useState('');
  const [tavilyKey, setTavilyKey] = useState('');
  const [serperKey, setSerperKey] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);
  const [liveModels, setLiveModels] = useState<ModelOption[] | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [desktopPrefs, setDesktopPrefs] = useState<{ launchAtLogin: boolean; minimizeToTray: boolean; globalShortcut: string } | null>(null);

  useEffect(() => {
    if (window.stellaDesktop) {
      window.stellaDesktop.getDesktopPrefs().then(setDesktopPrefs).catch(() => {});
    }
  }, []);

  if (!prefs || !bundle) {
    return (
      <div className="p-8 text-sm text-[var(--text-muted)]">Loading settings…</div>
    );
  }

  const modelOptions = liveModels ?? bundle.available_models;

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setFeedback(null);
    try {
      const res = await api.testGemini(prefs.gemini_model);
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Connected to ${res.model} in ${res.latency_ms} ms (reply: "${res.reply || 'OK'}").`,
        });
      } else {
        setFeedback({ type: 'err', text: res.error || 'Gemini connection test failed.' });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Test request failed.' });
    } finally {
      setTestingGemini(false);
    }
  };

  const handleRefreshModels = async () => {
    setLoadingModels(true);
    setFeedback(null);
    try {
      const res = await api.listLiveModels();
      setLiveModels(res.models);
      setFeedback({ type: 'ok', text: `Loaded ${res.models.length} active Gemini models from your API key.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to refresh models.' });
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSaveKey = async (provider: 'gemini' | 'tavily' | 'serper', value: string) => {
    setSavingKey(provider);
    setFeedback(null);
    try {
      await api.saveApiKey(provider, value.trim(), true);
      if (provider === 'gemini') setGeminiKey('');
      if (provider === 'tavily') setTavilyKey('');
      if (provider === 'serper') setSerperKey('');
      await onRefreshBundle();
      setFeedback({
        type: 'ok',
        text: value.trim()
          ? `${provider.toUpperCase()} API key saved securely to backend/.env (never exposed to browser).`
          : `${provider.toUpperCase()} API key cleared.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save API key.' });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-4xl mx-auto w-full space-y-6 pb-14"
    >
      <div>
        <h1 className="font-[var(--font-display)] text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Configure Stella&apos;s AI engine, voice personality, appearance, privacy, and desktop controls.
        </p>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-xs border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' && <Check className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Profile */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#C4B5FD]" /> Profile &amp; Timezone
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Your name</label>
            <input
              type="text"
              defaultValue={prefs.user_name}
              onBlur={(e) => onPreferencesChange({ user_name: e.target.value.trim() || 'Friend' })}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Timezone (for reminders)</label>
            <input
              type="text"
              defaultValue={prefs.timezone}
              onBlur={(e) => onPreferencesChange({ timezone: e.target.value.trim() || 'UTC' })}
              placeholder="e.g., Asia/Kolkata, America/New_York, UTC"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm"
            />
          </div>
        </div>
      </section>

      {/* AI Engine & Keys */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#38BDF8]" /> Google Gemini AI Engine
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshModels}
              disabled={loadingModels}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium glass-card hover:border-[var(--accent-blue)] disabled:opacity-50"
            >
              {loadingModels ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Refresh Models
            </button>
            <button
              type="button"
              onClick={handleTestGemini}
              disabled={testingGemini}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-white bg-gradient-to-r from-[#7C3AED] to-[#0EA5E9] hover:brightness-110 disabled:opacity-50"
            >
              {testingGemini ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              Test Connection
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Model</label>
            <select
              value={prefs.gemini_model}
              onChange={(e) => onPreferencesChange({ gemini_model: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm"
            >
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.id})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="flex justify-between text-xs text-[var(--text-muted)] mb-1">
              <span>Creativity (Temperature)</span>
              <span className="font-mono text-[#38BDF8]">{prefs.temperature.toFixed(1)}</span>
            </label>
            <input
              type="range"
              min="0"
              max="2"
              step="0.1"
              value={prefs.temperature}
              onChange={(e) => onPreferencesChange({ temperature: parseFloat(e.target.value) })}
              className="w-full accent-[#8B5CF6] mt-2"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">Custom System Instructions (Optional)</label>
          <textarea
            rows={3}
            defaultValue={prefs.system_instructions}
            onBlur={(e) => onPreferencesChange({ system_instructions: e.target.value })}
            placeholder="e.g., Always explain complex topics with a quick analogy first."
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm resize-none"
          />
        </div>

        {/* Backend-only API keys */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
            Backend API Keys (stored strictly on the server — never bundled in frontend)
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={
                  bundle.keys.gemini.configured
                    ? `Gemini configured (${bundle.keys.gemini.hint}) — enter new key to replace`
                    : 'Paste Google Gemini API key (AIza…)'
                }
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono"
              />
              <button
                onClick={() => handleSaveKey('gemini', geminiKey)}
                disabled={savingKey === 'gemini' || !geminiKey.trim()}
                className="px-4 py-2 rounded-xl text-xs font-medium text-white bg-gradient-to-r from-[#7C3AED] to-[#0EA5E9] disabled:opacity-40"
              >
                {savingKey === 'gemini' ? 'Saving…' : 'Save Key'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={tavilyKey}
                onChange={(e) => setTavilyKey(e.target.value)}
                placeholder={
                  bundle.keys.tavily.configured
                    ? `Tavily configured (${bundle.keys.tavily.hint})`
                    : 'Optional: Tavily API key (for enhanced web search)'
                }
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono"
              />
              <button
                onClick={() => handleSaveKey('tavily', tavilyKey)}
                disabled={savingKey === 'tavily' || !tavilyKey.trim()}
                className="px-4 py-2 rounded-xl text-xs font-medium glass-card disabled:opacity-40"
              >
                Save Tavily
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={serperKey}
                onChange={(e) => setSerperKey(e.target.value)}
                placeholder={
                  bundle.keys.serper.configured
                    ? `Serper configured (${bundle.keys.serper.hint})`
                    : 'Optional: Serper API key (alternative web search)'
                }
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono"
              />
              <button
                onClick={() => handleSaveKey('serper', serperKey)}
                disabled={savingKey === 'serper' || !serperKey.trim()}
                className="px-4 py-2 rounded-xl text-xs font-medium glass-card disabled:opacity-40"
              >
                Save Serper
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Active search provider: <span className="text-[#38BDF8] font-medium uppercase">{bundle.search.active_provider}</span> (DuckDuckGo requires no API key).
            </p>
          </div>
        </div>
      </section>

      {/* Appearance & Orb */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#C4B5FD]" /> Appearance &amp; 3D Avatar
        </h2>

        <div className="grid grid-cols-3 gap-2">
          {([
            { id: 'dark', label: 'Dark', icon: <Moon className="w-4 h-4" /> },
            { id: 'light', label: 'Light', icon: <Sun className="w-4 h-4" /> },
            { id: 'system', label: 'System', icon: <Monitor className="w-4 h-4" /> },
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => onPreferencesChange({ theme: t.id })}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-medium border transition ${
                prefs.theme === t.id
                  ? 'bg-[rgba(139,92,246,0.2)] border-[rgba(139,92,246,0.45)] text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">Stella Orb Renderer</label>
          <select
            value={prefs.orb_renderer}
            onChange={(e) => onPreferencesChange({ orb_renderer: e.target.value as Preferences['orb_renderer'] })}
            className="w-full sm:w-72 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
          >
            <option value="auto">Auto (3D WebGL, CSS fallback on low-power)</option>
            <option value="3d">Always 3D Three.js WebGL</option>
            <option value="css">Optimized CSS Orb (Low-power)</option>
          </select>
        </div>
      </section>

      {/* Voice Settings */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-[#38BDF8]" /> Voice &amp; Speech
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Preferred Voice</label>
            <select
              value={prefs.voice_name}
              onChange={(e) => onPreferencesChange({ voice_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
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
            <label className="flex justify-between text-xs text-[var(--text-muted)] mb-1">
              <span>Speaking Speed</span>
              <span className="font-mono text-[#38BDF8]">{prefs.voice_rate.toFixed(1)}×</span>
            </label>
            <input
              type="range"
              min="0.6"
              max="1.8"
              step="0.1"
              value={prefs.voice_rate}
              onChange={(e) => onPreferencesChange({ voice_rate: parseFloat(e.target.value) })}
              className="w-full accent-[#8B5CF6] mt-2"
            />
          </div>
        </div>
        <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.auto_speak_in_voice_mode}
            onChange={(e) => onPreferencesChange({ auto_speak_in_voice_mode: e.target.checked })}
            className="accent-[#8B5CF6]"
          />
          Automatically speak responses aloud during Voice Mode
        </label>
      </section>

      {/* Electron Desktop Controls (only shown in desktop app) */}
      {desktopPrefs && (
        <section className="glass-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Laptop className="w-4 h-4 text-[#C4B5FD]" /> Desktop Application
          </h2>
          <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={desktopPrefs.launchAtLogin}
              onChange={async (e) => {
                const updated = await window.stellaDesktop?.setDesktopPrefs({ launchAtLogin: e.target.checked });
                if (updated) setDesktopPrefs(updated);
              }}
              className="accent-[#8B5CF6]"
            />
            Launch Stella automatically on system startup
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={desktopPrefs.minimizeToTray}
              onChange={async (e) => {
                const updated = await window.stellaDesktop?.setDesktopPrefs({ minimizeToTray: e.target.checked });
                if (updated) setDesktopPrefs(updated);
              }}
              className="accent-[#8B5CF6]"
            />
            Minimize to system tray when closing the window
          </label>
          <p className="text-[11px] text-[var(--text-muted)]">
            Global quick-summon shortcut: <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">{desktopPrefs.globalShortcut}</kbd>
          </p>
        </section>
      )}
    </motion.div>
  );
};
