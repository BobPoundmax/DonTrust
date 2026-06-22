import { useCallback, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui';
import type { MessageDto } from '@dontrust/shared';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessChat } from '../../lib/dealRoutes';

export function DealChatPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const { deal, loading } = useDeal(id);
  const hubPath = `/deals/${id}`;

  useTelegramBackButton(hubPath);

  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    if (!token || !id) return;
    try {
      const msgs = await api.listMessages(token, id);
      setMessages(msgs);
    } catch {
      setMessages([]);
    }
  }, [token, id]);

  useEffect(() => {
    void loadMessages();
    const interval = setInterval(() => void loadMessages(), 3000);
    return () => clearInterval(interval);
  }, [loadMessages]);

  const sendMessage = async () => {
    if (!token || !id || !chatInput.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.postMessage(token, id, chatInput.trim());
      setChatInput('');
      await loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="app-shell chat-page">
        <Spinner size="m" />
      </div>
    );
  }

  if (!deal) {
    return (
      <div className="app-shell">
        <Placeholder header="Deal not found" />
      </div>
    );
  }

  if (!canAccessChat(deal)) {
    return <Navigate to={hubPath} replace />;
  }

  return (
    <div className="app-shell chat-page">
      <h1 className="page-title">{deal.title}</h1>

      <div className="chat-box chat-box-full">
        {messages.length === 0 && <p className="timeline-hint">No messages yet.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.senderId === user?.id ? 'me' : ''}`}>
            <div className="chat-meta">
              @{m.sender?.username ?? 'user'} · {new Date(m.createdAt).toLocaleTimeString()}
            </div>
            {m.body}
          </div>
        ))}
      </div>

      {error && <p className="error-text">{error}</p>}

      <Section header="Message">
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
    </div>
  );
}
