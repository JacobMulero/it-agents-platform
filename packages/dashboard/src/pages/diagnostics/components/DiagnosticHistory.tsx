interface DiagnosticEntry {
  id: string;
  status: string;
  created_at: string;
  trigger: string;
  confidence: number | null;
}

interface DiagnosticHistoryProps {
  diagnostics: DiagnosticEntry[];
}

export function DiagnosticHistory({ diagnostics }: DiagnosticHistoryProps) {
  if (diagnostics.length === 0) {
    return <p className="text-slate-500 text-sm">No hay diagnosticos previos</p>;
  }

  return (
    <table className="responsive-table">
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Trigger</th>
          <th>Estado</th>
          <th>Confianza</th>
        </tr>
      </thead>
      <tbody>
        {diagnostics.map((d) => (
          <tr key={d.id}>
            <td data-label="Fecha">{new Date(d.created_at).toLocaleString()}</td>
            <td data-label="Trigger">{d.trigger}</td>
            <td data-label="Estado">{d.status}</td>
            <td data-label="Confianza">{d.confidence != null ? `${Math.round(d.confidence * 100)}%` : '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
