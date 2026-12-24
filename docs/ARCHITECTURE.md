# STELLA Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Shared Frontend (React + TS + Vite)"]
    UI["Glassmorphic UI & Bento Hub"]
    Orb["3D Three.js Orb / CSS Fallback"]
    Voice["useVoice (STT / TTS / AnalyserNode)"]
    API["REST + SSE Client"]
  end

  subgraph Desktop["Electron Shell (Optional)"]
    Main["main.js (Tray, Notifications, Shortcuts)"]
    Preload["preload.js (contextIsolation)"]
  end

  subgraph Backend["FastAPI Backend"]
    MW["CORS + Security Headers + Rate Limiter"]
    NLP["Local NLP (Intent, Entities, Context Refs)"]
    Mem["Memory Manager (Consent & Privacy Filter)"]
    Docs["Safe Document & Image Parser"]
    Search["Web Search (Tavily / Serper / DDGS)"]
    Sched["Asyncio Reminder Scheduler (SSE Push)"]
    Tools["Safe Tool Executor (AST Calc, CRUD, Search)"]
    Gemini["google-genai SDK (Multi-turn + Function Calling)"]
    DB[("SQLite WAL")]
  end

  Desktop --> Client
  Client --> MW
  MW --> NLP
  MW --> Mem
  MW --> Docs
  MW --> Sched
  MW --> Gemini
  Gemini <--> Tools
  Tools --> Search
  Tools --> DB
  Tools --> Mem
  Mem --> DB
  Docs --> DB
  Sched --> DB
```

## Security Model
1. **Secret Isolation**: `GEMINI_API_KEY`, `TAVILY_API_KEY`, and `SERPER_API_KEY` reside strictly in backend memory / `backend/.env`. The frontend only receives masked hints (e.g., `AIza••••1234`).
2. **Untrusted Data Framing**: Extracted file contents, image OCR text, and web search snippets are explicitly delimited as untrusted data blocks in prompts.
3. **No Arbitrary Code Execution**: Math expressions use a strict Python `ast` allow-list (`safe_calculate`). Uploaded files are parsed passively and served with `X-Content-Type-Options: nosniff`.
4. **SSRF Protection**: `fetch_webpage_text` blocks private, loopback, multicast, and reserved IP ranges before and after redirects.
5. **Memory Privacy Guard**: Regular expressions block silent storage of API keys, passwords, passcodes, payment cards, private keys, and SSNs.
