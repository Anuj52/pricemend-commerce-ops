import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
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
