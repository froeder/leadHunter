import { Crosshair, LayoutDashboard, Radar, Search, Settings } from 'lucide-react';

export type NavTab = 'dashboard' | 'searches' | 'leads' | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  activeJobsCount: number;
  hotLeadsCount: number;
}

const ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'searches', label: 'Buscas Maps', icon: Search },
  { id: 'leads', label: 'Radar de Leads', icon: Radar },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

export function Sidebar({ activeTab, onChangeTab, activeJobsCount, hotLeadsCount }: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-slate-950 text-slate-100 border-r border-slate-800">
        <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <Crosshair className="h-5 w-5" />
          </div>
          <div>
            <div className="font-bold tracking-tight text-white leading-none">LeadHunter</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Prospecção Local</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onChangeTab(item.id)}
                className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.id === 'searches' && activeJobsCount > 0 && (
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                    {activeJobsCount}
                  </span>
                )}
                {item.id === 'leads' && hotLeadsCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    {hotLeadsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-slate-800 text-[11px] text-slate-400">
          Coolify + Tailscale · OmniRoute Ready
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800 px-3 py-2.5">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-5 w-5 text-indigo-400" />
            <span className="font-bold text-sm">LeadHunter</span>
          </div>
          {activeJobsCount > 0 && (
            <span className="text-xs bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full">
              {activeJobsCount} busca ativa
            </span>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onChangeTab(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium ${
                  active ? 'bg-indigo-600 text-white' : 'text-slate-300'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
      </header>
    </>
  );
}
