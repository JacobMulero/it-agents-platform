import { useEffect, useMemo, useRef, useState } from 'react';
import type { GlobalSearchResults, SearchType } from '@it-agents/shared';
import { useApiClient } from '../../hooks/useApiClient.js';
import { SearchResultsList } from './SearchResultsList.js';

const ALL_TYPES: SearchType[] = ['agents', 'alerts', 'commands', 'runbooks', 'diagnostics'];

export function GlobalSearchBar() {
  const api = useApiClient();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const types = useMemo(() => ALL_TYPES, []);

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setActive(true);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
      if (event.key === 'Escape') {
        setActive(false);
      }
    };
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setActive(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!active) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (query.trim()) {
          params.set('q', query.trim());
        }
        params.set('types', types.join(','));
        const res = await api.get<{ data: GlobalSearchResults }>(`/search?${params.toString()}`);
        setResults(res.data);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Error al buscar');
          setResults(null);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [api, query, types, active]);

  return (
    <div ref={containerRef} className="relative w-full max-w-xl">
      <div className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-900/70 px-3 py-2">
        <span className="text-slate-400 text-sm">⌕</span>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setActive(true)}
          placeholder="Buscar en la plataforma (Cmd/Ctrl + K)"
          className="w-full bg-transparent border-none p-0 text-sm text-slate-100 placeholder:text-slate-500 focus:ring-0"
        />
        <kbd className="hidden sm:inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-slate-400">
          ⌘/Ctrl K
        </kbd>
      </div>

      {active && (
        <div className="absolute left-0 right-0 mt-2 rounded-lg border border-slate-800 bg-slate-950/95 shadow-lg backdrop-blur">
          <div className="max-h-[70vh] overflow-auto p-4">
            {loading && <p className="text-sm text-slate-400">Buscando...</p>}
            {error && <p className="text-sm text-rose-400">{error}</p>}
            {!loading && !error && results && (
              <SearchResultsList
                results={results}
                query={query.trim()}
                types={types}
                compact
                showViewAll
                onSelect={() => setActive(false)}
              />
            )}
            {!loading && !error && !results && (
              <p className="text-sm text-slate-400">Sin resultados.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
