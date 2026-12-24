import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export interface VoiceHookOptions {
  language: string;
  voiceName: string;
  rate: number;
  onFinalTranscript?: (text: string) => void;
}

function stripMarkdownForSpeech(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' (code snippet omitted) ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_>~|]+/g, ' ')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickPreferredFemaleVoice(voices: SpeechSynthesisVoice[], lang: string, preferredName?: string): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const baseLang = (lang || 'en').split('-')[0].toLowerCase();
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  const pool = sameLang.length ? sameLang : voices;
  const femaleHints = ['aria', 'jenny', 'zira', 'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'google uk english female', 'google us english', 'female', 'natural', 'neural', 'sonia', 'libby', 'maya', 'ava', 'serena', 'veena', 'heera'];
  for (const hint of femaleHints) {
    const found = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (found) return found;
  }
  return pool[0] || voices[0];
}

export function useVoice(opts: VoiceHookOptions) {
  const [sttSupported, setSttSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const speakPulseRef = useRef<number | null>(null);
  const onFinalRef = useRef(opts.onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = opts.onFinalTranscript;
  }, [opts.onFinalTranscript]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setSttSupported(!!(window.SpeechRecognition || window.webkitSpeechRecognition));
    const hasTts = 'speechSynthesis' in window;
    setTtsSupported(hasTts);
    if (hasTts) {
      const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
      return () => {
        window.speechSynthesis.onvoiceschanged = null;
      };
    }
  }, []);

  const stopMicLevel = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startMicLevel = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        setAudioLevel(Math.min(1, avg * 2.8));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      setError(`Microphone access unavailable: ${msg}`);
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (speakPulseRef.current !== null) {
      window.clearInterval(speakPulseRef.current);
      speakPulseRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsPaused(false);
    setAudioLevel(0);
  }, []);

  const togglePauseSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      setIsPaused(true);
      setAudioLevel(0);
    }
  }, [ttsSupported]);

  const speak = useCallback(
    (rawText: string, onEnd?: () => void) => {
      if (!ttsSupported) {
        setError('Text-to-speech is not supported in this browser.');
        return;
      }
      const text = stripMarkdownForSpeech(rawText);
      if (!text) return;

      stopSpeaking();
      setError(null);
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = opts.language || 'en-US';
      utter.rate = Math.max(0.5, Math.min(2.0, opts.rate || 1.0));
      utter.pitch = 1.02;

      const selected = pickPreferredFemaleVoice(window.speechSynthesis.getVoices(), utter.lang, opts.voiceName);
      if (selected) utter.voice = selected;

      utter.onstart = () => {
        setIsSpeaking(true);
        setIsPaused(false);
        let phase = 0;
        speakPulseRef.current = window.setInterval(() => {
          phase += 0.32;
          setAudioLevel(0.28 + Math.abs(Math.sin(phase)) * 0.45);
        }, 70);
      };
      utter.onboundary = () => {
        setAudioLevel((prev) => Math.min(1, Math.max(0.45, prev + 0.18)));
      };
      utter.onend = () => {
        if (speakPulseRef.current !== null) {
          window.clearInterval(speakPulseRef.current);
          speakPulseRef.current = null;
        }
        setIsSpeaking(false);
        setIsPaused(false);
        setAudioLevel(0);
        onEnd?.();
      };
      utter.onerror = (ev) => {
        if (speakPulseRef.current !== null) {
          window.clearInterval(speakPulseRef.current);
          speakPulseRef.current = null;
        }
        setIsSpeaking(false);
        setIsPaused(false);
        setAudioLevel(0);
        if (ev.error !== 'interrupted' && ev.error !== 'canceled') {
          setError(`Speech playback error: ${ev.error}`);
        }
      };

      window.speechSynthesis.speak(utter);
    },
    [opts.language, opts.rate, opts.voiceName, stopSpeaking, ttsSupported]
  );

  const stopListening = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setIsListening(false);
    setInterimTranscript('');
    stopMicLevel();
  }, [stopMicLevel]);

  const startListening = useCallback(async () => {
    setError(null);
    if (!sttSupported) {
      setError('Live speech recognition is not supported in this browser. Try Chrome, Edge, or the Stella Desktop app.');
      return;
    }
    // Interrupt Stella if she is speaking
    stopSpeaking();

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = opts.language || 'en-US';
      setTranscript('');
      setInterimTranscript('');

      let finalText = '';

      rec.onstart = () => {
        setIsListening(true);
        void startMicLevel();
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }
        setTranscript(finalText.trim());
        setInterimTranscript(interim.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setError('Microphone permission was denied. Please enable microphone access in your browser or system settings.');
        } else if (ev.error === 'no-speech') {
          setError('No speech detected. Tap the microphone and try again.');
        } else if (ev.error !== 'aborted') {
          setError(`Speech recognition error: ${ev.error}`);
        }
        setIsListening(false);
        stopMicLevel();
      };

      rec.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        stopMicLevel();
        const trimmed = finalText.trim();
        if (trimmed) {
          onFinalRef.current?.(trimmed);
        }
      };

      recRef.current = rec;
      rec.start();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start speech recognition.');
      setIsListening(false);
      stopMicLevel();
    }
  }, [opts.language, startMicLevel, stopMicLevel, stopSpeaking, sttSupported]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    sttSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    isPaused,
    transcript,
    interimTranscript,
    audioLevel,
    error,
    setError,
    voices,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    togglePauseSpeaking,
  };
}
