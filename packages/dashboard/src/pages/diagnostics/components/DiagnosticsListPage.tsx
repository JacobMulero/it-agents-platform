interface DiagnosticListEntry {
  id: string;
  agent_name: string;
  trigger: string;
  status: string;
  confidence: number | null;
  feedback: boolean | null;
  created_at: string;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

interface DiagnosticsListPageProps {
  diagnostics: DiagnosticListEntry[];
  pagination: Pagination;
  onPageChange: (page: number) => void;
}

export function DiagnosticsListPage({ diagnostics, pagination, onPageChange }: DiagnosticsListPageProps) {
  if (diagnostics.length === 0) {
    return <p>No hay diagnosticos</p>;
  }

  return (
    <div className="diagnostics-list">
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Agent</th>
            <th>Trigger</th>
            <th>Estado</th>
            <th>Confianza</th>
            <th>Feedback</th>
          </tr>
        </thead>
        <tbody>
          {diagnostics.map((d) => (
            <tr key={d.id}>
              <td>{new Date(d.created_at).toLocaleString()}</td>
              <td>{d.agent_name}</td>
              <td>{d.trigger}</td>
              <td>{d.status}</td>
              <td>{d.confidence != null ? `${Math.round(d.confidence * 100)}%` : '-'}</td>
              <td>{d.feedback === true ? 'Resuelto' : d.feedback === false ? 'No resuelto' : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pagination.total_pages > 1 && (
        <div className="pagination">
          {Array.from({ length: pagination.total_pages }, (_, i) => (
            <button
              key={i + 1}
              onClick={() => onPageChange(i + 1)}
              className={pagination.page === i + 1 ? 'active' : ''}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
