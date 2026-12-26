import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../api';

interface ItemRow {
  description: string;
  hts_code: string;
  value: number;
  quantity: number;
  brand: string;
  model: string;
}

const DEFAULT_ITEMS: ItemRow[] = [
  {
    description: 'Wireless noise-cancelling headphones',
    hts_code: '8518.30.2000',
    value: 6200,
    quantity: 50,
    brand: 'Sony',
    model: 'WH-1000XM5',
  },
  {
    description: 'Anker PowerCore 10000mAh Power Bank',
    hts_code: '8507.60.00.90',
    value: 2400,
    quantity: 100,
    brand: 'Anker',
    model: 'A1263',
  },
  {
    description: 'Cotton fleece pullover hoodie',
    hts_code: '6110.20.2079',
    value: 3100,
    quantity: 120,
    brand: '',
    model: '',
  },
];

function verdictBadge(verdict?: string) {
  const v = (verdict || '').toLowerCase();
  if (v.includes('do_not_sell') || v.includes('recalled')) return 'badge badge-err';
  if (v.includes('verify') || v.includes('review') || v.includes('caution')) return 'badge badge-warn';
  return 'badge badge-ok';
}

export function ShieldTab({ onActivity }: { onActivity: () => void }) {
  const [origin, setOrigin] = useState('CN');
  const [mode, setMode] = useState('ocean');
  const [returnCountry, setReturnCountry] = useState('DE');
  const [destinations, setDestinations] = useState('US, GB, DE, FR');
  const [items, setItems] = useState<ItemRow[]>(DEFAULT_ITEMS);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [latestRecalls, setLatestRecalls] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const updateItem = (idx: number, patch: Partial<ItemRow>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const destList = destinations
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const data = await api.shieldAnalyze({
        origin: origin.toUpperCase(),
        mode,
        return_country: returnCountry.toUpperCase(),
        compare_destinations: destList.length ? destList : ['US', 'GB', 'DE', 'FR'],
        items: items.map((it) => ({
          description: it.description,
          hts_code: it.hts_code || null,
          value: Number(it.value),
          quantity: Number(it.quantity) || 1,
          brand: it.brand || null,
          model: it.model || null,
        })),
      });
      setResult(data);
      onActivity();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  const fetchLatestRecalls = async () => {
    try {
      const data = await api.latestRecalls();
      setLatestRecalls(data);
      onActivity();
    } catch (e: any) {
      setError(e.message || String(e));
    }
  };

  const invoiceData = result?.invoice?.data;
  const invoiceLines: any[] = invoiceData?.lines || [];
  const recallData = result?.recalls?.data;
  const recallItems: any[] = recallData?.results || recallData?.items || [];
  const returnData = result?.landed_return_cost?.parsed;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Imports &amp; Recalls</h1>
          <p>Calculate US invoice duties, compare landed rates across markets, and screen SKUs against CPSC / FDA / NHTSA recalls.</p>
        </div>
        <button className="btn" onClick={fetchLatestRecalls}>
          View recent recalls
        </button>
      </div>

      <div className="panel">
        <div className="field-row">
          <label>
            Origin country
            <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="CN" />
          </label>
          <label>
            Transport mode
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="ocean">Ocean</option>
              <option value="air">Air</option>
              <option value="express">Express</option>
            </select>
          </label>
          <label>
            Compare markets
            <input value={destinations} onChange={(e) => setDestinations(e.target.value)} placeholder="US, GB, DE, FR" />
          </label>
          <label>
            Return cost market
            <input value={returnCountry} onChange={(e) => setReturnCountry(e.target.value)} placeholder="DE" />
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 8px' }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>Manifest lines</span>
          <button
            className="btn btn-sm"
            onClick={() =>
              setItems((p) => [...p, { description: '', hts_code: '', value: 500, quantity: 10, brand: '', model: '' }])
            }
          >
            <Plus size={13} /> Add line
          </button>
        </div>

        <div className="item-grid" style={{ marginBottom: 4 }}>
          <span className="muted">Description</span>
          <span className="muted">HTS (optional)</span>
          <span className="muted">Value (USD)</span>
          <span className="muted">Brand</span>
          <span className="muted">Model</span>
          <span />
        </div>

        {items.map((it, idx) => (
          <div className="item-grid" key={idx}>
            <input
              value={it.description}
              onChange={(e) => updateItem(idx, { description: e.target.value })}
              placeholder="Product description"
            />
            <input
              className="mono"
              value={it.hts_code}
              onChange={(e) => updateItem(idx, { hts_code: e.target.value })}
              placeholder="Auto-classify"
            />
            <input
              type="number"
              className="mono"
              value={it.value}
              onChange={(e) => updateItem(idx, { value: Number(e.target.value) })}
            />
            <input
              value={it.brand}
              onChange={(e) => updateItem(idx, { brand: e.target.value })}
              placeholder="Brand"
            />
            <input
              value={it.model}
              onChange={(e) => updateItem(idx, { model: e.target.value })}
              placeholder="Model"
            />
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
              disabled={items.length <= 1}
              title="Remove"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}

        <div className="actions">
          <button className="btn btn-primary" onClick={runAnalysis} disabled={loading}>
            {loading ? 'Checking invoice & recalls...' : 'Calculate duties & screen recalls'}
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}
      </div>

      {result && (
        <>
          <div className="grid-4">
            <div className="stat">
              <div className="stat-label">Declared value</div>
              <div className="stat-value">
                ${Number(invoiceData?.total_value ?? items.reduce((a, b) => a + b.value, 0)).toLocaleString()}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Total US duties &amp; fees</div>
              <div className="stat-value">
                ${Number(invoiceData?.total_duty ?? invoiceData?.grand_total_duty ?? invoiceData?.summary?.total_duty ?? 0).toLocaleString()}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Lead HTS</div>
              <div className="stat-value mono" style={{ fontSize: 16, paddingTop: 4 }}>{result.lead_hts || 'Auto'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Recall flags</div>
              <div className="stat-value">
                {recallItems.filter((r) => (r.resale?.verdict || r.verdict || 'no_recall_found') !== 'no_recall_found').length} / {items.length}
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Recall screening</h2>
                <span className="muted mono">{result.recalls?.latency_ms}ms</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Verdict</th>
                      <th>Matches</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recallItems.map((r: any, i: number) => {
                      const verdict = r.resale?.verdict || r.verdict || r.resale_verdict || (r.recalled ? 'do_not_sell' : 'no_recall_found');
                      const matches = r.matches || r.recalls || [];
                      return (
                        <tr key={i}>
                          <td>
                            <div style={{ fontWeight: 500 }}>{items[i]?.description || `Line ${i + 1}`}</div>
                            {matches[0]?.title && <div className="muted">{matches[0].title}</div>}
                          </td>
                          <td><span className={verdictBadge(verdict)}>{verdict}</span></td>
                          <td className="mono">{Array.isArray(matches) ? matches.length : 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <details className="raw-toggle">
                <summary>Raw recall response</summary>
                <pre className="code-block">{JSON.stringify(recallData, null, 2)}</pre>
              </details>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Market duty comparison ({result.lead_hts || 'lead SKU'})</h2>
                <span className="muted">via MCP</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Destination</th>
                      <th>Total charges</th>
                      <th>Effective rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(result.market_comparisons || []).map((m: any) => {
                      const d = m.data || {};
                      const total = d.total_duty ?? d.total_import_charges ?? d.total_payable ?? d.total_taxes_and_duty ?? d.duty_amount ?? '—';
                      const rate = d.effective_rate_pct ?? d.effective_rate ?? d.total_rate_pct ?? '—';
                      const cur = d.currency || (m.destination === 'GB' ? 'GBP' : m.destination === 'US' ? 'USD' : 'EUR');
                      return (
                        <tr key={m.destination}>
                          <td style={{ fontWeight: 600 }}>{m.destination}</td>
                          <td className="mono">{typeof total === 'number' ? `${total.toFixed(2)} ${cur}` : String(total)}</td>
                          <td className="mono">{typeof rate === 'number' ? `${rate}%` : String(rate)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {returnData && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                  <div className="muted" style={{ marginBottom: 6, fontWeight: 600 }}>
                    Estimated return cost ({returnCountry.toUpperCase()})
                  </div>
                  <dl className="kv-list">
                    <dt>Merchant total cost</dt>
                    <dd className="mono">{returnData.merchant_total_cost !== undefined ? `${returnData.merchant_total_cost} ${returnData.currency || ''}` : 'See raw'}</dd>
                    <dt>Shopper net refund</dt>
                    <dd className="mono">{returnData.shopper_net_refund !== undefined ? `${returnData.shopper_net_refund} ${returnData.currency || ''}` : 'See raw'}</dd>
                  </dl>
                </div>
              )}

              <details className="raw-toggle">
                <summary>Raw market &amp; return cost response</summary>
                <pre className="code-block">
                  {JSON.stringify({ markets: result.market_comparisons, landed_return_cost: returnData }, null, 2)}
                </pre>
              </details>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">US invoice line breakdown</h2>
              <span className="muted mono">{result.invoice?.latency_ms}ms</span>
            </div>
            {invoiceLines.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>HTS</th>
                      <th>Value</th>
                      <th>Duty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceLines.map((ln: any, idx: number) => (
                      <tr key={idx}>
                        <td>{ln.description || items[idx]?.description || `Line ${idx + 1}`}</td>
                        <td className="mono">{ln.hts_code || ln.classification?.hts_code || '—'}</td>
                        <td className="mono">${Number(ln.value ?? items[idx]?.value ?? 0).toLocaleString()}</td>
                        <td className="mono">
                          {ln.total_duty !== undefined ? `$${Number(ln.total_duty).toFixed(2)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <details className="raw-toggle" open={invoiceLines.length === 0}>
              <summary>Raw invoice response</summary>
              <pre className="code-block">{JSON.stringify(invoiceData, null, 2)}</pre>
            </details>
          </div>
        </>
      )}

      {latestRecalls && (
        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Latest CPSC / FDA recalls</h2>
            <span className="muted mono">{latestRecalls.latency_ms}ms</span>
          </div>
          <pre className="code-block">{JSON.stringify(latestRecalls.data, null, 2)}</pre>
        </div>
      )}
    </>
  );
}
