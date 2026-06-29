import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { AdminDisputeDetailDto } from '@dontrust/shared';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function DisputeDetailPage() {
  const { dealId } = useParams<{ dealId: string }>();
  const { token } = useAuth();
  const [detail, setDetail] = useState<AdminDisputeDetailDto | null>(null);
  const [refundPercent, setRefundPercent] = useState(50);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    if (!token || !dealId) return;
    api
      .getDispute(token, dealId)
      .then((d) => {
        setDetail(d);
        setRefundPercent(d.dispute.sliderPercent);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [token, dealId]);

  const resolve = async () => {
    if (!token || !dealId) return;
    setResolving(true);
    setError(null);
    try {
      await api.resolveDispute(token, dealId, refundPercent);
      setResolved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Resolve failed');
    } finally {
      setResolving(false);
    }
  };

  if (loading) {
    return (
      <div className="shell">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="shell">
        <p className="error-text">{error ?? 'Dispute not found'}</p>
        <Link to="/">Back to queue</Link>
      </div>
    );
  }

  const { deal, dispute, messages, transactions, evidence } = detail;

  return (
    <div className="shell">
      <nav className="nav">
        <Link to="/">← Queue</Link>
      </nav>

      <h1>{deal.title}</h1>
      <p className="muted deal-id-admin">
        Deal ID: <code>{deal.id}</code>
      </p>
      <p className="muted">
        {deal.amount} {deal.currency} · initiator slider {dispute.sliderPercent}%
      </p>

      <div className="card">
        <strong>Deal summary</strong>
        <p>{deal.description}</p>
        <p className="muted">
          Customer: @{deal.customer?.username ?? '—'} · Executor: @
          {deal.executor?.username ?? deal.executorUsername}
        </p>
        {dispute.reason && <p>Dispute reason: {dispute.reason}</p>}
        {dispute.appealReason && <p>Appeal: {dispute.appealReason}</p>}
      </div>

      {dispute.mockAiResult && (
        <div className="card">
          <strong>AI recommendation</strong>
          {dispute.mockAiResult.tier && (
            <p className="muted">Tier: {dispute.mockAiResult.tier}</p>
          )}
          <p>{dispute.mockAiResult.summary}</p>
          <ul>
            {dispute.mockAiResult.arbiters.map((a) => (
              <li key={a.name}>
                {a.name}: {a.refundPercent}% refund to customer
                {a.model && <span className="muted"> · {a.model}</span>}
                {a.reasoning && <p className="muted">{a.reasoning}</p>}
              </li>
            ))}
          </ul>
          {dispute.mockAiResult.escalatedReason && (
            <p className="muted">Escalation: {dispute.mockAiResult.escalatedReason}</p>
          )}
        </div>
      )}

      {detail.aiProviderErrorDetail && (
        <div className="card">
          <strong>AI provider error</strong>
          <p className="error-text">{detail.aiProviderErrorDetail}</p>
        </div>
      )}

      {evidence.length > 0 && (
        <div className="card">
          <strong>Evidence</strong>
          <ul>
            {evidence.map((e) => (
              <li key={e.id}>
                {e.type === 'link' && e.url ? (
                  <a href={e.url} target="_blank" rel="noreferrer">
                    {e.name ?? e.url}
                  </a>
                ) : (
                  <span>{e.name ?? 'File attachment'}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <strong>Chat</strong>
        {messages.length === 0 ? (
          <p className="muted">No messages.</p>
        ) : (
          <ul className="chat">
            {messages.map((m) => (
              <li key={m.id}>
                <span className="muted">{m.sender?.username ?? m.senderId}</span>
                <p>{m.deletedAt ? '[deleted]' : (m.body ?? (m.attachmentName ? `[${m.attachmentName}]` : '…'))}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {transactions.length > 0 && (
        <div className="card">
          <strong>Transactions</strong>
          <ul>
            {transactions.map((tx) => (
              <li key={tx.id}>
                {tx.type}: {tx.amount ?? '—'} → {tx.walletAddress.slice(0, 8)}…
              </li>
            ))}
          </ul>
        </div>
      )}

      {!resolved && dispute.status === 'admin_pending' && (
        <div className="card">
          <strong>Final decision</strong>
          <label className="field">
            <span>Refund to customer (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              value={refundPercent}
              onChange={(e) => setRefundPercent(Number(e.target.value))}
            />
          </label>
          {error && <p className="error-text">{error}</p>}
          <button type="button" className="btn primary" disabled={resolving} onClick={() => void resolve()}>
            {resolving ? 'Finalizing…' : 'Finalize decision'}
          </button>
        </div>
      )}

      {resolved && (
        <div className="card">
          <p className="success-text">Decision recorded. Deal completed.</p>
          <Link to="/">Back to queue</Link>
        </div>
      )}
    </div>
  );
}
