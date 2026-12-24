import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import App from '../App';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/settings')) {
        return new Response(
          JSON.stringify({
            preferences: {
              user_name: 'Friend',
              theme: 'dark',
              gemini_model: 'gemini-3.5-flash-lite',
              temperature: 0.7,
              max_output_tokens: 4096,
              system_instructions: '',
              memory_enabled: true,
              auto_suggest_memory: true,
              voice_name: '',
              voice_rate: 1.0,
              voice_language: 'en-US',
              auto_speak_in_voice_mode: true,
              orb_renderer: 'css',
              timezone: 'UTC',
              use_search_grounding: false,
            },
            keys: {
              gemini: { configured: true, hint: 'AIza••••test' },
              tavily: { configured: false, hint: null },
              serper: { configured: false, hint: null },
            },
            allow_runtime_key_update: true,
            available_models: [
              { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', description: '', supports_vision: true, supports_tools: true },
            ],
            search: { active_provider: 'duckduckgo', tavily_configured: false, serper_configured: false, gemini_grounding_enabled: false },
            max_upload_mb: 25,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/conversations')) {
        return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
      }
      if (url.includes('/api/memories')) {
        return new Response(JSON.stringify({ memory_enabled: true, memories: [] }), { status: 200 });
      }
      if (url.includes('/api/tasks')) {
        return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
      }
      if (url.includes('/api/reminders')) {
        return new Response(JSON.stringify({ reminders: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    })
  );
});

describe('STELLA App shell', () => {
  it('renders the welcome dashboard with Stella branding', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText(/gemini-3\.5-flash-lite/i)).toBeInTheDocument());
    expect(screen.getByText(/Hello, I'm/i)).toBeInTheDocument();
    expect(screen.getByText(/Stella\./i)).toBeInTheDocument();
    expect(screen.getByText(/Explain something/i)).toBeInTheDocument();
    expect(screen.getByText(/Start a voice conversation/i)).toBeInTheDocument();
  });

  it('renders accessible composer controls', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText(/gemini-3\.5-flash-lite/i)).toBeInTheDocument());
    expect(screen.getByLabelText('Message Stella')).toBeInTheDocument();
    expect(screen.getByLabelText('Attach file')).toBeInTheDocument();
    expect(screen.getByLabelText('Upload image')).toBeInTheDocument();
    expect(screen.getByLabelText('Start voice input')).toBeInTheDocument();
  });
});
