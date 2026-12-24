import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, Sparkles } from 'lucide-react';

interface CodeBlockProps {
  language: string;
  code: string;
  onExplainCode?: (code: string, language: string) => void;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code, onExplainCode }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[#0b0f1c]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-white/[0.04] border-b border-white/[0.07]">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[#C4B5FD]">
          {language || 'code'}
        </span>
        <div className="flex items-center gap-1.5">
          {onExplainCode && (
            <button
              onClick={() => onExplainCode(code, language)}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[#38BDF8] hover:bg-white/[0.06] transition"
            >
              <Sparkles className="w-3 h-3" />
              Explain
            </button>
          )}
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-white hover:bg-white/[0.06] transition"
            aria-label="Copy code"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto text-[13px]">
        <SyntaxHighlighter
          language={language || 'text'}
          style={oneDark}
          customStyle={{
            margin: 0,
            padding: '1rem',
            background: 'transparent',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.82rem',
            lineHeight: 1.55,
          }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </div>
  );
};

interface MarkdownProps {
  content: string;
  onExplainCode?: (code: string, language: string) => void;
}

export const MarkdownMessage: React.FC<MarkdownProps> = ({ content, onExplainCode }) => {
  return (
    <div className="stella-prose text-[14.5px] text-[var(--text-primary)] break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-([\w+#-]+)/.exec(className || '');
            const raw = String(children).replace(/\n$/, '');
            const isBlock = match || raw.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1] || ''} code={raw} onExplainCode={onExplainCode} />;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
