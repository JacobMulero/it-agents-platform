# Tailwind CSS Dark Dashboard Migration - Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Migrate all dashboard components from inline styles to Tailwind CSS v4 with a dark professional theme.

**Architecture:** Big Bang migration — install Tailwind v4, create CSS base, then migrate all ~45 components in parallel using 6 agents. Each agent handles an independent group of files. No business logic changes.

**Tech Stack:** Tailwind CSS v4, @tailwindcss/vite, Vite 7, React 19, TypeScript

**Design doc:** `docs/plans/2026-02-19-tailwind-dark-dashboard-design.md`

---

### Task 0: Install Tailwind CSS v4 and configure base

**Files:**
- Create: `packages/dashboard/src/index.css`
- Modify: `packages/dashboard/src/main.tsx`
- Modify: `packages/dashboard/vite.config.ts`
- Modify: `packages/dashboard/package.json` (via pnpm)

**Step 1: Install Tailwind CSS v4 and Vite plugin**

```bash
cd packages/dashboard && pnpm add -D tailwindcss @tailwindcss/vite
```

**Step 2: Update vite.config.ts to add Tailwind plugin**

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@it-agents/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
```

**Step 3: Create `src/index.css`**

```css
@import "tailwindcss";

/* Dark theme base */
body {
  @apply bg-slate-950 text-slate-100 antialiased;
  margin: 0;
}

/* Form element defaults for dark theme */
input, textarea, select {
  @apply bg-slate-800 border border-slate-600 text-slate-100 rounded-md px-3 py-2 outline-none transition-colors;
  @apply focus:border-blue-500 focus:ring-1 focus:ring-blue-500;
  @apply placeholder:text-slate-500;
}

select {
  @apply cursor-pointer;
}

/* Button reset */
button {
  @apply cursor-pointer;
}

/* Link defaults */
a {
  @apply text-slate-300 no-underline hover:text-slate-100 transition-colors;
}

/* Table defaults */
table {
  @apply w-full;
}

th {
  @apply text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3;
}

td {
  @apply px-4 py-3 text-slate-200;
}

thead tr {
  @apply border-b border-slate-700;
}

tbody tr {
  @apply border-b border-slate-700/50 transition-colors hover:bg-slate-800/50;
}

/* Scrollbar for dark theme */
::-webkit-scrollbar {
  @apply w-2;
}
::-webkit-scrollbar-track {
  @apply bg-slate-900;
}
::-webkit-scrollbar-thumb {
  @apply bg-slate-700 rounded-full;
}
```

**Step 4: Update main.tsx to import CSS**

Add `import './index.css';` as the first import in `main.tsx`:

```typescript
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// ... rest stays the same
```

**Step 5: Verify Tailwind works**

```bash
cd packages/dashboard && pnpm build
```

Expected: Build succeeds with Tailwind processing CSS.

**Step 6: Commit**

```bash
git add packages/dashboard/src/index.css packages/dashboard/vite.config.ts packages/dashboard/src/main.tsx packages/dashboard/package.json ../../pnpm-lock.yaml
git commit -m "feat(dashboard): add Tailwind CSS v4 with dark theme base"
```

---

### Task 1: Migrate Layout + Shared Components (Agent 1)

**Files to modify:**
- `packages/dashboard/src/components/Layout.tsx`
- `packages/dashboard/src/components/LoadingSpinner.tsx`
- `packages/dashboard/src/components/shared/EmptyState.tsx`
- `packages/dashboard/src/components/shared/ErrorState.tsx`
- `packages/dashboard/src/components/shared/Pagination.tsx`
- `packages/dashboard/src/components/shared/TerminalViewer.tsx`
- `packages/dashboard/src/pages/LoginPage.tsx`

**Migration rules:**
- Remove ALL `style={{}}` props
- Replace with `className="..."` using Tailwind classes
- Keep all props, logic, event handlers, types unchanged
- Refer to design doc for class patterns

**Layout.tsx — Full replacement:**

```tsx
import { Outlet, Link, useLocation } from 'react-router-dom';
import { useMsal } from '@azure/msal-react';

const NAV_ITEMS = [
  { to: '/', label: 'Overview' },
  { to: '/agents', label: 'Agents' },
  { to: '/commands', label: 'Commands' },
  { to: '/tasks', label: 'Tasks' },
  { to: '/approvals', label: 'Approvals' },
  { to: '/settings', label: 'Settings' },
];

export function Layout() {
  const { instance, accounts } = useMsal();
  const location = useLocation();
  const userName = accounts[0]?.name ?? 'User';

  const handleLogout = () => {
    instance.logoutRedirect();
  };

  return (
    <div className="flex min-h-screen">
      <nav className="w-56 bg-slate-900 border-r border-slate-700 flex flex-col">
        <div className="p-4 border-b border-slate-700">
          <h2 className="text-sm font-bold text-slate-100 tracking-wide uppercase">IT Agents</h2>
        </div>
        <ul className="flex-1 p-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className={`block px-3 py-2 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-slate-800 text-slate-100 font-medium'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="p-4 border-t border-slate-700">
          <div className="text-sm text-slate-400 mb-2">{userName}</div>
          <button
            onClick={handleLogout}
            className="text-sm text-slate-500 hover:text-slate-300 transition-colors"
          >
            Logout
          </button>
        </div>
      </nav>
      <div className="flex-1 flex flex-col">
        <main className="flex-1 p-6 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
```

Note: Layout gets improved navigation with `useLocation` for active-state highlighting. The header bar is removed — the user info moves to the sidebar bottom. The existing `Link` imports from react-router-dom stay, we just add `useLocation`.

**LoadingSpinner.tsx:**

```tsx
export function LoadingSpinner({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="flex items-center justify-center h-full min-h-[200px]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-slate-700 border-t-blue-500 rounded-full animate-spin" />
        <p className="text-sm text-slate-400">{message}</p>
      </div>
    </div>
  );
}
```

**EmptyState.tsx:**

```tsx
interface EmptyStateProps {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, subtitle, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="text-center py-16">
      <h2 className="text-lg font-semibold text-slate-200">{title}</h2>
      <p className="text-slate-400 mt-1">{subtitle}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
```

**ErrorState.tsx:**

```tsx
interface ErrorStateProps {
  message: string;
  onRetry: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="text-center py-16">
      <p className="text-red-400">{message}</p>
      <button
        onClick={onRetry}
        className="mt-4 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
      >
        Retry
      </button>
    </div>
  );
}
```

**Pagination.tsx:**

```tsx
interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ currentPage, totalPages, onPageChange }: PaginationProps) {
  return (
    <nav className="flex items-center gap-2 mt-4">
      <button
        aria-label="Previous page"
        disabled={currentPage <= 1}
        onClick={() => onPageChange(currentPage - 1)}
        className="px-3 py-1.5 text-sm rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        Previous
      </button>
      <span className="text-sm text-slate-400">
        Page {currentPage} of {totalPages}
      </span>
      <button
        aria-label="Next page"
        disabled={currentPage >= totalPages}
        onClick={() => onPageChange(currentPage + 1)}
        className="px-3 py-1.5 text-sm rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        Next
      </button>
    </nav>
  );
}
```

**TerminalViewer.tsx:**

```tsx
interface TerminalViewerProps {
  content: string;
}

export function TerminalViewer({ content }: TerminalViewerProps) {
  if (!content) {
    return (
      <div className="bg-slate-950 text-slate-500 p-4 rounded-lg font-mono text-sm">
        Waiting for output...
      </div>
    );
  }

  return (
    <pre
      role="log"
      aria-live="polite"
      className="bg-slate-950 text-emerald-400 p-4 rounded-lg font-mono text-sm overflow-y-auto max-h-[400px] m-0 whitespace-pre-wrap break-words"
    >
      {content}
    </pre>
  );
}
```

**LoginPage.tsx:**

```tsx
import { useMsal } from '@azure/msal-react';
import { loginRequest } from '../auth/msal-config.js';

export function LoginPage() {
  const { instance } = useMsal();

  const handleLogin = () => {
    instance.loginRedirect(loginRequest);
  };

  return (
    <div className="flex flex-col items-center justify-center h-screen bg-slate-950">
      <h1 className="text-3xl font-bold text-slate-100 mb-2">IT Agents Platform</h1>
      <p className="text-slate-400 mb-8">Sign in to access your dashboard</p>
      <button
        onClick={handleLogin}
        className="bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md px-6 py-3 transition-colors"
      >
        Sign in with Microsoft
      </button>
    </div>
  );
}
```

**Step: Run tests**

```bash
cd packages/dashboard && pnpm test
```

---

### Task 2: Migrate Home Page Components (Agent 2)

**Files to modify:**
- `packages/dashboard/src/pages/home/HomePage.tsx`
- `packages/dashboard/src/components/home/SummaryCard.tsx`
- `packages/dashboard/src/components/home/HealthOverview.tsx`
- `packages/dashboard/src/components/home/ActivityFeed.tsx`

**SummaryCard.tsx:**

```tsx
interface SummaryCardProps {
  title: string;
  value: number;
  subtitle?: string;
  color?: string;
  onClick?: () => void;
}

const COLOR_MAP: Record<string, string> = {
  '#3b82f6': 'border-t-blue-500',
  '#22c55e': 'border-t-emerald-500',
  '#ef4444': 'border-t-red-500',
  '#f97316': 'border-t-orange-500',
};

export function SummaryCard({ title, value, subtitle, color = '#3b82f6', onClick }: SummaryCardProps) {
  const topBorder = COLOR_MAP[color] ?? 'border-t-blue-500';

  return (
    <div
      onClick={onClick}
      className={`bg-slate-800 border border-slate-700 ${topBorder} border-t-3 rounded-lg p-4 ${onClick ? 'cursor-pointer hover:bg-slate-750' : ''} transition-colors`}
    >
      <div className="text-3xl font-bold text-slate-100">{value}</div>
      <div className="font-semibold text-slate-300 mt-1">{title}</div>
      {subtitle && <div className="text-slate-400 text-sm">{subtitle}</div>}
    </div>
  );
}
```

**HealthOverview.tsx:**

```tsx
interface HealthOverviewProps {
  healthPercent: number;
  cpuAvg: number | null;
  memAvg: number | null;
  diskAvg: number | null;
}

export function HealthOverview({ healthPercent, cpuAvg, memAvg, diskAvg }: HealthOverviewProps) {
  const hasMetrics = cpuAvg !== null || memAvg !== null || diskAvg !== null;
  const barColor = healthPercent > 80 ? 'bg-emerald-500' : healthPercent > 50 ? 'bg-amber-500' : 'bg-red-500';

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <h3 className="text-slate-200 font-semibold mb-3">Health Overview</h3>
      <div className="bg-slate-700 rounded h-5 overflow-hidden">
        <div
          className={`${barColor} h-full transition-all duration-300`}
          style={{ width: `${healthPercent}%` }}
        />
      </div>
      <div className="text-right text-sm text-slate-400 mt-1">{healthPercent}% OK</div>
      {hasMetrics ? (
        <div className="flex gap-6 mt-3 text-slate-300 text-sm">
          <span>CPU avg: {cpuAvg}%</span>
          <span>Mem avg: {memAvg}%</span>
          <span>Disk avg: {diskAvg}%</span>
        </div>
      ) : (
        <div className="text-slate-500 mt-3 text-sm">No metric data available</div>
      )}
    </div>
  );
}
```

**ActivityFeed.tsx:**

```tsx
export interface ActivityItem {
  id: string;
  type: 'status_change' | 'alert' | 'approval' | 'command';
  description: string;
  timestamp: string;
}

interface ActivityFeedProps {
  items: ActivityItem[];
}

const TYPE_ICONS: Record<string, string> = {
  status_change: '●',
  alert: '⚠',
  approval: '✓',
  command: '▶',
};

export function ActivityFeed({ items }: ActivityFeedProps) {
  if (items.length === 0) return null;

  return (
    <ul role="feed" className="space-y-0">
      {items.map((item) => (
        <li key={item.id} role="article" className="flex gap-3 py-2 border-b border-slate-700/50">
          <span className="w-5 text-center text-slate-500">{TYPE_ICONS[item.type] ?? '·'}</span>
          <time dateTime={item.timestamp} className="text-slate-500 text-sm whitespace-nowrap">
            {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </time>
          <span className="text-slate-300">{item.description}</span>
        </li>
      ))}
    </ul>
  );
}
```

**HomePage.tsx:**

```tsx
import { useNavigate } from 'react-router-dom';
import { useAgents } from '../../hooks/useAgents.js';
import { SummaryCard } from '../../components/home/SummaryCard.js';
import { HealthOverview } from '../../components/home/HealthOverview.js';
import { ActivityFeed, type ActivityItem } from '../../components/home/ActivityFeed.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function HomePage() {
  const { agents, loading } = useAgents();
  const navigate = useNavigate();

  if (loading) return <LoadingSpinner />;

  const totalAgents = agents.length;
  const onlineAgents = agents.filter((a) => a.status === 'online').length;
  const healthPercent = totalAgents > 0 ? Math.round((onlineAgents / totalAgents) * 100) : 0;

  const activityItems: ActivityItem[] = [];

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Overview</h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4 mb-6">
        <SummaryCard title="Total Agents" value={totalAgents} color="#3b82f6" onClick={() => navigate('/agents')} />
        <SummaryCard title="Online" value={onlineAgents} subtitle={`${healthPercent}%`} color="#22c55e" />
        <SummaryCard title="Active Alerts" value={0} color="#ef4444" />
        <SummaryCard title="Pending Approvals" value={0} color="#f97316" />
      </div>
      <HealthOverview healthPercent={healthPercent} cpuAvg={null} memAvg={null} diskAvg={null} />
      {activityItems.length > 0 && (
        <div className="mt-6">
          <h2 className="text-lg font-semibold text-slate-200 mb-3">Recent Activity</h2>
          <ActivityFeed items={activityItems} />
        </div>
      )}
    </div>
  );
}
```

**Step: Run tests**

```bash
cd packages/dashboard && pnpm test
```

---

### Task 3: Migrate Agents Pages + Components (Agent 3)

**Files to modify:**
- `packages/dashboard/src/components/agents/AgentStatusBadge.tsx`
- `packages/dashboard/src/components/agents/AgentsTable.tsx`
- `packages/dashboard/src/components/agents/AgentInfoCard.tsx`
- `packages/dashboard/src/components/agents/AgentMetricsPanel.tsx`
- `packages/dashboard/src/components/agents/AgentTasksList.tsx`
- `packages/dashboard/src/components/agents/RecentCommandsList.tsx`
- `packages/dashboard/src/components/agents/TimeRangeSelector.tsx`
- `packages/dashboard/src/components/charts/LineChart.tsx`
- `packages/dashboard/src/pages/agents/AgentsListPage.tsx`
- `packages/dashboard/src/pages/agents/AgentDetailPage.tsx`

**AgentStatusBadge.tsx:**

```tsx
const STATUS_CONFIG: Record<string, { dotClass: string; textClass: string; bgClass: string; label: string }> = {
  online: { dotClass: 'bg-emerald-500', textClass: 'text-emerald-400', bgClass: 'bg-emerald-500/10 border-emerald-500/20', label: 'Online' },
  offline: { dotClass: 'bg-slate-500', textClass: 'text-slate-400', bgClass: 'bg-slate-500/10 border-slate-500/20', label: 'Offline' },
  busy: { dotClass: 'bg-blue-500', textClass: 'text-blue-400', bgClass: 'bg-blue-500/10 border-blue-500/20', label: 'Busy' },
  error: { dotClass: 'bg-red-500', textClass: 'text-red-400', bgClass: 'bg-red-500/10 border-red-500/20', label: 'Error' },
  maintenance: { dotClass: 'bg-amber-500', textClass: 'text-amber-400', bgClass: 'bg-amber-500/10 border-amber-500/20', label: 'Maintenance' },
  pending: { dotClass: 'bg-orange-500', textClass: 'text-orange-400', bgClass: 'bg-orange-500/10 border-orange-500/20', label: 'Pending' },
};

const DEFAULT_CONFIG = { dotClass: 'bg-slate-500', textClass: 'text-slate-400', bgClass: 'bg-slate-500/10 border-slate-500/20', label: '' };

interface AgentStatusBadgeProps {
  status: string;
}

export function AgentStatusBadge({ status }: AgentStatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? { ...DEFAULT_CONFIG, label: status };

  return (
    <span
      aria-label={`Status: ${config.label}`}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${config.bgClass} ${config.textClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dotClass}`} />
      {config.label}
    </span>
  );
}
```

**AgentsTable.tsx:**

```tsx
import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentsTableProps {
  agents: AgentInfo[];
  onAgentClick: (id: string) => void;
}

export function AgentsTable({ agents, onAgentClick }: AgentsTableProps) {
  return (
    <table role="grid">
      <thead>
        <tr>
          <th scope="col">Status</th>
          <th scope="col">Name</th>
          <th scope="col">Hostname</th>
          <th scope="col">OS</th>
          <th scope="col">Last Heartbeat</th>
          <th scope="col">Version</th>
        </tr>
      </thead>
      <tbody>
        {agents.map((agent) => (
          <tr
            key={agent.id}
            onClick={() => onAgentClick(agent.id)}
            className="cursor-pointer"
          >
            <td><AgentStatusBadge status={agent.status} /></td>
            <td className="font-medium">{agent.name}</td>
            <td className="font-mono text-sm">{agent.hostname}</td>
            <td>{agent.os}</td>
            <td className="text-sm">{agent.last_heartbeat_at ?? '—'}</td>
            <td className="font-mono text-sm">{agent.version}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

Note: Table styling (th, td, tr borders, hover) is handled by `index.css` base styles.

**AgentInfoCard.tsx:**

```tsx
import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentInfoCardProps {
  agent: AgentInfo;
}

export function AgentInfoCard({ agent }: AgentInfoCardProps) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <div className="flex justify-between items-center mb-3">
        <h2 className="text-xl font-bold text-slate-100">{agent.name}</h2>
        <AgentStatusBadge status={agent.status} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-400">Hostname</dt><dd className="text-slate-200 font-mono">{agent.hostname}</dd>
        <dt className="text-slate-400">OS</dt><dd className="text-slate-200">{agent.os}</dd>
        <dt className="text-slate-400">Version</dt><dd className="text-slate-200 font-mono">{agent.version}</dd>
        <dt className="text-slate-400">Registered</dt><dd className="text-slate-200">{new Date(agent.registered_at).toLocaleDateString()}</dd>
      </dl>
    </div>
  );
}
```

**AgentMetricsPanel.tsx:**

```tsx
import { LineChart, type ChartDataPoint } from '../charts/LineChart.js';
import { TimeRangeSelector, type TimeRange } from './TimeRangeSelector.js';

export interface MetricsData {
  cpu: ChartDataPoint[];
  memory: ChartDataPoint[];
  disk: ChartDataPoint[];
  network: ChartDataPoint[];
}

interface AgentMetricsPanelProps {
  metrics: MetricsData;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
}

const CHARTS: { key: keyof MetricsData; label: string; color: string }[] = [
  { key: 'cpu', label: 'CPU', color: '#3b82f6' },
  { key: 'memory', label: 'Memory', color: '#8b5cf6' },
  { key: 'disk', label: 'Disk', color: '#f59e0b' },
  { key: 'network', label: 'Network', color: '#10b981' },
];

export function AgentMetricsPanel({ metrics, range, onRangeChange }: AgentMetricsPanelProps) {
  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold text-slate-200">Metrics</h3>
        <TimeRangeSelector value={range} onChange={onRangeChange} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        {CHARTS.map(({ key, label, color }) => (
          <div key={key} className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h4 className="text-sm font-medium text-slate-300 mb-2">{label}</h4>
            <LineChart data={metrics[key]} label={label} color={color} />
          </div>
        ))}
      </div>
    </div>
  );
}
```

**TimeRangeSelector.tsx:**

```tsx
export type TimeRange = '1h' | '6h' | '24h' | '3d' | '7d';

const RANGES: TimeRange[] = ['1h', '6h', '24h', '3d', '7d'];

interface TimeRangeSelectorProps {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
}

export function TimeRangeSelector({ value, onChange }: TimeRangeSelectorProps) {
  return (
    <div className="flex gap-1" role="group" aria-label="Time range selector">
      {RANGES.map((range) => (
        <button
          key={range}
          onClick={() => onChange(range)}
          aria-pressed={value === range}
          className={`px-3 py-1 text-sm rounded-md transition-colors ${
            value === range
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-700'
          }`}
        >
          {range}
        </button>
      ))}
    </div>
  );
}
```

**RecentCommandsList.tsx:**

```tsx
export interface RecentCommand {
  id: string;
  command: string;
  status: string;
  created_at: string;
  duration_ms: number;
}

interface RecentCommandsListProps {
  commands: RecentCommand[];
}

export function RecentCommandsList({ commands }: RecentCommandsListProps) {
  if (commands.length === 0) {
    return <p className="text-slate-500 text-sm">No commands sent to this agent</p>;
  }

  return (
    <ul className="divide-y divide-slate-700/50">
      {commands.map((cmd) => (
        <li key={cmd.id} className="flex justify-between py-2">
          <span className="text-slate-300 font-mono text-sm">{cmd.command}</span>
          <span className={cmd.status === 'success' ? 'text-emerald-400' : 'text-red-400'}>{cmd.status}</span>
        </li>
      ))}
    </ul>
  );
}
```

**AgentTasksList.tsx:**

```tsx
export interface AgentTask {
  id: string;
  name: string;
  schedule: string;
  last_result: string;
}

interface AgentTasksListProps {
  tasks: AgentTask[];
}

export function AgentTasksList({ tasks }: AgentTasksListProps) {
  if (tasks.length === 0) {
    return <p className="text-slate-500 text-sm">No scheduled tasks</p>;
  }

  return (
    <ul className="divide-y divide-slate-700/50">
      {tasks.map((task) => (
        <li key={task.id} className="flex justify-between py-2">
          <span className="text-slate-300">{task.name}</span>
          <span className="text-slate-500 text-sm">{task.schedule}</span>
        </li>
      ))}
    </ul>
  );
}
```

**LineChart.tsx:**

```tsx
import {
  ResponsiveContainer,
  LineChart as RechartsLineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export interface ChartDataPoint {
  timestamp: string;
  value: number | null;
}

interface LineChartProps {
  data: ChartDataPoint[];
  label: string;
  color?: string;
}

export function LineChart({ data, label, color = '#3b82f6' }: LineChartProps) {
  if (data.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500 text-sm">
        No data available
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={200}>
      <RechartsLineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis
          dataKey="timestamp"
          tickFormatter={(v: string) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          stroke="#64748b"
          fontSize={12}
        />
        <YAxis stroke="#64748b" fontSize={12} />
        <Tooltip
          labelFormatter={(v) => new Date(String(v)).toLocaleString()}
          formatter={(v) => [v as number, label]}
          contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: 8, color: '#e2e8f0' }}
        />
        <Line
          type="monotone"
          dataKey="value"
          stroke={color}
          dot={false}
          connectNulls={false}
          name={label}
        />
      </RechartsLineChart>
    </ResponsiveContainer>
  );
}
```

**AgentsListPage.tsx:**

```tsx
import { useNavigate } from 'react-router-dom';
import { useAgents } from '../../hooks/useAgents.js';
import { AgentsTable } from '../../components/agents/AgentsTable.js';
import { EmptyState } from '../../components/shared/EmptyState.js';
import { ErrorState } from '../../components/shared/ErrorState.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function AgentsListPage() {
  const { agents, loading, error, refetch } = useAgents();
  const navigate = useNavigate();

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (agents.length === 0) {
    return (
      <EmptyState
        title="No agents found"
        subtitle="Register your first agent to start monitoring your infrastructure."
      />
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Agents</h1>
      <AgentsTable agents={agents} onAgentClick={(id) => navigate(`/agents/${id}`)} />
    </div>
  );
}
```

**AgentDetailPage.tsx:**

```tsx
import { useParams, useNavigate } from 'react-router-dom';
import { useAgent } from '../../hooks/useAgent.js';
import { useAgentMetrics } from '../../hooks/useAgentMetrics.js';
import { AgentInfoCard } from '../../components/agents/AgentInfoCard.js';
import { AgentMetricsPanel } from '../../components/agents/AgentMetricsPanel.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';
import { ErrorState } from '../../components/shared/ErrorState.js';

export function AgentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { agent, loading, error } = useAgent(id!);
  const { metrics, range, setRange } = useAgentMetrics(id!);

  if (loading) return <LoadingSpinner />;
  if (error || !agent) {
    return (
      <ErrorState
        message={error ?? 'Agent not found'}
        onRetry={() => navigate('/agents')}
      />
    );
  }

  return (
    <div>
      <button
        onClick={() => navigate('/agents')}
        className="text-sm text-slate-400 hover:text-slate-200 mb-4 inline-block transition-colors"
      >
        &larr; Back to agents
      </button>
      <AgentInfoCard agent={agent} />
      <div className="mt-6">
        <AgentMetricsPanel metrics={metrics} range={range} onRangeChange={setRange} />
      </div>
    </div>
  );
}
```

**Step: Run tests**

```bash
cd packages/dashboard && pnpm test
```

---

### Task 4: Migrate Commands Page + Components (Agent 4)

**Files to modify:**
- `packages/dashboard/src/components/commands/AgentSelector.tsx`
- `packages/dashboard/src/components/commands/CommandForm.tsx`
- `packages/dashboard/src/components/commands/CommandOutput.tsx`
- `packages/dashboard/src/components/commands/CommandHistory.tsx`
- `packages/dashboard/src/pages/commands/CommandsPage.tsx`

**AgentSelector.tsx:**

```tsx
import { useState } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from '../agents/AgentStatusBadge.js';

interface AgentSelectorProps {
  agents: AgentInfo[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

export function AgentSelector({ agents, selected, onChange }: AgentSelectorProps) {
  const [search, setSearch] = useState('');

  const filtered = agents.filter(
    (a) => !selected.includes(a.id) && a.name.toLowerCase().includes(search.toLowerCase()),
  );
  const selectedAgents = agents.filter((a) => selected.includes(a.id));

  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {selectedAgents.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-700 text-slate-200 rounded-full text-sm">
            {a.name}
            <button
              aria-label={`Remove ${a.name}`}
              onClick={() => onChange(selected.filter((id) => id !== a.id))}
              className="text-slate-400 hover:text-slate-200"
            >
              &times;
            </button>
          </span>
        ))}
      </div>
      <input
        type="text"
        placeholder="Search agents..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full"
      />
      {search && filtered.length > 0 && (
        <ul className="border border-slate-700 rounded-md mt-1 overflow-hidden">
          {filtered.map((a) => (
            <li
              key={a.id}
              onClick={() => { onChange([...selected, a.id]); setSearch(''); }}
              className="px-3 py-2 flex items-center gap-2 cursor-pointer hover:bg-slate-800 text-slate-300"
            >
              <AgentStatusBadge status={a.status} />
              {a.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

**CommandForm.tsx:**

```tsx
import { useState } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { AgentSelector } from './AgentSelector.js';

export interface CommandSubmitData {
  agentIds: string[];
  command: string;
  timeout: number;
}

interface CommandFormProps {
  agents: AgentInfo[];
  selectedAgents: string[];
  onSelectedAgentsChange: (ids: string[]) => void;
  onSubmit: (data: CommandSubmitData) => void;
}

export function CommandForm({ agents, selectedAgents, onSelectedAgentsChange, onSubmit }: CommandFormProps) {
  const [command, setCommand] = useState('');
  const [timeout, setTimeout_] = useState(60);

  const canSubmit = selectedAgents.length > 0 && command.trim().length > 0;

  function handleSubmit() {
    if (!canSubmit) return;
    onSubmit({ agentIds: selectedAgents, command: command.trim(), timeout });
  }

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <h3 className="text-slate-200 font-semibold mb-3">Send Command</h3>
      <AgentSelector agents={agents} selected={selectedAgents} onChange={onSelectedAgentsChange} />
      <textarea
        placeholder="Enter a command..."
        value={command}
        onChange={(e) => setCommand(e.target.value)}
        className="w-full min-h-[80px] mt-3 font-mono text-sm"
      />
      <div className="flex items-center gap-3 mt-3">
        <label className="text-sm text-slate-400 flex items-center gap-2">
          Timeout (s):
          <input
            type="number"
            value={timeout}
            onChange={(e) => setTimeout_(Number(e.target.value))}
            min={5}
            max={3600}
            className="w-20"
          />
        </label>
        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-md px-6 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed"
        >
          Execute
        </button>
      </div>
    </div>
  );
}
```

**CommandOutput.tsx:**

```tsx
import { TerminalViewer } from '../shared/TerminalViewer.js';

interface CommandOutputProps {
  command: string;
  agentName: string;
  status: 'running' | 'success' | 'failure' | 'timeout';
  output: string;
  exitCode?: number;
  duration?: number;
}

const STATUS_CLASSES: Record<string, string> = {
  running: 'text-blue-400',
  success: 'text-emerald-400',
  failure: 'text-red-400',
  timeout: 'text-amber-400',
};

export function CommandOutput({ command, agentName, status, output, exitCode, duration }: CommandOutputProps) {
  return (
    <div className="border border-slate-700 rounded-lg mt-4 overflow-hidden">
      <div className="px-4 py-2 border-b border-slate-700 flex justify-between items-center bg-slate-800">
        <span className="text-slate-300">
          <strong>{agentName}</strong> &mdash; <code className="text-sm text-slate-400">{command}</code>
        </span>
        <span className={`font-semibold text-sm ${STATUS_CLASSES[status]}`}>
          {status === 'running' ? 'Executing...' : status}
        </span>
      </div>
      <TerminalViewer content={output} />
      {status !== 'running' && (
        <div className="px-4 py-1.5 text-xs text-slate-500 border-t border-slate-700/50">
          {exitCode !== undefined && <span>Exit code: {exitCode}</span>}
          {duration !== undefined && <span className="ml-4">Duration: {duration}ms</span>}
        </div>
      )}
    </div>
  );
}
```

**CommandHistory.tsx:**

```tsx
import { useState } from 'react';
import { TerminalViewer } from '../shared/TerminalViewer.js';

export interface HistoryCommand {
  id: string;
  command: string;
  agentName: string;
  status: string;
  created_at: string;
  duration_ms: number;
  output: string;
}

interface CommandHistoryProps {
  commands: HistoryCommand[];
}

export function CommandHistory({ commands }: CommandHistoryProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (commands.length === 0) {
    return <p className="text-slate-500 text-sm">No commands sent yet.</p>;
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Command</th>
          <th>Agent</th>
          <th>Status</th>
          <th>Duration</th>
        </tr>
      </thead>
      <tbody>
        {commands.map((cmd) => (
          <tr key={cmd.id} className="cursor-pointer">
            <td colSpan={4} className="!p-0">
              <div
                onClick={() => setExpanded(expanded === cmd.id ? null : cmd.id)}
                className="grid grid-cols-4 px-4 py-3"
              >
                <span className="font-mono text-sm">{cmd.command}</span>
                <span>{cmd.agentName}</span>
                <span className={cmd.status === 'success' ? 'text-emerald-400' : 'text-red-400'}>{cmd.status}</span>
                <span className="text-slate-400">{cmd.duration_ms}ms</span>
              </div>
              {expanded === cmd.id && (
                <div className="px-4 pb-3">
                  <TerminalViewer content={cmd.output} />
                </div>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

**CommandsPage.tsx:**

```tsx
import { useState } from 'react';
import { useAgents } from '../../hooks/useAgents.js';
import { CommandForm, type CommandSubmitData } from '../../components/commands/CommandForm.js';
import { CommandOutput } from '../../components/commands/CommandOutput.js';
import { CommandHistory, type HistoryCommand } from '../../components/commands/CommandHistory.js';

interface ActiveCommand {
  id: string;
  command: string;
  agentName: string;
  status: 'running' | 'success' | 'failure' | 'timeout';
  output: string;
  exitCode?: number;
  duration?: number;
}

export function CommandsPage() {
  const { agents } = useAgents();
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [activeCommands, setActiveCommands] = useState<ActiveCommand[]>([]);
  const [history] = useState<HistoryCommand[]>([]);

  function handleSubmit(data: CommandSubmitData) {
    const agentName = agents.find((a) => a.id === data.agentIds[0])?.name ?? 'Unknown';
    const newCmd: ActiveCommand = {
      id: crypto.randomUUID(),
      command: data.command,
      agentName,
      status: 'running',
      output: '',
    };
    setActiveCommands((prev) => [newCmd, ...prev]);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Commands</h1>
      <CommandForm
        agents={agents}
        selectedAgents={selectedAgents}
        onSelectedAgentsChange={setSelectedAgents}
        onSubmit={handleSubmit}
      />
      {activeCommands.map((cmd) => (
        <CommandOutput
          key={cmd.id}
          command={cmd.command}
          agentName={cmd.agentName}
          status={cmd.status}
          output={cmd.output}
          exitCode={cmd.exitCode}
          duration={cmd.duration}
        />
      ))}
      <div className="mt-6">
        <h2 className="text-lg font-semibold text-slate-200 mb-3">History</h2>
        <CommandHistory commands={history} />
      </div>
    </div>
  );
}
```

**Step: Run tests**

```bash
cd packages/dashboard && pnpm test
```

---

### Task 5: Migrate Approvals + Diagnostics (Agent 5)

**Files to modify:**
- `packages/dashboard/src/components/approvals/RiskLevelBadge.tsx`
- `packages/dashboard/src/pages/approvals/PendingApprovalsList.tsx`
- `packages/dashboard/src/pages/approvals/ApprovalsPage.tsx`
- `packages/dashboard/src/pages/diagnostics/DiagnosticPage.tsx`
- `packages/dashboard/src/pages/diagnostics/DiagnosticPageWrapper.tsx` (no style changes needed)
- `packages/dashboard/src/pages/diagnostics/components/DiagnosticTriggerButton.tsx`
- `packages/dashboard/src/pages/diagnostics/components/DiagnosticProgress.tsx`
- `packages/dashboard/src/pages/diagnostics/components/RootCauseCard.tsx`
- `packages/dashboard/src/pages/diagnostics/components/ActionCard.tsx`
- `packages/dashboard/src/pages/diagnostics/components/FeedbackPrompt.tsx`
- `packages/dashboard/src/pages/diagnostics/components/DiagnosticHistory.tsx`
- `packages/dashboard/src/pages/diagnostics/components/DiagnosticsListPage.tsx`

**RiskLevelBadge.tsx:**

```tsx
import type { RiskLevel } from '@it-agents/shared';

const RISK_STYLES: Record<RiskLevel, string> = {
  low: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  medium: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  critical: 'bg-red-500/10 text-red-400 border-red-500/20',
};

const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

interface RiskLevelBadgeProps {
  level: RiskLevel;
}

export function RiskLevelBadge({ level }: RiskLevelBadgeProps) {
  return (
    <span
      aria-label={`Risk: ${RISK_LABELS[level]}`}
      className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${RISK_STYLES[level]}`}
    >
      {RISK_LABELS[level]}
    </span>
  );
}
```

**PendingApprovalsList.tsx:**

```tsx
import { RiskLevelBadge } from '../../components/approvals/RiskLevelBadge.js';
import type { RiskLevel } from '@it-agents/shared';

export interface ApprovalRequestItem {
  id: string;
  agent_id: string;
  agent_name?: string;
  action: string;
  risk_level: RiskLevel;
  status: string;
  timeout_at: string;
  created_at: string;
}

interface PendingApprovalsListProps {
  requests: ApprovalRequestItem[];
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}

function formatTimeRemaining(timeoutAt: string): string {
  const remaining = new Date(timeoutAt).getTime() - Date.now();
  if (remaining <= 0) return 'Expired';
  const minutes = Math.floor(remaining / 60000);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}

export function PendingApprovalsList({ requests, onApprove, onReject }: PendingApprovalsListProps) {
  if (requests.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500">
        <p>No hay solicitudes pendientes</p>
        <p className="text-sm mt-1">Los agents operan de forma autonoma o no requieren aprobacion.</p>
      </div>
    );
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Riesgo</th>
          <th>Agent</th>
          <th>Accion</th>
          <th>Tiempo</th>
          <th>Acciones</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((req) => (
          <tr key={req.id}>
            <td><RiskLevelBadge level={req.risk_level} /></td>
            <td>{req.agent_name ?? req.agent_id}</td>
            <td>{req.action}</td>
            <td className="text-sm">{formatTimeRemaining(req.timeout_at)}</td>
            <td>
              <button
                onClick={() => onApprove(req.id)}
                className="text-emerald-400 hover:text-emerald-300 text-sm font-medium mr-3 transition-colors"
              >
                Aprobar
              </button>
              <button
                onClick={() => onReject(req.id)}
                className="text-red-400 hover:text-red-300 text-sm font-medium transition-colors"
              >
                Rechazar
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

**ApprovalsPage.tsx:**

```tsx
import { useState, useEffect, useCallback } from 'react';
import { PendingApprovalsList } from './PendingApprovalsList.js';
import type { ApprovalRequestItem } from './PendingApprovalsList.js';
import { useApiClient } from '../../hooks/useApiClient.js';

type Tab = 'pending' | 'history';

export function ApprovalsPage() {
  const api = useApiClient();
  const [activeTab, setActiveTab] = useState<Tab>('pending');
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<ApprovalRequestItem[]>('/approval-requests?status=pending');
      setRequests(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const handleApprove = async (id: string) => {
    await api.put(`/approval-requests/${id}/decide`, { decision: 'approved' });
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  const handleReject = async (id: string) => {
    await api.put(`/approval-requests/${id}/decide`, { decision: 'rejected' });
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'pending', label: `Pendientes (${requests.length})` },
    { key: 'history', label: 'Historial' },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-4">Aprobaciones</h1>
      <div className="flex gap-1 mb-4">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            role="button"
            aria-pressed={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 text-sm rounded-md transition-colors ${
              activeTab === tab.key
                ? 'bg-slate-800 text-slate-100 font-medium'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'pending' && (
        loading ? (
          <p className="text-slate-400">Cargando...</p>
        ) : (
          <PendingApprovalsList
            requests={requests}
            onApprove={handleApprove}
            onReject={handleReject}
          />
        )
      )}

      {activeTab === 'history' && (
        <p className="text-slate-500 p-4">Historial de decisiones (proximamente)</p>
      )}
    </div>
  );
}
```

**DiagnosticTriggerButton.tsx:**

```tsx
interface DiagnosticTriggerButtonProps {
  agentStatus: string;
  inProgress: boolean;
  onClick: () => void;
}

export function DiagnosticTriggerButton({ agentStatus, inProgress, onClick }: DiagnosticTriggerButtonProps) {
  const isDisabled = agentStatus === 'offline' || inProgress;

  return (
    <button
      onClick={onClick}
      disabled={isDisabled}
      title={agentStatus === 'offline' ? 'Agent offline' : inProgress ? 'Diagnostico en curso' : ''}
      className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed"
    >
      {inProgress ? 'Diagnostico en curso' : 'Diagnosticar'}
    </button>
  );
}
```

**DiagnosticProgress.tsx:**

```tsx
interface DiagnosticProgressProps {
  status: 'pending' | 'analyzing';
}

export function DiagnosticProgress({ status }: DiagnosticProgressProps) {
  return (
    <div className="space-y-4 py-8">
      <div
        data-testid="step-1"
        className={`flex items-center gap-3 p-3 rounded-lg ${
          status === 'pending' ? 'bg-blue-500/10 border border-blue-500/20' : 'bg-emerald-500/10 border border-emerald-500/20'
        }`}
      >
        <div className={`w-2 h-2 rounded-full ${status === 'pending' ? 'bg-blue-500 animate-pulse' : 'bg-emerald-500'}`} />
        <span className={`text-sm ${status === 'pending' ? 'text-blue-400' : 'text-emerald-400'}`}>
          Recolectando datos del servidor...
        </span>
      </div>
      <div
        data-testid="step-2"
        className={`flex items-center gap-3 p-3 rounded-lg ${
          status === 'analyzing' ? 'bg-blue-500/10 border border-blue-500/20' : 'bg-slate-800 border border-slate-700'
        }`}
      >
        <div className={`w-2 h-2 rounded-full ${status === 'analyzing' ? 'bg-blue-500 animate-pulse' : 'bg-slate-600'}`} />
        <span className={`text-sm ${status === 'analyzing' ? 'text-blue-400' : 'text-slate-500'}`}>
          Analizando con inteligencia artificial...
        </span>
      </div>
    </div>
  );
}
```

**RootCauseCard.tsx:**

```tsx
interface RootCauseCardProps {
  summary: string;
  details: string;
  confidence: number;
}

function getConfidenceStyle(confidence: number): string {
  if (confidence >= 0.8) return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  if (confidence >= 0.5) return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
  return 'bg-red-500/10 text-red-400 border-red-500/20';
}

export function RootCauseCard({ summary, details, confidence }: RootCauseCardProps) {
  const percentage = Math.round(confidence * 100);

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mb-4">
      <div className="flex justify-between items-start">
        <h3 className="text-slate-100 font-semibold">{summary}</h3>
        <span
          data-testid="confidence-badge"
          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${getConfidenceStyle(confidence)}`}
        >
          {percentage}%
        </span>
      </div>
      <p className="text-slate-400 text-sm mt-2">{details}</p>
    </div>
  );
}
```

**ActionCard.tsx:**

```tsx
import type { RiskLevel } from '@it-agents/shared';

interface ActionProps {
  description: string;
  command: string | null;
  risk_level: RiskLevel;
  expected_outcome: string;
  order: number;
}

interface ActionCardProps {
  action: ActionProps;
  onAccept: () => void;
  onModify: () => void;
  onDismiss: () => void;
}

const RISK_COLORS: Record<RiskLevel, string> = {
  low: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  medium: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  critical: 'bg-red-500/10 text-red-400 border-red-500/20',
};

export function ActionCard({ action, onAccept, onModify, onDismiss }: ActionCardProps) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mb-3">
      <div className="flex justify-between items-center mb-2">
        <span className="text-slate-200">{action.description}</span>
        <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${RISK_COLORS[action.risk_level]}`}>
          {action.risk_level}
        </span>
      </div>
      {action.command && (
        <code className="block bg-slate-950 text-emerald-400 px-3 py-2 rounded font-mono text-sm my-2">
          {action.command}
        </code>
      )}
      <p className="text-slate-400 text-sm mb-3">{action.expected_outcome}</p>
      <div className="flex gap-2">
        <button
          onClick={onAccept}
          aria-label="Aceptar"
          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-md px-3 py-1.5 text-sm transition-colors"
        >
          Aceptar
        </button>
        <button
          onClick={onModify}
          aria-label="Modificar"
          className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-3 py-1.5 text-sm transition-colors"
        >
          Modificar
        </button>
        <button
          onClick={onDismiss}
          aria-label="Descartar"
          className="text-slate-400 hover:text-slate-200 rounded-md px-3 py-1.5 text-sm transition-colors"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}
```

**FeedbackPrompt.tsx:**

```tsx
interface FeedbackPromptProps {
  actionExecuted: boolean;
  onFeedback: (resolved: boolean | null) => void;
}

export function FeedbackPrompt({ actionExecuted, onFeedback }: FeedbackPromptProps) {
  if (!actionExecuted) return null;

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mt-4">
      <p className="text-slate-200 mb-3">El diagnostico resolvio el problema?</p>
      <div className="flex gap-2">
        <button
          onClick={() => onFeedback(true)}
          aria-label="Si"
          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
        >
          Si
        </button>
        <button
          onClick={() => onFeedback(false)}
          aria-label="No"
          className="bg-red-600 hover:bg-red-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
        >
          No
        </button>
        <button
          onClick={() => onFeedback(null)}
          aria-label="Omitir"
          className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
        >
          Omitir
        </button>
      </div>
    </div>
  );
}
```

**DiagnosticHistory.tsx:**

```tsx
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
```

**DiagnosticsListPage.tsx:**

```tsx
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
```

**DiagnosticPage.tsx:**

```tsx
import type { RiskLevel } from '@it-agents/shared';
import { DiagnosticProgress } from './components/DiagnosticProgress.js';
import { RootCauseCard } from './components/RootCauseCard.js';
import { ActionCard } from './components/ActionCard.js';

interface DiagnosticResultData {
  root_cause: { summary: string; details: string; confidence: number };
  recommended_actions: Array<{
    description: string;
    command: string | null;
    risk_level: RiskLevel;
    expected_outcome: string;
    order: number;
  }>;
}

interface DiagnosticPageProps {
  status: 'pending' | 'analyzing' | 'completed' | 'failed' | 'timeout';
  result: DiagnosticResultData | null;
  error: string | null;
  onRetry: () => void;
  onAcceptAction: (idx: number) => void;
  onModifyAction: (idx: number) => void;
  onDismissAction: (idx: number) => void;
}

export function DiagnosticPage({
  status,
  result,
  error,
  onRetry,
  onAcceptAction,
  onModifyAction,
  onDismissAction,
}: DiagnosticPageProps) {
  if (status === 'pending' || status === 'analyzing') {
    return <DiagnosticProgress status={status} />;
  }

  if (status === 'failed' || status === 'timeout') {
    return (
      <div className="text-center py-8">
        <p className="text-red-400">{error ?? 'Diagnostico fallido'}</p>
        <button
          onClick={onRetry}
          aria-label="Reintentar"
          className="mt-4 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (status === 'completed' && result) {
    return (
      <div>
        <RootCauseCard
          summary={result.root_cause.summary}
          details={result.root_cause.details}
          confidence={result.root_cause.confidence}
        />
        <h3 className="text-lg font-semibold text-slate-200 mb-3">Acciones Recomendadas</h3>
        {result.recommended_actions.map((action, idx) => (
          <ActionCard
            key={idx}
            action={action}
            onAccept={() => onAcceptAction(idx)}
            onModify={() => onModifyAction(idx)}
            onDismiss={() => onDismissAction(idx)}
          />
        ))}
      </div>
    );
  }

  return null;
}
```

**Step: Run tests**

```bash
cd packages/dashboard && pnpm test
```

---

### Task 6: Migrate Settings + ScheduledTasks (Agent 6)

**Files to modify:**
- `packages/dashboard/src/pages/settings/SettingsPage.tsx`
- `packages/dashboard/src/pages/settings/ApprovalSettingsSection.tsx`
- `packages/dashboard/src/pages/settings/RetentionSettingsSection.tsx`
- `packages/dashboard/src/pages/settings/AlertSettingsSection.tsx`
- `packages/dashboard/src/pages/settings/UsersPage.tsx`
- `packages/dashboard/src/pages/settings/components/UsersList.tsx`
- `packages/dashboard/src/pages/settings/components/InviteUserDialog.tsx`
- `packages/dashboard/src/pages/ScheduledTasks/index.tsx`
- `packages/dashboard/src/pages/ScheduledTasks/ScheduledTasksList.tsx`
- `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskForm.tsx`
- `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskDetail.tsx`

**SettingsPage.tsx:**

```tsx
import { useState } from 'react';
import { ApprovalSettingsSection } from './ApprovalSettingsSection.js';
import { RetentionSettingsSection } from './RetentionSettingsSection.js';
import { AlertSettingsSection } from './AlertSettingsSection.js';

type Section = 'general' | 'approval' | 'retention' | 'alerts';

interface Settings {
  general: { name: string; tenant_id: string; created_at: string };
  approval_policy: { mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous'; allowlist: string[] };
  retention: { days: number };
  alerts: { cpu_threshold: number; memory_threshold: number; disk_threshold: number };
}

interface SettingsPageProps {
  settings: Settings;
  onSave: (section: string, data: unknown) => void;
}

const SECTIONS: { key: Section; label: string }[] = [
  { key: 'general', label: 'General' },
  { key: 'approval', label: 'Approval' },
  { key: 'retention', label: 'Retention' },
  { key: 'alerts', label: 'Alerts' },
];

export function SettingsPage({ settings, onSave }: SettingsPageProps) {
  const [activeSection, setActiveSection] = useState<Section>('general');

  return (
    <div className="flex gap-6">
      <nav>
        <ul className="space-y-1">
          {SECTIONS.map((s) => (
            <li key={s.key}>
              <button
                onClick={() => setActiveSection(s.key)}
                className={`block w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                  activeSection === s.key
                    ? 'bg-slate-800 text-slate-100 font-medium'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="flex-1">
        {activeSection === 'general' && (
          <div>
            <h2 className="text-xl font-bold text-slate-100 mb-4">General</h2>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-slate-400 inline">Tenant Name:</dt> <dd className="text-slate-200 inline">{settings.general.name}</dd></div>
              <div><dt className="text-slate-400 inline">Tenant ID:</dt> <dd className="text-slate-200 inline font-mono">{settings.general.tenant_id}</dd></div>
              <div><dt className="text-slate-400 inline">Created:</dt> <dd className="text-slate-200 inline">{settings.general.created_at}</dd></div>
            </dl>
          </div>
        )}

        {activeSection === 'approval' && (
          <ApprovalSettingsSection
            policy={settings.approval_policy}
            onSave={(policy) => onSave('approval_policy', policy)}
          />
        )}

        {activeSection === 'retention' && (
          <RetentionSettingsSection
            days={settings.retention.days}
            onSave={(days) => onSave('retention', { days })}
          />
        )}

        {activeSection === 'alerts' && (
          <AlertSettingsSection
            thresholds={settings.alerts}
            onSave={(thresholds) => onSave('alerts', thresholds)}
          />
        )}
      </main>
    </div>
  );
}
```

**ApprovalSettingsSection.tsx:**

```tsx
import { useState } from 'react';

interface ApprovalPolicy {
  mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous';
  allowlist: string[];
}

interface ApprovalSettingsSectionProps {
  policy: ApprovalPolicy;
  onSave: (policy: ApprovalPolicy) => void;
}

const POLICIES = [
  { value: 'always-ask', label: 'Always Ask', description: 'Require approval for every action' },
  { value: 'allowlist', label: 'Allowlist', description: 'Only approved actions run without approval' },
  { value: 'critical-only', label: 'Critical Only', description: 'Only critical actions require approval' },
  { value: 'autonomous', label: 'Autonomous', description: 'Agent runs all actions without approval' },
] as const;

export function ApprovalSettingsSection({ policy, onSave }: ApprovalSettingsSectionProps) {
  const [mode, setMode] = useState<ApprovalPolicy['mode']>(policy.mode);
  const [allowlist, setAllowlist] = useState<string[]>(policy.allowlist);

  const handleSave = () => {
    onSave({ mode, allowlist });
  };

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Approval Policy</h2>
      <div className="space-y-3">
        {POLICIES.map((p) => (
          <label key={p.value} className="flex items-start gap-3 p-3 rounded-lg hover:bg-slate-800/50 cursor-pointer transition-colors">
            <input
              type="radio"
              name="approval-policy"
              value={p.value}
              aria-label={p.value}
              checked={mode === p.value}
              onChange={() => setMode(p.value)}
              className="mt-0.5"
            />
            <div>
              <div className="text-slate-200 font-medium">{p.label}</div>
              <div className="text-slate-400 text-sm">{p.description}</div>
            </div>
          </label>
        ))}
      </div>

      {mode === 'allowlist' && (
        <div data-testid="allowlist-editor" className="mt-4 bg-slate-800 border border-slate-700 rounded-lg p-4">
          <h3 className="text-slate-200 font-semibold mb-2">Allowed Actions</h3>
          {allowlist.map((action, idx) => (
            <div key={idx} className="flex justify-between items-center py-1">
              <span className="text-slate-300 text-sm">{action}</span>
              <button
                onClick={() => setAllowlist(allowlist.filter((_, i) => i !== idx))}
                className="text-red-400 hover:text-red-300 text-sm transition-colors"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={handleSave}
        className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
      >
        Save Changes
      </button>
    </div>
  );
}
```

**RetentionSettingsSection.tsx:**

```tsx
import { useState } from 'react';

interface RetentionSettingsSectionProps {
  days: number;
  onSave: (days: number) => void;
}

export function RetentionSettingsSection({ days, onSave }: RetentionSettingsSectionProps) {
  const [value, setValue] = useState(days);

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Data Retention</h2>
      <label className="block">
        <span className="text-slate-300 text-sm">Retention (days)</span>
        <input
          type="number"
          aria-label="Retention"
          min={1}
          max={365}
          value={value}
          onChange={(e) => setValue(parseInt(e.target.value) || 0)}
          className="block w-32 mt-1"
        />
      </label>
      <p className="text-slate-400 text-sm mt-2">Metrics older than {value} days will be deleted automatically.</p>
      <button
        onClick={() => onSave(value)}
        className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
      >
        Save Changes
      </button>
    </div>
  );
}
```

**AlertSettingsSection.tsx:**

```tsx
import { useState } from 'react';

interface AlertThresholds {
  cpu_threshold: number;
  memory_threshold: number;
  disk_threshold: number;
}

interface AlertSettingsSectionProps {
  thresholds: AlertThresholds;
  onSave: (thresholds: AlertThresholds) => void;
}

export function AlertSettingsSection({ thresholds, onSave }: AlertSettingsSectionProps) {
  const [values, setValues] = useState<AlertThresholds>(thresholds);

  const update = (field: keyof AlertThresholds, val: string) => {
    setValues({ ...values, [field]: parseInt(val) || 0 });
  };

  const fields: { key: keyof AlertThresholds; label: string }[] = [
    { key: 'cpu_threshold', label: 'CPU (%)' },
    { key: 'memory_threshold', label: 'Memory (%)' },
    { key: 'disk_threshold', label: 'Disk (%)' },
  ];

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Alert Thresholds</h2>
      <div className="space-y-3">
        {fields.map(({ key, label }) => (
          <label key={key} className="block">
            <span className="text-slate-300 text-sm">{label}</span>
            <input
              type="number"
              aria-label={label.split(' ')[0]}
              min={0}
              max={100}
              value={values[key]}
              onChange={(e) => update(key, e.target.value)}
              className="block w-32 mt-1"
            />
          </label>
        ))}
      </div>
      <button
        onClick={() => onSave(values)}
        className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
      >
        Save Changes
      </button>
    </div>
  );
}
```

**UsersPage.tsx:**

```tsx
import { useState } from 'react';
import { UsersList } from './components/UsersList.js';
import { InviteUserDialog } from './components/InviteUserDialog.js';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
}

interface UsersPageProps {
  users: UserRow[];
  currentUserId: string;
  onInvite: (email: string, role: string) => void;
  onChangeRole: (userId: string, newRole: string) => void;
  onDelete: (userId: string) => void;
  inviteError?: string;
}

export function UsersPage({ users, currentUserId, onInvite, onChangeRole, onDelete, inviteError }: UsersPageProps) {
  const [showInvite, setShowInvite] = useState(false);

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-slate-100">
          Team Members <span className="text-slate-400 text-lg font-normal ml-2">{users.length}</span>
        </h1>
        <button
          onClick={() => setShowInvite(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Invite User
        </button>
      </div>

      <UsersList
        users={users}
        currentUserId={currentUserId}
        onChangeRole={onChangeRole}
        onDelete={onDelete}
      />

      <InviteUserDialog
        open={showInvite}
        onClose={() => setShowInvite(false)}
        onSubmit={(email, role) => {
          onInvite(email, role);
          setShowInvite(false);
        }}
        error={inviteError}
      />
    </div>
  );
}
```

**UsersList.tsx:**

```tsx
interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
}

interface UsersListProps {
  users: UserRow[];
  currentUserId: string;
  onChangeRole: (userId: string, newRole: string) => void;
  onDelete: (userId: string) => void;
}

export function UsersList({ users, currentUserId, onChangeRole, onDelete }: UsersListProps) {
  if (users.length === 0) {
    return <div className="text-slate-500 text-center py-8">Invite your team to get started</div>;
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Email</th>
          <th>Name</th>
          <th>Role</th>
          <th>Joined</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {users.map((user) => (
          <tr key={user.id}>
            <td>{user.email}</td>
            <td>{user.display_name}</td>
            <td>
              <span data-testid={`role-badge-${user.id}`} className="capitalize">{user.role}</span>
            </td>
            <td>{new Date(user.created_at).toLocaleDateString()}</td>
            <td>
              {user.id !== currentUserId && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Change role for ${user.email}`}
                    value={user.role}
                    onChange={(e) => onChangeRole(user.id, e.target.value)}
                    className="text-sm py-1"
                  >
                    <option value="admin">admin</option>
                    <option value="operator">operator</option>
                    <option value="viewer">viewer</option>
                  </select>
                  <button
                    aria-label={`Remove ${user.email}`}
                    onClick={() => onDelete(user.id)}
                    className="text-red-400 hover:text-red-300 text-sm transition-colors"
                  >
                    Remove
                  </button>
                </div>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

**InviteUserDialog.tsx:**

```tsx
import { useState } from 'react';

interface InviteUserDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (email: string, role: string) => void;
  error?: string;
}

export function InviteUserDialog({ open, onClose, onSubmit, error }: InviteUserDialogProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('operator');

  if (!open) return null;

  const handleSubmit = () => {
    onSubmit(email, role);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div data-testid="invite-dialog" className="bg-slate-800 border border-slate-700 rounded-lg p-6 w-full max-w-md">
        <h2 className="text-lg font-bold text-slate-100 mb-4">Invite User</h2>
        {error && <div role="alert" className="text-red-400 text-sm mb-3 bg-red-500/10 border border-red-500/20 rounded p-2">{error}</div>}
        <div className="space-y-3">
          <label className="block">
            <span className="text-slate-300 text-sm">Email</span>
            <input
              type="email"
              aria-label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              className="block w-full mt-1"
            />
          </label>
          <label className="block">
            <span className="text-slate-300 text-sm">Role</span>
            <select
              aria-label="Role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="block w-full mt-1"
            >
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="viewer">viewer</option>
            </select>
          </label>
        </div>
        <div className="flex gap-2 mt-4 justify-end">
          <button
            onClick={onClose}
            className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
          >
            Send Invite
          </button>
        </div>
      </div>
    </div>
  );
}
```

**ScheduledTasksPage (index.tsx):**

```tsx
import { useScheduledTasks } from '../../hooks/useScheduledTasks.js';
import { ScheduledTasksList } from './ScheduledTasksList.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function ScheduledTasksPage() {
  const { tasks, loading, error } = useScheduledTasks();

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Scheduled Tasks</h1>
      {loading && <LoadingSpinner />}
      {error && (
        <div role="alert" className="text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-4">
          Error: {error}
        </div>
      )}
      {!loading && !error && (
        <ScheduledTasksList tasks={tasks} onCreateClick={() => {}} />
      )}
    </div>
  );
}
```

**ScheduledTasksList.tsx:**

```tsx
import { useState } from 'react';
import type { ScheduledTask } from '@it-agents/shared';

export interface TaskWithAgent extends ScheduledTask {
  agent_id: string;
  agent_name: string;
}

type StatusFilter = 'all' | 'active' | 'paused' | 'error';

interface ScheduledTasksListProps {
  tasks: TaskWithAgent[];
  onCreateClick: () => void;
}

function formatSchedule(schedule: ScheduledTask['schedule']): string {
  switch (schedule.type) {
    case 'cron':
      return `cron: ${schedule.value}`;
    case 'every':
      return `every ${schedule.value}`;
    case 'at':
      return `at ${schedule.value}`;
  }
}

function matchesFilter(task: TaskWithAgent, filter: StatusFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'active':
      return task.enabled;
    case 'paused':
      return !task.enabled;
    case 'error':
      return task.last_status === 'failure';
  }
}

export function ScheduledTasksList({ tasks, onCreateClick }: ScheduledTasksListProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');

  if (tasks.length === 0) {
    return (
      <div className="text-center py-12 text-slate-500">
        <p>No scheduled tasks yet</p>
        <button
          onClick={onCreateClick}
          className="mt-3 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Crear tarea
        </button>
      </div>
    );
  }

  const filters: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Todas' },
    { key: 'active', label: 'Activa' },
    { key: 'paused', label: 'Pausada' },
    { key: 'error', label: 'Error' },
  ];

  const filtered = tasks.filter((t) => matchesFilter(t, filter));

  return (
    <div>
      <div className="flex gap-1 mb-4">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
              filter === f.key
                ? 'bg-slate-800 text-slate-100 font-medium'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <table role="grid">
        <thead>
          <tr>
            <th>Name</th>
            <th>Agent</th>
            <th>Schedule</th>
            <th>Last Result</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((task) => (
            <tr key={task.id}>
              <td className="font-medium">{task.name}</td>
              <td>{task.agent_name}</td>
              <td className="font-mono text-sm">{formatSchedule(task.schedule)}</td>
              <td>
                {task.last_status ? (
                  <span className={task.last_status === 'success' ? 'text-emerald-400' : task.last_status === 'failure' ? 'text-red-400' : 'text-slate-400'}>
                    {task.last_status}
                  </span>
                ) : (
                  <span className="text-slate-500">—</span>
                )}
              </td>
              <td>{task.enabled ? 'Active' : 'Paused'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

**ScheduledTaskForm.tsx:**

```tsx
import { useState } from 'react';
import type { TaskSchedule, TaskMode, TaskModel } from '@it-agents/shared';

export interface TaskFormData {
  name: string;
  agent_id: string;
  prompt: string;
  schedule: TaskSchedule;
  timeout_seconds: number;
  mode: TaskMode;
  model: TaskModel;
}

interface ScheduledTaskFormProps {
  agents: { id: string; name: string }[];
  onSubmit: (data: TaskFormData) => void;
  onCancel: () => void;
  initial?: Partial<TaskFormData>;
}

function describeCron(value: string): string {
  if (!value.trim()) return '';
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 5) return 'Invalid cron (need 5 fields)';
  return `Cron: ${value}`;
}

export function ScheduledTaskForm({ agents, onSubmit, onCancel, initial }: ScheduledTaskFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [agentId, setAgentId] = useState(initial?.agent_id ?? '');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [scheduleType, setScheduleType] = useState<TaskSchedule['type']>(initial?.schedule?.type ?? 'cron');
  const [scheduleValue, setScheduleValue] = useState(initial?.schedule?.value ?? '');
  const [timeout, setTimeout_] = useState(initial?.timeout_seconds ?? 300);
  const [mode, setMode] = useState<TaskMode>(initial?.mode ?? 'analysis');
  const [model, setModel] = useState<TaskModel>(initial?.model ?? 'standard');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      name,
      agent_id: agentId,
      prompt,
      schedule: { type: scheduleType, value: scheduleValue } as TaskSchedule,
      timeout_seconds: timeout,
      mode,
      model,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="task-name" className="block text-sm text-slate-300 mb-1">Name</label>
        <input id="task-name" value={name} onChange={(e) => setName(e.target.value)} required className="block w-full" />
      </div>

      <div>
        <label htmlFor="task-agent" className="block text-sm text-slate-300 mb-1">Agent</label>
        <select id="task-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} required className="block w-full">
          <option value="">Select agent...</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="task-prompt" className="block text-sm text-slate-300 mb-1">Prompt</label>
        <textarea id="task-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} required rows={4} className="block w-full font-mono text-sm" />
      </div>

      <div>
        <label htmlFor="task-schedule-type" className="block text-sm text-slate-300 mb-1">Schedule type</label>
        <select id="task-schedule-type" value={scheduleType} onChange={(e) => setScheduleType(e.target.value as TaskSchedule['type'])} className="block w-full">
          <option value="cron">Cron</option>
          <option value="every">Every (interval)</option>
          <option value="at">At (datetime)</option>
        </select>
      </div>

      <div>
        <label htmlFor="task-schedule-value" className="block text-sm text-slate-300 mb-1">Schedule value</label>
        <input id="task-schedule-value" value={scheduleValue} onChange={(e) => setScheduleValue(e.target.value)} required className="block w-full font-mono" />
        {scheduleType === 'cron' && scheduleValue && (
          <div data-testid="cron-preview" className="mt-1 text-sm text-slate-500">
            {describeCron(scheduleValue)}
          </div>
        )}
      </div>

      <div>
        <label htmlFor="task-timeout" className="block text-sm text-slate-300 mb-1">Timeout (seconds)</label>
        <input id="task-timeout" type="number" value={timeout} onChange={(e) => setTimeout_(Number(e.target.value))} min={10} max={3600} className="block w-32" />
      </div>

      <div className="flex gap-4">
        <div className="flex-1">
          <label htmlFor="task-mode" className="block text-sm text-slate-300 mb-1">Mode</label>
          <select id="task-mode" value={mode} onChange={(e) => setMode(e.target.value as TaskMode)} className="block w-full">
            <option value="analysis">Analysis</option>
            <option value="action">Action</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </div>
        <div className="flex-1">
          <label htmlFor="task-model" className="block text-sm text-slate-300 mb-1">Model</label>
          <select id="task-model" value={model} onChange={(e) => setModel(e.target.value as TaskModel)} className="block w-full">
            <option value="fast">Fast</option>
            <option value="standard">Standard</option>
            <option value="deep">Deep</option>
          </select>
        </div>
      </div>

      <div className="flex gap-3 justify-end pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Save
        </button>
      </div>
    </form>
  );
}
```

**ScheduledTaskDetail.tsx:**

```tsx
import { useState } from 'react';
import type { ScheduledTask } from '@it-agents/shared';

interface TaskExecution {
  id: string;
  started_at: string;
  finished_at: string;
  status: 'success' | 'failure';
  duration_ms: number;
}

interface ScheduledTaskDetailProps {
  task: ScheduledTask & { agent_id: string; agent_name: string };
  executions: TaskExecution[];
  onPause: () => void;
  onResume: () => void;
  onDelete: () => void;
  onBack: () => void;
}

function formatDuration(ms: number): string {
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${rem}s`;
}

function formatSchedule(schedule: ScheduledTask['schedule']): string {
  switch (schedule.type) {
    case 'cron':
      return `cron: ${schedule.value}`;
    case 'every':
      return `every ${schedule.value}`;
    case 'at':
      return `at ${schedule.value}`;
  }
}

export function ScheduledTaskDetail({ task, executions, onPause, onResume, onDelete, onBack }: ScheduledTaskDetailProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div>
      <button
        onClick={onBack}
        className="text-sm text-slate-400 hover:text-slate-200 mb-4 inline-block transition-colors"
      >
        &larr; Back
      </button>

      <h2 className="text-xl font-bold text-slate-100 mb-4">{task.name}</h2>

      <div className="grid grid-cols-2 gap-4 mb-6 bg-slate-800 border border-slate-700 rounded-lg p-4">
        <div><span className="text-slate-400 text-sm">Agent:</span> <span className="text-slate-200 ml-1">{task.agent_name}</span></div>
        <div><span className="text-slate-400 text-sm">Schedule:</span> <span className="text-slate-200 font-mono ml-1">{formatSchedule(task.schedule)}</span></div>
        <div><span className="text-slate-400 text-sm">Mode:</span> <span className="text-slate-200 ml-1">{task.mode}</span></div>
        <div><span className="text-slate-400 text-sm">Model:</span> <span className="text-slate-200 ml-1">{task.model}</span></div>
        <div><span className="text-slate-400 text-sm">Timeout:</span> <span className="text-slate-200 ml-1">{task.timeout_seconds}s</span></div>
        <div><span className="text-slate-400 text-sm">Total runs:</span> <span className="text-slate-200 ml-1">{task.total_runs}</span></div>
        <div><span className="text-slate-400 text-sm">Status:</span> <span className="text-slate-200 ml-1">{task.enabled ? 'Active' : 'Paused'}</span></div>
        <div>
          <span className="text-slate-400 text-sm">Last result:</span>{' '}
          {task.last_status ? (
            <span className={task.last_status === 'success' ? 'text-emerald-400' : 'text-red-400'}>{task.last_status}</span>
          ) : (
            <span className="text-slate-500">—</span>
          )}
        </div>
      </div>

      <div className="mb-4">
        <span className="text-slate-300 text-sm font-medium">Prompt:</span>
        <pre className="bg-slate-950 text-emerald-400 p-3 rounded-lg font-mono text-sm whitespace-pre-wrap mt-1">{task.prompt}</pre>
      </div>

      <div className="flex gap-3 mb-6">
        {task.enabled ? (
          <button onClick={onPause} className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors">Pause</button>
        ) : (
          <button onClick={onResume} className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-md px-4 py-2 text-sm transition-colors">Resume</button>
        )}
        {!confirmDelete ? (
          <button onClick={() => setConfirmDelete(true)} className="text-red-400 hover:text-red-300 rounded-md px-4 py-2 text-sm transition-colors">Delete</button>
        ) : (
          <button onClick={onDelete} className="bg-red-600 hover:bg-red-700 text-white rounded-md px-4 py-2 text-sm font-bold transition-colors">Confirm delete</button>
        )}
      </div>

      <h3 className="text-lg font-semibold text-slate-200 mb-3">Execution History</h3>
      {executions.length === 0 ? (
        <p className="text-slate-500 text-sm">No executions yet</p>
      ) : (
        <table role="grid">
          <thead>
            <tr>
              <th>Date</th>
              <th>Status</th>
              <th>Duration</th>
            </tr>
          </thead>
          <tbody>
            {executions.map((exec) => (
              <tr key={exec.id}>
                <td>{new Date(exec.started_at).toLocaleString()}</td>
                <td>
                  <span className={exec.status === 'success' ? 'text-emerald-400' : 'text-red-400'}>{exec.status}</span>
                </td>
                <td>{formatDuration(exec.duration_ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
```

**Step: Run tests**

```bash
cd packages/dashboard && pnpm test
```

---

### Task 7: Verification and Final Commit

**Step 1: Run typecheck**

```bash
cd packages/dashboard && pnpm typecheck
```

Expected: No errors.

**Step 2: Run all dashboard tests**

```bash
cd packages/dashboard && pnpm test
```

Expected: 131 tests pass.

**Step 3: Build check**

```bash
cd packages/dashboard && pnpm build
```

Expected: Build succeeds.

**Step 4: Final commit**

```bash
git add packages/dashboard/
git commit -m "feat(dashboard): migrate all components to Tailwind CSS v4 dark theme

Replaces all inline styles with Tailwind utility classes.
Dark professional theme with slate-900/950 backgrounds,
emerald/blue/red/amber accent colors.

Affected: Layout, 6 shared components, 4 home components,
10 agent components, 5 command components, 12 diagnostic/approval
components, 11 settings/task components."
```
