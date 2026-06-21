import { DealStatus } from '@dontrust/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Input,
  Placeholder,
  Section,
  Spinner,
  Textarea,
} from '@telegram-apps/telegram-ui';
import type { DealDto, MessageDto } from '@dontrust/shared';
import { api } from '../api/client';
import { NavLinks, statusLabel } from '../components/NavLinks';
import { useWalletConnected, WalletBar } from '../components/WalletBar';
import { useAuth } from '../context/AuthContext';

const CHAT_STATUSES: DealStatus[] = [
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.RENEGOTIATION,
  DealStatus.GRACE_PERIOD,
  DealStatus.DISPUTED,
];

export function DealDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const walletConnected = useWalletConnected();
  const navigate = useNavigate();

  const [deal, setDeal] = useState<DealDto | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [partialAmount, setPartialAmount] = useState('');
  const [resultNote, setResultNote] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCustomer = deal?.customerId === user?.id;
  const isExecutor = deal?.executorId === user?.id;
  const chatEnabled = deal ? CHAT_STATUSES.includes(deal.status as DealStatus) : false;

  const loadDeal = useCallback(async () => {
    if (!token || !id) return;
    const d = await api.getDeal(token, id);
    setDeal(d);
  }, [token, id]);

  const loadMessages = useCallback(async () => {
    if (!token || !id || !chatEnabled) return;
    try {
      const msgs = await api.listMessages(token, id);
      setMessages(msgs);
    } catch {
      setMessages([]);
    }
  }, [token, id, chatEnabled]);

  useEffect(() => {
    if (!token || !id) return;
    setLoading(true);
    void loadDeal()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token, id, loadDeal]);

  useEffect(() => {
    if (!chatEnabled) return;
    void loadMessages();
    const interval = setInterval(() => void loadMessages(), 3000);
    return () => clearInterval(interval);
  }, [chatEnabled, loadMessages]);

  const runAction = async (fn: () => Promise<void>) => {
    setActionLoading(true);
    setError(null);
    try {
      await fn();
      await loadDeal();
      await loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setActionLoading(false);
    }
  };

  const sendMessage = async () => {
    if (!token || !id || !chatInput.trim()) return;
    await runAction(async () => {
      await api.postMessage(token, id, chatInput.trim());
      setChatInput('');
    });
  };

  if (loading || !deal) {
    return (
      <div className="app-shell">
        {loading ? <Spinner size="m" /> : <Placeholder header="Deal not found" />}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <h1 className="page-title">{deal.title}</h1>
      <WalletBar />
      <NavLinks />

      <Section header="Details">
        <p>
          <span className="status-badge">{statusLabel(deal.status)}</span>
        </p>
        <p>{deal.description}</p>
        <p>
          <strong>
            {deal.amount} {deal.currency}
          </strong>{' '}
          · deadline {new Date(deal.deadline).toLocaleString()}
        </p>
        <p>
          Customer: @{deal.customer?.username ?? '—'} · Executor: @
          {deal.executor?.username ?? deal.executorUsername}
        </p>
        {deal.agreedAmount && (
          <p>
            Agreed amount: {deal.agreedAmount} {deal.currency}
          </p>
        )}
        {deal.resultNote && (
          <p>
            Result: {deal.resultNote}
            {deal.resultUrl && (
              <>
                {' '}
                <a href={deal.resultUrl} target="_blank" rel="noreferrer">
                  link
                </a>
              </>
            )}
          </p>
        )}
      </Section>

      {error && <p className="error-text">{error}</p>}

      {deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT && isCustomer && (
        <Section header="Escrow">
          <Button
            stretched
            loading={actionLoading}
            disabled={!walletConnected}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.customerDeposit(token, id);
                setDeal(d);
              })
            }
          >
            Mock lock escrow
          </Button>
        </Section>
      )}

      {deal.status === DealStatus.AWAITING_EXECUTOR && isCustomer && (
        <Section header="Waiting">
          <p>Waiting for @{deal.executorUsername} to accept.</p>
          <Button
            stretched
            mode="bezeled"
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.cancelDeal(token, id);
                setDeal(d);
              })
            }
          >
            Cancel deal
          </Button>
        </Section>
      )}

      {deal.status === DealStatus.AWAITING_EXECUTOR && !isCustomer && (
        <Section header="Invitation">
          <Button
            stretched
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.acceptDeal(token, id);
                setDeal(d);
              })
            }
          >
            Accept deal
          </Button>
        </Section>
      )}

      {deal.status === DealStatus.AWAITING_EXECUTOR_DEPOSIT && isExecutor && (
        <Section header="Deposit">
          <p>Platform deposit: {deal.depositPercent}% of {deal.amount}</p>
          <Button
            stretched
            loading={actionLoading}
            disabled={!walletConnected}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.executorDeposit(token, id);
                setDeal(d);
              })
            }
          >
            Mock lock deposit ({deal.depositPercent}%)
          </Button>
        </Section>
      )}

      {chatEnabled && (
        <Section header="Chat">
          <div className="chat-box">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`chat-msg ${m.senderId === user?.id ? 'me' : ''}`}
              >
                <div className="chat-meta">
                  @{m.sender?.username ?? 'user'} ·{' '}
                  {new Date(m.createdAt).toLocaleTimeString()}
                </div>
                {m.body}
              </div>
            ))}
          </div>
          <div className="form-stack">
            <Input
              placeholder="Message..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <Button stretched loading={actionLoading} onClick={() => void sendMessage()}>
              Send
            </Button>
          </div>
        </Section>
      )}

      {(deal.status === DealStatus.ACTIVE || deal.status === DealStatus.GRACE_PERIOD) &&
        isExecutor && (
          <Section header="Deliver result">
            <Textarea
              header="Result note"
              value={resultNote}
              onChange={(e) => setResultNote(e.target.value)}
            />
            <Input
              header="Result URL (optional)"
              value={resultUrl}
              onChange={(e) => setResultUrl(e.target.value)}
            />
            <Button
              stretched
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  const d = await api.uploadResult(token, id, resultNote, resultUrl);
                  setDeal(d);
                })
              }
            >
              Submit result
            </Button>
          </Section>
        )}

      {(deal.status === DealStatus.AWAITING_ACCEPTANCE ||
        deal.status === DealStatus.RENEGOTIATION) &&
        isCustomer && (
          <Section header="Acceptance">
            <Button
              stretched
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  const d = await api.acceptance(token, id, { type: 'full' });
                  setDeal(d);
                })
              }
            >
              Full payment
            </Button>
            <Input
              header="Lower amount (partial)"
              type="number"
              value={partialAmount}
              onChange={(e) => setPartialAmount(e.target.value)}
            />
            <Button
              stretched
              mode="bezeled"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  const d = await api.acceptance(token, id, {
                    type: 'partial',
                    amount: partialAmount,
                  });
                  setDeal(d);
                })
              }
            >
              Propose lower amount
            </Button>
            <Button
              stretched
              mode="gray"
              loading={actionLoading}
              onClick={() =>
                void runAction(async () => {
                  if (!token || !id) return;
                  const d = await api.openDispute(token, id, {
                    sliderPercent: 50,
                    reason: 'Quality rejection',
                  });
                  setDeal(d);
                  navigate(`/deals/${id}/dispute`);
                })
              }
            >
              Reject quality → dispute
            </Button>
          </Section>
        )}

      {deal.status === DealStatus.RENEGOTIATION && isExecutor && (
        <Section header="Renegotiation">
          <p>Customer proposed: {deal.agreedAmount} {deal.currency}</p>
          <Button
            stretched
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.agreeRenegotiation(token, id);
                setDeal(d);
              })
            }
          >
            Agree to amount
          </Button>
          <Button
            stretched
            mode="bezeled"
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.openDispute(token, id, {
                  sliderPercent: 75,
                  reason: 'Disagree with lowered amount',
                });
                setDeal(d);
                navigate(`/deals/${id}/dispute`);
              })
            }
          >
            Dispute (1–100% slider preset 75%)
          </Button>
        </Section>
      )}

      {deal.status === DealStatus.DISPUTED && (
        <Section header="Dispute">
          <Link to={`/deals/${id}/dispute`}>
            <Button stretched>View dispute</Button>
          </Link>
        </Section>
      )}

      {deal.status === DealStatus.ACTIVE && (
        <Section header="Dispute">
          <Button
            stretched
            mode="bezeled"
            loading={actionLoading}
            onClick={() =>
              void runAction(async () => {
                if (!token || !id) return;
                const d = await api.openDispute(token, id, {
                  sliderPercent: isExecutor ? 80 : 40,
                  reason: 'Opened from active deal',
                });
                setDeal(d);
                navigate(`/deals/${id}/dispute`);
              })
            }
          >
            Open dispute
          </Button>
        </Section>
      )}
    </div>
  );
}
