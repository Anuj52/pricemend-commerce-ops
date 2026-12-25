export interface TraceEvent {
  id: string;
  timestamp: number;
  channel: 'MCP' | 'REST';
  operation: string;
  status: number;
  latency_ms: number;
  quota_cost: string;
  ok: boolean;
  request_preview: unknown;
  response_preview: unknown;
  error?: string | null;
}

export interface UsageInfo {
  ok: boolean;
  data?: {
    label?: string;
    plan_label?: string;
    calls_today?: number;
    daily_limit?: number;
    calls_month?: number;
    monthly_limit?: number;
    expires_on?: string;
    scans?: { included: number; used: number; left: number };
  };
}

export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema?: {
    type?: string;
    required?: string[];
    properties?: Record<string, { type?: string; description?: string; default?: unknown }>;
  };
}

export function getByokKey(): string {
  return sessionStorage.getItem('pricemend_api_key') || '';
}

export function setByokKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) {
    sessionStorage.setItem('pricemend_api_key', trimmed);
  } else {
    sessionStorage.removeItem('pricemend_api_key');
  }
}

function authHeaders(): Record<string, string> {
  const k = getByokKey();
  return k ? { 'X-Pricemend-Key': k } : {};
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`HTTP ${res.status}: ${txt.slice(0, 300)}`);
  }
  return res.json();
}

export const api = {
  health: () => req<{ status: string; configured: boolean; base_url: string; mcp_initialized: boolean }>('/api/health'),
  usage: () => req<UsageInfo>('/api/usage'),
  traces: () => req<{ traces: TraceEvent[] }>('/api/traces'),
  clearTraces: () => req<{ cleared: boolean }>('/api/traces', { method: 'DELETE' }),

  shieldAnalyze: (body: unknown) => req<any>('/api/shield/analyze', { method: 'POST', body: JSON.stringify(body) }),
  latestRecalls: () => req<any>('/api/shield/latest-recalls'),

  recoveryAnalyze: (body: unknown) => req<any>('/api/recovery/analyze', { method: 'POST', body: JSON.stringify(body) }),
  downloadEvidencePdf: async (body: unknown) => {
    const res = await fetch('/api/recovery/evidence-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`PDF Error ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pricemend-evidence-bundle.pdf';
    a.click();
    URL.revokeObjectURL(url);
    return { bytes: blob.size };
  },

  agentCheckoutGuard: (body: unknown) => req<any>('/api/agent/checkout-guard', { method: 'POST', body: JSON.stringify(body) }),

  mcpTools: () => req<{ ok: boolean; latency_ms: number; count: number; tools: McpToolDef[] }>('/api/mcp/tools'),
  mcpCall: (name: string, argumentsObj: Record<string, unknown>) =>
    req<any>('/api/mcp/call', { method: 'POST', body: JSON.stringify({ name, arguments: argumentsObj }) }),
  mcpChain: (preset: string) => req<any>('/api/mcp/chain', { method: 'POST', body: JSON.stringify({ preset }) }),
};
