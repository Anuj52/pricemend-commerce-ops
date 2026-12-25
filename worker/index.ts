export interface Env {
  PRICEMEND_BASE_URL?: string;
  PRICEMEND_API_KEY?: string;
}

interface TraceEvent {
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

const traces: TraceEvent[] = [];
let rpcSeq = 1;

function recordTrace(ev: Omit<TraceEvent, 'id' | 'timestamp' | 'quota_cost'>) {
  traces.unshift({
    id: Math.random().toString(16).slice(2, 12),
    timestamp: Date.now() / 1000,
    quota_cost: ev.channel === 'MCP' ? '0 (MCP)' : 'REST',
    ...ev,
  });
  if (traces.length > 100) traces.length = 100;
}

function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

function resolveKey(req: Request, env: Env): string {
  const byok = req.headers.get('x-pricemend-key')?.trim();
  if (byok) return byok;
  return (env.PRICEMEND_API_KEY || '').trim();
}

function baseUrl(env: Env): string {
  return (env.PRICEMEND_BASE_URL || 'https://pricemend.com').replace(/\/+$/, '');
}

async function restJson(
  env: Env,
  apiKey: string,
  method: string,
  path: string,
  opts?: { params?: Record<string, string | number>; body?: unknown }
) {
  const url = new URL(`${baseUrl(env)}${path}`);
  if (opts?.params) {
    for (const [k, v] of Object.entries(opts.params)) {
      url.searchParams.set(k, String(v));
    }
  }
  const t0 = performance.now();
  try {
    const resp = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'PricemendWorkbench/1.0',
      },
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const ms = Math.round((performance.now() - t0) * 10) / 10;
    let data: unknown;
    const txt = await resp.text();
    try {
      data = JSON.parse(txt);
    } catch {
      data = { raw: txt.slice(0, 800) };
    }
    const ok = resp.ok;
    recordTrace({
      channel: 'REST',
      operation: `${method} ${path}`,
      status: resp.status,
      latency_ms: ms,
      ok,
      request_preview: opts?.body ?? opts?.params ?? null,
      response_preview: data,
      error: ok ? null : `HTTP ${resp.status}`,
    });
    return { ok, status: resp.status, latency_ms: ms, data };
  } catch (err: any) {
    const ms = Math.round((performance.now() - t0) * 10) / 10;
    recordTrace({
      channel: 'REST',
      operation: `${method} ${path}`,
      status: 0,
      latency_ms: ms,
      ok: false,
      request_preview: opts?.body ?? opts?.params ?? null,
      response_preview: null,
      error: String(err?.message || err),
    });
    return { ok: false, status: 0, latency_ms: ms, data: null, error: String(err?.message || err) };
  }
}

function parseMcpText(contentType: string, text: string): any {
  if (contentType.includes('text/event-stream')) {
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        const raw = line.slice(5).trim();
        if (raw) return JSON.parse(raw);
      }
    }
  }
  return JSON.parse(text);
}

function extractMcpToolResult(rpc: any): unknown {
  const res = rpc?.result;
  if (!res || typeof res !== 'object') return rpc;
  if (Array.isArray(res.content) && res.content[0]?.type === 'text') {
    const txt = res.content[0].text || '';
    try {
      return JSON.parse(txt);
    } catch {
      return { text: txt };
    }
  }
  return res;
}

async function mcpRequest(
  env: Env,
  apiKey: string,
  method: string,
  params: Record<string, unknown>,
  label: string
) {
  const t0 = performance.now();
  try {
    const resp = await fetch(`${baseUrl(env)}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'User-Agent': 'PricemendWorkbench/1.0',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcSeq++, method, params }),
    });
    const ms = Math.round((performance.now() - t0) * 10) / 10;
    const ctype = resp.headers.get('content-type') || '';
    const text = await resp.text();
    const rpc = parseMcpText(ctype, text);
    const hasErr = Boolean(rpc?.error);
    const isToolErr = Boolean(rpc?.result?.isError);
    const parsed = method === 'tools/call' ? extractMcpToolResult(rpc) : rpc?.result;
    const ok = resp.ok && !hasErr && !isToolErr;
    const error = hasErr ? JSON.stringify(rpc.error) : isToolErr ? JSON.stringify(parsed) : resp.ok ? null : `HTTP ${resp.status}`;

    recordTrace({
      channel: 'MCP',
      operation: label,
      status: resp.status,
      latency_ms: ms,
      ok,
      request_preview: params,
      response_preview: parsed,
      error,
    });
    return { ok, status: resp.status, latency_ms: ms, parsed, raw: rpc, error };
  } catch (err: any) {
    const ms = Math.round((performance.now() - t0) * 10) / 10;
    recordTrace({
      channel: 'MCP',
      operation: label,
      status: 0,
      latency_ms: ms,
      ok: false,
      request_preview: params,
      response_preview: null,
      error: String(err?.message || err),
    });
    return { ok: false, status: 0, latency_ms: ms, parsed: null, raw: null, error: String(err?.message || err) };
  }
}

async function mcpCallTool(env: Env, apiKey: string, name: string, args: Record<string, unknown>) {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (v !== null && v !== undefined && v !== '') cleaned[k] = v;
  }
  return mcpRequest(env, apiKey, 'tools/call', { name, arguments: cleaned }, `mcp:${name}`);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, X-Pricemend-Key',
        },
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const apiKey = resolveKey(request, env);

    if (path === '/api/health') {
      return jsonResp({
        status: 'ok',
        configured: Boolean(apiKey),
        base_url: baseUrl(env),
        mcp_initialized: Boolean(apiKey),
      });
    }

    if (path === '/api/traces') {
      if (request.method === 'DELETE') {
        traces.length = 0;
        return jsonResp({ cleared: true });
      }
      return jsonResp({ traces: traces.slice(0, 50) });
    }

    if (!apiKey) {
      return jsonResp({ detail: 'No Pricemend API key configured. Click "Use own key" in the top bar.' }, 401);
    }

    if (path === '/api/usage') {
      return jsonResp(await restJson(env, apiKey, 'GET', '/v1/usage'));
    }

    if (path === '/api/shield/latest-recalls') {
      return jsonResp(await restJson(env, apiKey, 'GET', '/v1/recalls/latest', { params: { days: 30, limit: 8 } }));
    }

    if (path === '/api/shield/analyze' && request.method === 'POST') {
      const payload: any = await request.json();
      const items: any[] = payload.items || [];
      if (!items.length) return jsonResp({ detail: 'At least one item required' }, 400);

      const invoiceLines = items.map((it) => ({
        description: it.description,
        hts_code: it.hts_code || null,
        value: it.value,
        quantity: it.quantity ?? 1,
      }));
      const recallItems = items.map((it) => {
        const o: Record<string, unknown> = {};
        if (it.description) o.title = it.description;
        if (it.brand) o.brand = it.brand;
        if (it.model) o.model = it.model;
        if (it.upc) o.upc = it.upc;
        return o;
      });

      const [invoiceRes, recallsRes] = await Promise.all([
        restJson(env, apiKey, 'POST', '/v1/tariff/invoice', {
          body: {
            origin: payload.origin || 'CN',
            mode: payload.mode || 'ocean',
            claim_preference: Boolean(payload.claim_preference),
            lines: invoiceLines,
          },
        }),
        restJson(env, apiKey, 'POST', '/v1/recalls/check/batch', { body: { items: recallItems } }),
      ]);

      const lead = items[0];
      let leadHts: string | null = lead.hts_code || null;
      const outLines = (invoiceRes.data as any)?.lines;
      if (!leadHts && Array.isArray(outLines) && outLines[0]) {
        leadHts = outLines[0].hts_code || outLines[0].classification?.hts_code || null;
      }

      const dests: string[] = payload.compare_destinations || ['US', 'GB', 'DE', 'FR'];
      const marketComparisons = leadHts
        ? await Promise.all(
            dests.map(async (dest) => {
              const r = await mcpCallTool(env, apiKey, 'import_duty', {
                hts_code: leadHts,
                origin: payload.origin || 'CN',
                destination: dest,
                value: lead.value,
                mode: payload.mode || 'ocean',
                claim_preference: Boolean(payload.claim_preference),
              });
              return { destination: dest, ok: r.ok, latency_ms: r.latency_ms, data: r.parsed, error: r.error };
            })
          )
        : [];

      const landedReturn = await mcpCallTool(env, apiKey, 'landed_return_cost', {
        country: payload.return_country || 'DE',
        item_price: lead.value,
        outbound_shipping: 18,
        return_carrier_cost: 22,
        reason: 'change_of_mind',
      });

      return jsonResp({
        lead_hts: leadHts,
        invoice: invoiceRes,
        recalls: recallsRes,
        market_comparisons: marketComparisons,
        landed_return_cost: landedReturn,
      });
    }

    if (path === '/api/recovery/analyze' && request.method === 'POST') {
      const payload: any = await request.json();
      const parsedRes = await mcpCallTool(env, apiKey, 'parse_receipt', {
        text: payload.receipt_text,
        retailer_id: payload.retailer_id,
        purchase_date: payload.purchase_date,
        delivery_date: payload.delivery_date,
        member: Boolean(payload.member),
      });
      const pd: any = parsedRes.parsed && typeof parsedRes.parsed === 'object' ? parsedRes.parsed : {};
      const detectedRetailer = payload.retailer_id || pd.retailer_id || pd.retailer?.id || null;
      const detectedDate = payload.purchase_date || pd.purchase_date || '2026-12-10';
      const detectedItems: any[] = pd.items || pd.line_items || [];
      const detectedTotal = payload.amount || pd.total || pd.subtotal || null;

      const [merchantScore, disputeDecision, statutoryNotice, ...itemRecalls] = await Promise.all([
        detectedRetailer ? mcpCallTool(env, apiKey, 'merchant_score', { retailer_id: detectedRetailer }) : Promise.resolve(null),
        mcpCallTool(env, apiKey, 'decide_dispute', {
          purchase_date: detectedDate,
          network: payload.dispute_network || 'visa',
          retailer_id: detectedRetailer,
          amount: detectedTotal,
          stage: 'dispute',
        }),
        payload.draft_notice !== false
          ? mcpCallTool(env, apiKey, 'draft_statutory_notice', {
              country: payload.country || 'US',
              reason: payload.dispute_type === 'not_as_described' ? 'faulty' : 'withdrawal',
              retailer_id: detectedRetailer,
              order_date: detectedDate,
              delivery_date: payload.delivery_date,
              item_description: detectedItems[0]?.description || detectedItems[0]?.name || 'Purchased item from receipt',
              price_paid: detectedTotal,
            })
          : Promise.resolve(null),
        ...detectedItems.slice(0, 4).map((it) =>
          mcpCallTool(env, apiKey, 'check_recall', {
            receipt_line: String(it.description || it.name || it.raw || ''),
            retailer_id: detectedRetailer,
            purchase_date: detectedDate,
          })
        ),
      ]);

      return jsonResp({
        detected_retailer: detectedRetailer,
        detected_purchase_date: detectedDate,
        detected_total: detectedTotal,
        parsed_receipt: parsedRes,
        merchant_score: merchantScore,
        dispute_decision: disputeDecision,
        statutory_notice: statutoryNotice,
        item_recalls: itemRecalls,
      });
    }

    if (path === '/api/recovery/evidence-pdf' && request.method === 'POST') {
      const payload: Record<string, unknown> = await request.json();
      const body: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(payload)) {
        if (v !== null && v !== undefined && v !== '') body[k] = v;
      }
      const t0 = performance.now();
      const resp = await fetch(`${baseUrl(env)}/v1/disputes/evidence-bundle.pdf`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/pdf, application/json',
          'User-Agent': 'PricemendWorkbench/1.0',
        },
        body: JSON.stringify(body),
      });
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      const bytes = await resp.arrayBuffer();
      recordTrace({
        channel: 'REST',
        operation: 'POST /v1/disputes/evidence-bundle.pdf',
        status: resp.status,
        latency_ms: ms,
        ok: resp.ok,
        request_preview: body,
        response_preview: resp.ok ? { bytes: bytes.byteLength, content_type: resp.headers.get('content-type') } : new TextDecoder().decode(bytes).slice(0, 400),
        error: resp.ok ? null : `HTTP ${resp.status}`,
      });
      if (!resp.ok) {
        return new Response(bytes, { status: resp.status, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="pricemend-evidence-bundle.pdf"',
        },
      });
    }

    if (path === '/api/agent/checkout-guard' && request.method === 'POST') {
      const payload: any = await request.json();
      const [guard, disclosure, ucp, offers] = await Promise.all([
        mcpCallTool(env, apiKey, 'checkout_guardrail', {
          items: payload.items || [],
          retailer_id: payload.retailer_id || 'best_buy',
          country: payload.country || 'DE',
          channel: payload.channel || 'online',
          member: Boolean(payload.member),
        }),
        mcpCallTool(env, apiKey, 'checkout_disclosure', {
          country: payload.country || 'DE',
          retailer_id: payload.retailer_id || 'best_buy',
        }),
        mcpCallTool(env, apiKey, 'ucp_actions', {
          retailer_id: payload.retailer_id || 'best_buy',
          country: payload.country || 'DE',
        }),
        Array.isArray(payload.competing_offers) && payload.competing_offers.length
          ? mcpCallTool(env, apiKey, 'compare_offers', {
              offers: payload.competing_offers,
              return_probability: payload.return_probability ?? 0.25,
            })
          : Promise.resolve(null),
      ]);
      return jsonResp({
        checkout_guardrail: guard,
        checkout_disclosure: disclosure,
        ucp_actions: ucp,
        compare_offers: offers,
      });
    }

    if (path === '/api/mcp/tools') {
      const res = await mcpRequest(env, apiKey, 'tools/list', {}, 'mcp:tools/list');
      const tools = (res.parsed as any)?.tools || [];
      return jsonResp({ ok: res.ok, latency_ms: res.latency_ms, count: tools.length, tools });
    }

    if (path === '/api/mcp/call' && request.method === 'POST') {
      const payload: any = await request.json();
      return jsonResp(await mcpCallTool(env, apiKey, payload.name, payload.arguments || {}));
    }

    return jsonResp({ detail: 'Not found' }, 404);
  },
};
