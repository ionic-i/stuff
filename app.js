(() => {
  'use strict';

  const DB_NAME = 'polli-chat-workspace';
  const DB_VERSION = 1;
  const STORE = 'chats';
  const PREF_KEY = 'polli.preferences.v2';
  const CACHE_KEY = 'polli.models.cache.v2';

  const PRESET_PROMPTS = {
    helpful: 'You are a helpful, accurate AI assistant. Format responses with clean Markdown, syntax-highlighted code blocks, and LaTeX math ($...$ or $$...$$) where helpful.',
    coder: 'You are a senior software engineer. Provide clean, production-ready code with concise explanations and edge-case handling.',
    math: 'You are an expert mathematics tutor. Show step-by-step derivations using inline $...$ and display $$...$$ LaTeX equations.',
    concise: 'Respond concisely and directly with high signal and no filler.'
  };

  const DEFAULT_MODEL_SETTINGS = {
    systemPrompt: '',
    contextLength: 65536,
    maxTokens: 4096,
    temperature: 0.7,
    topP: 1.0,
    frequencyPenalty: 0,
    presencePenalty: 0,
    topK: 0,
    reasoningEffort: '',
    seed: '',
    stop: ''
  };

  const DEFAULT_PREFS = {
    apiKey: '',
    baseUrl: 'https://gen.pollinations.ai',
    clientId: '',
    oauthBudget: 5,
    oauthExpiry: 7,
    authSource: 'manual',
    profile: null,
    mediaUrl: 'https://media.pollinations.ai/upload',
    uploadMode: 'media',
    displayName: 'You',
    theme: 'dark',
    fontSize: 15,
    stream: true,
    katex: true,
    telemetry: true,
    enterToSend: true,
    autoTrim: true,
    selectedModel: 'openai/gpt-5.4-nano',
    settings: {}
  };

  // Verified fallback catalog from Pollinations API docs when offline
  const FALLBACK_MODELS = [
    { id: 'openai/gpt-5.4-nano', publisher: 'OpenAI', description: 'Fast lightweight text model.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'openai/gpt-5.4', publisher: 'OpenAI', description: 'High-capability reasoning and coding model.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'openai/gpt-4o-mini', publisher: 'OpenAI', description: 'Compact multimodal text model.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'openai/gpt-5.3-codex', publisher: 'OpenAI', description: 'Code-focused assistant.', input_modalities: ['text'], output_modalities: ['text'], isFallback: true },
    { id: 'anthropic/claude-sonnet-4.6', publisher: 'Anthropic', description: 'Balanced reasoning, writing, and coding.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'anthropic/claude-opus-4.6', publisher: 'Anthropic', description: 'Deep analysis and complex tasks.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'anthropic/claude-haiku-4.5', publisher: 'Anthropic', description: 'Fast, responsive Claude model.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'google/gemini-3-flash-preview', publisher: 'Google', description: 'Fast multimodal Gemini model.', input_modalities: ['text', 'image', 'video'], output_modalities: ['text'], isFallback: true },
    { id: 'google/gemini-3.1-pro-preview', publisher: 'Google', description: 'Long-context reasoning Gemini model.', input_modalities: ['text', 'image', 'video'], output_modalities: ['text'], isFallback: true },
    { id: 'deepseek/deepseek-v4.1-flash', publisher: 'DeepSeek', description: 'High-speed DeepSeek text model.', input_modalities: ['text'], output_modalities: ['text'], reasoning: true, isFallback: true },
    { id: 'deepseek/deepseek-v4-pro', publisher: 'DeepSeek', description: 'Strong technical reasoning model.', input_modalities: ['text'], output_modalities: ['text'], reasoning: true, isFallback: true },
    { id: 'x-ai/grok-4.20', publisher: 'xAI', description: 'Conversational reasoning model.', input_modalities: ['text', 'image'], output_modalities: ['text'], isFallback: true },
    { id: 'qwen/qwen3-coder-30b-a3b-instruct', publisher: 'Qwen', description: 'Open-weights coding model.', input_modalities: ['text'], output_modalities: ['text'], isFallback: true },
    { id: 'mistralai/mistral-large-3', publisher: 'Mistral', description: 'Flagship Mistral multilingual model.', input_modalities: ['text'], output_modalities: ['text'], isFallback: true },
    { id: 'meta/llama-3.3-70b-instruct', publisher: 'Meta', description: 'Versatile open-weights Llama model.', input_modalities: ['text'], output_modalities: ['text'], isFallback: true },
    { id: 'perplexity/sonar', publisher: 'Perplexity', description: 'Search-grounded text model.', input_modalities: ['text'], output_modalities: ['text'], isFallback: true },
    { id: 'inclusionai/ling-3.0-flash-vl', publisher: 'InclusionAI', description: 'Multimodal model with video input.', input_modalities: ['text', 'image', 'video'], output_modalities: ['text'], isFallback: true }
  ];

  // Safe localStorage
  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      return Object.assign({}, DEFAULT_PREFS, raw && typeof raw === 'object' ? raw : {});
    } catch { return Object.assign({}, DEFAULT_PREFS); }
  }
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(state.prefs)); } catch {}
  }
  function loadModelCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      return Array.isArray(raw) && raw.length ? raw : null;
    } catch { return null; }
  }
  function saveModelCache(models) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(models)); } catch {}
  }

  // IndexedDB for very long chats (with memory fallback)
  let dbPromise = null;
  let memChats = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        if (!window.indexedDB) { resolve(null); return; }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
    return dbPromise;
  }
  async function dbListChats() {
    const db = await openDB();
    if (!db) return memChats || [];
    return new Promise((resolve) => {
      try {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
        req.onsuccess = () => {
          const arr = req.result || [];
          arr.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
          resolve(arr);
        };
        req.onerror = () => resolve([]);
      } catch { resolve([]); }
    });
  }
  async function dbSaveChat(chat) {
    const db = await openDB();
    if (!db) {
      if (!memChats) memChats = [];
      const idx = memChats.findIndex(c => c.id === chat.id);
      if (idx >= 0) memChats[idx] = chat; else memChats.push(chat);
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(chat);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch { resolve(); }
    });
  }
  async function dbDeleteChat(id) {
    const db = await openDB();
    if (!db) { if (memChats) memChats = memChats.filter(c => c.id !== id); return; }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch { resolve(); }
    });
  }
  async function dbClearChats() {
    const db = await openDB();
    if (!db) { memChats = []; return; }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch { resolve(); }
    });
  }

  // State
  const state = {
    prefs: loadPrefs(),
    models: [],
    chats: [],
    activeId: null,
    visibleCount: 80,
    pendingFiles: [],
    busy: false,
    abort: null,
    modelFilter: 'all',
    modelSort: 'cheapest',
    chatQuery: '',
    bannerDismissed: false,
    balanceText: ''
  };

  const $ = (id) => document.getElementById(id);
  const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const estTok = (t) => t ? Math.ceil(String(t).length / 4) : 0;
  const fmtNum = (n) => n == null ? 'Not listed' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n % 1000 === 0 ? 0 : 1)}k` : String(n);
  const fmtBytes = (b) => !b ? '0 B' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`;
  const fmtPerM = (v) => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    if (n === 0) return 'Free';
    const pm = n * 1e6;
    return `${pm < 0.01 ? pm.toFixed(4) : pm.toFixed(2)} pollen / 1M`;
  };
  const icons = (root) => { if (!window.lucide?.createIcons) return; if (root && root instanceof Element) { lucide.createIcons({ nodes: root.querySelectorAll('[data-lucide]') }); } else { lucide.createIcons(); } };

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toastContainer').appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function dialog({ title, message, confirmText = 'Confirm', inputValue = null }) {
    return new Promise((resolve) => {
      $('dialogTitle').textContent = title;
      $('dialogMsg').textContent = message;
      $('dialogOkBtn').textContent = confirmText;
      const inp = $('dialogInput');
      if (inputValue !== null) { inp.classList.remove('hidden'); inp.value = inputValue; }
      else inp.classList.add('hidden');
      $('dialogBackdrop').classList.add('open');
      if (inputValue !== null) setTimeout(() => { inp.focus(); inp.select(); }, 20);

      const close = (val) => {
        $('dialogBackdrop').classList.remove('open');
        $('dialogOkBtn').onclick = null;
        $('dialogCancelBtn').onclick = null;
        inp.onkeydown = null;
        resolve(val);
      };
      $('dialogOkBtn').onclick = () => close(inputValue !== null ? inp.value.trim() : true);
      $('dialogCancelBtn').onclick = () => close(inputValue !== null ? null : false);
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') close(inp.value.trim());
        if (e.key === 'Escape') close(null);
      };
    });
  }

  async function copyText(txt) {
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(txt); return true; } } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }

  // ==================== MARKDOWN + KATEX + CODE BLOCKS ====================
  function setupMarked() {
    if (!window.marked) return;
    const renderer = new marked.Renderer();
    renderer.code = function (tokenOrCode, langArg) {
      const code = typeof tokenOrCode === 'object' ? (tokenOrCode.text || '') : (tokenOrCode || '');
      const lang = (typeof tokenOrCode === 'object' ? tokenOrCode.lang : langArg) || 'text';
      let html = esc(code);
      if (window.hljs && !window.__polliStreaming) {
        try {
          html = hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : hljs.highlightAuto(code).value;
        } catch {}
      } else if (window.hljs && lang && lang !== 'text' && hljs.getLanguage(lang)) {
        try { html = hljs.highlight(code, { language: lang }).value; } catch {}
      }
      const lineHtml = html.split('\n').map(l => `<span class="code-line">${l || ' '}</span>`).join('');
      return `<div class="code-block-wrapper"><div class="code-block-header"><span style="font-family:monospace;text-transform:uppercase;">${esc(lang)}</span><div><button type="button" class="code-lines-btn">Lines</button><button type="button" class="code-wrap-btn">Wrap</button><button type="button" class="code-copy-btn" data-code="${encodeURIComponent(code)}">Copy</button></div></div><pre><code>${lineHtml}</code></pre></div>`;
    };
    const defaultTable = renderer.table ? renderer.table.bind(renderer) : null;
    renderer.table = function (...args) {
      const tblHtml = defaultTable ? defaultTable(...args) : '';
      return `<div class="table-card" data-table-card><div class="table-card-toolbar"><span class="table-meta">Table</span><div class="table-actions"><button type="button" class="tbl-btn tbl-density-btn">Compact</button><button type="button" class="tbl-btn tbl-copy-csv">CSV</button><button type="button" class="tbl-btn tbl-copy-md">MD</button><button type="button" class="tbl-btn tbl-expand-btn">Expand</button></div></div><div class="table-scroll">${tblHtml}</div></div>`;
    };
    renderer.link = function (tokenOrHref, titleArg, textArg) {
      const href = typeof tokenOrHref === 'object' ? (tokenOrHref.href || '') : (tokenOrHref || '');
      const text = typeof tokenOrHref === 'object' ? this.parser.parseInline(tokenOrHref.tokens || []) : (textArg || href);
      const safe = /^(https?:|mailto:|#)/i.test(href) ? href : '#';
      return `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    };
    marked.setOptions({ gfm: true, breaks: true, renderer });
  }

  function renderRich(raw) {
    if (!raw) return '';
    let text = String(raw);
    const thinks = [];
    text = text.replace(/<think>([\s\S]*?)(<\/think>|$)/gi, (_, inner) => {
      if (inner.trim()) thinks.push(inner.trim());
      return '';
    });
    const thinkHtml = thinks.length
      ? `<details class="think-block"><summary>Thinking process (${thinks.length})</summary><div class="think-content">${esc(thinks.join('\n\n'))}</div></details>`
      : '';

    const mathStore = [];
    const codeStore = [];
    if (state.prefs.katex) {
      text = text.replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => { codeStore.push(m); return `%%C${codeStore.length - 1}%%`; });
      const keep = (m) => { mathStore.push(m); return `%%M${mathStore.length - 1}%%`; };
      text = text.replace(/\$\$[\s\S]+?\$\$/g, keep)
        .replace(/\\\[[\s\S]+?\\\]/g, keep)
        .replace(/\\\([\s\S]+?\\\)/g, keep)
        .replace(/(?<!\\)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$/g, keep);
      text = text.replace(/%%C(\d+)%%/g, (_, i) => codeStore[Number(i)] || '');
    }

    let html = window.marked ? marked.parse(text) : `<p>${esc(text).replace(/\n/g, '<br>')}</p>`;
    if (mathStore.length) {
      html = html.replace(/%%M(\d+)%%/g, (_, i) => {
        const exprRaw = mathStore[Number(i)] || '';
        if (!window.katex) return esc(exprRaw);
        try {
          const display = exprRaw.startsWith('$$') || exprRaw.startsWith('\\[');
          const expr = exprRaw.startsWith('$$') ? exprRaw.slice(2, -2) : exprRaw.startsWith('\\[') || exprRaw.startsWith('\\(') ? exprRaw.slice(2, -2) : exprRaw.slice(1, -1);
          return katex.renderToString(expr.trim(), { displayMode: display, throwOnError: false, strict: false });
        } catch { return esc(exprRaw); }
      });
    }
    if (window.DOMPurify) {
      html = DOMPurify.sanitize(html, {
        ADD_ATTR: ['target', 'rel', 'data-code', 'data-table-card', 'aria-hidden', 'xmlns', 'viewBox', 'd', 'fill', 'stroke', 'width', 'height'],
        ADD_TAGS: ['details', 'summary', 'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt', 'mtext', 'annotation', 'svg', 'path', 'line', 'rect', 'g']
      });
    }
    return thinkHtml + html;
  }

  // ==================== MODEL CATALOG & SETTINGS ====================

  function modelPriceScore(m) {
    const p = m.pricing || {};
    const inp = p.promptTextTokens ?? p.prompt_text_tokens;
    const out = p.completionTextTokens ?? p.completion_text_tokens;
    if (inp === undefined && out === undefined) return Number.POSITIVE_INFINITY;
    const total = (Number(inp) || 0) + (Number(out) || 0);
    return Number.isFinite(total) ? total : Number.POSITIVE_INFINITY;
  }
  function isPaidOnly(m) {
    return Boolean(m.paid_only);
  }
  function tierBadgeHtml(m) {
    return isPaidOnly(m)
      ? '<span class="tier-badge paid" title="Requires paid balance">Paid</span>'
      : '<span class="tier-badge free" title="Works with free / Quest balance">Free / Quest</span>';
  }

  function normModel(raw) {
    const id = raw.id || raw.name || '';
    const publisher = raw.publisher || raw.brand || raw.owned_by || (id.includes('/') ? id.split('/')[0] : 'Pollinations');
    return {
      id,
      title: raw.title || raw.name || id,
      publisher,
      brand_url: raw.brand_url || '',
      description: raw.description || '',
      aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
      input_modalities: Array.isArray(raw.input_modalities) ? raw.input_modalities : ['text'],
      output_modalities: Array.isArray(raw.output_modalities) ? raw.output_modalities : ['text'],
      supported_endpoints: Array.isArray(raw.supported_endpoints) ? raw.supported_endpoints : ['/v1/chat/completions'],
      supported_parameters: Array.isArray(raw.supported_parameters) ? raw.supported_parameters : [],
      context_length: raw.context_length || raw.max_context_tokens || null,
      max_output: raw.top_provider?.max_completion_tokens || raw.max_output_tokens || null,
      paid_only: Boolean(raw.paid_only || raw.requires_paid_balance || raw.tier === 'paid'),
      reasoning: Boolean(raw.reasoning || /r1|opus|pro|o1|o3|deepseek-v4/i.test(id)),
      pricing: raw.pricing_default || raw.pricing || null,
      isFallback: Boolean(raw.isFallback)
    };
  }
  function findModel(idOrAlias) {
    return state.models.find(m => m.id === idOrAlias) || state.models.find(m => m.aliases?.includes(idOrAlias)) || null;
  }
  function activeModel() {
    return findModel(state.prefs.selectedModel) || state.models[0] || normModel(FALLBACK_MODELS[0]);
  }
  function modelSettings(modelId) {
    const m = findModel(modelId);
    const key = m ? m.id : modelId;
    const base = Object.assign({}, DEFAULT_MODEL_SETTINGS);
    if (m?.context_length) base.contextLength = Math.min(m.context_length, 131072);
    return Object.assign(base, state.prefs.settings[key] || {});
  }
  function saveModelSettings(modelId, patch) {
    const cur = modelSettings(modelId);
    state.prefs.settings[modelId] = Object.assign({}, cur, patch);
    savePrefs();
    renderModelList();
    updateContextMeter();
  }
  function logoHtml(m) {
    const init = (m.publisher || m.id || 'AI').slice(0, 2).toUpperCase();
    if (m.brand_url) {
      return `<img src="${esc(m.brand_url)}" alt="${esc(m.publisher)}" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'" /><span style="display:none">${esc(init)}</span>`;
    }
    return esc(init);
  }

  async function fetchModels(notifyUser = false) {
    const base = state.prefs.baseUrl.replace(/\/+$/, '');
    const icon = $('refreshIcon');
    if (icon) icon.style.opacity = '0.4';
    let loaded = null;
    for (const url of [`${base}/text/models`, `${base}/v1/models`]) {
      try {
        const res = await fetch(url, { headers: state.prefs.apiKey ? { Authorization: `Bearer ${state.prefs.apiKey}` } : {} });
        if (!res.ok) continue;
        const json = await res.json();
        const arr = Array.isArray(json) ? json : (Array.isArray(json.data) ? json.data : []);
        if (arr.length) {
          loaded = arr.map(normModel).filter(m => m.id && (m.output_modalities.includes('text') || m.supported_endpoints.includes('/v1/chat/completions')));
          break;
        }
      } catch {}
    }
    if (icon) icon.style.opacity = '1';

    if (loaded?.length) {
      state.models = loaded;
      saveModelCache(loaded);
      const match = findModel(state.prefs.selectedModel);
      state.prefs.selectedModel = match ? match.id : loaded[0].id;
      savePrefs();
      if (notifyUser) toast(`Loaded ${loaded.length} live text models`);
    } else {
      if (!state.models.length) state.models = loadModelCache() || FALLBACK_MODELS.map(normModel);
      if (notifyUser) toast('Using cached model catalog (API unreachable)');
    }
    renderModelHeaders();
    renderModelList();
    renderModelOverview();
  }

  function renderModelHeaders() {
    const m = activeModel();
    $('sidebarModelLogo').innerHTML = logoHtml(m);
    $('sidebarModelName').textContent = m.id;
    const caps = [];
    if (m.input_modalities.includes('image')) caps.push('Vision/PDF');
    if (m.input_modalities.includes('video')) caps.push('Video');
    if (m.reasoning) caps.push('Think');
    $('sidebarModelMeta').textContent = `${m.publisher}${caps.length ? ' · ' + caps.join(' · ') : ''}`;
    $('modelCountText').textContent = String(state.models.length);

    $('headerModelLogo').innerHTML = logoHtml(m);
    $('headerModelName').textContent = m.id;
    $('headerModelPublisher').innerHTML = `${esc(m.publisher)}${m.isFallback ? ' (cached)' : ''} ${tierBadgeHtml(m)}`;

    $('modalModelLogo').innerHTML = logoHtml(m);
    $('modalModelTitle').textContent = m.title || m.id;
    $('modalModelId').textContent = m.id;
  }

  function renderModelList() {
    const q = ($('modelSearchInput').value || '').trim().toLowerCase();
    const list = state.models.filter(m => {
      if (state.modelFilter === 'free' && isPaidOnly(m)) return false;
      if (state.modelFilter === 'paid' && !isPaidOnly(m)) return false;
      if (state.modelFilter === 'vision' && !m.input_modalities.includes('image')) return false;
      if (state.modelFilter === 'reasoning' && !m.reasoning) return false;
      if (state.modelFilter === 'video' && !m.input_modalities.includes('video')) return false;
      if (!q) return true;
      return `${m.id} ${m.title} ${m.publisher} ${(m.aliases || []).join(' ')}`.toLowerCase().includes(q);
    });
    if (!list.length) {
      $('modelList').innerHTML = `<div class="empty-history">No models match "${esc(q)}"</div>`;
      return;
    }

    // Sort: Cheapest first (default), Publisher, or Largest context
    const sortMode = state.modelSort || 'cheapest';
    list.sort((a, b) => {
      if (sortMode === 'cheapest') {
        const freeDiff = (isPaidOnly(a) ? 1 : 0) - (isPaidOnly(b) ? 1 : 0);
        if (freeDiff !== 0) return freeDiff;
        const pa = modelPriceScore(a);
        const pb = modelPriceScore(b);
        if (pa !== pb) return pa - pb;
        return a.id.localeCompare(b.id);
      }
      if (sortMode === 'context') {
        return (b.context_length || 0) - (a.context_length || 0) || a.id.localeCompare(b.id);
      }
      return a.publisher.localeCompare(b.publisher) || a.id.localeCompare(b.id);
    });

    const curId = activeModel().id;
    let html = '';
    const renderRow = (m) => {
      const hasCustom = Boolean(state.prefs.settings[m.id]);
      const p = m.pricing || {};
      const priceIn = fmtPerM(p.promptTextTokens ?? p.prompt_text_tokens);
      const priceOut = fmtPerM(p.completionTextTokens ?? p.completion_text_tokens);
      const meta = [m.publisher, m.context_length ? fmtNum(m.context_length) + ' ctx' : '', priceIn ? `${priceIn} in` : '', priceOut ? `${priceOut} out` : ''].filter(Boolean).join(' · ');
      return `<button type="button" class="model-option ${m.id === curId ? 'active' : ''}" data-model-id="${esc(m.id)}">
        <span class="model-logo sm">${logoHtml(m)}</span>
        <span class="model-option-copy">
          <b><span style="overflow:hidden;text-overflow:ellipsis;">${esc(m.id)}</span>${hasCustom ? '<span class="custom-dot" title="Saved custom settings"></span>' : ''}</b>
          <small>${esc(meta || 'Text model')}</small>
        </span>
        ${tierBadgeHtml(m)}
      </button>`;
    };

    if (sortMode === 'publisher') {
      const groups = new Map();
      list.forEach(m => {
        if (!groups.has(m.publisher)) groups.set(m.publisher, []);
        groups.get(m.publisher).push(m);
      });
      for (const [pub, items] of groups.entries()) {
        html += `<div class="model-group-label">${esc(pub)}</div>`;
        items.forEach(m => { html += renderRow(m); });
      }
    } else if (sortMode === 'cheapest') {
      const freeItems = list.filter(m => !isPaidOnly(m));
      const paidItems = list.filter(m => isPaidOnly(m));
      if (freeItems.length) {
        html += `<div class="model-group-label">Free / Quest Eligible · Cheapest First (${freeItems.length})</div>`;
        freeItems.forEach(m => { html += renderRow(m); });
      }
      if (paidItems.length) {
        html += `<div class="model-group-label">Paid Balance Required · Cheapest First (${paidItems.length})</div>`;
        paidItems.forEach(m => { html += renderRow(m); });
      }
    } else {
      list.forEach(m => { html += renderRow(m); });
    }
    $('modelList').innerHTML = html;
    $('modelList').querySelectorAll('.model-option').forEach(btn => {
      btn.onclick = () => {
        const m = findModel(btn.dataset.modelId);
        if (!m) return;
        state.prefs.selectedModel = m.id;
        savePrefs();
        const chat = activeChat();
        if (chat) { chat.model = m.id; chat.updatedAt = Date.now(); dbSaveChat(chat); }
        $('modelPopover').classList.remove('open');
        $('modelDropdownBtn').classList.remove('open');
        renderModelHeaders();
        renderModelList();
        populateTuningForm();
        renderModelOverview();
        updateContextMeter();
        toast(`Selected ${m.id}`);
      };
    });
  }

  function renderModelOverview() {
    const m = activeModel();
    const p = m.pricing || {};
    const rows = [];
    const add = (label, v) => { const f = fmtPerM(v); if (f) rows.push(`<div class="price-row"><span style="color:var(--ink-muted)">${esc(label)}</span><span style="font-family:monospace">${esc(f)} <small style="color:var(--ink-muted)">(${v}/tok)</small></span></div>`); };
    add('Prompt (input)', p.promptTextTokens ?? p.prompt_text_tokens);
    add('Cached prompt', p.promptCachedTokens ?? p.prompt_cached_tokens);
    add('Completion (output)', p.completionTextTokens ?? p.completion_text_tokens);
    add('Reasoning tokens', p.completionReasoningTokens);
    add('Image input', p.promptImageTokens);
    add('Video input', p.promptVideoTokens);

    $('modelTabOverview').innerHTML = `
      <div class="card">
        <div class="card-title">Overview</div>
        <p style="margin:0;font-size:12.5px;color:var(--ink-secondary);line-height:1.5;">${esc(m.description || 'Pollinations text generation model.')}</p>
        <div class="spec-grid">
          <div class="spec-item"><small>Publisher</small><b>${esc(m.publisher)}</b></div>
          <div class="spec-item"><small>Context Window</small><b>${fmtNum(m.context_length)} tokens</b></div>
          <div class="spec-item"><small>Max Output</small><b>${fmtNum(m.max_output)} tokens</b></div>
          <div class="spec-item"><small>Access</small><b>${m.paid_only ? 'Paid balance required' : 'Free / Quest eligible'}</b></div>
        </div>
      </div>
      <div class="card">
        <div class="card-title">Pricing</div>
        ${rows.length ? rows.join('') : '<small style="color:var(--ink-muted)">Connect online and click Refresh in the sidebar model dropdown to load live pricing.</small>'}
      </div>
      <div class="card">
        <div class="card-title">Modalities, Endpoints &amp; Aliases</div>
        <div class="chip-list">${m.input_modalities.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>
        <div class="chip-list">${m.supported_endpoints.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>
        ${m.aliases.length ? `<div class="chip-list">${m.aliases.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : '<small style="color:var(--ink-muted)">No aliases listed</small>'}
      </div>
    `;
  }

  function populateTuningForm() {
    const m = activeModel();
    const s = modelSettings(m.id);
    $('paramSystemPrompt').value = s.systemPrompt || '';
    $('sysPromptTokOut').textContent = `${estTok(s.systemPrompt)} tok`;
    const maxCtx = Math.max(262144, m.context_length || 0);
    $('paramContextLength').max = String(maxCtx);
    $('paramContextLength').value = String(Math.min(s.contextLength, maxCtx));
    $('ctxOut').textContent = Number(s.contextLength).toLocaleString();
    $('ctxNativeHint').textContent = `Native limit: ${m.context_length ? fmtNum(m.context_length) + ' tokens' : 'auto'}`;
    $('paramMaxTokens').value = String(s.maxTokens ?? 4096);
    $('maxTokOut').textContent = Number(s.maxTokens || 0).toLocaleString();
    $('paramTemp').value = String(s.temperature ?? 0.7);
    $('tempOut').textContent = Number(s.temperature ?? 0.7).toFixed(2);
    $('paramTopP').value = String(s.topP ?? 1);
    $('topPOut').textContent = Number(s.topP ?? 1).toFixed(2);
    $('paramFreqPen').value = String(s.frequencyPenalty ?? 0);
    $('freqOut').textContent = Number(s.frequencyPenalty ?? 0).toFixed(1);
    $('paramPresPen').value = String(s.presencePenalty ?? 0);
    $('presOut').textContent = Number(s.presencePenalty ?? 0).toFixed(1);
    $('paramTopK').value = String(s.topK || 0);
    $('paramSeed').value = s.seed || '';
    $('paramReasoning').value = s.reasoningEffort || '';
    $('paramStop').value = s.stop || '';
  }

  // ==================== CHATS & RENDERING ====================
  const activeChat = () => state.chats.find(c => c.id === state.activeId) || null;

  function createChat() {
    if (state.busy) stopGen();
    const chat = { id: uid('chat'), title: 'New chat', model: activeModel().id, createdAt: Date.now(), updatedAt: Date.now(), pinned: false, messages: [] };
    state.chats.unshift(chat);
    state.activeId = chat.id;
    state.visibleCount = 80;
    state.pendingFiles = [];
    dbSaveChat(chat);
    renderPendingFiles();
    renderChatList();
    renderMessages();
    updateContextMeter();
    closeMobileSidebar();
    $('promptInput').focus();
  }

  function groupLabel(ts) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (ts >= today) return 'Today';
    if (ts >= today - 86400000) return 'Yesterday';
    if (ts >= today - 6 * 86400000) return 'Previous 7 Days';
    return 'Older';
  }

  function renderChatList() {
    const q = state.chatQuery.trim().toLowerCase();
    const items = state.chats.filter(c => !q || (c.title || '').toLowerCase().includes(q) || (c.messages || []).some(m => (m.content || '').toLowerCase().includes(q)));
    $('chatCountText').textContent = String(state.chats.length);
    if (!items.length) {
      $('chatList').innerHTML = `<div class="empty-history">${q ? 'No matching chats' : 'Your conversations will appear here.'}</div>`;
      return;
    }
    const groups = new Map();
    const pinned = items.filter(c => c.pinned);
    if (pinned.length) groups.set('Pinned', pinned);
    items.filter(c => !c.pinned).forEach(c => {
      const g = groupLabel(c.updatedAt || c.createdAt || Date.now());
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(c);
    });
    let html = '';
    for (const [label, arr] of groups.entries()) {
      html += `<div><div class="chat-group-title">${esc(label)}</div>`;
      arr.forEach(c => {
        html += `<div class="chat-row ${c.id === state.activeId ? 'active' : ''}" data-chat-id="${esc(c.id)}">
          <span class="chat-row-title">${c.pinned ? '● ' : ''}${esc(c.title || 'New chat')}</span>
          <span class="chat-row-actions">
            <button type="button" class="chat-row-btn" data-act="pin" title="Pin"><i data-lucide="pin" style="width:12px;height:12px;"></i></button>
            <button type="button" class="chat-row-btn" data-act="rename" title="Rename"><i data-lucide="pencil" style="width:12px;height:12px;"></i></button>
            <button type="button" class="chat-row-btn" data-act="delete" title="Delete"><i data-lucide="trash-2" style="width:12px;height:12px;"></i></button>
          </span>
        </div>`;
      });
      html += '</div>';
    }
    $('chatList').innerHTML = html;
    icons($('chatList'));

    $('chatList').querySelectorAll('.chat-row').forEach(row => {
      const id = row.dataset.chatId;
      row.onclick = (e) => {
        if (e.target.closest('button')) return;
        const c = state.chats.find(x => x.id === id);
        if (!c) return;
        if (state.busy) stopGen();
        state.activeId = c.id;
        state.visibleCount = 80;
        const matched = findModel(c.model);
        if (matched) { state.prefs.selectedModel = matched.id; savePrefs(); renderModelHeaders(); }
        renderChatList();
        renderMessages();
        updateContextMeter();
        scrollToBottom(true);
        closeMobileSidebar();
      };
      row.querySelectorAll('.chat-row-btn').forEach(btn => {
        btn.onclick = async (e) => {
          e.stopPropagation();
          const c = state.chats.find(x => x.id === id);
          if (!c) return;
          const act = btn.dataset.act;
          if (act === 'pin') {
            c.pinned = !c.pinned;
            await dbSaveChat(c);
            state.chats.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
            renderChatList();
          } else if (act === 'rename') {
            const name = await dialog({ title: 'Rename chat', message: 'Enter a new title:', inputValue: c.title || '', confirmText: 'Save' });
            if (name) { c.title = name; c.updatedAt = Date.now(); await dbSaveChat(c); renderChatList(); }
          } else if (act === 'delete') {
            const ok = await dialog({ title: 'Delete conversation?', message: `Permanently delete "${c.title}"?`, confirmText: 'Delete' });
            if (ok) {
              await dbDeleteChat(id);
              state.chats = state.chats.filter(x => x.id !== id);
              if (state.activeId === id) { state.activeId = state.chats[0]?.id || null; renderMessages(); updateContextMeter(); }
              renderChatList();
            }
          }
        };
      });
    });
  }

  function calcChatTokens(chat) {
    if (!chat) return 0;
    const s = modelSettings(activeModel().id);
    let total = estTok(s.systemPrompt);
    for (const m of chat.messages || []) {
      total += estTok(m.content) + (m.attachments || []).reduce((sum, a) => sum + (a.text ? estTok(a.text) : 400), 0);
    }
    return total;
  }

  function updateContextMeter() {
    const chat = activeChat();
    const s = modelSettings(activeModel().id);
    const used = calcChatTokens(chat);
    const max = s.contextLength || 65536;
    const pct = Math.min(100, Math.round((used / Math.max(1, max)) * 100));
    $('contextMeterText').textContent = `${fmtNum(used)} / ${fmtNum(max)}`;
    $('contextMeterFill').style.width = `${pct}%`;
    if ($('chatStatsText')) $('chatStatsText').textContent = chat ? `${chat.messages.length} msgs · ~${fmtNum(used)} tok` : '0 msgs';
  }

  function shortFileName(name, max = 22) {
    const raw = String(name || 'image');
    if (raw.length <= max) return raw;
    const dot = raw.lastIndexOf('.');
    const ext = (dot > 0 && raw.length - dot <= 6) ? raw.slice(dot) : '';
    const keep = Math.max(6, max - ext.length - 1);
    return raw.slice(0, keep) + '…' + ext;
  }

  function isImageAtt(a) {
    if (!a) return false;
    if (a.type?.startsWith('image/')) return true;
    if (a.dataUrl?.startsWith('data:image/')) return true;
    return /\.(png|jpe?g|gif|webp|avif|bmp|svg|heic|heif)$/i.test(a.name || a.url || '');
  }

  function renderAttachments(atts) {
    if (!atts?.length) return '';
    return `<div class="att-list">${atts.map((a, idx) => {
      const displaySrc = a.dataUrl || a.url;
      const altSrc = a.dataUrl && a.url ? (displaySrc === a.dataUrl ? a.url : a.dataUrl) : '';
      const openUrl = a.url || a.dataUrl || '';
      if (isImageAtt(a) && displaySrc) {
        return `<button type="button" class="att-img-btn" data-iv-idx="${idx}" data-iv-src="${esc(displaySrc)}" data-iv-open="${esc(openUrl)}" data-iv-name="${esc(shortFileName(a.name || 'Image', 28))}" title="View ${esc(shortFileName(a.name || 'image', 28))}"><img src="${esc(displaySrc)}" data-alt-src="${esc(altSrc)}" alt="${esc(shortFileName(a.name || 'Image', 22))}" /></button>`;
      }
      return `<div class="att-file-chip"><i data-lucide="file-text" style="width:15px;height:15px;flex:none;"></i><span><b title="${esc(a.name || 'File')}">${esc(shortFileName(a.name || 'File', 22))}</b><small>${esc(a.sourceLabel || fmtBytes(a.size))}</small></span></div>`;
    }).join('')}</div>`;
  }

  // ==================== MONOCHROME IMAGE VIEWER ====================
  const ivState = { items: [], index: 0, zoom: 1, x: 0, y: 0, dragging: false, sx: 0, sy: 0 };

  function ivApplyTransform() {
    const img = $('imgViewerImg');
    if (!img) return;
    img.style.transform = `translate3d(${ivState.x}px, ${ivState.y}px, 0) scale(${ivState.zoom})`;
    if ($('imgZoomLabel')) $('imgZoomLabel').textContent = `${Math.round(ivState.zoom * 100)}%`;
  }

  function ivRender() {
    const item = ivState.items[ivState.index];
    if (!item || !$('imgViewerImg')) return;
    ivState.zoom = 1; ivState.x = 0; ivState.y = 0;
    $('imgViewerImg').src = item.src;
    $('imgViewerImg').alt = item.name || 'Image';
    if ($('imgViewerName')) $('imgViewerName').textContent = shortFileName(item.name || 'Image', 30);
    if ($('imgViewerCount')) $('imgViewerCount').textContent = ivState.items.length > 1 ? `${ivState.index + 1} / ${ivState.items.length}` : '';
    const href = item.openUrl || item.src;
    if ($('imgOpenLink')) $('imgOpenLink').href = href;
    if ($('imgDownloadLink')) { $('imgDownloadLink').href = item.src; $('imgDownloadLink').download = item.name || 'image.png'; }
    if ($('imgPrevBtn')) $('imgPrevBtn').classList.toggle('hidden', ivState.items.length <= 1);
    if ($('imgNextBtn')) $('imgNextBtn').classList.toggle('hidden', ivState.items.length <= 1);
    ivApplyTransform();
  }

  function openImageViewer(items, startIndex = 0) {
    if (!items?.length || !$('imgViewerBackdrop')) return;
    ivState.items = items;
    ivState.index = Math.max(0, Math.min(startIndex, items.length - 1));
    ivRender();
    $('imgViewerBackdrop').classList.add('open');
  }

  function closeImageViewer() {
    if ($('imgViewerBackdrop')) $('imgViewerBackdrop').classList.remove('open');
  }

  function initImageViewer() {
    const bd = $('imgViewerBackdrop');
    if (!bd || bd.dataset.init) return;
    bd.dataset.init = '1';
    const zoomBy = (delta) => { ivState.zoom = Math.max(0.5, Math.min(4, +(ivState.zoom + delta).toFixed(2))); if (ivState.zoom <= 1) { ivState.x = 0; ivState.y = 0; } ivApplyTransform(); };
    $('imgCloseBtn').onclick = closeImageViewer;
    $('imgZoomInBtn').onclick = () => zoomBy(0.25);
    $('imgZoomOutBtn').onclick = () => zoomBy(-0.25);
    $('imgResetBtn').onclick = () => { ivState.zoom = 1; ivState.x = 0; ivState.y = 0; ivApplyTransform(); };
    $('imgPrevBtn').onclick = () => { ivState.index = (ivState.index - 1 + ivState.items.length) % ivState.items.length; ivRender(); };
    $('imgNextBtn').onclick = () => { ivState.index = (ivState.index + 1) % ivState.items.length; ivRender(); };
    const stage = $('imgViewerStage');
    stage.onclick = (e) => { if (e.target === stage) closeImageViewer(); };
    stage.ondblclick = () => { ivState.zoom = ivState.zoom > 1 ? 1 : 2; ivState.x = 0; ivState.y = 0; ivApplyTransform(); };
    stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 0.2 : -0.2); }, { passive: false });
    stage.onmousedown = (e) => { if (ivState.zoom <= 1 || e.target !== $('imgViewerImg')) return; ivState.dragging = true; ivState.sx = e.clientX - ivState.x; ivState.sy = e.clientY - ivState.y; stage.classList.add('is-dragging'); };
    window.addEventListener('mousemove', (e) => { if (!ivState.dragging) return; ivState.x = e.clientX - ivState.sx; ivState.y = e.clientY - ivState.sy; ivApplyTransform(); });
    window.addEventListener('mouseup', () => { if (!ivState.dragging) return; ivState.dragging = false; stage.classList.remove('is-dragging'); });
    document.addEventListener('keydown', (e) => {
      if (!bd.classList.contains('open')) return;
      if (e.key === 'Escape') closeImageViewer();
      else if (e.key === 'ArrowLeft' && ivState.items.length > 1) { ivState.index = (ivState.index - 1 + ivState.items.length) % ivState.items.length; ivRender(); }
      else if (e.key === 'ArrowRight' && ivState.items.length > 1) { ivState.index = (ivState.index + 1) % ivState.items.length; ivRender(); }
      else if (e.key === '+' || e.key === '=') zoomBy(0.25);
      else if (e.key === '-') zoomBy(-0.25);
      else if (e.key === '0') { ivState.zoom = 1; ivState.x = 0; ivState.y = 0; ivApplyTransform(); }
    });
  }

  function renderMessages() {
    const col = $('messagesColumn');
    const chat = activeChat();
    if (!chat || !chat.messages.length) {
      col.innerHTML = `<section class="welcome-stage">
        <div class="welcome-eyebrow"><span class="brand-mark sm"><span></span><span></span><span></span><span></span></span> Your monochrome Pollinations workspace</div>
        <h1>What would you<br/><em>like to explore?</em></h1>
        <p class="welcome-sub">Full Markdown, KaTeX math, syntax-highlighted code, Pollinations media upload, and very long IndexedDB conversations.</p>
        <div class="suggestion-grid">
          <button type="button" class="suggestion-card" data-prompt="Derive the quadratic formula step by step using LaTeX math ($$...$$)."><b>Math &amp; KaTeX</b><small>Step-by-step derivations rendered cleanly</small></button>
          <button type="button" class="suggestion-card" data-prompt="Write a clean JavaScript async retry helper with exponential backoff and TypeScript JSDoc."><b>Code Blocks</b><small>Syntax-highlighted code with copy &amp; wrap</small></button>
          <button type="button" class="suggestion-card" data-prompt="Compare REST, GraphQL, and gRPC in a clean Markdown table."><b>Structured Tables</b><small>Full GitHub Flavored Markdown support</small></button>
        </div>
      </section>`;
      col.querySelectorAll('.suggestion-card').forEach(btn => {
        btn.onclick = () => { $('promptInput').value = btn.dataset.prompt; resizePrompt(); send(); };
      });
      return;
    }

    const total = chat.messages.length;
    const start = Math.max(0, total - state.visibleCount);
    let html = '';
    if (start > 0) {
      html += `<div class="load-earlier-wrap"><button id="loadEarlierBtn" type="button" class="load-earlier-btn">Load earlier messages (${start} hidden)</button></div>`;
    }
    for (let i = start; i < total; i++) {
      const m = chat.messages[i];
      if (m.role === 'user') {
        html += `<article class="message user" data-mid="${esc(m.id)}"><div class="user-wrap">${renderAttachments(m.attachments)}${m.content ? `<div class="user-bubble">${esc(m.content)}</div>` : ''}<div class="msg-actions">
          <button type="button" class="msg-action-btn" data-mact="copy" title="Copy"><i data-lucide="copy" style="width:13px;height:13px;"></i></button>
          <button type="button" class="msg-action-btn" data-mact="edit" title="Edit &amp; resend"><i data-lucide="pencil" style="width:13px;height:13px;"></i></button>
          <button type="button" class="msg-action-btn" data-mact="delete" title="Delete"><i data-lucide="trash-2" style="width:13px;height:13px;"></i></button>
        </div></div></article>`;
      } else {
        let tel = '';
        if (state.prefs.telemetry && m.usage && !m.streaming) {
          tel = `<span class="msg-telemetry">${esc([m.model || chat.model, m.usage.prompt_tokens ? `in ${m.usage.prompt_tokens}` : '', m.usage.completion_tokens ? `out ${m.usage.completion_tokens}` : '', m.latencyMs ? `${(m.latencyMs / 1000).toFixed(1)}s` : ''].filter(Boolean).join(' · '))}</span>`;
        }
        html += `<article class="message assistant" data-mid="${esc(m.id)}">
          <div class="assistant-avatar"><span class="brand-mark sm"><span></span><span></span><span></span><span></span></span></div>
          <div class="assistant-body">
            <div class="assistant-model-label">${esc(m.model || chat.model)}</div>
            <div class="markdown-body" id="mb_${esc(m.id)}">${renderRich(m.content)}${m.streaming ? '<span class="streaming-cursor"></span>' : ''}</div>
            ${m.error ? `<div class="msg-error">${esc(m.error)}</div>` : ''}
            <div class="msg-actions">
              <button type="button" class="msg-action-btn" data-mact="copy" title="Copy"><i data-lucide="copy" style="width:13px;height:13px;"></i></button>
              <button type="button" class="msg-action-btn" data-mact="regen" title="Regenerate"><i data-lucide="refresh-cw" style="width:13px;height:13px;"></i></button>
              <button type="button" class="msg-action-btn" data-mact="continue" title="Continue"><i data-lucide="chevrons-right" style="width:13px;height:13px;"></i></button>
              <button type="button" class="msg-action-btn" data-mact="delete" title="Delete"><i data-lucide="trash-2" style="width:13px;height:13px;"></i></button>
              ${tel}
            </div>
          </div>
        </article>`;
      }
    }
    col.innerHTML = html;
    const loadBtn = $('loadEarlierBtn');
    if (loadBtn) {
      loadBtn.onclick = () => {
        const sc = $('messagesScroll');
        const prev = sc.scrollHeight;
        state.visibleCount += 80;
        renderMessages();
        sc.scrollTop = sc.scrollHeight - prev;
      };
    }
    bindMsgActions(col);
    icons(col);
  }

  function tableToMatrix(tbl) {
    const rows = [];
    tbl.querySelectorAll('thead tr, tbody tr').forEach(tr => {
      const cells = Array.from(tr.querySelectorAll('th, td')).map(c => (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim());
      if (cells.length) rows.push(cells);
    });
    return rows;
  }

  function matrixToCsv(rows) {
    return rows.map(r => r.map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\n');
  }

  function matrixToMd(rows) {
    if (!rows.length) return '';
    const escPipe = (v) => v.replace(/\|/g, '\\|');
    const head = '| ' + rows[0].map(escPipe).join(' | ') + ' |';
    const sep = '| ' + rows[0].map(() => '---').join(' | ') + ' |';
    const body = rows.slice(1).map(r => '| ' + r.map(escPipe).join(' | ') + ' |');
    return [head, sep, ...body].join('\n');
  }

  function markNumericCols(tbl) {
    const headCells = Array.from(tbl.querySelectorAll('thead th'));
    const bodyRows = Array.from(tbl.querySelectorAll('tbody tr'));
    if (!headCells.length || !bodyRows.length) return;
    headCells.forEach((th, idx) => {
      let filled = 0, numeric = 0;
      for (const tr of bodyRows) {
        const td = tr.children[idx];
        if (!td) continue;
        const txt = (td.textContent || '').trim();
        if (!txt || txt === '—' || txt === '-') continue;
        filled++;
        if (/^[$€£¥₹+-]?[\d,]+(?:\.\d+)?%?(?:\s?(?:ms|s|k|M|B|GB|MB|KB|TB|tok|x))?$/i.test(txt)) numeric++;
      }
      if (filled > 0 && numeric / filled >= 0.7) {
        th.classList.add('num-col');
        bodyRows.forEach(tr => { if (tr.children[idx]) tr.children[idx].classList.add('num-col'); });
      }
    });
  }

  function enhanceTables(root, allowModal = true) {
    root.querySelectorAll('.table-card').forEach(card => {
      const msgEl = card.closest('.message');
      const isStreaming = Boolean(msgEl && msgEl.querySelector('.streaming-cursor'));
      const tbl = card.querySelector('table');
      if (!tbl) return;

      const matrix = tableToMatrix(tbl);
      const cols = matrix[0] ? matrix[0].length : 0;
      const bodyCount = Math.max(0, matrix.length - (tbl.querySelector('thead') ? 1 : 0));
      const meta = card.querySelector('.table-meta');
      if (meta) meta.textContent = `${cols} col${cols === 1 ? '' : 's'} × ${bodyCount} row${bodyCount === 1 ? '' : 's'}`;

      markNumericCols(tbl);

      const densBtn = card.querySelector('.tbl-density-btn');
      if (densBtn) {
        densBtn.onclick = () => {
          const compact = card.classList.toggle('is-compact');
          densBtn.textContent = compact ? 'Comfortable' : 'Compact';
        };
      }
      const csvBtn = card.querySelector('.tbl-copy-csv');
      if (csvBtn) {
        csvBtn.onclick = async () => {
          const ok = await copyText(matrixToCsv(tableToMatrix(card.querySelector('table') || tbl)));
          toast(ok ? 'Copied table as CSV' : 'Copy failed');
        };
      }
      const mdBtn = card.querySelector('.tbl-copy-md');
      if (mdBtn) {
        mdBtn.onclick = async () => {
          const ok = await copyText(matrixToMd(tableToMatrix(card.querySelector('table') || tbl)));
          toast(ok ? 'Copied table as Markdown' : 'Copy failed');
        };
      }
      const expBtn = card.querySelector('.tbl-expand-btn');
      if (expBtn && allowModal) {
        expBtn.onclick = () => {
          const modalBody = $('tableModalBody');
          const modalTitle = $('tableModalTitle');
          if (!modalBody || !$('tableModalBackdrop')) return;
          if (modalTitle) modalTitle.textContent = `Table (${cols} × ${bodyCount})`;
          const cloneWrap = document.createElement('div');
          cloneWrap.className = 'table-card';
          cloneWrap.innerHTML = `<div class="table-card-toolbar"><span class="table-meta">${cols} cols × ${bodyCount} rows</span><div class="table-actions"><button type="button" class="tbl-btn tbl-density-btn">Compact</button><button type="button" class="tbl-btn tbl-copy-csv">CSV</button><button type="button" class="tbl-btn tbl-copy-md">MD</button></div></div><div class="table-scroll"></div>`;
          const rawClone = tbl.cloneNode(true);
          rawClone.removeAttribute('class');
          cloneWrap.querySelector('.table-scroll').appendChild(rawClone);
          modalBody.innerHTML = '';
          modalBody.appendChild(cloneWrap);
          $('tableModalBackdrop').classList.add('open');
          enhanceTables(modalBody, false);
        };
      }

      if (!isStreaming && !card.dataset.tblReady && bodyCount >= 2) {
        card.dataset.tblReady = '1';
        const tbody = tbl.querySelector('tbody');
        const headCells = Array.from(tbl.querySelectorAll('thead th'));
        // Click-to-sort (numeric-aware)
        headCells.forEach((th, colIdx) => {
          th.classList.add('tbl-sortable');
          th.title = 'Sort by column';
          th.onclick = () => {
            if (!tbody) return;
            const asc = !th.classList.contains('sort-asc');
            headCells.forEach(h => h.classList.remove('sort-asc', 'sort-desc'));
            th.classList.add(asc ? 'sort-asc' : 'sort-desc');
            const rows = Array.from(tbody.querySelectorAll('tr'));
            rows.sort((a, b) => {
              const av = (a.children[colIdx]?.textContent || '').trim();
              const bv = (b.children[colIdx]?.textContent || '').trim();
              const an = Number(av.replace(/[$€£¥₹,%\s]/g, ''));
              const bn = Number(bv.replace(/[$€£¥₹,%\s]/g, ''));
              const cmp = (!Number.isNaN(an) && !Number.isNaN(bn) && av !== '' && bv !== '')
                ? an - bn
                : av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
              return asc ? cmp : -cmp;
            });
            rows.forEach(r => tbody.appendChild(r));
          };
        });
        // Lightweight inline filter input only for 6+ row tables
        const actions = card.querySelector('.table-actions');
        if (tbody && bodyCount >= 6 && actions && !actions.querySelector('.tbl-filter')) {
          const input = document.createElement('input');
          input.type = 'search';
          input.className = 'tbl-filter';
          input.placeholder = 'Filter...';
          input.setAttribute('aria-label', 'Filter table rows');
          input.oninput = () => {
            const q = input.value.trim().toLowerCase();
            tbody.querySelectorAll('tr').forEach(tr => {
              const match = !q || (tr.textContent || '').toLowerCase().includes(q);
              tr.classList.toggle('tbl-hidden', !match);
            });
          };
          actions.prepend(input);
        }
      }
    });
  }

  function bindMsgActions(root) {
    root.querySelectorAll('.code-copy-btn').forEach(btn => {
      btn.onclick = async () => {
        const ok = await copyText(decodeURIComponent(btn.dataset.code || ''));
        btn.textContent = ok ? 'Copied' : 'Error';
        setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
      };
    });
    root.querySelectorAll('.code-lines-btn').forEach(btn => {
      btn.onclick = () => btn.closest('.code-block-wrapper')?.querySelector('pre')?.classList.toggle('show-lines');
    });
    root.querySelectorAll('.code-wrap-btn').forEach(btn => {
      btn.onclick = () => btn.closest('.code-block-wrapper')?.querySelector('pre')?.classList.toggle('wrap-lines');
    });
    root.querySelectorAll('.att-img-btn').forEach(btn => {
      const img = btn.querySelector('img');
      if (img) {
        img.onerror = () => {
          const alt = img.dataset.altSrc;
          if (alt && img.src !== alt) { img.dataset.altSrc = ''; img.src = alt; }
          else {
            const chip = document.createElement('div');
            chip.className = 'att-file-chip';
            chip.innerHTML = `<span><b>${esc(shortFileName(btn.dataset.ivName || 'Image', 20))}</b><small>Preview unavailable</small></span>`;
            btn.replaceWith(chip);
          }
        };
      }
      btn.onclick = () => {
        const list = btn.closest('.att-list');
        const btns = list ? Array.from(list.querySelectorAll('.att-img-btn')) : [btn];
        const items = btns.map(b => ({ src: b.querySelector('img')?.currentSrc || b.dataset.ivSrc, openUrl: b.dataset.ivOpen, name: b.dataset.ivName }));
        openImageViewer(items, Math.max(0, btns.indexOf(btn)));
      };
    });
    root.querySelectorAll('.markdown-body img').forEach(img => {
      img.onclick = () => openImageViewer([{ src: img.currentSrc || img.src, openUrl: img.src, name: img.alt || 'Image' }], 0);
    });
    enhanceTables(root);
    root.querySelectorAll('.msg-action-btn').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.closest('.message')?.dataset.mid;
        const chat = activeChat();
        if (!chat || !id) return;
        const idx = chat.messages.findIndex(x => x.id === id);
        if (idx < 0) return;
        const m = chat.messages[idx];
        const act = btn.dataset.mact;
        if (act === 'copy') { await copyText(m.content || ''); toast('Copied to clipboard'); }
        else if (act === 'delete') { chat.messages.splice(idx, 1); chat.updatedAt = Date.now(); await dbSaveChat(chat); renderMessages(); updateContextMeter(); }
        else if (act === 'edit') {
          const updated = await dialog({ title: 'Edit message', message: 'Update and resend from this point:', inputValue: m.content, confirmText: 'Resend' });
          if (updated !== null && updated.trim()) {
            chat.messages = chat.messages.slice(0, idx);
            await dbSaveChat(chat);
            $('promptInput').value = updated;
            resizePrompt();
            send();
          }
        } else if (act === 'regen' && !state.busy) {
          chat.messages = chat.messages.slice(0, idx);
          await dbSaveChat(chat);
          renderMessages();
          await runCompletion(chat);
        } else if (act === 'continue' && !state.busy) {
          await runCompletion(chat, m);
        }
      };
    });
  }

  // ==================== MEDIA UPLOAD & FILE ATTACHMENTS ====================
  const readDataUrl = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(new Error('Read error')); r.readAsDataURL(file); });
  const readText = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(new Error('Read error')); r.readAsText(file); });

  async function uploadToPollinationsMedia(file) {
    const fd = new FormData();
    fd.append('file', file, file.name);
    const headers = state.prefs.apiKey ? { Authorization: `Bearer ${state.prefs.apiKey}` } : {};
    const res = await fetch(state.prefs.mediaUrl, { method: 'POST', headers, body: fd });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const url = data.url || data.mediaUrl || (data.id ? `https://media.pollinations.ai/${data.id}` : '');
    if (!url) throw new Error('No URL returned');
    return url;
  }

  async function handleFiles(fileList) {
    for (const file of Array.from(fileList || [])) {
      const extMime = (name) => {
        const m = String(name || '').toLowerCase().match(/\.(png|jpe?g|gif|webp|avif|bmp|svg|heic|heif)$/);
        if (!m) return '';
        const e = m[1] === 'jpg' ? 'jpeg' : m[1];
        return `image/${e}`;
      };
      const inferredMime = file.type || extMime(file.name) || 'application/octet-stream';
      const isImg = inferredMime.startsWith('image/');
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const isVid = file.type.startsWith('video/');
      const att = { name: file.name, type: inferredMime, size: file.size, sourceLabel: 'Reading...' };
      let resolveReady;
      att._ready = new Promise(r => { resolveReady = r; });
      state.pendingFiles.push(att);
      renderPendingFiles();
      try {
        if (!isImg && !isPdf && !isVid) {
          att.text = await readText(file);
          att.sourceLabel = `Text · ${fmtBytes(file.size)}`;
        } else {
          let durl = await readDataUrl(file);
          if (isImg && durl.startsWith('data:application/octet-stream;')) durl = durl.replace('data:application/octet-stream;', `data:${inferredMime};`);
          att.dataUrl = durl;
          if (state.prefs.uploadMode === 'media') {
            try {
              att.url = await uploadToPollinationsMedia(file);
              att.sourceLabel = 'media.pollinations.ai';
              toast(`Uploaded ${file.name}`);
            } catch {
              att.sourceLabel = 'Inline base64';
              toast(`Using inline base64 for ${file.name}`);
            }
          } else {
            att.sourceLabel = `Inline base64 · ${fmtBytes(file.size)}`;
          }
        }
      } catch (err) {
        att.sourceLabel = 'Error';
        toast(`Failed to attach ${file.name}`);
      }
      if (resolveReady) resolveReady();
      renderPendingFiles();
    }
  }

  function renderPendingFiles() {
    const box = $('pendingFiles');
    box.classList.toggle('show', state.pendingFiles.length > 0);
    box.innerHTML = state.pendingFiles.map((f, i) => `<div class="pending-file">
      ${isImageAtt(f) && (f.dataUrl || f.url) ? `<img src="${esc(f.dataUrl || f.url)}" alt="" />` : '<i data-lucide="file-text" style="width:15px;height:15px;flex:none;"></i>'}
      <div style="min-width:0;"><span title="${esc(f.name)}">${esc(shortFileName(f.name, 20))}</span><small>${esc(f.sourceLabel)}</small></div>
      <button type="button" data-rm="${i}" aria-label="Remove"><i data-lucide="x" style="width:13px;height:13px;"></i></button>
    </div>`).join('');
    box.querySelectorAll('.pending-file img').forEach((img, idx) => { img.onclick = () => openImageViewer([{ src: img.currentSrc || img.src, openUrl: img.src, name: img.closest('.pending-file')?.querySelector('span')?.getAttribute('title') || img.closest('.pending-file')?.querySelector('span')?.textContent || 'Image' }], 0); });
    box.querySelectorAll('button[data-rm]').forEach(b => {
      b.onclick = () => { state.pendingFiles.splice(Number(b.dataset.rm), 1); renderPendingFiles(); };
    });
    icons();
  }

  // ==================== API REQUEST & STREAMING ====================
  function toApiMsg(m) {
    if (m.role === 'assistant') return { role: 'assistant', content: m.content || '' };
    const atts = m.attachments || [];
    if (!atts.length) return { role: 'user', content: m.content || '' };
    let text = m.content || '';
    const parts = [];
    for (const a of atts) {
      if (a.text !== undefined) text += `\n\n--- ${a.name} ---\n${a.text}`;
      else if (a.type?.startsWith('image/') && (a.url || a.dataUrl)) parts.push({ type: 'image_url', image_url: { url: a.url || a.dataUrl } });
      else if (a.type?.startsWith('video/') && (a.url || a.dataUrl)) parts.push({ type: 'video_url', video_url: { url: a.url || a.dataUrl } });
      else if (a.type === 'application/pdf') {
        if (a.dataUrl) parts.push({ type: 'file', file: { filename: a.name, file_data: a.dataUrl } });
        else if (a.url) text += `\n\n[Attached PDF: ${a.name}](${a.url})`;
      }
    }
    if (!parts.length) return { role: 'user', content: text.trim() };
    parts.unshift({ type: 'text', text: text.trim() || 'Analyze the attached file(s).' });
    return { role: 'user', content: parts };
  }

  function buildContextMessages(chat, s) {
    const out = [];
    if (s.systemPrompt?.trim()) out.push({ role: 'system', content: s.systemPrompt.trim() });
    const raw = chat.messages.filter(m => !m.error);
    if (!state.prefs.autoTrim) return out.concat(raw.map(toApiMsg));
    const budget = Math.max(1024, (s.contextLength || 65536) - Math.min(s.maxTokens || 2048, 16384));
    let used = estTok(s.systemPrompt);
    const kept = [];
    for (let i = raw.length - 1; i >= 0; i--) {
      const m = raw[i];
      const t = estTok(m.content) + (m.attachments || []).reduce((sum, a) => sum + (a.text ? estTok(a.text) : 400), 0) + 8;
      if (kept.length && used + t > budget) break;
      kept.unshift(toApiMsg(m));
      used += t;
    }
    return out.concat(kept);
  }

  async function send() {
    if (state.busy) return;
    const content = $('promptInput').value.trim();
    if (!content && !state.pendingFiles.length) return;
    if (!state.prefs.apiKey.trim()) { $('noKeyBanner').classList.add('show'); toast('Add your Pollinations API key in Settings'); return; }
    let chat = activeChat();
    if (!chat) { createChat(); chat = activeChat(); }
    if (state.pendingFiles.some(a => a._ready)) await Promise.all(state.pendingFiles.map(a => a._ready).filter(Boolean));

    const readyAtts = state.pendingFiles.length ? state.pendingFiles.map(a => ({ name: a.name, type: a.type, size: a.size, sourceLabel: a.sourceLabel, url: a.url, dataUrl: a.dataUrl, text: a.text })) : undefined;
    const userMsg = { id: uid('m'), role: 'user', content, createdAt: Date.now(), attachments: readyAtts };
    if (!chat.messages.length) chat.title = (content || state.pendingFiles[0]?.name || 'New chat').replace(/\s+/g, ' ').slice(0, 52);
    chat.messages.push(userMsg);
    chat.model = activeModel().id;
    chat.updatedAt = Date.now();
    $('promptInput').value = '';
    resizePrompt();
    state.pendingFiles = [];
    renderPendingFiles();
    await dbSaveChat(chat);
    renderChatList();
    renderMessages();
    scrollToBottom(true);
    await runCompletion(chat);
  }

  function stopGen() { if (state.abort) { state.abort.abort(); state.abort = null; } }
  function setBusy(v) {
    state.busy = v;
    $('sendBtn').classList.toggle('hidden', v);
    $('stopBtn').classList.toggle('show', v);
  }

  async function runCompletion(chat, continueMsg = null) {
    const model = activeModel();
    const s = modelSettings(model.id);
    const messages = buildContextMessages(chat, s);
    if (continueMsg) messages.push({ role: 'user', content: 'Continue directly from where you left off without repeating.' });

    const payload = {
      model: model.id,
      messages,
      stream: Boolean(state.prefs.stream),
      temperature: Number(s.temperature ?? 0.7),
      top_p: Number(s.topP ?? 1)
    };
    if (state.prefs.stream) payload.stream_options = { include_usage: true };
    if (Number(s.maxTokens) > 0) payload.max_tokens = Number(s.maxTokens);
    if (Number(s.frequencyPenalty)) payload.frequency_penalty = Number(s.frequencyPenalty);
    if (Number(s.presencePenalty)) payload.presence_penalty = Number(s.presencePenalty);
    if (Number(s.topK) > 0) payload.top_k = Number(s.topK);
    if (s.reasoningEffort) payload.reasoning_effort = s.reasoningEffort;
    if (s.seed !== '' && !Number.isNaN(Number(s.seed))) payload.seed = Number(s.seed);
    if (s.stop?.trim()) payload.stop = s.stop.split(',').map(x => x.trim()).filter(Boolean);

    const assistantMsg = continueMsg || { id: uid('m'), role: 'assistant', content: '', model: model.id, createdAt: Date.now() };
    assistantMsg.streaming = true;
    assistantMsg.error = '';
    if (!continueMsg) chat.messages.push(assistantMsg);
    renderMessages();
    scrollToBottom(true);

    const ctrl = new AbortController();
    state.abort = ctrl;
    setBusy(true);
    const t0 = performance.now();
    let raf = null;
    let lastPaint = 0;
    const paint = () => {
      if (raf) return;
      const delay = Math.max(0, 60 - (performance.now() - lastPaint));
      raf = setTimeout(() => {
        requestAnimationFrame(() => {
          raf = null;
          lastPaint = performance.now();
          const el = $(`mb_${assistantMsg.id}`);
          if (el) {
            window.__polliStreaming = true;
            try { el.innerHTML = renderRich(assistantMsg.content) + '<span class="streaming-cursor"></span>'; }
            finally { window.__polliStreaming = false; }
          }
          if (nearBottom()) scrollToBottom(false);
        });
      }, delay);
    };

    try {
      const res = await fetch(`${state.prefs.baseUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.prefs.apiKey}` },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || err?.message || `HTTP ${res.status}`);
      }
      if (state.prefs.stream && res.body) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        let thinking = false;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            try {
              const ev = JSON.parse(data);
              if (ev.model) assistantMsg.responseModel = ev.model;
              const d = ev.choices?.[0]?.delta;
              if (d?.reasoning_content) {
                if (!thinking) { assistantMsg.content += '<think>'; thinking = true; }
                assistantMsg.content += d.reasoning_content;
                paint();
              }
              if (d?.content) {
                if (thinking) { assistantMsg.content += '</think>\n\n'; thinking = false; }
                assistantMsg.content += d.content;
                paint();
              }
              if (ev.usage) assistantMsg.usage = ev.usage;
            } catch {}
          }
        }
        if (thinking) assistantMsg.content += '</think>';
      } else {
        const json = await res.json();
        if (json.model) assistantMsg.responseModel = json.model;
        const msg = json.choices?.[0]?.message;
        assistantMsg.content += (msg?.reasoning_content ? `<think>${msg.reasoning_content}</think>\n\n` : '') + (msg?.content || '');
        if (json.usage) assistantMsg.usage = json.usage;
      }
      assistantMsg.latencyMs = Math.round(performance.now() - t0);
    } catch (err) {
      if (err.name === 'AbortError') toast('Generation stopped');
      else { assistantMsg.error = err.message || 'Request failed'; toast(assistantMsg.error); }
    } finally {
      if (raf) clearTimeout(raf);
      assistantMsg.streaming = false;
      chat.updatedAt = Date.now();
      await dbSaveChat(chat);
      setBusy(false);
      state.abort = null;
      renderMessages();
      renderChatList();
      updateContextMeter();
    }
  }


  // ==================== POLLINATIONS PAY (OAuth 2.1 + PKCE) ====================
  const ENTER_ORIGIN = 'https://enter.pollinations.ai';
  const PKCE_VERIFIER_KEY = 'polli.oauth.verifier';
  const PKCE_STATE_KEY = 'polli.oauth.state';
  const PKCE_REDIRECT_KEY = 'polli.oauth.redirect';

  function base64UrlEncode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function randomToken(len = 32) {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    return base64UrlEncode(arr);
  }
  async function sha256Base64Url(str) {
    const data = new TextEncoder().encode(str);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return base64UrlEncode(new Uint8Array(digest));
  }
  async function discoverOAuth() {
    try {
      const res = await fetch(`${ENTER_ORIGIN}/.well-known/oauth-authorization-server`);
      if (res.ok) return await res.json();
    } catch {}
    return {
      authorization_endpoint: `${ENTER_ORIGIN}/authorize`,
      token_endpoint: `${ENTER_ORIGIN}/api/oauth/token`,
      userinfo_endpoint: `${ENTER_ORIGIN}/api/device/userinfo`
    };
  }
  function getRedirectUri() {
    return `${window.location.origin}${window.location.pathname}`;
  }
  async function startPollinationsLogin() {
    try {
      if (!window.crypto?.subtle) {
        toast('Web Crypto API required for PKCE login. Use manual key in Settings.');
        return;
      }
      const meta = await discoverOAuth();
      const verifier = randomToken(32);
      const challenge = await sha256Base64Url(verifier);
      const csrfState = randomToken(16);
      const redirectUri = getRedirectUri();
      const clientId = ($('clientIdInput')?.value ?? state.prefs.clientId ?? '').trim();
      const budget = Math.min(10, Math.max(1, Number($('oauthBudgetInput')?.value ?? state.prefs.oauthBudget) || 5));
      const expiry = Math.min(30, Math.max(1, Number($('oauthExpiryInput')?.value ?? state.prefs.oauthExpiry) || 7));

      state.prefs.clientId = clientId;
      state.prefs.oauthBudget = budget;
      state.prefs.oauthExpiry = expiry;
      savePrefs();

      try {
        sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
        sessionStorage.setItem(PKCE_STATE_KEY, csrfState);
        sessionStorage.setItem(PKCE_REDIRECT_KEY, redirectUri);
      } catch {}

      const params = new URLSearchParams({
        response_type: 'code',
        redirect_uri: redirectUri,
        scope: 'profile usage',
        models: 'text',
        budget: String(budget),
        expiry: String(expiry),
        state: csrfState,
        code_challenge: challenge,
        code_challenge_method: 'S256'
      });
      if (clientId) params.set('client_id', clientId);

      const authUrl = `${meta.authorization_endpoint || `${ENTER_ORIGIN}/authorize`}?${params.toString()}`;
      window.location.assign(authUrl);
    } catch (err) {
      toast(`Could not start Pollinations login: ${err.message}`);
    }
  }
  async function handleOAuthCallback() {
    // 1. Check URL fragment fallback (#api_key=sk_...)
    if (window.location.hash && window.location.hash.includes('api_key=')) {
      const hp = new URLSearchParams(window.location.hash.slice(1));
      const key = hp.get('api_key');
      if (key && key.startsWith('sk_')) {
        state.prefs.apiKey = key;
        state.prefs.authSource = 'oauth';
        state.bannerDismissed = false;
        savePrefs();
        window.history.replaceState({}, document.title, getRedirectUri());
        toast('Signed in with Pollinations');
        await fetchUserInfo();
        await checkBalance();
        return;
      }
    }
    // 2. Standard OAuth 2.1 Authorization Code + PKCE callback (?code=...&state=...)
    const qp = new URLSearchParams(window.location.search);
    const code = qp.get('code');
    const returnedState = qp.get('state');
    const oauthErr = qp.get('error');
    if (oauthErr) {
      toast(`Pollinations login cancelled: ${qp.get('error_description') || oauthErr}`);
      window.history.replaceState({}, document.title, getRedirectUri());
      return;
    }
    if (!code) return;

    let verifier = '', expectedState = '', redirectUri = getRedirectUri();
    try {
      verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY) || '';
      expectedState = sessionStorage.getItem(PKCE_STATE_KEY) || '';
      redirectUri = sessionStorage.getItem(PKCE_REDIRECT_KEY) || redirectUri;
      sessionStorage.removeItem(PKCE_VERIFIER_KEY);
      sessionStorage.removeItem(PKCE_STATE_KEY);
      sessionStorage.removeItem(PKCE_REDIRECT_KEY);
    } catch {}
    window.history.replaceState({}, document.title, getRedirectUri());

    if (expectedState && returnedState !== expectedState) {
      toast('Login state mismatch — please try signing in again.');
      return;
    }
    try {
      toast('Completing Pollinations sign-in...');
      const meta = await discoverOAuth();
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier
      });
      if (state.prefs.clientId) body.set('client_id', state.prefs.clientId);
      const res = await fetch(meta.token_endpoint || `${ENTER_ORIGIN}/api/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error_description || errJson.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      const token = data.access_token || data.api_key || '';
      if (!token.startsWith('sk_')) throw new Error('Token exchange did not return a valid sk_ key.');
      state.prefs.apiKey = token;
      state.prefs.authSource = 'oauth';
      state.bannerDismissed = false;
      savePrefs();
      updateAccountUI();
      toast('Signed in with Pollinations');
      await fetchUserInfo();
      await checkBalance();
    } catch (err) {
      toast(`Login exchange failed: ${err.message}`);
    }
  }
  async function fetchUserInfo() {
    if (!state.prefs.apiKey.trim()) return;
    try {
      const res = await fetch(`${ENTER_ORIGIN}/api/device/userinfo`, {
        headers: { Authorization: `Bearer ${state.prefs.apiKey}` }
      });
      if (res.status === 401) {
        state.prefs.profile = null;
        savePrefs();
        updateAccountUI();
        return;
      }
      if (!res.ok) return;
      const info = await res.json();
      state.prefs.profile = {
        name: info.name || info.preferred_username || '',
        username: info.preferred_username || '',
        email: info.email || '',
        picture: info.picture || ''
      };
      if (info.name || info.preferred_username) {
        state.prefs.displayName = info.name || info.preferred_username;
      }
      savePrefs();
      updateAccountUI();
    } catch {}
  }

  // ==================== UI HELPERS ====================
  function nearBottom() { const s = $('messagesScroll'); return s.scrollHeight - s.scrollTop - s.clientHeight < 140; }
  function scrollToBottom(instant) { const s = $('messagesScroll'); s.scrollTo({ top: s.scrollHeight, behavior: instant ? 'auto' : 'smooth' }); }
  function resizePrompt() { const ta = $('promptInput'); ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`; }
  function closeMobileSidebar() { $('sidebar').classList.remove('mobile-open'); $('sidebarBackdrop').classList.remove('open'); }
  function toggleSidebar() {
    if (window.innerWidth <= 768) {
      const open = $('sidebar').classList.toggle('mobile-open');
      $('sidebarBackdrop').classList.toggle('open', open);
    } else {
      $('sidebar').classList.toggle('closed');
    }
  }

  function applyTheme() {
    const t = state.prefs.theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.style.setProperty('--chat-font-size', `${state.prefs.fontSize || 15}px`);
    const icon = $('themeIcon');
    if (icon) icon.setAttribute('data-lucide', t === 'dark' ? 'sun' : 'moon');
    icons();
  }
  function updateAccountUI() {
    const has = Boolean(state.prefs.apiKey.trim());
    const p = state.prefs.profile;
    const labelName = p?.name || p?.username || state.prefs.displayName || 'You';
    $('connectDot').classList.toggle('on', has);
    $('connectLabel').textContent = has ? (p?.username ? `@${p.username}` : 'Pollinations connected') : 'Connect account';
    $('profileName').textContent = labelName;
    if (p?.picture) {
      $('profileAvatar').innerHTML = `<img src="${esc(p.picture)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;filter:grayscale(100%);" />`;
      if ($('oauthAvatar')) $('oauthAvatar').innerHTML = `<img src="${esc(p.picture)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;filter:grayscale(100%);" />`;
    } else {
      const init = labelName.slice(0, 1).toUpperCase();
      $('profileAvatar').textContent = init;
      if ($('oauthAvatar')) $('oauthAvatar').textContent = init;
    }
    $('profileSub').textContent = has ? (state.balanceText || (state.prefs.authSource === 'oauth' ? 'Signed in' : 'Key connected')) : 'Local workspace';
    $('noKeyBanner').classList.toggle('show', !has && !state.bannerDismissed);

    if ($('oauthUserName')) {
      $('oauthUserName').textContent = has ? (p?.name || p?.username || 'Pollinations Account') : 'Not signed in';
      $('oauthUserSub').textContent = has
        ? [p?.username ? `@${p.username}` : '', p?.email || '', state.balanceText || 'Scoped key active'].filter(Boolean).join(' · ')
        : 'Authorize a scoped text key via enter.pollinations.ai';
      $('polliLoginBtn').textContent = has ? 'Reconnect' : 'Connect account';
      $('clearKeyBtn').classList.toggle('hidden', !has);
    }
  }

  async function checkBalance() {
    if (!state.prefs.apiKey.trim()) { $('balanceBox').textContent = 'Save a key first.'; return; }
    $('balanceBox').textContent = 'Checking...';
    try {
      const res = await fetch(`${state.prefs.baseUrl.replace(/\/+$/, '')}/account/balance`, {
        headers: { Authorization: `Bearer ${state.prefs.apiKey}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const bal = data.balance ?? data.pollen ?? data.remaining;
      state.balanceText = typeof bal === 'number' ? `${bal.toFixed(4)} pollen` : 'Connected';
      $('balanceBox').textContent = typeof bal === 'number' ? `${bal.toFixed(4)} pollen available` : JSON.stringify(data, null, 2);
      updateAccountUI();
    } catch (err) {
      $('balanceBox').textContent = `Could not check balance: ${err.message}`;
    }
  }

  function downloadFile(content, filename, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openSettings(tab = 'account') {
    $('apiKeyInput').value = state.prefs.apiKey;
    $('displayNameInput').value = state.prefs.displayName || 'You';
    $('baseUrlInput').value = state.prefs.baseUrl;
    $('mediaUrlInput').value = state.prefs.mediaUrl;
    $('clientIdInput').value = state.prefs.clientId || '';
    $('oauthBudgetInput').value = String(state.prefs.oauthBudget || 5);
    $('oauthExpiryInput').value = String(state.prefs.oauthExpiry || 7);
    $('themeSelect').value = state.prefs.theme;
    $('fontSizeSelect').value = String(state.prefs.fontSize || 15);
    $('settingStream').checked = Boolean(state.prefs.stream);
    $('settingKatex').checked = Boolean(state.prefs.katex);
    $('settingTelemetry').checked = Boolean(state.prefs.telemetry);
    $('settingEnterSend').checked = Boolean(state.prefs.enterToSend);
    $('settingAutoTrim').checked = Boolean(state.prefs.autoTrim);
    const totalMsgs = state.chats.reduce((s, c) => s + (c.messages?.length || 0), 0);
    $('storageStats').textContent = `${state.chats.length} conversations · ${totalMsgs} messages · ${Object.keys(state.prefs.settings).length} customized models`;
    switchSettingsTab(tab);
    $('settingsModalBackdrop').classList.add('open');
    closeMobileSidebar();
  }
  function switchSettingsTab(tab) {
    ['account', 'appearance', 'data'].forEach(t => $(`settingsTab${t[0].toUpperCase() + t.slice(1)}`).classList.toggle('hidden', t !== tab));
    document.querySelectorAll('[data-settings-tab]').forEach(b => b.classList.toggle('active', b.dataset.settingsTab === tab));
  }

  function openModelModal(tab = 'overview') {
    renderModelHeaders();
    renderModelOverview();
    populateTuningForm();
    switchModelTab(tab);
    $('modelModalBackdrop').classList.add('open');
  }
  function switchModelTab(tab) {
    $('modelTabOverview').classList.toggle('hidden', tab !== 'overview');
    $('modelTabTuning').classList.toggle('hidden', tab !== 'tuning');
    document.querySelectorAll('[data-model-tab]').forEach(b => b.classList.toggle('active', b.dataset.modelTab === tab));
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    $('toggleSidebarBtn').onclick = toggleSidebar;
    $('collapseSidebarBtn').onclick = toggleSidebar;
    $('sidebarBackdrop').onclick = closeMobileSidebar;
    $('newChatBtn').onclick = createChat;
    $('brandBtn').onclick = createChat;
    $('connectBtn').onclick = () => { if (state.prefs.apiKey.trim()) openSettings('account'); else startPollinationsLogin(); };
    if ($('bannerLoginBtn')) $('bannerLoginBtn').onclick = startPollinationsLogin;
    if ($('polliLoginBtn')) $('polliLoginBtn').onclick = startPollinationsLogin;
    $('openSettingsBtn').onclick = () => openSettings('account');
    $('menuSettingsBtn').onclick = () => { $('profileMenu').classList.remove('open'); openSettings('account'); };
    $('bannerSettingsBtn').onclick = () => openSettings('account');
    $('dismissBannerBtn').onclick = () => { state.bannerDismissed = true; $('noKeyBanner').classList.remove('show'); };
    $('themeToggleBtn').onclick = () => { state.prefs.theme = state.prefs.theme === 'dark' ? 'light' : 'dark'; savePrefs(); applyTheme(); };

    $('profileBtn').onclick = () => $('profileMenu').classList.toggle('open');
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#profileBtn') && !e.target.closest('#profileMenu')) $('profileMenu').classList.remove('open');
      if (!e.target.closest('#modelDropdownBtn') && !e.target.closest('#modelPopover')) {
        $('modelPopover').classList.remove('open');
        $('modelDropdownBtn').classList.remove('open');
      }
    });

    $('modelDropdownBtn').onclick = () => {
      const open = $('modelPopover').classList.toggle('open');
      $('modelDropdownBtn').classList.toggle('open', open);
      if (open) { renderModelList(); setTimeout(() => $('modelSearchInput').focus(), 20); }
    };
    $('refreshModelsBtn').onclick = () => fetchModels(true);
    $('modelSearchInput').oninput = renderModelList;
    if ($('modelSortSelect')) $('modelSortSelect').onchange = (e) => { state.modelSort = e.target.value; renderModelList(); };
    document.querySelectorAll('#modelFilterPills .filter-pill').forEach(btn => {
      btn.onclick = () => {
        state.modelFilter = btn.dataset.filter;
        document.querySelectorAll('#modelFilterPills .filter-pill').forEach(b => b.classList.toggle('active', b === btn));
        renderModelList();
      };
    });

    $('chatSearchInput').oninput = (e) => { state.chatQuery = e.target.value; renderChatList(); };

    // Model Info Modal
    $('modelInfoBtn').onclick = () => openModelModal('overview');
    $('contextMeterBtn').onclick = () => openModelModal('tuning');
    $('closeModelModalBtn').onclick = () => $('modelModalBackdrop').classList.remove('open');
    $('doneModelBtn').onclick = () => $('modelModalBackdrop').classList.remove('open');
    $('modelModalBackdrop').onclick = (e) => { if (e.target === $('modelModalBackdrop')) $('modelModalBackdrop').classList.remove('open'); };
    document.querySelectorAll('[data-model-tab]').forEach(b => b.onclick = () => switchModelTab(b.dataset.modelTab));

    const saveParam = (patch) => saveModelSettings(activeModel().id, patch);
    $('paramSystemPrompt').oninput = (e) => { $('sysPromptTokOut').textContent = `${estTok(e.target.value)} tok`; saveParam({ systemPrompt: e.target.value }); };
    document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
      const val = PRESET_PROMPTS[b.dataset.preset] || '';
      $('paramSystemPrompt').value = val;
      $('sysPromptTokOut').textContent = `${estTok(val)} tok`;
      saveParam({ systemPrompt: val });
    });
    $('paramContextLength').oninput = (e) => { $('ctxOut').textContent = Number(e.target.value).toLocaleString(); saveParam({ contextLength: Number(e.target.value) }); };
    $('paramMaxTokens').onchange = (e) => { const v = Math.max(0, Number(e.target.value) || 0); $('maxTokOut').textContent = v.toLocaleString(); saveParam({ maxTokens: v }); };
    $('paramTemp').oninput = (e) => { $('tempOut').textContent = Number(e.target.value).toFixed(2); saveParam({ temperature: Number(e.target.value) }); };
    $('paramTopP').oninput = (e) => { $('topPOut').textContent = Number(e.target.value).toFixed(2); saveParam({ topP: Number(e.target.value) }); };
    $('paramFreqPen').oninput = (e) => { $('freqOut').textContent = Number(e.target.value).toFixed(1); saveParam({ frequencyPenalty: Number(e.target.value) }); };
    $('paramPresPen').oninput = (e) => { $('presOut').textContent = Number(e.target.value).toFixed(1); saveParam({ presencePenalty: Number(e.target.value) }); };
    $('paramTopK').onchange = (e) => saveParam({ topK: Number(e.target.value) || 0 });
    $('paramSeed').onchange = (e) => saveParam({ seed: e.target.value.trim() });
    $('paramReasoning').onchange = (e) => saveParam({ reasoningEffort: e.target.value });
    $('paramStop').onchange = (e) => saveParam({ stop: e.target.value });
    $('resetModelBtn').onclick = () => {
      delete state.prefs.settings[activeModel().id];
      savePrefs();
      populateTuningForm();
      renderModelList();
      updateContextMeter();
      toast('Model settings reset');
    };

    // Settings Modal
    if ($('closeTableModalBtn')) $('closeTableModalBtn').onclick = () => $('tableModalBackdrop').classList.remove('open');
    if ($('tableModalBackdrop')) $('tableModalBackdrop').onclick = (e) => { if (e.target === $('tableModalBackdrop')) $('tableModalBackdrop').classList.remove('open'); };
    $('closeSettingsBtn').onclick = () => $('settingsModalBackdrop').classList.remove('open'); if ($('tableModalBackdrop')) $('tableModalBackdrop').classList.remove('open');
    $('settingsModalBackdrop').onclick = (e) => { if (e.target === $('settingsModalBackdrop')) $('settingsModalBackdrop').classList.remove('open'); };
    document.querySelectorAll('[data-settings-tab]').forEach(b => b.onclick = () => switchSettingsTab(b.dataset.settingsTab));
    $('toggleKeyVisBtn').onclick = () => { $('apiKeyInput').type = $('apiKeyInput').type === 'password' ? 'text' : 'password'; };
    $('saveKeyBtn').onclick = () => {
      state.prefs.apiKey = $('apiKeyInput').value.trim();
      state.prefs.clientId = ($('clientIdInput').value || '').trim();
      state.prefs.authSource = 'manual';
      state.prefs.baseUrl = ($('baseUrlInput').value.trim() || 'https://gen.pollinations.ai').replace(/\/+$/, '');
      state.prefs.mediaUrl = $('mediaUrlInput').value.trim() || 'https://media.pollinations.ai/upload';
      state.bannerDismissed = false;
      savePrefs();
      updateAccountUI();
      toast('Settings saved');
      if (state.prefs.apiKey) { fetchUserInfo(); checkBalance(); }
    };
    $('clearKeyBtn').onclick = () => { state.prefs.apiKey = ''; state.prefs.profile = null; state.prefs.authSource = 'manual'; state.balanceText = ''; $('apiKeyInput').value = ''; savePrefs(); updateAccountUI(); $('balanceBox').textContent = 'Signed out.'; toast('Signed out from Pollinations'); };
    $('checkBalanceBtn').onclick = checkBalance;
    $('displayNameInput').onchange = (e) => { state.prefs.displayName = e.target.value.slice(0, 32) || 'You'; savePrefs(); updateAccountUI(); };

    const updateAppearance = () => { savePrefs(); applyTheme(); renderMessages(); };
    $('themeSelect').onchange = (e) => { state.prefs.theme = e.target.value; updateAppearance(); };
    $('fontSizeSelect').onchange = (e) => { state.prefs.fontSize = Number(e.target.value); updateAppearance(); };
    $('settingStream').onchange = (e) => { state.prefs.stream = e.target.checked; savePrefs(); };
    $('settingKatex').onchange = (e) => { state.prefs.katex = e.target.checked; updateAppearance(); };
    $('settingTelemetry').onchange = (e) => { state.prefs.telemetry = e.target.checked; updateAppearance(); };
    $('settingEnterSend').onchange = (e) => { state.prefs.enterToSend = e.target.checked; savePrefs(); };
    $('settingAutoTrim').onchange = (e) => { state.prefs.autoTrim = e.target.checked; savePrefs(); };

    // Import workspace backup

    const handleImport = async (file) => {
      if (!file) return;
      try {
        const data = JSON.parse(await readText(file));
        const arr = Array.isArray(data.chats) ? data.chats : (Array.isArray(data) ? data : []);
        for (const c of arr) { if (!c.id) c.id = uid('chat'); await dbSaveChat(c); }
        if (data.preferences?.settings) state.prefs.settings = Object.assign({}, state.prefs.settings, data.preferences.settings);
        savePrefs();
        state.chats = await dbListChats();
        if (state.chats.length) state.activeId = state.chats[0].id;
        renderChatList(); renderMessages(); updateContextMeter();
        toast(`Imported ${arr.length} chats`);
      } catch (err) { toast(`Import failed: ${err.message}`); }
    };
    $('importAllInput').onchange = (e) => { handleImport(e.target.files?.[0]); e.target.value = ''; };
    $('menuImportInput').onchange = (e) => { $('profileMenu').classList.remove('open'); handleImport(e.target.files?.[0]); e.target.value = ''; };

    $('resetAllModelsBtn').onclick = async () => {
      if (await dialog({ title: 'Reset all model settings?', message: 'Clear saved prompts and parameters for every model?', confirmText: 'Reset all' })) {
        state.prefs.settings = {}; savePrefs(); renderModelList(); populateTuningForm(); toast('Cleared saved model settings');
      }
    };
    $('deleteAllChatsBtn').onclick = async () => {
      if (await dialog({ title: 'Delete all conversations?', message: 'This removes every chat stored in IndexedDB.', confirmText: 'Delete all' })) {
        await dbClearChats(); state.chats = []; state.activeId = null; renderChatList(); renderMessages(); updateContextMeter(); toast('All conversations deleted');
      }
    };

    // Composer & Uploads
    $('promptInput').oninput = resizePrompt;
    $('promptInput').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && state.prefs.enterToSend) { e.preventDefault(); if (state.busy) stopGen(); else send(); }
    };
    $('promptInput').onpaste = (e) => {
      const files = [];
      for (const it of (e.clipboardData?.items || [])) { if (it.kind === 'file') { const f = it.getAsFile(); if (f) files.push(f); } }
      if (files.length) handleFiles(files);
    };
    $('sendBtn').onclick = send;
    $('stopBtn').onclick = stopGen;
    $('attachBtn').onclick = () => $('fileInput').click();
    $('fileInput').onchange = (e) => { handleFiles(e.target.files); e.target.value = ''; };
    $('uploadModeBtn').onclick = () => {
      state.prefs.uploadMode = state.prefs.uploadMode === 'media' ? 'base64' : 'media';
      savePrefs();
      $('uploadModeBtn').textContent = state.prefs.uploadMode === 'media' ? 'Media URL' : 'Base64';
      toast(state.prefs.uploadMode === 'media' ? 'Uploads use media.pollinations.ai' : 'Uploads use inline base64');
    };

    let depth = 0;
    window.addEventListener('dragenter', (e) => { if (!e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); depth++; $('dropOverlay').classList.add('show'); });
    window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (depth === 0) $('dropOverlay').classList.remove('show'); });
    window.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('dropOverlay').classList.remove('show'); if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files); });


    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        const panel = document.querySelector('.main-panel');
        if (panel) panel.style.height = `${window.visualViewport.height}px`;
      });
    }
    $('messagesScroll').onscroll = () => $('scrollBottomBtn').classList.toggle('show', !nearBottom());
    $('scrollBottomBtn').onclick = () => scrollToBottom(false);

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); createChat(); }
      if (e.key === 'Escape') {
        $('modelModalBackdrop').classList.remove('open');
        $('settingsModalBackdrop').classList.remove('open');
        $('modelPopover').classList.remove('open');
        $('profileMenu').classList.remove('open');
      }
    });
  }

  async function init() {
    setupMarked();
    initImageViewer();
    applyTheme();
    $('uploadModeBtn').textContent = state.prefs.uploadMode === 'media' ? 'Media URL' : 'Base64';
    updateAccountUI();
    bindEvents();
    state.chats = await dbListChats();
    if (state.chats.length) state.activeId = state.chats[0].id;
    state.models = loadModelCache() || FALLBACK_MODELS.map(normModel);
    renderModelHeaders();
    renderModelList();
    renderChatList();
    renderMessages();
    updateContextMeter();
    icons();
    await handleOAuthCallback();
    fetchModels(false);
    if (state.prefs.apiKey) { fetchUserInfo(); checkBalance(); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
