# Dashboard Tailwind CSS Dark Theme - Design Document

**Date:** 2026-02-19
**Status:** Approved
**Approach:** Big Bang migration with parallel agents

## Problem

The dashboard has zero CSS files and no styling framework. All ~45 components use inline `style={{}}` props with hardcoded colors. The result is a UI with browser-default buttons, unstyled tables, and no visual coherence — essentially raw HTML.

## Solution

Migrate the entire dashboard to Tailwind CSS v4 with a dark professional theme (slate-based, similar to Vercel/Linear/Grafana style).

## Technical Setup

- **Tailwind CSS v4** — CSS-first config with `@theme` directive
- **PostCSS** — already supported by Vite
- **Entry point:** `src/index.css` with `@import "tailwindcss"` + custom theme
- **No tailwind.config.js** — Tailwind v4 uses CSS-native configuration

## Design Tokens

```
Background:     slate-950 (body), slate-900 (sidebar), slate-800 (cards)
Borders:        slate-700
Text primary:   slate-100
Text secondary: slate-300
Text muted:     slate-400
Accent blue:    blue-500 (primary actions)
Accent green:   emerald-500 (success, online)
Accent red:     red-500 (danger, errors)
Accent amber:   amber-500 (warnings)
Accent orange:  orange-500 (pending)
Radius:         rounded-lg (cards), rounded-md (buttons/inputs)
Spacing:        4px grid (Tailwind default)
Font:           system-ui default, monospace for terminal/code
```

## Layout Structure

```
┌──────────────────────────────────────────────┐
│ Sidebar (w-56, bg-slate-900, border-r)       │
│ ├── Logo area (p-4)                          │
│ ├── Nav links (space-y-1, hover:bg-slate-800)│
│ └── User + logout (mt-auto, p-4)             │
├──────────────────────────────────────────────┤
│ Main area (flex-1, bg-slate-950)             │
│ ├── Header (h-14, border-b, flex between)    │
│ └── Content (p-6, overflow-auto)             │
└──────────────────────────────────────────────┘
```

## Component Patterns

### Cards
```
bg-slate-800 border border-slate-700 rounded-lg p-4
```

### Tables
```
Table: w-full
Thead: text-slate-400 text-sm uppercase
Tbody: divide-y divide-slate-700
Tr hover: hover:bg-slate-800/50
Td: px-4 py-3 text-slate-200
```

### Buttons
```
Primary: bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 transition
Danger:  bg-red-600 hover:bg-red-700 text-white rounded-md px-4 py-2 transition
Ghost:   text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md px-3 py-1.5
```

### Inputs
```
bg-slate-800 border border-slate-600 text-slate-100 rounded-md px-3 py-2
focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none
placeholder:text-slate-500
```

### Status Badges
```
Online:  bg-emerald-500/10 text-emerald-400 border border-emerald-500/20
Offline: bg-slate-500/10 text-slate-400 border border-slate-500/20
Error:   bg-red-500/10 text-red-400 border border-red-500/20
Busy:    bg-blue-500/10 text-blue-400 border border-blue-500/20
```

### Terminal Viewer
```
bg-slate-950 border border-slate-700 rounded-lg font-mono text-sm text-emerald-400 p-4
```

## Migration Strategy

### Phase 1: Setup
- Install `tailwindcss`, `@tailwindcss/vite`
- Create `src/index.css` with imports and theme
- Update `main.tsx` to import CSS
- Update `vite.config.ts` with Tailwind plugin

### Phase 2: Parallel component migration (6 agents)
1. Layout + shared components (EmptyState, ErrorState, Pagination, LoadingSpinner, TerminalViewer)
2. Home page (HomePage, SummaryCard, HealthOverview, ActivityFeed)
3. Agents pages (AgentsListPage, AgentDetailPage, AgentsTable, AgentStatusBadge, AgentInfoCard, AgentMetricsPanel, AgentTasksList, RecentCommandsList, TimeRangeSelector)
4. Commands page (CommandsPage, CommandForm, CommandOutput, CommandHistory, AgentSelector)
5. Approvals + Diagnostics (ApprovalsPage, PendingApprovalsList, RiskLevelBadge, DiagnosticPage, DiagnosticProgress, DiagnosticHistory, DiagnosticsListPage, RootCauseCard, ActionCard, FeedbackPrompt, DiagnosticTriggerButton)
6. Settings + ScheduledTasks (SettingsPage, ApprovalSettingsSection, RetentionSettingsSection, AlertSettingsSection, UsersPage, UsersList, InviteUserDialog, ScheduledTasksPage, ScheduledTasksList, ScheduledTaskForm, ScheduledTaskDetail)

### Phase 3: Verification
- `pnpm typecheck` passes
- `pnpm test` passes (131 tests)
- Visual spot-check via dev server

## What Does NOT Change

- Business logic in components
- Custom hooks (useAgents, useApiClient, etc.)
- TypeScript interfaces/types
- Test files (they use role/text queries, not CSS selectors)
- File/folder structure
- Package dependencies beyond Tailwind