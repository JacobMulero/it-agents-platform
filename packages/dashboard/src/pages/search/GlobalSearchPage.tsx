import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { GlobalSearchResults, SearchType } from '@it-agents/shared';
import { useApiClient } from '../../hooks/useApiClient.js';
import { SearchResultsList } from '../../components/search/SearchResultsList.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

const ALL_TYPES: SearchType[] = ['agents', 'alerts', 'commands', 'runbooks', 'diagnostics'];

export function GlobalSearchPage() {
  const api = useApiClient();
  const [params] = useSearchParams();
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = params.get('q') ?? '';
  const typeParam = params.get('type') as SearchType | null;

  const types = useMemo(() => {
    if (typeParam && ALL_TYPES.includes(typeParam)) return [typeParam];
    return ALL_TYPES;
  }, [typeParam]);

  useEffect(() => {
    let active = true;

    const fetchResults = async () => {
      setLoading(true);
      setError(null);
      try {
        const searchParams = new URLSearchParams();
        if (query.trim()) searchParams.set('q', query.trim());
        searchParams.set('types', types.join(','));
        searchParams.set('limit', '50');
        const res = await api.get<{ data: GlobalSearchResults }>(`/search?${searchParams.toString()}`);
        if (!active) return;
        setResults(res.data);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error al cargar resultados');
        setResults(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchResults();

    return () => {
      active = false;
    };
  }, [api, query, types]);

  return (
    <div>
      <div className="flex flex-col gap-2 mb-6">
        <h1 className="text-2xl font-bold text-slate-100">Busqueda global</h1>
        <p className="text-sm text-slate-400">
          {query.trim() ? `Resultados para "${query.trim()}"` : 'Resultados recientes'}
        </p>
      </div>

      {loading && <LoadingSpinner />}
      {error && <p className="text-sm text-rose-400">{error}</p>}
      {!loading && !error && results && (
        <SearchResultsList
          results={results}
          query={query.trim()}
          types={types}
        />
      )}
    </div>
  );
}
