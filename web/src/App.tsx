import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { DashboardStats, LeadFilters, SearchJob } from '@leadhunter/shared';
import { LeadDrawer } from './components/LeadDrawer';
import { LoginGate } from './components/LoginGate';
import { Sidebar, type NavTab } from './components/Sidebar';
import { api, subscribeToJobEvents } from './lib/api';
import { DashboardPage } from './pages/DashboardPage';
import { LeadsPage } from './pages/LeadsPage';
import { SearchesPage } from './pages/SearchesPage';
import { SettingsPage } from './pages/SettingsPage';

interface Toast {
  id: number;
  message: string;
  tone: 'ok' | 'error';
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [jobs, setJobs] = useState<SearchJob[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);

  const [leadFilters, setLeadFilters] = useState<LeadFilters>({
    sortBy: 'score',
    sortDir: 'desc',
    page: 1,
    pageSize: 25,
  });

  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshGlobal = useCallback(async () => {
    try {
      const [s, j] = await Promise.all([api.getStats(), api.listJobs()]);
      setStats(s);
      setJobs(j.items);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        setAuthenticated(false);
      }
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  // Check optional password auth on boot
  useEffect(() => {
    api
      .authStatus()
      .then((res) => {
        setAuthenticated(res.authenticated);
      })
      .catch(() => {
        setAuthenticated(true);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  // Initial load + SSE live updates once authenticated
  useEffect(() => {
    if (!authenticated) return;
    void refreshGlobal();

    const unsubscribe = subscribeToJobEvents((evt) => {
      if (evt.type === 'job_updated' && evt.job) {
        const updatedJob = evt.job;
        setJobs((prev) => {
          const exists = prev.some((j) => j.id === updatedJob.id);
          return exists ? prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)) : [updatedJob, ...prev];
        });
        if (updatedJob.status === 'COMPLETED' || updatedJob.status === 'FAILED' || updatedJob.status === 'CANCELLED') {
          void refreshGlobal();
          setRefreshTrigger((n) => n + 1);
        }
      } else if (evt.type === 'job_log' && evt.jobId && evt.log) {
        const logEntry = evt.log;
        setJobs((prev) =>
          prev.map((j) => (j.id === evt.jobId ? { ...j, logs: [...j.logs, logEntry].slice(-120) } : j)),
        );
      } else if (evt.type === 'lead_updated') {
        void refreshGlobal();
        setRefreshTrigger((n) => n + 1);
      }
    });

    return unsubscribe;
  }, [authenticated, refreshGlobal]);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!authenticated) {
    return <LoginGate onSuccess={() => setAuthenticated(true)} />;
  }

  const activeJobsCount = jobs.filter((j) => j.status === 'RUNNING' || j.status === 'QUEUED').length;

  const handleJumpToLeads = (nextFilters: LeadFilters) => {
    setLeadFilters({
      sortBy: 'score',
      sortDir: 'desc',
      page: 1,
      pageSize: 25,
      ...nextFilters,
    });
    setActiveTab('leads');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        activeJobsCount={activeJobsCount}
        hotLeadsCount={stats?.hotLeadsUncontacted ?? 0}
      />

      <main className="md:pl-60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeTab === 'dashboard' && (
            <DashboardPage
              stats={stats}
              loading={loadingInitial}
              onOpenLead={setSelectedLeadId}
              onJumpToLeads={handleJumpToLeads}
              onGoToSearches={() => setActiveTab('searches')}
            />
          )}

          {activeTab === 'searches' && (
            <SearchesPage
              jobs={jobs}
              onRefresh={refreshGlobal}
              onViewJobLeads={(jobId) => handleJumpToLeads({ jobId })}
              onNotify={notify}
            />
          )}

          {activeTab === 'leads' && (
            <LeadsPage
              filters={leadFilters}
              onChangeFilters={setLeadFilters}
              refreshTrigger={refreshTrigger}
              onOpenLead={setSelectedLeadId}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && <SettingsPage onNotify={notify} />}
        </div>
      </main>

      <LeadDrawer
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
        onChanged={() => {
          void refreshGlobal();
          setRefreshTrigger((n) => n + 1);
        }}
        onNotify={notify}
      />

      {/* Toast stack */}
      <div className="fixed bottom-4 right-4 z-[60] space-y-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg border ${
              t.tone === 'error'
                ? 'bg-rose-900 text-rose-50 border-rose-700'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
