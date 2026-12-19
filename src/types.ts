export type IncidentStatus =
  | 'received'
  | 'validated'
  | 'assigned'
  | 'in_progress'
  | 'resolved'
  | 'escalated';

export type IncidentSource = 'public_report' | 'iot_alert';
export type IncidentPriority = 'standard' | 'high' | 'critical';

export interface Incident {
  id: string;
  case_id: string;
  incident_type: string;
  location: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  source: IncidentSource;
  priority: IncidentPriority;
  status: IncidentStatus;
  assigned_team: string | null;
  next_action: string;
  reported_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface IncidentUpdate {
  id: string;
  incident_id: string;
  status: IncidentStatus;
  action: string;
  note: string;
  actor_role: string;
  created_at: string;
}

export interface IncidentInsert {
  case_id: string;
  incident_type: string;
  location: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  source: IncidentSource;
  priority: IncidentPriority;
  status: IncidentStatus;
  next_action: string;
}

export const statusLabels: Record<IncidentStatus, string> = {
  received: 'Received',
  validated: 'Validated',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  escalated: 'Escalated',
};

export const statusOrder: IncidentStatus[] = [
  'received',
  'validated',
  'assigned',
  'in_progress',
  'resolved',
];
