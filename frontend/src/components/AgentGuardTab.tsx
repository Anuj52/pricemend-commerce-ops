import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../api';

interface CartRow {
  description: string;
  price: number;
  quantity: number;
  category: string;
  condition: string;
}

interface OfferRow {
  retailer_id: string;
  price: number;
  shipping: number;
}

export function AgentGuardTab({ onActivity }: { onActivity: () => void }) {
  const [retailerId, setRetailerId] = useState('best_buy');
  const [country, setCountry] = useState('DE');
  const [channel, setChannel] = useState('online');
  const [member, setMember] = useState(false);
  const [returnProb, setReturnProb] = useState(0.25);

  const [cart, setCart] = useState<CartRow[]>([
    { description: 'DJI Mini 4 Pro Drone', price: 759, quantity: 1, category: 'drones', condition: 'new' },
    { description: 'Sony WH-1000XM5 Headphones', price: 299.99, quantity: 1, category: 'electronics', condition: 'open_box' },
    { description: 'Clearance Winter Jacket', price: 89, quantity: 1, category: 'apparel', condition: 'final_sale' },
  ]);

  const [offers, setOffers] = useState<OfferRow[]>([
    { retailer_id: 'best_buy', price: 349.99, shipping: 0 },
    { retailer_id: 'amazon', price: 359.0, shipping: 0 },
    { retailer_id: 'target', price: 354.99, shipping: 5.99 },
  ]);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const runGuard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.agentCheckoutGuard({
        retailer_id: retailerId,
        country: country.toUpperCase(),
        channel,
        member,
        return_probability: Number(returnProb),
        items: cart.map((c) => ({
          description: c.description,
          price: Number(c.price),
          quantity: Number(c.quantity) || 1,
          category: c.category || null,
          condition: c.condition,
          final_sale: c.condition === 'final_sale' ? true : null,
        })),
        competing_offers: offers.map((o) => ({
          retailer_id: o.retailer_id,
          price: Number(o.price),
          shipping: Number(o.shipping) || 0,
          currency: 'USD',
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

  const guardItems: any[] = result?.checkout_guardrail?.parsed?.items || [];
  const rankedOffers: any[] = result?.compare_offers?.parsed?.offers || result?.compare_offers?.parsed?.ranked || [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Checkout Checks</h1>
          <p>Pre-purchase policy checks, restocking fee flags, expected-cost offer comparison, and EU/UK statutory checkout disclosures.</p>
        </div>
      </div>

      <div className="panel">
        <div className="field-row">
          <label>
            Retailer ID
            <input value={retailerId} onChange={(e) => setRetailerId(e.target.value)} placeholder="best_buy" />
          </label>
          <label>
            Buyer country
            <select value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="DE">Germany (DE)</option>
              <option value="GB">United Kingdom (GB)</option>
              <option value="FR">France (FR)</option>
              <option value="US">United States (US)</option>
            </select>
          </label>
          <label>
            Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="online">Online</option>
              <option value="in_store">In-store</option>
            </select>
          </label>
          <label>
            Return probability
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              className="mono"
              value={returnProb}
              onChange={(e) => setReturnProb(Number(e.target.value))}
            />
          </label>
          <label>
            Member
            <select value={String(member)} onChange={(e) => setMember(e.target.value === 'true')}>
              <option value="false">No</option>
              <option value="true">Yes</option>
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 8px' }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>Cart items</span>
          <button
            className="btn btn-sm"
            onClick={() => setCart((p) => [...p, { description: '', price: 100, quantity: 1, category: '', condition: 'new' }])}
          >
            <Plus size={13} /> Add item
          </button>
        </div>

        {cart.map((c, idx) => (
          <div className="cart-grid" key={idx}>
            <input
              value={c.description}
              onChange={(e) => setCart((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
              placeholder="Item description"
            />
            <input
              type="number"
              className="mono"
              value={c.price}
              onChange={(e) => setCart((p) => p.map((x, i) => (i === idx ? { ...x, price: Number(e.target.value) } : x)))}
            />
            <input
              type="number"
              className="mono"
              value={c.quantity}
              onChange={(e) => setCart((p) => p.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)))}
            />
            <input
              value={c.category}
              onChange={(e) => setCart((p) => p.map((x, i) => (i === idx ? { ...x, category: e.target.value } : x)))}
              placeholder="Category"
            />
            <select
              value={c.condition}
              onChange={(e) => setCart((p) => p.map((x, i) => (i === idx ? { ...x, condition: e.target.value } : x)))}
            >
              <option value="new">New</option>
              <option value="open_box">Open box</option>
              <option value="refurbished">Refurbished</option>
              <option value="clearance">Clearance</option>
              <option value="final_sale">Final sale</option>
            </select>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => setCart((p) => p.filter((_, i) => i !== idx))}
              disabled={cart.length <= 1}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '18px 0 8px' }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>Competing offers (optional)</span>
          <button
            className="btn btn-sm"
            onClick={() => setOffers((p) => [...p, { retailer_id: '', price: 300, shipping: 0 }])}
          >
            <Plus size={13} /> Add offer
          </button>
        </div>

        {offers.map((o, idx) => (
          <div className="offer-grid" key={idx}>
            <input
              value={o.retailer_id}
              onChange={(e) => setOffers((p) => p.map((x, i) => (i === idx ? { ...x, retailer_id: e.target.value } : x)))}
              placeholder="Retailer ID (e.g. amazon)"
            />
            <input
              type="number"
              className="mono"
              value={o.price}
              onChange={(e) => setOffers((p) => p.map((x, i) => (i === idx ? { ...x, price: Number(e.target.value) } : x)))}
              placeholder="Price"
            />
            <input
              type="number"
              className="mono"
              value={o.shipping}
              onChange={(e) => setOffers((p) => p.map((x, i) => (i === idx ? { ...x, shipping: Number(e.target.value) } : x)))}
              placeholder="Shipping"
            />
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => setOffers((p) => p.filter((_, i) => i !== idx))}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}

        <div className="actions">
          <button className="btn btn-primary" onClick={runGuard} disabled={loading}>
            {loading ? 'Checking policies...' : 'Run checkout checks'}
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}
      </div>

      {result && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Cart risk flags</h2>
              <span className="muted mono">{result.checkout_guardrail?.latency_ms}ms</span>
            </div>
            {guardItems.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Flag</th>
                      <th>Restocking / note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {guardItems.map((gi: any, idx: number) => {
                      const flag = gi.flag || gi.risk || gi.verdict || '—';
                      const cls =
                        String(flag).includes('high') || String(flag).includes('block')
                          ? 'badge badge-err'
                          : String(flag).includes('caution')
                          ? 'badge badge-warn'
                          : 'badge badge-ok';
                      return (
                        <tr key={idx}>
                          <td>{gi.description || cart[idx]?.description}</td>
                          <td><span className={cls}>{flag}</span></td>
                          <td className="muted">{gi.restocking_fee_pct ? `${gi.restocking_fee_pct}% fee` : gi.reason || gi.summary || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
            <details className="raw-toggle" open={guardItems.length === 0}>
              <summary>Raw guardrail response</summary>
              <pre className="code-block">{JSON.stringify(result.checkout_guardrail?.parsed, null, 2)}</pre>
            </details>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Offer ranking</h2>
              <span className="muted mono">{result.compare_offers?.latency_ms}ms</span>
            </div>
            {rankedOffers.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Retailer</th>
                      <th>Price</th>
                      <th>Expected net cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankedOffers.map((ro: any, idx: number) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600 }}>{ro.retailer_id}</td>
                        <td className="mono">${Number(ro.price ?? 0).toFixed(2)}</td>
                        <td className="mono">
                          {ro.expected_total_cost !== undefined
                            ? `$${Number(ro.expected_total_cost).toFixed(2)}`
                            : ro.effective_cost !== undefined
                            ? `$${Number(ro.effective_cost).toFixed(2)}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <details className="raw-toggle" open={rankedOffers.length === 0}>
              <summary>Raw offer comparison response</summary>
              <pre className="code-block">{JSON.stringify(result.compare_offers?.parsed, null, 2)}</pre>
            </details>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Checkout disclosure ({country})</h2>
              <span className="muted mono">{result.checkout_disclosure?.latency_ms}ms</span>
            </div>
            <pre className="code-block" style={{ marginTop: 0 }}>
              {JSON.stringify(result.checkout_disclosure?.parsed, null, 2)}
            </pre>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">UCP actions ({retailerId})</h2>
              <span className="muted mono">{result.ucp_actions?.latency_ms}ms</span>
            </div>
            <pre className="code-block" style={{ marginTop: 0 }}>
              {JSON.stringify(result.ucp_actions?.parsed, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </>
  );
}
