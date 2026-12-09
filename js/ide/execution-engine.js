/**
 * V-SmartApp by VinnerTECH - Hybrid Multi-Language Execution Engine
 * - JavaScript: Isolated Blob Web Worker with timeout & Stop support (Offline)
 * - Python 3: Lazy-loaded Pyodide WebAssembly runtime (Offline after cached)
 * - C / C++ / C# / Java / PHP / Go / TS / SQL: Configurable Cloud Sandbox (Piston API)
 * - JSON / XML / Markdown: Local offline validators & renderers
 */
window.SPT = window.SPT || {};

window.SPT.IdeEngine = (() => {
  'use strict';

  const { Utils, LanguageRegistry, StudioCore } = window.SPT;

  const PYODIDE_INDEX = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
  const PYODIDE_SCRIPT = `${PYODIDE_INDEX}pyodide.js`;

  let config = {
    cloudEndpoint: 'https://emkc.org/api/v2/piston/execute',
    runtimesEndpoint: 'https://emkc.org/api/v2/piston/runtimes',
    jsTimeoutMs: 5000,
    cloudTimeoutMs: 15000,
    maxSourceBytes: 256 * 1024,
    maxOutputChars: 64000
  };

  let activeWorker = null;
  let activeTimer = null;
  let activeAbort = null;
  let pyodideInstance = null;
  let pyodideLoading = null;
  let pistonRuntimesCache = null;

  function truncateOutput(str) {
    const s = String(str ?? '');
    if (s.length <= config.maxOutputChars) return s;
    return `${s.slice(0, config.maxOutputChars)}\n...[Output truncated at ${config.maxOutputChars} chars]`;
  }

  function stopExecution() {
    if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; }
    if (activeWorker) {
      try { activeWorker.terminate(); } catch (_) {}
      activeWorker = null;
    }
    if (activeAbort) {
      try { activeAbort.abort(); } catch (_) {}
      activeAbort = null;
    }
  }

  // ---- 1. JavaScript Web Worker Runner (Isolated, Offline, Timeout-Safe) ----
  function runJavascriptWorker(code, stdin = '') {
    return new Promise((resolve) => {
      stopExecution();
      const started = performance.now();
      const workerCode = `
        const __stdinLines = ${JSON.stringify(String(stdin || '').split(/\r?\n/))};
        let __stdinIdx = 0;
        const input = () => (__stdinIdx < __stdinLines.length ? __stdinLines[__stdinIdx++] : '');
        const readline = input;
        const __out = [];
        const __err = [];
        const __fmt = (args) => args.map((a) => {
          if (typeof a === 'object' && a !== null) {
            try { return JSON.stringify(a); } catch (_) { return String(a); }
          }
          return String(a);
        }).join(' ');
        console.log = (...a) => __out.push(__fmt(a));
        console.info = (...a) => __out.push(__fmt(a));
        console.warn = (...a) => __out.push('[WARN] ' + __fmt(a));
        console.error = (...a) => __err.push(__fmt(a));
        self.onmessage = async (ev) => {
          try {
            const AsyncFn = Object.getPrototypeOf(async function(){}).constructor;
            const fn = new AsyncFn('input', 'readline', ev.data.code);
            await fn(input, readline);
            self.postMessage({ ok: true, stdout: __out.join('\\n'), stderr: __err.join('\\n'), exitCode: __err.length ? 1 : 0 });
          } catch (err) {
            __err.push((err && err.stack) ? err.stack : String(err));
            self.postMessage({ ok: false, stdout: __out.join('\\n'), stderr: __err.join('\\n'), exitCode: 1 });
          }
        };
      `;

      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      activeWorker = worker;

      const finish = (res) => {
        if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; }
        try { worker.terminate(); } catch (_) {}
        URL.revokeObjectURL(url);
        if (activeWorker === worker) activeWorker = null;
        resolve({
          ...res,
          durationMs: Math.round(performance.now() - started),
          engine: 'Browser Web Worker',
          mode: 'Offline'
        });
      };

      activeTimer = setTimeout(() => {
        finish({
          ok: false,
          stdout: '',
          stderr: `Execution timed out after ${config.jsTimeoutMs}ms (infinite loop or long task terminated).`,
          exitCode: 124
        });
      }, config.jsTimeoutMs);

      worker.onmessage = (e) => finish(e.data);
      worker.onerror = (e) => finish({ ok: false, stdout: '', stderr: e.message || 'Worker error', exitCode: 1 });
      worker.postMessage({ code });
    });
  }

  // ---- 2. Python 3 WebAssembly Runner (Pyodide, Offline After Cached) ----
  async function ensurePyodide(onStatus = () => {}) {
    if (pyodideInstance) return pyodideInstance;
    if (pyodideLoading) return pyodideLoading;
    pyodideLoading = (async () => {
      onStatus('Loading Python 3 WebAssembly runtime (Pyodide)...');
      await Utils.loadScriptOnce(PYODIDE_SCRIPT);
      if (typeof window.loadPyodide !== 'function') {
        throw new Error('Pyodide loader failed to initialize. Check network connection for initial download.');
      }
      pyodideInstance = await window.loadPyodide({ indexURL: PYODIDE_INDEX });
      return pyodideInstance;
    })();
    try {
      return await pyodideLoading;
    } catch (err) {
      pyodideLoading = null;
      throw err;
    }
  }

  async function runPythonPyodide(code, stdin = '', onStatus = () => {}) {
    const started = performance.now();
    try {
      const py = await ensurePyodide(onStatus);
      const lines = String(stdin || '').split(/\r?\n/);
      py.globals.set('__vsmart_stdin_lines', py.toPy(lines));
      await py.runPythonAsync(`
import sys, io, builtins
__vsmart_out = io.StringIO()
__vsmart_err = io.StringIO()
sys.stdout = __vsmart_out
sys.stderr = __vsmart_err
__vsmart_idx = 0
def __vsmart_input(prompt=""):
    global __vsmart_idx
    if prompt:
        __vsmart_out.write(str(prompt))
    if __vsmart_idx < len(__vsmart_stdin_lines):
        val = __vsmart_stdin_lines[__vsmart_idx]
        __vsmart_idx += 1
        return val
    return ""
builtins.input = __vsmart_input
`);
      let exitCode = 0;
      let errText = '';
      try {
        await py.runPythonAsync(code);
      } catch (pyErr) {
        exitCode = 1;
        errText = String(pyErr?.message || pyErr);
      }
      const stdout = py.runPython('__vsmart_out.getvalue()');
      const stderr = py.runPython('__vsmart_err.getvalue()') + (errText ? `\n${errText}` : '');
      return {
        ok: exitCode === 0,
        stdout: truncateOutput(stdout),
        stderr: truncateOutput(stderr.trim()),
        exitCode,
        durationMs: Math.round(performance.now() - started),
        engine: 'Pyodide WebAssembly',
        runtimeVersion: py.version || 'Python 3',
        mode: navigator.onLine ? 'Online / Cached WASM' : 'Offline WASM'
      };
    } catch (err) {
      return {
        ok: false,
        stdout: '',
        stderr: `Python runtime unavailable: ${err.message}`,
        exitCode: 1,
        durationMs: Math.round(performance.now() - started),
        engine: 'Pyodide WebAssembly',
        mode: navigator.onLine ? 'Online' : 'Offline'
      };
    }
  }

  // ---- 3. Cloud Compiler Service (Piston Provider for C, C++, C#, Java, PHP, Go, TS, SQL) ----
  async function fetchPistonRuntimes() {
    if (pistonRuntimesCache) return pistonRuntimesCache;
    const resp = await fetch(config.runtimesEndpoint);
    if (!resp.ok) throw new Error(`Runtime catalog error (${resp.status})`);
    pistonRuntimesCache = await resp.json();
    return pistonRuntimesCache;
  }

  async function runCloudCompiler({ langDef, code, filename, files = [], stdin = '' }) {
    const started = performance.now();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        stdout: '',
        stderr: `Internet connection required to compile & run ${langDef.name}. Your code is saved offline in IndexedDB.`,
        exitCode: -1,
        durationMs: 0,
        engine: 'Cloud Sandbox (Piston)',
        mode: 'Offline (Unavailable)'
      };
    }

    stopExecution();
    activeAbort = new AbortController();
    const timer = setTimeout(() => activeAbort?.abort(), config.cloudTimeoutMs);

    try {
      let version = '*';
      try {
        const runtimes = await fetchPistonRuntimes();
        const found = runtimes.find((r) => r.language === langDef.pistonLang || (r.aliases || []).includes(langDef.pistonLang));
        if (found) version = found.version;
      } catch (_) {
        // Fallback to '*' wildcard if runtimes metadata lookup is rate-limited
      }

      const payloadFiles = files.length
        ? files.map((f) => ({ name: f.name, content: String(f.content ?? '') }))
        : [{ name: filename || `main.${langDef.ext}`, content: String(code ?? '') }];

      const resp = await fetch(config.cloudEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: activeAbort.signal,
        body: JSON.stringify({
          language: langDef.pistonLang,
          version,
          files: payloadFiles,
          stdin: String(stdin || ''),
          compile_timeout: 10000,
          run_timeout: 5000
        })
      });
      clearTimeout(timer);

      if (resp.status === 429) {
        throw new Error('Public compiler rate limit reached (HTTP 429). Please wait a few seconds and retry.');
      }
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`Compiler API error (${resp.status}): ${errBody || resp.statusText}`);
      }

      const data = await resp.json();
      const compErr = data.compile && data.compile.code !== 0 ? (data.compile.stderr || data.compile.output || 'Compilation failed') : '';
      const runOut = data.run?.stdout || '';
      const runErr = data.run?.stderr || '';
      const exitCode = data.compile && data.compile.code !== 0 ? data.compile.code : (data.run?.code ?? 0);

      return {
        ok: exitCode === 0,
        stdout: truncateOutput(runOut),
        stderr: truncateOutput([compErr, runErr].filter(Boolean).join('\n')),
        exitCode,
        durationMs: Math.round(performance.now() - started),
        engine: 'Cloud Sandbox (Piston)',
        runtimeVersion: `${data.language || langDef.pistonLang} ${data.version || ''}`.trim(),
        mode: 'Online Cloud'
      };
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err.name === 'AbortError';
      return {
        ok: false,
        stdout: '',
        stderr: isAbort ? 'Execution stopped or timed out.' : `Cloud execution failed: ${err.message}`,
        exitCode: 1,
        durationMs: Math.round(performance.now() - started),
        engine: 'Cloud Sandbox (Piston)',
        mode: 'Online Cloud'
      };
    } finally {
      activeAbort = null;
    }
  }

  // ---- Unified Execute Dispatcher ----
  async function execute({ languageId, code, filename = '', files = [], stdin = '', onStatus = () => {} }) {
    const langDef = LanguageRegistry.getById(languageId);
    if (new Blob([String(code || '')]).size > config.maxSourceBytes) {
      return { ok: false, stdout: '', stderr: `Source code exceeds ${Math.round(config.maxSourceBytes / 1024)} KB limit.`, exitCode: 1, durationMs: 0, engine: langDef.engine, mode: 'Validation' };
    }

    if (langDef.engine === 'worker') {
      return runJavascriptWorker(code, stdin);
    }
    if (langDef.engine === 'pyodide') {
      return runPythonPyodide(code, stdin, onStatus);
    }
    if (langDef.engine === 'cloud') {
      return runCloudCompiler({ langDef, code, filename, files, stdin });
    }
    if (langDef.engine === 'local-json') {
      const started = performance.now();
      try {
        const parsed = JSON.parse(code || '{}');
        return { ok: true, stdout: JSON.stringify(parsed, null, 2), stderr: '', exitCode: 0, durationMs: Math.round(performance.now() - started), engine: 'Local JSON Parser', mode: 'Offline' };
      } catch (err) {
        return { ok: false, stdout: '', stderr: `JSON Syntax Error: ${err.message}`, exitCode: 1, durationMs: Math.round(performance.now() - started), engine: 'Local JSON Parser', mode: 'Offline' };
      }
    }
    if (langDef.engine === 'local-xml') {
      const started = performance.now();
      const doc = new DOMParser().parseFromString(code || '', 'application/xml');
      const errNode = doc.querySelector('parsererror');
      if (errNode) return { ok: false, stdout: '', stderr: errNode.textContent || 'XML Parse Error', exitCode: 1, durationMs: Math.round(performance.now() - started), engine: 'Local XML Parser', mode: 'Offline' };
      return { ok: true, stdout: 'XML is well-formed (0 errors).', stderr: '', exitCode: 0, durationMs: Math.round(performance.now() - started), engine: 'Local XML Parser', mode: 'Offline' };
    }
    if (langDef.engine === 'local-md') {
      const started = performance.now();
      const marked = await StudioCore.loadMarked();
      const html = marked.parse(code || '');
      return { ok: true, stdout: 'Markdown rendered in Live Preview.', previewHtml: html, stderr: '', exitCode: 0, durationMs: Math.round(performance.now() - started), engine: 'Local Marked Renderer', mode: 'Offline' };
    }
    return {
      ok: true,
      stdout: 'Web project rendered in sandboxed Live Preview.',
      stderr: '',
      exitCode: 0,
      durationMs: 0,
      engine: 'Sandboxed Iframe',
      mode: 'Offline'
    };
  }

  function getRuntimeStatus(langId) {
    const l = LanguageRegistry.getById(langId);
    if (l.engine === 'pyodide') {
      return pyodideInstance ? `Ready (${pyodideInstance.version || 'WASM'})` : (navigator.onLine ? 'Lazy-loads on 1st Run' : 'Needs 1st-time online cache');
    }
    if (l.engine === 'cloud') {
      return navigator.onLine ? 'Online Ready' : 'Offline (Requires Internet)';
    }
    return 'Offline Ready';
  }

  return {
    execute,
    stopExecution,
    getRuntimeStatus,
    runJavascriptWorker,
    isPyodideLoaded: () => Boolean(pyodideInstance)
  };
})();
