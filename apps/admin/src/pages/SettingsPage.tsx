import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function SettingsPage() {
  const { token } = useAuth();
  const [depositPercent, setDepositPercent] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!token) return;
    api
      .getSettings(token)
      .then((s) => setDepositPercent(s.depositPercent))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [token]);

  const save = async () => {
    if (!token) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const s = await api.patchSettings(token, depositPercent);
      setDepositPercent(s.depositPercent);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="shell">
      <nav className="nav">
        <Link to="/">Disputes</Link>
        <Link to="/settings" className="active">
          Settings
        </Link>
      </nav>

      <h1>Platform settings</h1>
      <p className="muted">Executor deposit percent applied to new deals.</p>

      {loading && <p className="muted">Loading…</p>}

      {!loading && (
        <div className="card">
          <label className="field">
            <span>Deposit percent (N%)</span>
            <input
              type="number"
              min={1}
              max={100}
              value={depositPercent}
              onChange={(e) => setDepositPercent(Number(e.target.value))}
            />
          </label>
          {error && <p className="error-text">{error}</p>}
          {saved && <p className="success-text">Saved.</p>}
          <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </div>
  );
}
