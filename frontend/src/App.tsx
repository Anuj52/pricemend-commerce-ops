import { useCallback, useEffect, useState } from 'react';
import { api, getByokKey, setByokKey } from './api';
import type { TraceEvent, UsageInfo } from './api';
import { ShieldTab } from './components/ShieldTab';
import { RecoveryTab } from './components/RecoveryTab';
import { AgentGuardTab } from './components/AgentGuardTab';
import { McpConsoleTab } from './components/McpConsoleTab';

type TabKey = 'shield' | 'recovery' | 'agent' | 'mcp';

export default function App() {
  const [tab, setTab] = useState<TabKey>('mcp');
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [traces, setTraces] = useState<TraceEvent[]>([]);
  const [mcpReady, setMcpReady] = useState(false);
  const [byokOpen, setByokOpen] = useState(false);
  const [byokDraft, setByokDraft] = useState(getByokKey());

  const refreshTelemetry = useCallback(async () => {
    try {
      const [h, t] = await Promise.all([api.health(), api.traces()]);
      setMcpReady(Boolean(h.mcp_initialized));
      setTraces(t.traces || []);
    } catch {
      // ignore transient startup errors
    }
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const u = await api.usage();
      setUsage(u);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshTelemetry();
    refreshUsage();
  }, [refreshTelemetry, refreshUsage]);

  const onActivity = useCallback(() => {
    refreshTelemetry();
  }, [refreshTelemetry]);

  const callsUsed = usage?.data?.calls_month ?? 0;
  const callsLimit = usage?.data?.monthly_limit ?? 200;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="wordmark">
            Pricemend Workbench <span className="sub">/ Commerce Ops</span>
          </div>
          <nav className="nav-inline">
            <button className={`nav-item ${tab === 'mcp' ? 'active' : ''}`} onClick={() => setTab('mcp')}>
              MCP Explorer
            </button>
            <button className={`nav-item ${tab === 'shield' ? 'active' : ''}`} onClick={() => setTab('shield')}>
              Imports &amp; Recalls
            </button>
            <button className={`nav-item ${tab === 'recovery' ? 'active' : ''}`} onClick={() => setTab('recovery')}>
              Receipts &amp; Disputes
            </button>
            <button className={`nav-item ${tab === 'agent' ? 'active' : ''}`} onClick={() => setTab('agent')}>
              Checkout Checks
            </button>
          </nav>
        </div>

        <div className="topbar-right">
          {byokOpen ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="password"
                value={byokDraft}
                onChange={(e) => setByokDraft(e.target.value)}
                placeholder="pm_live_..."
                style={{ width: 170, padding: '4px 8px', fontSize: 12 }}
              />
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setByokKey(byokDraft);
                  setByokOpen(false);
                  refreshTelemetry();
                  refreshUsage();
                }}
              >
                Use key
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setByokOpen(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              className="meta-chip"
              onClick={() => setByokOpen(true)}
              title="Optionally use your own Pricemend API key (stored in browser session only)"
            >
              {getByokKey() ? 'Custom key active' : 'Use own key'}
            </button>
          )}
          <span className="meta-chip">
            <span className={`status-dot ${mcpReady ? '' : 'warn'}`} />
            {mcpReady ? 'MCP live' : 'MCP connecting'}
          </span>
          <button className="meta-chip" onClick={refreshUsage} title="Refresh REST API quota">
            REST {callsUsed}/{callsLimit}
          </button>
          <span className="meta-chip">{traces.length} calls</span>
        </div>
      </header>

      <main className="main">
        {tab === 'mcp' && <McpConsoleTab traces={traces} onActivity={onActivity} />}
        {tab === 'shield' && <ShieldTab onActivity={onActivity} />}
        {tab === 'recovery' && <RecoveryTab onActivity={onActivity} />}
        {tab === 'agent' && <AgentGuardTab onActivity={onActivity} />}
      </main>
    </div>
  );
}
