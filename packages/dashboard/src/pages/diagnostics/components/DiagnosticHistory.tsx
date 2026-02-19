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
    <table>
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
            <td>{new Date(d.created_at).toLocaleString()}</td>
            <td>{d.trigger}</td>
            <td>{d.status}</td>
            <td>{d.confidence != null ? `${Math.round(d.confidence * 100)}%` : '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
