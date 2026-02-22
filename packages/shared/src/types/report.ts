export type ReportFrequency = 'weekly' | 'monthly';

export type ReportSection =
  | 'health_summary'
  | 'top_alerts'
  | 'mttr_trends'
  | 'ai_actions'
  | 'inventory_changes'
  | 'vulnerabilities'
  | 'approval_summary';

export interface ReportSchedule {
  id: string;
  tenant_id: string;
  frequency: ReportFrequency;
  recipients: string[];
  sections: ReportSection[];
  day_of_week: number | null;
  day_of_month: number | null;
  active: boolean;
  last_generated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportScheduleInput {
  frequency: ReportFrequency;
  recipients: string[];
  sections: ReportSection[];
  day_of_week?: number | null;
  day_of_month?: number | null;
  active?: boolean;
}

export interface ReportHistoryEntry {
  id: string;
  tenant_id: string;
  schedule_id: string | null;
  frequency: ReportFrequency | null;
  recipients: string[];
  sections: ReportSection[];
  period_start: string;
  period_end: string;
  generated_at: string;
  html_content: string;
  pdf_base64: string;
  pdf_url: string;
  expires_at: string;
}

export interface ReportHistoryFilters {
  limit?: number;
  offset?: number;
}

