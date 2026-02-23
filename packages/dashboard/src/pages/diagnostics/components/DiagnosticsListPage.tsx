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
    return <p className="text-slate-500">No hay diagnosticos</p>;
  }

  return (
    <div>
      <table className="responsive-table">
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
              <td data-label="Fecha">{new Date(d.created_at).toLocaleString()}</td>
              <td data-label="Agent">{d.agent_name}</td>
              <td data-label="Trigger">{d.trigger}</td>
              <td data-label="Estado">{d.status}</td>
              <td data-label="Confianza">{d.confidence != null ? `${Math.round(d.confidence * 100)}%` : '-'}</td>
              <td data-label="Feedback">{d.feedback === true ? 'Resuelto' : d.feedback === false ? 'No resuelto' : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pagination.total_pages > 1 && (
        <div className="flex gap-1 mt-4">
          {Array.from({ length: pagination.total_pages }, (_, i) => (
            <button
              key={i + 1}
              onClick={() => onPageChange(i + 1)}
              className={`px-3 py-1 text-sm rounded-md transition-colors ${
                pagination.page === i + 1
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
