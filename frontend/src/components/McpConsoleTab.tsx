import { useEffect, useMemo, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { McpToolDef, TraceEvent } from '../api';

export function McpConsoleTab({ traces, onActivity }: { traces: TraceEvent[]; onActivity: () => void }) {
  const [tools, setTools] = useState<McpToolDef[]>([]);
  const [filter, setFilter] = useState('');
  const [selectedTool, setSelectedTool] = useState<string>('find_store');
  const [formValues, setFormValues] = useState<Record<string, string>>({ query: 'Best Buy' });
  const [rawMode, setRawMode] = useState(false);
  const [rawJson, setRawJson] = useState('{\n  "query": "Best Buy"\n}');
  const [toolResult, setToolResult] = useState<any>(null);
  const [selectedTrace, setSelectedTrace] = useState<TraceEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .mcpTools()
      .then((res) => {
        setTools(res.tools || []);
        onActivity();
      })
      .catch((e) => setError(e.message));
  }, []);

  const filteredTools = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
    );
  }, [tools, filter]);

  const activeTool = useMemo(
    () => tools.find((t) => t.name === selectedTool),
    [tools, selectedTool]
  );

  const selectTool = (name: string) => {
    setSelectedTool(name);
    setToolResult(null);
    setError(null);
    const def = tools.find((t) => t.name === name);
    const props = def?.inputSchema?.properties || {};
    const initial: Record<string, string> = {};
    for (const key of Object.keys(props)) {
      if (props[key]?.default !== undefined && props[key]?.default !== null) {
        initial[key] = String(props[key].default);
      } else {
        initial[key] = '';
      }
    }
    setFormValues(initial);
    const reqObj: Record<string, unknown> = {};
    for (const r of def?.inputSchema?.required || []) {
      reqObj[r] = initial[r] || '';
    }
    setRawJson(JSON.stringify(reqObj, null, 2));
  };

  const buildArguments = (): Record<string, unknown> => {
    if (rawMode) {
      return JSON.parse(rawJson || '{}');
    }
    const props = activeTool?.inputSchema?.properties || {};
    const args: Record<string, unknown> = {};
    for (const [k, rawVal] of Object.entries(formValues)) {
      const trimmed = rawVal.trim();
      if (!trimmed) continue;
      const schemaType = (props[k] as any)?.type;
      const anyOf = (props[k] as any)?.anyOf as Array<{ type?: string }> | undefined;
      const types = new Set([schemaType, ...(anyOf?.map((a) => a.type) || [])]);

      if (types.has('boolean')) {
        args[k] = trimmed === 'true';
      } else if (types.has('integer')) {
        args[k] = parseInt(trimmed, 10);
      } else if (types.has('number')) {
        args[k] = Number(trimmed);
      } else if (types.has('array') || types.has('object')) {
        args[k] = JSON.parse(trimmed);
      } else {
        args[k] = trimmed;
      }
    }
    return args;
  };

  const runTool = async () => {
    setLoading(true);
    setError(null);
    try {
      const args = buildArguments();
      const res = await api.mcpCall(selectedTool, args);
      setToolResult(res);
      onActivity();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  const propsEntries = Object.entries(activeTool?.inputSchema?.properties || {});
  const requiredSet = new Set(activeTool?.inputSchema?.required || []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>MCP Explorer</h1>
          <p>
            Connected directly to <span className="mono">https://pricemend.com/mcp</span> ({tools.length} tools loaded, zero REST quota). Pick any tool and try your own queries.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Tool Parameters</h2>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => {
                if (!rawMode) {
                  try {
                    setRawJson(JSON.stringify(buildArguments(), null, 2));
                  } catch {
                    // keep current rawJson
                  }
                }
                setRawMode(!rawMode);
              }}
            >
              {rawMode ? 'Switch to form' : 'Edit as JSON'}
            </button>
          </div>

          <div className="field-row" style={{ gridTemplateColumns: '1fr 1.4fr' }}>
            <label>
              Filter tools
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="e.g. recall, hts, store..."
              />
            </label>
            <label>
              Tool ({filteredTools.length})
              <select value={selectedTool} onChange={(e) => selectTool(e.target.value)}>
                {filteredTools.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {activeTool?.description && (
            <p className="muted" style={{ margin: '0 0 14px' }}>
              {activeTool.description}
            </p>
          )}

          {rawMode ? (
            <label>
              Arguments (JSON)
              <textarea
                className="mono"
                rows={8}
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
              />
            </label>
          ) : propsEntries.length === 0 ? (
            <p className="muted">This tool takes no arguments.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {propsEntries.map(([key, prop]: [string, any]) => {
                const isReq = requiredSet.has(key);
                const isComplex = prop?.type === 'array' || prop?.type === 'object';
                return (
                  <label key={key}>
                    <span>
                      <span className="mono">{key}</span>{' '}
                      {isReq ? (
                        <span style={{ color: '#b91c1c', fontWeight: 600 }}>*</span>
                      ) : (
                        <span className="muted">(optional)</span>
                      )}
                    </span>
                    {isComplex ? (
                      <textarea
                        className="mono"
                        rows={3}
                        value={formValues[key] ?? ''}
                        onChange={(e) => setFormValues((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder={prop?.description || `JSON ${prop.type}`}
                      />
                    ) : (
                      <input
                        value={formValues[key] ?? ''}
                        onChange={(e) => setFormValues((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder={prop?.description || key}
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}

          <div className="actions">
            <button className="btn btn-primary" onClick={runTool} disabled={loading}>
              <Play size={14} /> {loading ? 'Calling...' : `Run ${selectedTool}`}
            </button>
          </div>

          {error && <div className="error-banner">{error}</div>}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Response</h2>
            {toolResult && (
              <span className={toolResult.ok ? 'badge badge-ok' : 'badge badge-err'}>
                {toolResult.ok ? `OK · ${toolResult.latency_ms} ms` : `Error · ${toolResult.latency_ms} ms`}
              </span>
            )}
          </div>
          {toolResult ? (
            <pre className="code-block" style={{ maxHeight: 480, marginTop: 0 }}>
              {JSON.stringify(toolResult.parsed ?? toolResult.raw, null, 2)}
            </pre>
          ) : (
            <p className="muted">Run a tool on the left to see the live response from Pricemend.</p>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Recent Requests ({traces.length})</h2>
          </div>
          {traces.length > 0 && (
            <button
              className="btn btn-sm btn-ghost"
              onClick={async () => {
                await api.clearTraces();
                setSelectedTrace(null);
                onActivity();
              }}
            >
              <Trash2 size={13} /> Clear log
            </button>
          )}
        </div>

        {traces.length === 0 ? (
          <p className="muted">No requests recorded yet.</p>
        ) : (
          <div style={{ border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
            <div className="trace-row" style={{ background: 'var(--bg)', fontWeight: 600, cursor: 'default' }}>
              <span>Via</span>
              <span>Operation</span>
              <span>Status</span>
              <span>Time</span>
              <span>Quota</span>
            </div>
            {traces.slice(0, 20).map((t) => (
              <div
                className={`trace-row ${selectedTrace?.id === t.id ? 'selected' : ''}`}
                key={t.id}
                onClick={() => setSelectedTrace(t)}
              >
                <span>
                  <span className="badge">{t.channel}</span>
                </span>
                <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {t.operation}
                </span>
                <span>
                  <span className={t.ok ? 'badge badge-ok' : 'badge badge-err'}>
                    {t.status || 'ERR'}
                  </span>
                </span>
                <span className="mono muted">{t.latency_ms}ms</span>
                <span className="muted">{t.quota_cost}</span>
              </div>
            ))}
          </div>
        )}

        {selectedTrace && (
          <div className="grid-2" style={{ marginTop: 14 }}>
            <div>
              <div className="muted" style={{ marginBottom: 6, fontWeight: 600 }}>
                Request ({selectedTrace.operation})
              </div>
              <pre className="code-block">{JSON.stringify(selectedTrace.request_preview, null, 2)}</pre>
            </div>
            <div>
              <div className="muted" style={{ marginBottom: 6, fontWeight: 600 }}>
                Response
              </div>
              <pre className="code-block">{JSON.stringify(selectedTrace.response_preview, null, 2)}</pre>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
