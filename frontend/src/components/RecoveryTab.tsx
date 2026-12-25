import { useState } from 'react';
import { Download, Copy, Check } from 'lucide-react';
import { api } from '../api';

const SAMPLE_RECEIPT = `From: BestBuyInfo@emailinfo.bestbuy.com
Subject: Thanks for your order #BBY01-806944219822
Order Date: 2026-12-10
Delivery Date: 2026-12-14

Items Purchased:
1x Anker PowerCore 10000mAh Power Bank Model A1263 - $29.99
1x Sony WH-1000XM5 Wireless Headphones (Open-Box Excellent) - $289.99
1x Apple AirTag 4-Pack - $79.99

Subtotal: $399.97
Tax: $32.00
Order Total: $431.97
Payment: Visa ending in 4242`;

export function RecoveryTab({ onActivity }: { onActivity: () => void }) {
  const [receiptText, setReceiptText] = useState(SAMPLE_RECEIPT);
  const [country, setCountry] = useState('GB');
  const [network, setNetwork] = useState('visa');
  const [disputeType, setDisputeType] = useState('not_as_described');
  const [member, setMember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const runRecovery = async () => {
    setLoading(true);
    setError(null);
    setPdfStatus(null);
    try {
      const data = await api.recoveryAnalyze({
        receipt_text: receiptText,
        country: country.toUpperCase(),
        dispute_network: network,
        dispute_type: disputeType,
        member,
        draft_notice: true,
      });
      setResult(data);
      onActivity();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async () => {
    setPdfLoading(true);
    setError(null);
    try {
      const res = await api.downloadEvidencePdf({
        retailer_id: result?.detected_retailer || 'best_buy',
        purchase_date: result?.detected_purchase_date || '2026-12-10',
        dispute_type: disputeType === 'not_as_described' ? 'not_as_described' : 'returned',
        format: network === 'mastercard' ? 'mastercard' : 'visa_ce3',
        amount: result?.detected_total || 431.97,
        currency: 'USD',
        country: country.toUpperCase(),
        order_id: 'BBY01-806944219822',
        case_id: 'CASE-PM-2026-001',
        delivery_proof_note: 'Delivered via UPS on 2026-12-14; item arrived defective / recalled.',
      });
      setPdfStatus(`Saved pricemend-evidence-bundle.pdf (${(res.bytes / 1024).toFixed(1)} KB)`);
      onActivity();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setPdfLoading(false);
    }
  };

  const noticeText =
    typeof result?.statutory_notice?.parsed?.notice === 'string'
      ? result.statutory_notice.parsed.notice
      : typeof result?.statutory_notice?.parsed?.body === 'string'
      ? result.statutory_notice.parsed.body
      : result?.statutory_notice?.parsed
      ? JSON.stringify(result.statutory_notice.parsed, null, 2)
      : '';

  const copyNotice = async () => {
    if (!noticeText) return;
    await navigator.clipboard.writeText(noticeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const parsedItems: any[] = result?.parsed_receipt?.parsed?.items || result?.parsed_receipt?.parsed?.line_items || [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Receipts &amp; Disputes</h1>
          <p>Paste an order confirmation email to check return windows, item recalls, dispute strength, and export a card-network PDF evidence bundle.</p>
        </div>
      </div>

      <div className="panel">
        <div className="field-row">
          <label>
            Jurisdiction
            <select value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="US">United States (US)</option>
              <option value="GB">United Kingdom (GB)</option>
              <option value="DE">Germany (DE)</option>
              <option value="FR">France (FR)</option>
              <option value="CA">Canada (CA)</option>
            </select>
          </label>
          <label>
            Card network
            <select value={network} onChange={(e) => setNetwork(e.target.value)}>
              <option value="visa">Visa (CE 3.0)</option>
              <option value="mastercard">Mastercard</option>
              <option value="amex">American Express</option>
            </select>
          </label>
          <label>
            Dispute reason
            <select value={disputeType} onChange={(e) => setDisputeType(e.target.value)}>
              <option value="not_as_described">Not as described / defective</option>
              <option value="returned">Returned / credit not processed</option>
              <option value="not_received">Not received</option>
            </select>
          </label>
          <label>
            Membership
            <select value={String(member)} onChange={(e) => setMember(e.target.value === 'true')}>
              <option value="false">Standard</option>
              <option value="true">Paid member</option>
            </select>
          </label>
        </div>

        <label>
          Receipt or order email text
          <textarea className="mono" rows={8} value={receiptText} onChange={(e) => setReceiptText(e.target.value)} />
        </label>

        <div className="actions">
          <button className="btn btn-primary" onClick={runRecovery} disabled={loading}>
            {loading ? 'Analyzing receipt...' : 'Analyze receipt'}
          </button>
          <button className="btn" onClick={downloadPdf} disabled={pdfLoading}>
            <Download size={14} /> {pdfLoading ? 'Building PDF...' : 'Export evidence bundle (PDF)'}
          </button>
          {pdfStatus && <span className="badge badge-ok">{pdfStatus}</span>}
        </div>

        {error && <div className="error-banner">{error}</div>}
      </div>

      {result && (
        <>
          <div className="grid-4">
            <div className="stat">
              <div className="stat-label">Merchant</div>
              <div className="stat-value">{result.detected_retailer || 'Unknown'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Order date</div>
              <div className="stat-value mono" style={{ fontSize: 16, paddingTop: 4 }}>{result.detected_purchase_date || '—'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Merchant score</div>
              <div className="stat-value">
                {result.merchant_score?.parsed?.score ?? result.merchant_score?.parsed?.grade ?? '—'}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Dispute action</div>
              <div className="stat-value" style={{ fontSize: 17, paddingTop: 3 }}>
                {result.dispute_decision?.parsed?.decision ?? result.dispute_decision?.parsed?.action ?? 'Review'}
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Parsed items &amp; return deadlines</h2>
                <span className="muted mono">{result.parsed_receipt?.latency_ms}ms</span>
              </div>
              {parsedItems.length > 0 ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Deadline / window</th>
                        <th>Recall</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedItems.map((it: any, idx: number) => {
                        const rec = result.item_recalls?.[idx]?.parsed;
                        const verdict = rec?.verdict || rec?.resale_verdict || '—';
                        return (
                          <tr key={idx}>
                            <td>{it.description || it.name || it.raw || `Item ${idx + 1}`}</td>
                            <td className="mono">{it.return_deadline || it.return_window_days || 'See details'}</td>
                            <td>
                              <span className={verdict === 'no_recall_found' ? 'badge badge-ok' : verdict === '—' ? 'badge' : 'badge badge-err'}>
                                {verdict}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">No structured line items extracted; expand raw output below.</p>
              )}
              <details className="raw-toggle">
                <summary>Raw receipt &amp; recall response</summary>
                <pre className="code-block">
                  {JSON.stringify({ receipt: result.parsed_receipt?.parsed, recalls: (result.item_recalls || []).map((r: any) => r.parsed) }, null, 2)}
                </pre>
              </details>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Statutory notice draft ({country})</h2>
                {noticeText && (
                  <button className="btn btn-sm" onClick={copyNotice}>
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
              <div className="notice-box">{noticeText || 'No notice returned.'}</div>
              <details className="raw-toggle">
                <summary>Raw dispute &amp; merchant score response</summary>
                <pre className="code-block">
                  {JSON.stringify({ dispute: result.dispute_decision?.parsed, merchant_score: result.merchant_score?.parsed }, null, 2)}
                </pre>
              </details>
            </div>
          </div>
        </>
      )}
    </>
  );
}
