import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Button, Input, Placeholder } from '@telegram-apps/telegram-ui';
import { type MessageDto } from '@dontrust/shared';
import { api } from '../../api/client';
import { DealIdLine } from '../../components/DealIdLine';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { PageLoader } from '../../components/PageLoader';
import { useAuth } from '../../context/AuthContext';
import { useDeal } from '../../hooks/useDeal';
import { useTelegramBackButton } from '../../hooks/useTelegramBackButton';
import { canAccessChat } from '../../lib/dealRoutes';

function ChatAttachmentImage({
  token,
  dealId,
  messageId,
  alt,
}: {
  token: string;
  dealId: string;
  messageId: string;
  alt: string;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    fetch(api.messageAttachmentUrl(token, dealId, messageId), {
      headers: api.messageAttachmentHeaders(token),
    })
      .then((r) => r.blob())
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => setSrc(null));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, dealId, messageId]);

  if (!src) return <span className="chat-attachment-doc">Loading…</span>;
  return <img src={src} alt={alt} className="chat-attachment-img" />;
}

function AttachIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M16.5 6v11.5a4 4 0 0 1-8 0V5.5a2.5 2.5 0 0 1 5 0v10a1.5 1.5 0 0 1-3 0V6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function isSystemMessage(m: MessageDto): boolean {
  return Boolean(m.body?.startsWith('__system__'));
}

function displayBody(m: MessageDto): string {
  if (m.deletedAt) return 'Message deleted';
  if (m.body?.startsWith('__system__')) return m.body.replace('__system__', '');
  return m.body ?? '';
}

export function DealChatPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const { deal, loading } = useDeal(id);
  const hubPath = `/deals/${id}`;
  const fileInputRef = useRef<HTMLInputElement>(null);

  useTelegramBackButton(hubPath);

  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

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

  const sendFile = async (file: File) => {
    if (!token || !id) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.postMessageWithFile(token, id, file, chatInput.trim() || undefined);
      setChatInput('');
      await loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to upload');
    } finally {
      setActionLoading(false);
    }
  };

  const saveEdit = async () => {
    if (!token || !id || !editingId || !editText.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.editMessage(token, id, editingId, editText.trim());
      setEditingId(null);
      setEditText('');
      await loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to edit');
    } finally {
      setActionLoading(false);
    }
  };

  const removeMessage = async (messageId: string) => {
    if (!token || !id) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.deleteMessage(token, id, messageId);
      await loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
    } finally {
      setActionLoading(false);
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

  if (!canAccessChat(deal)) {
    return <Navigate to={hubPath} replace />;
  }

  const depositDeadline = deal.depositDeadlineAt ? new Date(deal.depositDeadlineAt) : null;
  const depositDeadlinePassed = depositDeadline ? depositDeadline.getTime() <= Date.now() : false;

  return (
    <div className="app-shell chat-page">
      <h1 className="page-title">{deal.title}</h1>
      <DealIdLine dealId={deal.id} className="deal-id-line--compact" />

      <div className="chat-box chat-box-full">
        {messages.length === 0 && <p className="timeline-hint">No messages yet.</p>}
        {messages.map((m) => {
          const mine = m.senderId === user?.id;
          const system = isSystemMessage(m);
          return (
            <div
              key={m.id}
              className={`chat-msg ${mine ? 'me' : ''} ${system ? 'system' : ''}`}
            >
              {!system && (
                <div className="chat-meta">
                  @{m.sender?.username ?? 'user'} · {new Date(m.createdAt).toLocaleTimeString()}
                  {m.editedAt && ' · edited'}
                </div>
              )}
              {m.hasAttachment && token && id && !m.deletedAt && (
                <div className="chat-attachment">
                  {m.attachmentType === 'photo' ? (
                    <ChatAttachmentImage
                      token={token}
                      dealId={id}
                      messageId={m.id}
                      alt={m.attachmentName ?? 'photo'}
                    />
                  ) : (
                    <span className="chat-attachment-doc">📎 {m.attachmentName}</span>
                  )}
                </div>
              )}
              {editingId === m.id ? (
                <div className="form-stack">
                  <Input value={editText} onChange={(e) => setEditText(e.target.value)} />
                  <Button stretched loading={actionLoading} onClick={() => void saveEdit()}>
                    Save
                  </Button>
                  <Button stretched mode="bezeled" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div>{displayBody(m)}</div>
              )}
              {mine && !m.deletedAt && !system && editingId !== m.id && m.body && (
                <div className="chat-actions">
                  <button type="button" className="chat-action-btn" onClick={() => {
                    setEditingId(m.id);
                    setEditText(m.body ?? '');
                  }}>
                    Edit
                  </button>
                  <button type="button" className="chat-action-btn" onClick={() => void removeMessage(m.id)}>
                    Delete
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {depositDeadline && !depositDeadlinePassed && (
        <p className="hint-text">
          Lock both deposits by {depositDeadline.toLocaleString()} or this chat will be deleted.
        </p>
      )}
      {error && <p className="error-text">{error}</p>}

      <div className="chat-composer">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf,.zip,.doc,.docx"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void sendFile(file);
            e.target.value = '';
          }}
        />
        <Input
          className="chat-composer-input"
          placeholder="Message..."
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
        />
        <button
          type="button"
          className="chat-composer-btn"
          aria-label="Attach file"
          disabled={actionLoading}
          onClick={() => fileInputRef.current?.click()}
        >
          <AttachIcon />
        </button>
        <button
          type="button"
          className="chat-composer-btn chat-composer-btn--send"
          aria-label="Send message"
          disabled={actionLoading || !chatInput.trim()}
          onClick={() => void sendMessage()}
        >
          <SendIcon />
        </button>
      </div>
      <LoadingOverlay visible={actionLoading} />
    </div>
  );
}
