import {
  BarChart3,
  CalendarCheck2,
  Link2,
  LogOut,
  Users,
  X,
} from 'lucide-react';
import type { DashboardSection } from '../types/commercial';

interface SidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  totalRecords: number;
  dashboardEmail: string | null;
  sheetsConfigured?: boolean;
  onOpenSheetsConfig?: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  id: DashboardSection;
  label: string;
  icon: typeof BarChart3;
}> = [
  { id: 'overview', label: 'Visão geral', icon: BarChart3 },
  { id: 'appointments', label: 'Agendamentos', icon: CalendarCheck2 },
  { id: 'partners', label: 'Parceiras', icon: Users },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
  totalRecords,
  dashboardEmail,
  sheetsConfigured = false,
  onOpenSheetsConfig,
  onSignOut,
}: SidebarProps) {
  const handleNav = (id: DashboardSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const displayAccount = dashboardEmail || 'Acesso autorizado';

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#FCFCFE] px-4 py-5 text-[#242857]">
      <div className="space-y-7">
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#242857] text-[#FCFCFE]">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 17L10 11L14 15L20 7"
                  stroke="#74B42A"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M15 7H20V12"
                  stroke="#74B42A"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-[#242857] whitespace-nowrap">
              Agrovendedor
            </span>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu lateral"
            className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#242857] transition-colors duration-150"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Navegação principal" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#242857] ${
                  isActive
                    ? 'bg-[#242857]/[0.07] font-medium text-[#242857]'
                    : 'font-normal text-slate-500 hover:bg-slate-100/80 hover:text-[#242857]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors duration-150 ${
                      isActive ? 'text-[#74B42A]' : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'appointments' && (
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      isActive ? 'text-[#242857] font-medium' : 'text-slate-400'
                    }`}
                  >
                    {totalRecords}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200/70 pt-4 px-2 space-y-2.5">
        <div className="space-y-0.5">
          <p
            className="text-[11px] font-medium text-[#242857] truncate"
            title={displayAccount}
          >
            {displayAccount}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            Campanhas comerciais
          </p>
        </div>

        <div className="pt-1 space-y-1">
          {onOpenSheetsConfig && (
            <button
              type="button"
              onClick={() => {
                onOpenSheetsConfig();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-[#242857] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#242857]"
            >
              <span className="flex items-center gap-2">
                <Link2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    sheetsConfigured ? 'text-[#74B42A]' : 'text-amber-500'
                  }`}
                  aria-hidden="true"
                />
                <span>Conexão planilha</span>
              </span>
              {!sheetsConfigured && (
                <span className="text-[10px] font-medium text-amber-600">
                  Configurar
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onSignOut();
              onCloseMobile();
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-[#242857] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#242857]"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-60 lg:shrink-0 border-r border-slate-200/80">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação"
        >
          <div
            className="fixed inset-0 bg-[#181B38]/30 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw] border-r border-slate-200 shadow-lg">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
