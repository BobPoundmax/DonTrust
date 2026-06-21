const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export function App() {
  return (
    <div className="shell">
      <h1>Don Trust Admin</h1>
      <p className="muted">Allowlist-gated admin panel (MVP placeholder)</p>

      <div className="card">
        <strong>Planned MVP</strong>
        <ul>
          <li>Executor deposit % (N%)</li>
          <li>Appeals and escalated disputes queue</li>
          <li>Archive forum capacity + provision</li>
        </ul>
      </div>

      <div className="card">
        <strong>API</strong>
        <p className="muted">{apiUrl}</p>
      </div>
    </div>
  );
}
