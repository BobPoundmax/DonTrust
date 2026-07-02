import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder, Section } from '@telegram-apps/telegram-ui';
import { DisputeStatus, type DealDto, type DisputeDto, type DisputeEvidenceDto } from '@dontrust/shared';
import { api } from '../api/client';
import { DealIdLine } from '../components/DealIdLine';
import { LoadingOverlay } from '../components/LoadingOverlay';
import { PageLoader } from '../components/PageLoader';
import { useAuth } from '../context/AuthContext';
import { useTelegramBackButton } from '../hooks/useTelegramBackButton';

export function DisputePage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const hubPath = `/deals/${id}`;
  const fileInputRef = useRef<HTMLInputElement>(null);

  useTelegramBackButton(hubPath);

  const [deal, setDeal] = useState<DealDto | null>(null);
  const [dispute, setDispute] = useState<DisputeDto | null>(null);
  const [evidence, setEvidence] = useState<DisputeEvidenceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appealing, setAppealing] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');

  const loadAll = async () => {
    if (!token || !id) return;
    const [d, disp, ev] = await Promise.all([
      api.getDeal(token, id),
      api.getDispute(token, id),
      api.listDisputeEvidence(token, id).catch(() => [] as DisputeEvidenceDto[]),
    ]);
    setDeal(d);
    setDispute(disp);
    setEvidence(ev);
  };

  useEffect(() => {
    if (!token || !id) return;
    loadAll()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token, id]);

  useEffect(() => {
    if (!token || !id || !dispute) return;
    if (dispute.status !== DisputeStatus.AI_PENDING || dispute.mockAiResult) return;

    const interval = setInterval(() => {
      void api.getDispute(token, id).then((disp) => {
        setDispute(disp);
        if (disp.mockAiResult) setResolving(false);
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [token, id, dispute?.status, dispute?.mockAiResult]);

  useEffect(() => {
    if (dispute?.status === DisputeStatus.AI_PENDING && !dispute.mockAiResult) {
      setResolving(true);
    }
  }, [dispute?.status, dispute?.mockAiResult]);

  const acceptAi = async () => {
    if (!token || !id) return;
    setResolving(true);
    setError(null);
    try {
      const result = await api.acceptAiDispute(token, id);
      setDeal(result.deal);
      setDispute(result.dispute);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setResolving(false);
    }
  };

  const appeal = async () => {
    if (!token || !id) return;
    setAppealing(true);
    setError(null);
    try {
      const result = await api.appealDispute(token, id);
      setDeal(result.deal);
      setDispute(result.dispute);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setAppealing(false);
    }
  };

  const addLink = async () => {
    if (!token || !id || !linkUrl.trim()) return;
    setError(null);
    try {
      const item = await api.addDisputeEvidenceLink(token, id, linkUrl.trim(), linkName.trim() || undefined);
      setEvidence((prev) => [...prev, item]);
      setLinkUrl('');
      setLinkName('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    }
  };

  const addFile = async (file: File) => {
    if (!token || !id) return;
    setError(null);
    try {
      const item = await api.addDisputeEvidenceFile(token, id, file);
      setEvidence((prev) => [...prev, item]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    }
  };

  if (loading) {
    return <PageLoader />;
  }

  if (!deal) {
    return (
      <div className="app-shell">
        <Placeholder header="Deal not found" />
      </div>
    );
  }

  if (!dispute) {
    return <Navigate to={hubPath} replace />;
  }

  return (
    <div className="app-shell">
      <h1 className="page-title">Dispute</h1>
      <DealIdLine dealId={deal.id} />

      <Section header={deal.title}>
        <p>Slider position: {dispute.sliderPercent}%</p>
        {dispute.reason && <p>Reason: {dispute.reason}</p>}
        {deal.customerId === user?.id && deal.vaultBalanceNano !== '0' && (
          <Button stretched mode="bezeled" onClick={() => navigate(`/deals/${deal.id}/acceptance`)}>
            Release payment and close dispute
          </Button>
        )}
      </Section>

      <Section header="Evidence">
        {evidence.length === 0 && <p className="timeline-hint">No evidence yet.</p>}
        <ul className="evidence-list">
          {evidence.map((e) => (
            <li key={e.id}>
              {e.type === 'link' && e.url ? (
                <a href={e.url} target="_blank" rel="noreferrer">
                  {e.name ?? e.url}
                </a>
              ) : (
                <span>📎 {e.name ?? 'File'}</span>
              )}
            </li>
          ))}
        </ul>
        <div className="form-stack">
          <Input placeholder="Link URL" value={linkUrl} onChange={(ev) => setLinkUrl(ev.target.value)} />
          <Input placeholder="Label (optional)" value={linkName} onChange={(ev) => setLinkName(ev.target.value)} />
          <Button stretched mode="bezeled" onClick={() => void addLink()}>
            Add link
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.zip,.doc,.docx"
            hidden
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              if (file) void addFile(file);
              ev.target.value = '';
            }}
          />
          <Button stretched mode="bezeled" onClick={() => fileInputRef.current?.click()}>
            Upload file
          </Button>
        </div>
      </Section>

      {dispute.status === DisputeStatus.ADMIN_PENDING && (
        <Section header="Admin review">
          <p>Your appeal has been sent to the admin panel.</p>
          <Button stretched onClick={() => navigate(hubPath)}>
            Back to deal
          </Button>
        </Section>
      )}

      {dispute.status === DisputeStatus.RESOLVED && dispute.mockAiResult && (
        <Section header="Resolved">
          <p>{dispute.mockAiResult.summary}</p>
          <Button stretched onClick={() => navigate(hubPath)}>
            Back to deal
          </Button>
        </Section>
      )}

      {dispute.status === DisputeStatus.AI_PENDING && dispute.mockAiResult && (
        <Section header="AI decision">
          <p>{dispute.mockAiResult.summary}</p>
          <ul>
            {dispute.mockAiResult.arbiters.map((a) => (
              <li key={a.name}>
                {a.name}: {a.refundPercent}% refund to customer
              </li>
            ))}
          </ul>
          {error && <p className="error-text">{error}</p>}
          <Button stretched loading={resolving} onClick={() => void acceptAi()}>
            Accept AI decision
          </Button>
          <Button stretched mode="bezeled" loading={appealing} onClick={() => void appeal()}>
            Appeal to admin
          </Button>
        </Section>
      )}

      {dispute.status === DisputeStatus.AI_PENDING && !dispute.mockAiResult && (
        <Section header="AI arbiters">
          {dispute.aiReviewDelayed ? (
            <p>
              Review may take longer than usual. We will notify you when a decision is ready.
            </p>
          ) : (
            <p>Gastón, Germán, and Clemón are reviewing your dispute…</p>
          )}
          {error && <p className="error-text">{error}</p>}
          <Button stretched mode="bezeled" loading={appealing} onClick={() => void appeal()}>
            Escalate to admin
          </Button>
        </Section>
      )}
      <LoadingOverlay visible={resolving || appealing} />
    </div>
  );
}
