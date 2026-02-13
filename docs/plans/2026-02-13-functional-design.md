# IT Agents Platform - Functional Design

## Vision

Platform SaaS multi-tenant for IT departments: AI agents deployed on servers and workstations that connect to a cloud orchestrator via Azure Service Bus. The agents perform sysadmin tasks autonomously (monitoring, diagnostics, configuration) with human-in-the-loop for critical actions.

## Architecture Overview

```
+------------------+       Azure Service Bus        +------------------+
|   Agent (Edge)   | <============================> |   Cloud (API)    |
|   OpenCode Runtime|   Topics + Subscriptions      |   Node.js/TS     |
|   Per server     |   Bidirectional & Secure       |                  |
+------------------+                                +--------+---------+
                                                             |
                                                    +--------+---------+
                                                    |   Dashboard      |
                                                    |   React          |
                                                    |   WebSocket + REST|
                                                    +------------------+
                                                             |
                                                    +--------+---------+
                                                    |   Azure OpenAI   |
                                                    |   Diagnostics    |
                                                    +------------------+
```

**Monorepo (pnpm workspaces)** with packages: agent, cloud-api, dashboard, shared.

**Auth**: Azure Entra ID (SSO) for users del dashboard, API keys + device fingerprint para agents.

**Base de datos**: Azure Database for PostgreSQL.

---

## 1. Lifecycle del Agent

### 1.1 Registration

When an agent starts for the first time on a machine:

1. The agent generates a unique device fingerprint (hardware ID, hostname, OS info)
2. Sends a registration request to the cloud via Service Bus with:
   - Device fingerprint
   - OS and hardware metadata
   - Agent version
   - Requested name (or auto-generated from hostname)
3. The cloud validates the request, creates the agent record, and returns:
   - Agent ID (UUID)
   - API key for future authentication
   - Assigned tenant
   - Initial configuration (polling intervals, enabled collectors, etc.)
4. The agent stores credentials locally in encrypted form

**On subsequent starts**, the agent authenticates with its stored API key + fingerprint (no re-registration needed).

### 1.2 Heartbeat and Presence

- The agent sends a heartbeat every **30 seconds** via Service Bus
- Each heartbeat includes: agent ID, timestamp, basic health metrics (CPU, memory, uptime)
- The cloud marks the agent with a **TTL of 60 seconds** (2x the heartbeat interval)
- If TTL expires without heartbeat, the agent transitions to **offline** state
- The dashboard shows real-time agent status updates via WebSocket

**Agent states:**

| State | Meaning |
|-------|---------|
| `online` | Active, sending heartbeats |
| `offline` | No heartbeat received within TTL |
| `busy` | Executing a command or task |
| `error` | Agent reported an error condition |
| `maintenance` | Manually paused by operator |
| `pending` | Registered but not yet connected |

### 1.3 Reconnection

When an agent loses connection to Service Bus:

- Automatic reconnection with **exponential backoff**: 1s, 2s, 4s, 8s, 16s, 32s, capped at 60s
- On reconnection, the agent:
  1. Re-authenticates with its API key
  2. Sends a full status report (not just heartbeat)
  3. Requests any pending commands queued during disconnection
  4. Resumes cron tasks that were paused
- The cloud replays any unacknowledged commands from the queue

### 1.4 Agent Update

- The cloud can push update notifications to agents via Service Bus
- The agent downloads the new version, validates checksum, and performs a graceful restart
- If the update fails, the agent rolls back to the previous version
- Update status is reported back to the cloud

---

## 2. Scheduled Tasks System (Cron)

### 2.1 Schedule Types

Agents can execute tasks on three types of schedules:

| Type | Example | Use Case |
|------|---------|----------|
| `at` | `2026-02-15T03:00:00Z` | One-time maintenance window |
| `every` | `every 5 minutes` | Regular monitoring checks |
| `cron` | `0 2 * * 0` | Weekly backup verification |

### 2.2 Task Definition

Each scheduled task includes:

- **Name and description**: Human-readable identifier
- **Schedule**: One of the three types above
- **Command or script**: What to execute
- **Timeout**: Maximum execution time before forced termination
- **Retry policy**: Number of retries, backoff strategy
- **Approval requirement**: Whether human approval is needed before execution
- **Alert conditions**: When to notify the cloud of results

### 2.3 Task Lifecycle

```
Created --> Scheduled --> [Approval needed?]
                              |           |
                              No         Yes
                              |           |
                          Executing   Pending Approval
                              |           |
                              |       Approved/Rejected
                              |           |
                          Completed   Executing/Cancelled
                              |
                     [Success/Failure?]
                        |          |
                    Success     Failure
                        |          |
                     Report   [Retry?]
                                |      |
                              Yes     No
                                |      |
                           Backoff  Report + Alert
```

### 2.4 Failure Handling

When a scheduled task fails:

- **Exponential backoff** between retries: base interval doubles each attempt
- **Max retries** configurable per task (default: 3)
- After max retries exhausted:
  - Task marked as `failed`
  - Alert sent to cloud
  - Notification pushed to dashboard (appears in approvals/alerts panel)
  - Optional: task auto-disables to prevent repeated failures
- **Backoff cap**: Maximum wait of 1 hour between retries

### 2.5 Cron Management

- Tasks can be created/modified/deleted from the dashboard or via API
- Changes propagate to agents via Service Bus
- Agents maintain a local copy of their task schedule for offline resilience
- When reconnecting, agents sync their local schedule with the cloud version

---

## 3. Human-in-the-Loop (Approval System)

### 3.1 Approval Policies

Each tenant can configure one of four approval policies:

| Policy | Behavior |
|--------|----------|
| `always-ask` | Every action requires human approval |
| `allowlist` | Only actions NOT on the allowlist require approval |
| `critical-only` | Only actions tagged as critical require approval |
| `autonomous` | No approval needed (full autonomy, not recommended for production) |

### 3.2 Approval Flow

```
Agent wants to execute action
        |
  [Policy check]
        |
  Needs approval? --No--> Execute directly
        |
       Yes
        |
  Create approval request
        |
  Send to cloud via Service Bus
        |
  Dashboard shows notification (WebSocket push)
        |
  Operator reviews: context, risk level, agent, command
        |
  [Decision]
    |        |         |
  Approve  Reject   Timeout
    |        |         |
  Execute  Cancel   Escalate or Cancel
    |
  Report result back
```

### 3.3 Approval Request Content

When an agent requests approval, the request includes:

- **What**: The exact command or action to execute
- **Why**: Context from the agent (what triggered it - cron, diagnostic, alert)
- **Where**: Agent name, hostname, IP, OS
- **Risk level**: Low / Medium / High / Critical (auto-assessed)
- **Timeout**: How long the approval is valid (configurable, default 1 hour)
- **Related data**: Relevant metrics, logs, or diagnostic output that led to the action

### 3.4 Bulk Approvals

- Operators can approve/reject multiple similar requests at once
- Example: "Approve disk cleanup on all agents with >90% disk usage"
- Bulk actions require confirmation ("Are you sure you want to approve 15 actions?")

### 3.5 Approval Audit Trail

Every approval decision is logged with:
- Who approved/rejected (user identity via Entra ID)
- When
- The original request
- The execution result (if approved)

---

## 4. Command Execution

### 4.1 Command Sources

Commands can originate from two sources:

| Source | Flow |
|--------|------|
| **Dashboard** (manual) | Operator selects agent(s) -> types command -> [approval if needed] -> execute |
| **Agent** (autonomous) | Cron task or diagnostic triggers action -> [approval if needed] -> execute |

### 4.2 Command Queue

- Commands are queued per agent in a FIFO queue
- Each command has an **idempotency key** to prevent duplicate execution
- If the agent is offline, commands remain queued until reconnection
- Commands have a **TTL** (time-to-live) after which they expire from the queue
- Queue visibility: operators can see pending commands per agent on the dashboard

### 4.3 Execution Model

1. Agent receives command from queue
2. Agent transitions to `busy` state
3. Command executes with:
   - **Timeout enforcement**: Kills execution if it exceeds configured timeout
   - **Output capture**: stdout and stderr captured in real-time
   - **Progress streaming**: Long-running commands stream output to the cloud
4. On completion, agent reports:
   - Exit code
   - Captured output (truncated if too large, full output stored in blob storage)
   - Execution duration
   - Resource impact (CPU/memory during execution)
5. Agent returns to `online` state

### 4.4 Command Templates

- Pre-defined command templates for common operations:
  - Restart service
  - Check disk space
  - View logs (last N lines)
  - Run diagnostic script
  - Apply configuration change
- Templates are tenant-configurable and can include parameters
- Templates reduce errors and enforce consistency

---

## 5. Monitoring and Metrics

### 5.1 Metric Collectors

Agents run lightweight metric collectors that gather:

| Collector | Metrics | Default Interval |
|-----------|---------|-------------------|
| **CPU** | Usage %, load average, per-core utilization | 30s |
| **Memory** | Used/free/cached, swap usage | 30s |
| **Disk** | Usage per mount point, I/O rates, inode usage | 60s |
| **Network** | Bandwidth in/out, connection count, errors | 30s |
| **Process** | Top processes by CPU/memory, process count | 60s |
| **Service** | Status of configured services (running/stopped) | 30s |
| **Custom** | User-defined scripts that output JSON metrics | Configurable |

### 5.2 Metric Delivery

- Metrics are **batched** and sent every collection interval (not one-by-one)
- Batching reduces Service Bus message volume
- On connection loss, metrics are buffered locally (up to configurable limit, default 1 hour)
- On reconnection, buffered metrics are sent in order

### 5.3 Alerts

Operators configure alert rules on the dashboard:

- **Threshold alerts**: "CPU > 90% for 5 minutes"
- **Absence alerts**: "No disk metrics received in 10 minutes"
- **Change alerts**: "Service X changed from running to stopped"
- **Compound alerts**: "CPU > 80% AND memory > 90%"

When an alert fires:
1. Notification appears on the dashboard (real-time via WebSocket)
2. Optional: trigger a diagnostic (see section 6)
3. Optional: trigger an automated action (with human-in-the-loop if configured)
4. Alert history is maintained for trend analysis

### 5.4 Metric Retention

- **Hot storage** (PostgreSQL): Last 7 days, full resolution
- **Warm storage**: Last 30 days, 5-minute aggregations
- **Cold storage** (Azure Blob): Beyond 30 days, hourly aggregations
- Retention periods configurable per tenant

---

## 6. Intelligent Diagnostics

### 6.1 Triggers

Diagnostics can be triggered by:

- **Alert**: Automatically when an alert fires (configurable)
- **Manual**: Operator clicks "Diagnose" on the dashboard
- **Cron**: Scheduled preventive diagnostics
- **Agent**: Agent detects anomaly and self-triggers

### 6.2 Diagnostic Flow

```
Trigger received
      |
  Gather context:
  - Recent metrics (last 30 min)
  - Recent logs
  - Service status
  - Running processes
  - Network connections
  - Disk state
      |
  Send context to Azure OpenAI
      |
  AI analyzes and returns:
  - Root cause assessment (with confidence level)
  - Recommended actions (ordered by priority)
  - Risk assessment for each action
  - Related past incidents (if any)
      |
  Present to operator on dashboard
      |
  Operator can:
  - Accept recommendation -> triggers action (with approval if needed)
  - Modify recommendation -> edit command before execution
  - Dismiss -> log and close
  - Request deeper analysis -> gather more data, re-analyze
```

### 6.3 AI Context

The AI diagnostic system receives:

- Current alert/issue description
- Historical metrics for the affected agent
- Agent configuration and environment details
- Tenant-specific runbooks or documentation (if configured)
- Previous diagnostic results for similar issues

The AI does NOT have direct access to the agent. All data is pre-gathered and sent as context.

### 6.4 Diagnostic History

All diagnostics are stored with:
- Trigger source
- Gathered context
- AI analysis and recommendations
- Operator decision
- Execution result (if action was taken)
- Effectiveness rating (operator feedback: "Did this resolve the issue?")

This history feeds back into the AI context for future diagnostics (learning from past incidents).

---

## 7. Dashboard

### 7.1 Communication Model

- **WebSocket**: Real-time updates (agent status changes, metrics, alerts, approval requests)
- **REST API**: CRUD operations (create tasks, manage templates, configure alerts)
- Dashboard connects via WebSocket on load, falls back to polling if WebSocket unavailable

### 7.2 Pages

#### Home / Overview
- Summary cards: total agents, online/offline count, active alerts, pending approvals
- Recent activity feed (last actions, alerts, approvals)
- System health at a glance (aggregated metrics across all agents)

#### Agents
- List of all agents with status, last heartbeat, OS, version
- Click an agent to see:
  - Real-time metrics (CPU, memory, disk, network charts)
  - Recent commands and their results
  - Active cron tasks
  - Alert history
  - Connection history (online/offline transitions)
- Bulk actions: send command to multiple agents, update agents

#### Metrics & Dashboards
- Customizable metric dashboards
- Time-series charts with zoom and range selection
- Compare metrics across multiple agents
- Export data to CSV

#### Approvals
- Pending approval requests with priority ordering
- Each request shows: agent, action, risk level, context, time remaining
- Approve/reject with optional comment
- Bulk approve/reject for similar requests
- History of past approvals with filter/search

#### Commands
- Send commands to one or multiple agents
- Command templates library
- Command history with output viewer
- Real-time output streaming for running commands

#### Scheduled Tasks (Cron)
- List all scheduled tasks across agents
- Create/edit/delete schedules
- View execution history per task
- Pause/resume tasks
- Task health: success rate, average duration, last failure

#### Logs
- Centralized log viewer
- Filter by agent, severity, time range, keyword
- Log streaming (real-time tail)
- Log search with full-text indexing

#### Settings
- **Tenant settings**: Approval policy, metric retention, alert defaults
- **User management**: Invite users, assign roles (admin/operator/viewer)
- **Agent groups**: Organize agents into logical groups (e.g., "Production servers", "Dev machines")
- **Integrations**: Webhook notifications, email alerts, Slack/Teams integration
- **Command templates**: Manage reusable command templates
- **Runbooks**: Upload documentation for AI diagnostics context

### 7.3 Role-Based Access

| Capability | Admin | Operator | Viewer |
|------------|-------|----------|--------|
| View agents and metrics | Yes | Yes | Yes |
| View logs | Yes | Yes | Yes |
| Approve/reject actions | Yes | Yes | No |
| Send commands | Yes | Yes | No |
| Manage cron tasks | Yes | Yes | No |
| Configure alerts | Yes | Yes | No |
| Manage users | Yes | No | No |
| Tenant settings | Yes | No | No |
| Manage command templates | Yes | Yes | No |
| Delete agents | Yes | No | No |

---

## 8. Multi-tenancy

### 8.1 Tenant Isolation

- **Row-level security** in PostgreSQL: every record tagged with `tenant_id`
- Agents belong to exactly one tenant
- Users belong to exactly one tenant
- All API queries automatically filtered by tenant
- Service Bus: separate topics or filtered subscriptions per tenant

### 8.2 Tenant Onboarding

1. Admin creates new tenant in the platform
2. System provisions:
   - Tenant record in database
   - Service Bus topic/subscription configuration
   - Default settings (approval policy, retention, etc.)
3. First user registers via Entra ID and is assigned admin role for the tenant
4. Admin can then invite additional users and register agents

### 8.3 Tenant Limits

Configurable per tenant (for SaaS tier management):
- Maximum number of agents
- Maximum metric retention period
- Maximum command execution timeout
- AI diagnostics quota (calls per month)
- Storage limits

---

## Open Questions for Future Design

- Exact Azure Service Bus topic/subscription topology per tenant
- Agent plugin system for custom collectors and actions
- Offline-first behavior: how much autonomy should an agent have when disconnected for extended periods?
- Dashboard notification channels beyond WebSocket (email, Slack, Teams, webhooks)
- Agent grouping and targeting (send command to "all production Linux servers")
- Audit log export and compliance requirements
- Rate limiting and throttling strategies for Service Bus