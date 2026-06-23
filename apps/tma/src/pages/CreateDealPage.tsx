import { DealStatus } from '@dontrust/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Section, Select, Textarea } from '@telegram-apps/telegram-ui';
import { Currency, type CreateDealRequest } from '@dontrust/shared';
import { api } from '../api/client';
import { NavLinks } from '../components/NavLinks';
import { useWalletConnected, WalletBar } from '../components/WalletBar';
import { useAuth } from '../context/AuthContext';

export function CreateDealPage() {
  const { token } = useAuth();
  const walletConnected = useWalletConnected();
  const navigate = useNavigate();
  const [form, setForm] = useState<CreateDealRequest>({
    title: '',
    description: '',
    amount: '',
    currency: Currency.USDT,
    deadline: '',
    executorUsername: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const deal = await api.createDeal(token, {
        ...form,
        executorUsername: form.executorUsername.replace(/^@/, ''),
        deadline: new Date(form.deadline).toISOString(),
      });
      navigate(
        deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT
          ? `/deals/${deal.id}/deposit`
          : `/deals/${deal.id}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setLoading(false);
    }
  };

  const lockEscrow = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      let deal = await api.createDeal(token, {
        ...form,
        executorUsername: form.executorUsername.replace(/^@/, ''),
        deadline: new Date(form.deadline).toISOString(),
      });
      deal = await api.customerDeposit(token, deal.id);
      navigate(`/deals/${deal.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell">
      <h1 className="page-title">Create deal</h1>
      <WalletBar />
      <NavLinks />

      <Section header="Deal details">
        <div className="form-stack">
          <Input
            header="Title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <Textarea
            header="Brief / scope"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <Input
            header="Amount"
            type="number"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
          <Select
            header="Currency"
            value={form.currency}
            onChange={(e) =>
              setForm({ ...form, currency: e.target.value as CreateDealRequest['currency'] })
            }
          >
            <option value={Currency.USDT}>USDT</option>
            <option value={Currency.TON}>TON</option>
          </Select>
          <Input
            header="Executor @username"
            value={form.executorUsername}
            onChange={(e) => setForm({ ...form, executorUsername: e.target.value })}
          />
          <Input
            header="Deadline"
            type="datetime-local"
            value={form.deadline}
            onChange={(e) => setForm({ ...form, deadline: e.target.value })}
          />
        </div>
      </Section>

      {error && <p className="error-text section-gap">{error}</p>}

      <div className="section-gap form-stack">
        <Button stretched loading={loading} onClick={submit}>
          Save draft (await deposit)
        </Button>
        <Button
          stretched
          mode="bezeled"
          loading={loading}
          disabled={!walletConnected}
          onClick={lockEscrow}
        >
          Create & mock lock escrow
        </Button>
      </div>
    </div>
  );
}
