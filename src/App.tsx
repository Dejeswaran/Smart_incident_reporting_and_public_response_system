import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BellRing,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  FileText,
  Gauge,
  History,
  Layers3,
  LocateFixed,
  MapPin,
  Menu,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  Incident,
  IncidentInsert,
  IncidentPriority,
  IncidentStatus,
  IncidentUpdate,
  statusLabels,
  statusOrder,
} from '@/types';

type View = 'overview' | 'report' | 'track' | 'governance';
type QueueFilter = 'all' | 'active' | 'overdue' | 'resolved';
type Toast = { type: 'success' | 'error'; message: string };

const teams = ['Road safety unit', 'Traffic response team', 'Emergency coordination', 'Municipal works'];
const actionOptions = [
  'Verify location',
  'Validate incident details',
  'Dispatch follow-up',
  'Update case status',
  'Review escalation rule',
  'Document outcome',
];

const fallbackIncidents: Incident[] = [
  {
    id: 'fallback-1',
    case_id: 'JF-0241',
    incident_type: 'Collision',
    location: 'Road junction A',
    description: 'Two-vehicle collision reported near the east crossing.',
    latitude: null,
    longitude: null,
    source: 'iot_alert',
    priority: 'high',
    status: 'received',
    assigned_team: null,
    next_action: 'Verify location',
    reported_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    resolved_at: null,
  },
  {
    id: 'fallback-2',
    case_id: 'JF-0240',
    incident_type: 'Obstruction',
    location: 'Highway sector B',
    description: 'Debris is blocking the left lane after a reported impact.',
    latitude: null,
    longitude: null,
    source: 'public_report',
    priority: 'standard',
    status: 'assigned',
    assigned_team: 'Road safety unit',
    next_action: 'Dispatch follow-up',
    reported_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    resolved_at: null,
  },
  {
    id: 'fallback-3',
    case_id: 'JF-0238',
    incident_type: 'Collision',
    location: 'Town centre C',
    description: 'Minor collision with traffic slowing through the centre.',
    latitude: null,
    longitude: null,
    source: 'public_report',
    priority: 'high',
    status: 'in_progress',
    assigned_team: 'Traffic response team',
    next_action: 'Update case status',
    reported_at: new Date(Date.now() - 21 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 9 * 60 * 1000).toISOString(),
    resolved_at: null,
  },
  {
    id: 'fallback-4',
    case_id: 'JF-0232',
    incident_type: 'Hazard',
    location: 'Ring road D',
    description: 'Unmarked road hazard reported by multiple witnesses.',
    latitude: null,
    longitude: null,
    source: 'iot_alert',
    priority: 'critical',
    status: 'escalated',
    assigned_team: 'Emergency coordination',
    next_action: 'Review escalation rule',
    reported_at: new Date(Date.now() - 46 * 60 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    resolved_at: null,
  },
];

const fallbackUpdates: Record<string, IncidentUpdate[]> = Object.fromEntries(
  fallbackIncidents.map((incident) => [
    incident.id,
    [
      {
        id: `${incident.id}-received`,
        incident_id: incident.id,
        status: 'received',
        action: 'Report received',
        note: 'System confirmed the incident submission.',
        actor_role: 'intake system',
        created_at: incident.reported_at,
      },
    ],
  ]),
);

function getAgeInMinutes(date: string) {
  return Math.max(1, Math.round((Date.now() - new Date(date).getTime()) / 60000));
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(date));
}

function isOverdue(incident: Incident) {
  return incident.status === 'escalated' || (getAgeInMinutes(incident.reported_at) >= 30 && incident.status !== 'resolved');
}

function StatusBadge({ status }: { status: IncidentStatus }) {
  return <span className={`status-badge status-${status}`}>{statusLabels[status]}</span>;
}

function App() {
  const [view, setView] = useState<View>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [updates, setUpdates] = useState<Record<string, IncidentUpdate[]>>({});
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [trackedCase, setTrackedCase] = useState<Incident | null>(null);
  const [trackedUpdates, setTrackedUpdates] = useState<IncidentUpdate[]>([]);
  const [trackQuery, setTrackQuery] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackMessage, setTrackMessage] = useState<string | null>(null);

  const showToast = (nextToast: Toast) => {
    setToast(nextToast);
    window.setTimeout(() => setToast(null), 4500);
  };

  const loadWorkspace = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    const [{ data: incidentData, error: incidentError }, { data: updateData, error: updateError }] = await Promise.all([
      supabase.from('incidents').select('*').order('reported_at', { ascending: false }),
      supabase.from('incident_updates').select('*').order('created_at', { ascending: true }),
    ]);

    if (incidentError || updateError) {
      console.error('Workspace data could not be loaded', incidentError ?? updateError);
      setError('Live workspace data is unavailable. Demo records are shown until the connection returns.');
      setIncidents(fallbackIncidents);
      setUpdates(fallbackUpdates);
    } else {
      const nextIncidents = (incidentData ?? []) as Incident[];
      const nextUpdates = ((updateData ?? []) as IncidentUpdate[]).reduce<Record<string, IncidentUpdate[]>>((accumulator, update) => {
        accumulator[update.incident_id] = [...(accumulator[update.incident_id] ?? []), update];
        return accumulator;
      }, {});
      setIncidents(nextIncidents);
      setUpdates(nextUpdates);
      if (selectedIncident) {
        const refreshedSelected = nextIncidents.find((incident) => incident.id === selectedIncident.id);
        setSelectedIncident(refreshedSelected ?? null);
      }
    }

    setLoading(false);
    setRefreshing(false);
  }, [selectedIncident]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const metrics = useMemo(() => {
    const active = incidents.filter((incident) => incident.status !== 'resolved').length;
    const overdue = incidents.filter(isOverdue).length;
    const resolved = incidents.filter((incident) => incident.status === 'resolved').length;
    const acknowledged = incidents.filter((incident) => incident.status !== 'received').length;
    return {
      total: incidents.length,
      active,
      overdue,
      resolved,
      acknowledgement: incidents.length ? Math.round((acknowledged / incidents.length) * 100) : 0,
    };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const query = queueSearch.trim().toLowerCase();
    return incidents.filter((incident) => {
      const matchesFilter =
        queueFilter === 'all' ||
        (queueFilter === 'active' && incident.status !== 'resolved') ||
        (queueFilter === 'overdue' && isOverdue(incident)) ||
        (queueFilter === 'resolved' && incident.status === 'resolved');
      const matchesSearch = !query || `${incident.case_id} ${incident.location} ${incident.incident_type}`.toLowerCase().includes(query);
      return matchesFilter && matchesSearch;
    });
  }, [incidents, queueFilter, queueSearch]);

  const navigate = (nextView: View) => {
    setView(nextView);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openIncident = (incident: Incident) => {
    setSelectedIncident(incident);
    window.setTimeout(() => document.getElementById('case-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const openTracker = (incident: Incident) => {
    setTrackQuery(incident.case_id);
    setTrackedCase(incident);
    setTrackedUpdates(updates[incident.id] ?? []);
    setTrackMessage(null);
    navigate('track');
  };

  const handleTrack = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedQuery = trackQuery.trim().toUpperCase();
    if (!normalizedQuery) {
      setTrackMessage('Enter a case ID to view its public status.');
      return;
    }

    setTrackLoading(true);
    setTrackMessage(null);
    const localMatch = incidents.find((incident) => incident.case_id.toUpperCase() === normalizedQuery);
    if (localMatch) {
      setTrackedCase(localMatch);
      setTrackedUpdates(updates[localMatch.id] ?? []);
      setTrackLoading(false);
      return;
    }

    const { data, error: queryError } = await supabase.from('incidents').select('*').eq('case_id', normalizedQuery).maybeSingle();
    if (queryError) {
      console.error('Case lookup failed', queryError);
      setTrackMessage('We could not look up that case right now. Please try again.');
      setTrackedCase(null);
      setTrackedUpdates([]);
    } else if (!data) {
      setTrackMessage('No public case was found with that ID. Check the characters and try again.');
      setTrackedCase(null);
      setTrackedUpdates([]);
    } else {
      const foundIncident = data as Incident;
      const { data: caseUpdates, error: updatesError } = await supabase
        .from('incident_updates')
        .select('*')
        .eq('incident_id', foundIncident.id)
        .order('created_at', { ascending: true });
      if (updatesError) {
        console.error('Case history lookup failed', updatesError);
        setTrackMessage('The case was found, but its history is temporarily unavailable.');
        setTrackedUpdates([]);
      } else {
        setTrackedUpdates((caseUpdates ?? []) as IncidentUpdate[]);
      }
      setTrackedCase(foundIncident);
    }
    setTrackLoading(false);
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Siren size={20} strokeWidth={2.5} /></div>
          <div>
            <strong>Signal / 16</strong>
            <span>Smart response workspace</span>
          </div>
        </div>

        <div className="sidebar-rule" />
        <p className="sidebar-label">Workspace</p>
        <nav className="nav-stack" aria-label="Primary navigation">
          <NavButton active={view === 'overview'} icon={<Gauge size={18} />} label="Overview" onClick={() => navigate('overview')} />
          <NavButton active={view === 'report'} icon={<FileText size={18} />} label="Report incident" onClick={() => navigate('report')} />
          <NavButton active={view === 'track'} icon={<Search size={18} />} label="Track a case" onClick={() => navigate('track')} />
          <NavButton active={view === 'governance'} icon={<BookOpenCheck size={18} />} label="Governance" onClick={() => navigate('governance')} />
        </nav>

        <div className="sidebar-spacer" />
        <div className="pilot-card">
          <div className="pilot-icon"><ShieldCheck size={17} /></div>
          <div>
            <strong>Controlled pilot</strong>
            <span>Prototype workspace · SDG 16.6</span>
          </div>
        </div>
        <p className="sidebar-footnote">For approved workflows only. Never use this prototype as the sole means of seeking emergency help.</p>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <button className="mobile-menu-button" onClick={() => setMobileMenuOpen((open) => !open)} aria-label="Toggle navigation"><Menu size={20} /></button>
          <div className="breadcrumb"><span>Signal / 16</span><ChevronRight size={14} /><strong>{view === 'overview' ? 'Operations overview' : view === 'report' ? 'Report incident' : view === 'track' ? 'Track a case' : 'Governance model'}</strong></div>
          <div className="topbar-actions">
            <span className="live-status"><span className="live-dot" /> Demo workspace</span>
            <button className="icon-button" onClick={() => void loadWorkspace(true)} aria-label="Refresh workspace" title="Refresh workspace"><RefreshCw size={17} className={refreshing ? 'spin' : ''} /></button>
            <div className="operator-avatar">RC</div>
          </div>
        </header>

        <main className="main-content">
          {error && <div className="connection-banner"><AlertTriangle size={17} /><span>{error}</span><button onClick={() => void loadWorkspace(true)}>Retry connection</button></div>}
          {view === 'overview' && <OverviewView incidents={incidents} filteredIncidents={filteredIncidents} metrics={metrics} loading={loading} selectedIncident={selectedIncident} setSelectedIncident={setSelectedIncident} openIncident={openIncident} openTracker={openTracker} queueFilter={queueFilter} setQueueFilter={setQueueFilter} queueSearch={queueSearch} setQueueSearch={setQueueSearch} updates={updates} onRefresh={() => void loadWorkspace(true)} onNavigate={navigate} onSaved={() => void loadWorkspace(true)} showToast={showToast} />}
          {view === 'report' && <ReportView onSubmitted={(incident) => { setIncidents((current) => [incident, ...current]); setSelectedIncident(incident); setTrackQuery(incident.case_id); setTrackedCase(incident); setTrackedUpdates([]); showToast({ type: 'success', message: `${incident.case_id} is now in the response queue.` }); navigate('track'); }} showToast={showToast} />}
          {view === 'track' && <TrackView trackQuery={trackQuery} setTrackQuery={setTrackQuery} handleTrack={handleTrack} trackedCase={trackedCase} trackedUpdates={trackedUpdates} trackLoading={trackLoading} trackMessage={trackMessage} onNavigate={navigate} />}
          {view === 'governance' && <GovernanceView onNavigate={navigate} />}
        </main>
      </div>
      {toast && <div className={`toast toast-${toast.type}`} role="status">{toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={15} /></button></div>}
    </div>
  );
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return <button className={`nav-button ${active ? 'nav-active' : ''}`} onClick={onClick}>{icon}<span>{label}</span>{active && <span className="nav-active-dot" />}</button>;
}

interface OverviewProps {
  incidents: Incident[];
  filteredIncidents: Incident[];
  metrics: { total: number; active: number; overdue: number; resolved: number; acknowledgement: number };
  loading: boolean;
  selectedIncident: Incident | null;
  setSelectedIncident: (incident: Incident | null) => void;
  openIncident: (incident: Incident) => void;
  openTracker: (incident: Incident) => void;
  queueFilter: QueueFilter;
  setQueueFilter: (filter: QueueFilter) => void;
  queueSearch: string;
  setQueueSearch: (value: string) => void;
  updates: Record<string, IncidentUpdate[]>;
  onRefresh: () => void;
  onNavigate: (view: View) => void;
  onSaved: () => void;
  showToast: (toast: Toast) => void;
}

function OverviewView({ incidents, filteredIncidents, metrics, loading, selectedIncident, setSelectedIncident, openIncident, openTracker, queueFilter, setQueueFilter, queueSearch, setQueueSearch, updates, onRefresh, onNavigate, onSaved, showToast }: OverviewProps) {
  const trend = incidents.length ? Math.min(96, Math.max(42, 70 + metrics.acknowledgement / 4)) : 0;
  return (
    <div className="page-stack">
      <section className="hero-panel">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> SDG 16 · SMART GOVERNANCE</div>
          <h1>From incident signal<br /><span>to accountable action.</span></h1>
          <p>Turn road incidents into transparent, trackable, and responsible public response — from the first alert to the final documented outcome.</p>
          <div className="hero-actions"><button className="button button-primary" onClick={() => onNavigate('report')}><FileText size={17} /> Report an incident</button><button className="button button-quiet" onClick={() => onNavigate('track')}><Search size={17} /> Track a case</button></div>
        </div>
        <div className="hero-signal-card">
          <div className="signal-card-head"><span>Response signal</span><Activity size={18} /></div>
          <div className="signal-number">{metrics.active.toString().padStart(2, '0')}</div>
          <div className="signal-label">active cases in the shared queue</div>
          <div className="signal-chart" aria-hidden="true"><span style={{ height: '34%' }} /><span style={{ height: '46%' }} /><span style={{ height: '38%' }} /><span style={{ height: '61%' }} /><span style={{ height: '57%' }} /><span style={{ height: '76%' }} /><span style={{ height: `${trend}%` }} /></div>
          <div className="signal-footer"><span><span className="live-dot" /> Live case workflow</span><span>Last 7 updates</span></div>
        </div>
      </section>

      <div className="metrics-grid">
        <MetricCard icon={<Layers3 size={18} />} label="Total reports" value={metrics.total} detail="All recorded cases" tone="navy" />
        <MetricCard icon={<Clock3 size={18} />} label="Active queue" value={metrics.active} detail="Awaiting closure" tone="teal" />
        <MetricCard icon={<AlertTriangle size={18} />} label="Needs review" value={metrics.overdue} detail="Overdue or escalated" tone="orange" />
        <MetricCard icon={<CheckCircle2 size={18} />} label="Acknowledgement" value={`${metrics.acknowledgement}%`} detail="Cases beyond received" tone="green" />
      </div>

      <section className="section-heading-row"><div><p className="section-kicker">AUTHORIZED RESPONSE CONSOLE</p><h2>Response queue</h2><p className="section-description">A shared view of what arrived, who owns it, and the next accountable action.</p></div><div className="section-actions"><button className="button button-outline" onClick={() => onNavigate('governance')}><ShieldCheck size={16} /> Governance model</button><button className="button button-primary" onClick={() => onNavigate('report')}><Send size={16} /> New report</button></div></section>

      <div className="workspace-grid">
        <section className="queue-panel panel-card">
          <div className="queue-toolbar"><div className="filter-tabs"><FilterButton active={queueFilter === 'all'} label="All cases" count={incidents.length} onClick={() => setQueueFilter('all')} /><FilterButton active={queueFilter === 'active'} label="Active" count={metrics.active} onClick={() => setQueueFilter('active')} /><FilterButton active={queueFilter === 'overdue'} label="Needs review" count={metrics.overdue} onClick={() => setQueueFilter('overdue')} /><FilterButton active={queueFilter === 'resolved'} label="Resolved" count={metrics.resolved} onClick={() => setQueueFilter('resolved')} /></div><div className="search-field"><Search size={16} /><input value={queueSearch} onChange={(event) => setQueueSearch(event.target.value)} placeholder="Search cases" aria-label="Search cases" /></div></div>
          <div className="table-wrap"><table><thead><tr><th>Case</th><th>Location</th><th>Status</th><th>Age</th><th>Next action</th><th aria-label="Open case" /></tr></thead><tbody>{loading ? <QueueSkeleton /> : filteredIncidents.length ? filteredIncidents.map((incident) => <tr key={incident.id} className={selectedIncident?.id === incident.id ? 'row-selected' : ''} onClick={() => openIncident(incident)}><td><strong className="case-id">{incident.case_id}</strong><span className="table-subtext">{incident.incident_type} · {incident.source === 'iot_alert' ? 'IoT alert' : 'Public report'}</span></td><td><span className="location-cell"><MapPin size={14} />{incident.location}</span></td><td><StatusBadge status={isOverdue(incident) && incident.status !== 'resolved' ? 'escalated' : incident.status} /></td><td><span className={`age-cell ${isOverdue(incident) ? 'age-overdue' : ''}`}>{getAgeInMinutes(incident.reported_at).toString().padStart(2, '0')} min</span></td><td>{incident.next_action}</td><td><button className="row-arrow" onClick={(event) => { event.stopPropagation(); openIncident(incident); }} aria-label={`Open ${incident.case_id}`}><ChevronRight size={17} /></button></td></tr>) : <tr><td colSpan={6}><EmptyState label="No cases match this view" /></td></tr>}</tbody></table></div>
          <div className="queue-footer"><span><span className="table-live-dot" /> Updates are visible to the workspace</span><button className="text-button" onClick={onRefresh}><RefreshCw size={14} /> Refresh queue</button></div>
        </section>
        <section className="insights-column"><div className="panel-card insight-card"><div className="card-heading"><div><p className="section-kicker">ACCOUNTABILITY SIGNAL</p><h3>Response health</h3></div><BarChart3 size={19} /></div><div className="health-score"><div className="score-ring"><span>{metrics.active ? Math.max(64, 100 - metrics.overdue * 9) : 100}</span><small>/100</small></div><div><strong>Operational visibility</strong><p>Trackable actions keep follow-up from disappearing.</p></div></div><div className="progress-list"><ProgressItem label="Cases acknowledged" value={metrics.acknowledgement} color="teal" /><ProgressItem label="Resolution documented" value={metrics.total ? Math.round((metrics.resolved / metrics.total) * 100) : 0} color="navy" /><ProgressItem label="Queue within review window" value={metrics.total ? Math.round(((metrics.total - metrics.overdue) / metrics.total) * 100) : 0} color="orange" /></div></div><div className="panel-card signal-list-card"><div className="card-heading"><div><p className="section-kicker">WORKFLOW</p><h3>Five accountable steps</h3></div><ArrowUpRight size={17} /></div><div className="mini-workflow"><WorkflowMini number="01" label="Detect" icon={<BellRing size={15} />} /><WorkflowMini number="02" label="Report" icon={<FileText size={15} />} /><WorkflowMini number="03" label="Route" icon={<Send size={15} />} /><WorkflowMini number="04" label="Track" icon={<Activity size={15} />} /><WorkflowMini number="05" label="Review" icon={<History size={15} />} /></div><button className="full-width-link" onClick={() => onNavigate('governance')}>Explore the governance model <ChevronRight size={15} /></button></div></section>
      </div>
      {selectedIncident && <CaseDetailPanel incident={selectedIncident} updates={updates[selectedIncident.id] ?? []} onClose={() => setSelectedIncident(null)} onTrack={() => openTracker(selectedIncident)} onSaved={onSaved} showToast={showToast} />}
    </div>
  );
}

function MetricCard({ icon, label, value, detail, tone }: { icon: React.ReactNode; label: string; value: number | string; detail: string; tone: string }) {
  return <div className={`metric-card metric-${tone}`}><div className="metric-icon">{icon}</div><div className="metric-content"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><ArrowUpRight size={15} className="metric-arrow" /></div>;
}

function FilterButton({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return <button className={`filter-button ${active ? 'filter-active' : ''}`} onClick={onClick}>{label}<span>{count}</span></button>;
}

function ProgressItem({ label, value, color }: { label: string; value: number; color: string }) {
  return <div className="progress-item"><div><span>{label}</span><strong>{value}%</strong></div><div className="progress-track"><span className={`progress-fill progress-${color}`} style={{ width: `${value}%` }} /></div></div>;
}

function WorkflowMini({ number, label, icon }: { number: string; label: string; icon: React.ReactNode }) {
  return <div className="workflow-mini"><span>{number}</span><div>{icon}<strong>{label}</strong></div></div>;
}

function QueueSkeleton() {
  return <>{Array.from({ length: 4 }).map((_, index) => <tr key={index} className="skeleton-row"><td colSpan={6}><span /></td></tr>)}</>;
}

function EmptyState({ label }: { label: string }) {
  return <div className="empty-state"><SlidersHorizontal size={18} /><span>{label}</span></div>;
}

function CaseDetailPanel({ incident, updates, onClose, onTrack, onSaved, showToast }: { incident: Incident; updates: IncidentUpdate[]; onClose: () => void; onTrack: () => void; onSaved: () => void; showToast: (toast: Toast) => void }) {
  const [status, setStatus] = useState<IncidentStatus>(incident.status);
  const [team, setTeam] = useState(incident.assigned_team ?? '');
  const [nextAction, setNextAction] = useState(incident.next_action);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(incident.status);
    setTeam(incident.assigned_team ?? '');
    setNextAction(incident.next_action);
    setNote('');
  }, [incident]);

  const saveUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!note.trim()) {
      showToast({ type: 'error', message: 'Add a short action note before saving the update.' });
      return;
    }
    setSaving(true);
    const { data, error: updateError } = await supabase.from('incidents').update({ status, assigned_team: team || null, next_action: nextAction, updated_at: new Date().toISOString(), resolved_at: status === 'resolved' ? new Date().toISOString() : null }).eq('id', incident.id).select('*').maybeSingle();
    if (updateError || !data) {
      console.error('Incident update failed', updateError);
      showToast({ type: 'error', message: 'The case update could not be saved. Please try again.' });
      setSaving(false);
      return;
    }
    const { error: historyError } = await supabase.from('incident_updates').insert({ incident_id: incident.id, status, action: statusLabels[status], note: note.trim(), actor_role: 'response coordinator' });
    if (historyError) {
      console.error('Incident history update failed', historyError);
      showToast({ type: 'error', message: 'The case changed, but its audit note could not be recorded.' });
    } else {
      showToast({ type: 'success', message: `${incident.case_id} moved to ${statusLabels[status]}.` });
    }
    setNote('');
    setSaving(false);
    onSaved();
  };

  return <section id="case-detail" className="case-detail panel-card"><div className="detail-header"><div><p className="section-kicker">CASE DETAIL</p><h2>{incident.case_id}</h2><span className="detail-location"><MapPin size={14} />{incident.location}</span></div><button className="icon-button" onClick={onClose} aria-label="Close case detail"><X size={18} /></button></div><div className="detail-meta"><span className="priority-pill"><span className={`priority-dot priority-${incident.priority}`} />{incident.priority} priority</span><span><Clock3 size={14} /> Reported {formatDate(incident.reported_at)}</span><span><RadioIcon source={incident.source} /> {incident.source === 'iot_alert' ? 'IoT alert' : 'Public report'}</span></div><div className="detail-body"><div className="detail-overview"><div><span className="detail-label">Incident type</span><strong>{incident.incident_type}</strong></div><div><span className="detail-label">Description</span><p>{incident.description}</p></div></div><div className="audit-column"><div className="card-heading"><div><p className="section-kicker">AUDIT TRAIL</p><h3>Recorded actions</h3></div><History size={18} /></div><div className="audit-list">{updates.length ? updates.slice().reverse().map((update) => <div className="audit-item" key={update.id}><span className="audit-marker" /><div><div className="audit-item-head"><strong>{update.action}</strong><span>{formatDate(update.created_at)}</span></div><p>{update.note}</p><small>{update.actor_role}</small></div></div>) : <p className="muted-copy">No recorded actions yet.</p>}</div></div></div><div className="detail-divider" /><form className="case-update-form" onSubmit={saveUpdate}><div className="card-heading"><div><p className="section-kicker">RESPONSE ACTION</p><h3>Update case</h3></div><span className="demo-only">Demo coordinator</span></div><div className="form-grid form-grid-three"><label>Status<select value={status} onChange={(event) => setStatus(event.target.value as IncidentStatus)}>{statusOrder.map((option) => <option key={option} value={option}>{statusLabels[option]}</option>)}<option value="escalated">Escalated</option></select></label><label>Assigned team<select value={team} onChange={(event) => setTeam(event.target.value)}><option value="">Unassigned</option>{teams.map((teamOption) => <option key={teamOption} value={teamOption}>{teamOption}</option>)}</select></label><label>Next action<select value={nextAction} onChange={(event) => setNextAction(event.target.value)}>{actionOptions.map((action) => <option key={action} value={action}>{action}</option>)}</select></label></div><label>Action note<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="Record what was checked, assigned, or decided..." /></label><div className="form-actions"><button type="button" className="button button-outline" onClick={onTrack}><Search size={16} /> Public tracking view</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? <RefreshCw size={16} className="spin" /> : <Check size={16} />}{saving ? 'Saving update' : 'Save case update'}</button></div></form></section>;
}

function RadioIcon({ source }: { source: string }) {
  return source === 'iot_alert' ? <BellRing size={14} /> : <FileText size={14} />;
}

function ReportView({ onSubmitted, showToast }: { onSubmitted: (incident: Incident) => void; showToast: (toast: Toast) => void }) {
  const [incidentType, setIncidentType] = useState('Collision');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<IncidentPriority>('standard');
  const [source, setSource] = useState<'public_report' | 'iot_alert'>('public_report');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [locationLoading, setLocationLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const useLocation = () => {
    if (!navigator.geolocation) {
      showToast({ type: 'error', message: 'Location services are not available in this browser.' });
      return;
    }
    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition((position) => { setLatitude(position.coords.latitude.toFixed(6)); setLongitude(position.coords.longitude.toFixed(6)); setLocationLoading(false); showToast({ type: 'success', message: 'Current coordinates added to the report.' }); }, () => { setLocationLoading(false); showToast({ type: 'error', message: 'We could not access your location. You can continue without coordinates.' }); });
  };

  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!location.trim() || !description.trim()) {
      showToast({ type: 'error', message: 'Add a location and a short description to continue.' });
      return;
    }
    const caseId = `JF-${Math.floor(1000 + Math.random() * 8999)}`;
    const payload: IncidentInsert = { case_id: caseId, incident_type: incidentType, location: location.trim(), description: description.trim(), latitude: latitude ? Number(latitude) : null, longitude: longitude ? Number(longitude) : null, source, priority, status: 'received', next_action: 'Verify location' };
    setSubmitting(true);
    const { data, error } = await supabase.from('incidents').insert(payload).select('*').maybeSingle();
    if (error || !data) {
      console.error('Incident report failed', error);
      showToast({ type: 'error', message: 'The report could not be submitted. Please try again.' });
      setSubmitting(false);
      return;
    }
    const createdIncident = data as Incident;
    const { error: historyError } = await supabase.from('incident_updates').insert({ incident_id: createdIncident.id, status: 'received', action: 'Report received', note: 'System confirmed the incident submission.', actor_role: 'intake system' });
    if (historyError) console.error('Initial audit event failed', historyError);
    setSubmitting(false);
    onSubmitted(createdIncident);
  };

  return <div className="page-stack"><section className="page-intro"><div><p className="section-kicker">01 / REPORT</p><h1>Make the first signal count.</h1><p>Share the essential facts. The system creates a traceable case ID and puts the report into the response queue for review.</p></div><div className="intro-note"><ShieldCheck size={19} /><span>Collect only what the response team needs. Do not include names, medical details, or other sensitive personal information.</span></div></section><div className="report-layout"><section className="panel-card report-form-card"><div className="card-heading"><div><p className="section-kicker">NEW INCIDENT</p><h2>Report an incident</h2></div><span className="required-note">Required fields marked *</span></div><form onSubmit={submitReport}><div className="form-grid"><label>Incident type *<select value={incidentType} onChange={(event) => setIncidentType(event.target.value)}><option>Collision</option><option>Road hazard</option><option>Obstruction</option><option>Traffic disruption</option><option>Other</option></select></label><label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value as IncidentPriority)}><option value="standard">Standard</option><option value="high">High</option><option value="critical">Critical</option></select></label></div><label>Location or nearest landmark *<div className="input-with-icon"><MapPin size={16} /><input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="e.g. East crossing, Market Road" /></div></label><label>What happened? *<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={5} maxLength={600} placeholder="Describe the visible situation, road condition, or immediate risk..." /><span className="field-hint">{description.length}/600 characters · Keep it factual and concise.</span></label><div className="form-grid"><label>Report source<select value={source} onChange={(event) => setSource(event.target.value as 'public_report' | 'iot_alert')}><option value="public_report">Public report</option><option value="iot_alert">IoT sensor alert</option></select></label><div><span className="field-label">Location coordinates</span><button type="button" className="location-button" onClick={useLocation} disabled={locationLoading}>{locationLoading ? <RefreshCw size={16} className="spin" /> : <LocateFixed size={16} />}{locationLoading ? 'Finding location' : latitude ? 'Coordinates added' : 'Use current location'}</button>{latitude && longitude && <span className="field-hint coordinates">{latitude}, {longitude}</span>}</div></div><div className="form-notice"><BellRing size={17} /><span>Reports are acknowledged in the shared queue. A case ID will be generated after submission so the public status can be followed without exposing private details.</span></div><div className="form-actions"><button type="button" className="button button-outline" onClick={() => { setLocation(''); setDescription(''); setLatitude(''); setLongitude(''); }}>Clear form</button><button type="submit" className="button button-primary" disabled={submitting}>{submitting ? <RefreshCw size={16} className="spin" /> : <Send size={16} />}{submitting ? 'Submitting report' : 'Submit report'}</button></div></form></section><aside className="report-side"><div className="panel-card next-steps-card"><div className="card-heading"><div><p className="section-kicker">WHAT HAPPENS NEXT</p><h3>From report to response</h3></div><ArrowDownRight size={18} /></div><StepItem number="01" title="Received" copy="The system confirms the submission and creates a case ID." active /><StepItem number="02" title="Validated" copy="Required fields and the location are checked." /><StepItem number="03" title="Assigned" copy="An approved response team is identified." /><StepItem number="04" title="Tracked" copy="Progress and actions remain visible to the public." /></div><div className="panel-card report-warning"><AlertTriangle size={18} /><div><strong>Prototype safety note</strong><p>This workspace supports civic reporting demonstrations. It is not a certified emergency dispatch service.</p></div></div></aside></div></div>;
}

function StepItem({ number, title, copy, active = false }: { number: string; title: string; copy: string; active?: boolean }) {
  return <div className={`step-item ${active ? 'step-active' : ''}`}><span className="step-number">{number}</span><div><strong>{title}</strong><p>{copy}</p></div></div>;
}

function TrackView({ trackQuery, setTrackQuery, handleTrack, trackedCase, trackedUpdates, trackLoading, trackMessage, onNavigate }: { trackQuery: string; setTrackQuery: (value: string) => void; handleTrack: (event: FormEvent<HTMLFormElement>) => void; trackedCase: Incident | null; trackedUpdates: IncidentUpdate[]; trackLoading: boolean; trackMessage: string | null; onNavigate: (view: View) => void }) {
  const currentIndex = trackedCase ? statusOrder.indexOf(trackedCase.status === 'escalated' ? 'in_progress' : trackedCase.status) : -1;
  return <div className="page-stack"><section className="page-intro track-intro"><div><p className="section-kicker">02 / TRACK</p><h1>Know where the case stands.</h1><p>Use the case ID from your acknowledgement to see public status, timestamps, and recorded actions — without exposing sensitive operational details.</p></div><div className="track-search-card"><form onSubmit={handleTrack}><label>Case ID<div className="track-input-row"><input value={trackQuery} onChange={(event) => setTrackQuery(event.target.value.toUpperCase())} placeholder="JF-0241" aria-label="Case ID" /><button className="button button-primary" type="submit" disabled={trackLoading}>{trackLoading ? <RefreshCw size={16} className="spin" /> : <Search size={16} />}{trackLoading ? 'Searching' : 'Find case'}</button></div></label></form><span className="field-hint">Try a demo case: JF-0241</span></div></section>{trackMessage && <div className="inline-message"><CircleHelp size={17} /><span>{trackMessage}</span></div>}{trackedCase ? <section className="track-result panel-card"><div className="track-result-head"><div><p className="section-kicker">PUBLIC CASE STATUS</p><h2>{trackedCase.case_id}</h2><span className="detail-location"><MapPin size={14} />{trackedCase.location}</span></div><StatusBadge status={isOverdue(trackedCase) && trackedCase.status !== 'resolved' ? 'escalated' : trackedCase.status} /></div><div className="track-summary"><div><span>Incident</span><strong>{trackedCase.incident_type}</strong></div><div><span>Reported</span><strong>{formatDate(trackedCase.reported_at)}</strong></div><div><span>Next public action</span><strong>{trackedCase.next_action}</strong></div></div><div className="lifecycle"><div className="lifecycle-line" style={{ width: `${currentIndex >= 0 ? Math.min(100, (currentIndex / (statusOrder.length - 1)) * 100) : 0}%` }} /><div className="lifecycle-steps">{statusOrder.map((status, index) => <div className={`lifecycle-step ${index <= currentIndex ? 'lifecycle-complete' : ''}`} key={status}><span>{index <= currentIndex ? <Check size={14} /> : index + 1}</span><strong>{statusLabels[status]}</strong></div>)}</div></div><div className="public-history"><div className="card-heading"><div><p className="section-kicker">TRANSPARENT HISTORY</p><h3>Recorded case activity</h3></div><History size={18} /></div>{trackedUpdates.length ? <div className="history-list">{trackedUpdates.slice().reverse().map((update) => <div className="history-row" key={update.id}><div className="history-icon"><CheckCircle2 size={16} /></div><div><strong>{update.action}</strong><p>{update.note}</p></div><time>{formatDate(update.created_at)}</time></div>)}</div> : <p className="muted-copy">The initial acknowledgement is recorded. Further updates will appear here as the response team acts.</p>}</div><div className="public-note"><ShieldCheck size={17} /><span>This public view shows status and accountable actions only. Personal and sensitive operational details are not displayed.</span></div></section> : <section className="track-empty panel-card"><div className="empty-illustration"><Search size={26} /></div><h2>Search a case to see its journey</h2><p>Every report receives a case ID so people can follow the path from received to resolved or escalated.</p><button className="button button-primary" onClick={() => onNavigate('report')}><FileText size={16} /> Report a new incident</button></section>}</div>;
}

function GovernanceView({ onNavigate }: { onNavigate: (view: View) => void }) {
  return <div className="page-stack"><section className="page-intro governance-intro"><div><p className="section-kicker">03 / GOVERNANCE</p><h1>Accountability is the product.</h1><p>The platform is designed around accessible reporting, transparent case handling, and institutions that can be reviewed against visible response signals.</p></div><div className="sdg-stamp"><strong>16.6</strong><span>Effective, accountable<br />& transparent institutions</span></div></section><section className="alignment-grid"><GovernanceCard accent="teal" label="Target 16.6" title="Transparent institutions" copy="Trackable workflows and response metrics make public action easier to review." /><GovernanceCard accent="navy" label="Target 16.3" title="Rule-of-law pathways" copy="Preserved incident records can direct people toward appropriate official channels." /><GovernanceCard accent="teal" label="Target 16.7" title="Responsive decisions" copy="Structured reports help people submit clearly and follow up without friction." /></section><section className="governance-section panel-card"><div className="section-heading-row compact"><div><p className="section-kicker">SYSTEM DESIGN</p><h2>Device to accountable response</h2><p className="section-description">The case-management layer turns an alert into a traceable institutional workflow.</p></div><Layers3 size={21} /></div><div className="architecture-stack"><ArchitectureRow title="Sensor device" copy="IMU / accelerometer · GPS · ESP32" tone="navy" /><ArchitectureRow title="Secure report transport" copy="Cellular / network · timestamp · coordinates · device ID" tone="navy" /><ArchitectureRow title="Incident API & case ID" copy="Validate fields · prevent duplicates · create traceable case" tone="teal" /><ArchitectureRow title="Authorized dashboard" copy="Receive · assign · update status · record actions and timestamps" tone="teal" /><ArchitectureRow title="Accountability analytics" copy="Response-time trends · overdue queue · audit trail · privacy-safe reporting" tone="navy" /></div></section><section className="governance-columns"><div className="panel-card"><div className="card-heading"><div><p className="section-kicker">SYSTEM COMPONENTS</p><h3>Prototype building blocks</h3></div><Activity size={18} /></div><div className="component-list"><ComponentItem title="ESP32 / controller" copy="Processes sensor readings and manages device logic." /><ComponentItem title="GSM / LTE module" copy="Sends structured incident data over a cellular network." /><ComponentItem title="Accelerometer / IMU" copy="Flags sudden impact or abnormal motion patterns." /><ComponentItem title="GPS module" copy="Adds coordinates when a valid fix is available." /><ComponentItem title="Response dashboard" copy="Shows case ID, assignment, status, and timestamps." /><ComponentItem title="Audit & analytics" copy="Summarizes response bottlenecks and preserves event history." /></div></div><div className="panel-card"><div className="card-heading"><div><p className="section-kicker">PILOT ROADMAP</p><h3>Build with a partner institution</h3></div><ArrowUpRight size={18} /></div><div className="roadmap-list"><RoadmapItem number="01" label="Prototype" copy="Sensor + GPS + cellular alert" /><RoadmapItem number="02" label="Case workflow" copy="Mock dashboard, IDs, status updates" /><RoadmapItem number="03" label="Controlled access" copy="Role access, audit history, security review" /><RoadmapItem number="04" label="Evaluate" copy="False alarms, delivery, response, privacy" /></div></div></section><section className="safety-banner"><div><AlertTriangle size={20} /><div><strong>Safety, privacy & governance</strong><p>Use verified routing, collect minimal data, define retention, and keep human responders responsible for decisions.</p></div></div><button className="button button-dark" onClick={() => onNavigate('report')}>Start a report <ChevronRight size={16} /></button></section></div>;
}

function GovernanceCard({ accent, label, title, copy }: { accent: string; label: string; title: string; copy: string }) {
  return <div className={`governance-card governance-${accent}`}><span>{label}</span><h3>{title}</h3><p>{copy}</p></div>;
}

function ArchitectureRow({ title, copy, tone }: { title: string; copy: string; tone: string }) {
  return <div className={`architecture-row architecture-${tone}`}><strong>{title}</strong><span>{copy}</span></div>;
}

function ComponentItem({ title, copy }: { title: string; copy: string }) {
  return <div className="component-item"><span className="component-dot" /><div><strong>{title}</strong><p>{copy}</p></div></div>;
}

function RoadmapItem({ number, label, copy }: { number: string; label: string; copy: string }) {
  return <div className="roadmap-item"><span>{number}</span><div><strong>{label}</strong><p>{copy}</p></div><ChevronRight size={15} /></div>;
}

export default App;
