import React from 'react';
import { motion } from 'framer-motion';
import {
  Brain,
  CalendarClock,
  Code2,
  FileSearch,
  Globe,
  Image as ImageIcon,
  Languages,
  Mic,
  Sparkles,
} from 'lucide-react';
import type { AppView } from '../types';

interface ExploreProps {
  onLaunchPrompt: (prompt: string, enableSearch?: boolean) => void;
  onNavigate: (view: AppView) => void;
}

const CARDS = [
  {
    title: 'Voice Conversation',
    desc: 'Speak naturally with live transcription, audio-reactive orb, and warm spoken replies.',
    icon: <Mic className="w-5 h-5 text-[#38BDF8]" />,
    span: 'md:col-span-2',
    action: { type: 'view' as const, view: 'voice' as AppView },
    cta: 'Open Voice Mode',
  },
  {
    title: 'Live Web Research',
    desc: 'Search current developments, compare documentation, and receive cited source links.',
    icon: <Globe className="w-5 h-5 text-[#38BDF8]" />,
    span: '',
    action: { type: 'prompt' as const, prompt: 'Search the web for the latest major breakthroughs in multimodal AI assistants and summarize with sources.', search: true },
    cta: 'Try Web Search',
  },
  {
    title: 'Coding Assistant',
    desc: 'Debug, refactor, optimize, and explain Python, TypeScript, Java, C++, SQL, and React.',
    icon: <Code2 className="w-5 h-5 text-[#C4B5FD]" />,
    span: '',
    action: { type: 'prompt' as const, prompt: 'Review how to design a thread-safe LRU cache in Python with O(1) operations and clean type hints.' },
    cta: 'Start Coding',
  },
  {
    title: 'Document Intelligence',
    desc: 'Upload PDFs, DOCX, PPTX, Excel workbooks, or CSV files for summaries, tables, and Q&A.',
    icon: <FileSearch className="w-5 h-5 text-[#8B5CF6]" />,
    span: '',
    action: { type: 'prompt' as const, prompt: 'I want to analyze a document. Tell me what formats you support and what insights you can extract.' },
    cta: 'Analyze Files',
  },
  {
    title: 'Vision & Diagrams',
    desc: 'Upload screenshots, charts, notes, or architecture diagrams and ask follow-up questions.',
    icon: <ImageIcon className="w-5 h-5 text-sky-300" />,
    span: '',
    action: { type: 'prompt' as const, prompt: 'Explain what kinds of images, charts, and diagrams you can analyze when I upload them.' },
    cta: 'Explore Vision',
  },
  {
    title: 'Persistent Memory',
    desc: 'Review, edit, pause, or delete the long-term preferences and goals Stella remembers.',
    icon: <Brain className="w-5 h-5 text-[#C4B5FD]" />,
    span: '',
    action: { type: 'view' as const, view: 'memory' as AppView },
    cta: 'Open Memory Center',
  },
  {
    title: 'Task & Reminder Engine',
    desc: 'Create priorities, organize your day, and schedule real background reminders with notifications.',
    icon: <CalendarClock className="w-5 h-5 text-emerald-300" />,
    span: '',
    action: { type: 'view' as const, view: 'tasks' as AppView },
    cta: 'Open Tasks',
  },
  {
    title: 'Multilingual Intelligence',
    desc: 'Translate idioms, draft messages, and converse seamlessly across dozens of languages.',
    icon: <Languages className="w-5 h-5 text-amber-300" />,
    span: 'md:col-span-2',
    action: { type: 'prompt' as const, prompt: 'Translate "Intelligence that feels natural" into Spanish, French, Japanese, Hindi, and Telugu with pronunciation tips.' },
    cta: 'Try Multilingual',
  },
];

export const ExploreView: React.FC<ExploreProps> = ({ onLaunchPrompt, onNavigate }) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-5xl mx-auto w-full"
    >
      <div className="mb-6">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C4B5FD] mb-2">
          <Sparkles className="w-3.5 h-3.5" />
          Capabilities Hub
        </div>
        <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-semibold">
          Explore what <span className="stella-gradient-text">Stella</span> can do
        </h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Real Gemini-powered intelligence connected to live tools, persistent memory, voice, and files.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-8">
        {CARDS.map((card) => (
          <button
            key={card.title}
            onClick={() => {
              if (card.action.type === 'view') onNavigate(card.action.view);
              else onLaunchPrompt(card.action.prompt, card.action.search);
            }}
            className={`glass-card gradient-border rounded-2xl p-5 text-left flex flex-col gap-3 group hover:-translate-y-0.5 transition ${card.span}`}
          >
            <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-[var(--border-subtle)] flex items-center justify-center">
              {card.icon}
            </div>
            <div>
              <h3 className="font-[var(--font-display)] font-semibold text-base text-[var(--text-primary)]">
                {card.title}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">{card.desc}</p>
            </div>
            <div className="mt-auto pt-1 text-xs font-medium text-[#38BDF8] group-hover:translate-x-0.5 transition-transform">
              {card.cta} →
            </div>
          </button>
        ))}
      </div>
    </motion.div>
  );
};
