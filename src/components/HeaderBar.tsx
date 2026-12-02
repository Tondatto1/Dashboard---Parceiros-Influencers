import { Menu, RefreshCw } from 'lucide-react';
import type { DashboardSection } from '../types/commercial';

interface HeaderBarProps {
  activeSection: DashboardSection;
  lastSyncedAt: Date | null;
  isManualSyncing: boolean;
  onOpenMobileMenu: () => void;
  onManualRefresh: () => void;
}

const SECTION_TITLES: Record<DashboardSection, string> = {
  overview: 'Visão geral',
  appointments: 'Agendamentos',
  partners: 'Parceiras e ranking',
};

function formatTimePtBr(date: Date): string {
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function HeaderBar({
  activeSection,
  lastSyncedAt,
  isManualSyncing,
  onOpenMobileMenu,
  onManualRefresh,
}: HeaderBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#FCFCFE]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menu lateral"
            className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#242857] hover:bg-slate-50 transition-colors duration-150"
          >
            <Menu className="h-4 w-4" />
          </button>

          <h1 className="truncate text-base sm:text-lg font-medium tracking-tight text-[#242857]">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {lastSyncedAt && (
            <div
              className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums whitespace-nowrap"
              data-testid="last-sync-time"
            >
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0 bg-[#74B42A]"
                aria-hidden="true"
              />
              <span className="hidden md:inline">Atualizado às</span>
              <span className="text-slate-600 font-medium">
                {formatTimePtBr(lastSyncedAt)}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onManualRefresh}
            disabled={isManualSyncing}
            aria-label="Atualizar dados"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-[#242857] hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#74B42A]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#74B42A] shrink-0 ${
                isManualSyncing ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {isManualSyncing ? 'Atualizando...' : 'Atualizar'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
