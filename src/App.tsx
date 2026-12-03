import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, X } from 'lucide-react';
import {
  DashboardAuthError,
  fetchDashboardSession,
  loginDashboard,
  logoutDashboard,
  setupDashboardPasscode,
} from './services/dashboardAuth';
import {
  fetchBackendSheetsData,
  SheetsProxyError,
  updateBackendAppointment,
} from './services/sheetsApi';
import {
  computeNextSyncDelayMs,
  computeSyncFingerprint,
} from './services/syncPolicy';
import {
  computeCommercialKPIs,
  computePartnerProductBreakdown,
  computePartnerRanking,
  computeStatusDistribution,
  computeTimeSeries,
  filterAppointments,
  getTodayIsoDate,
  normalizeAppointmentUpdate,
} from './services/metrics';
import type {
  AppointmentRecord,
  ChartGranularity,
  DashboardSection,
  FilterState,
  MeetingStatus,
  PainelSummaryRow,
} from './types/commercial';
import { Sidebar } from './components/Sidebar';
import { HeaderBar } from './components/HeaderBar';
import { FilterBar } from './components/FilterBar';
import { KpiGrid } from './components/KpiGrid';
import { ChartsSection } from './components/ChartsSection';
import { PartnerRankingSection } from './components/PartnerRankingSection';
import { AppointmentsTable } from './components/AppointmentsTable';
import { AppointmentModal } from './components/AppointmentModal';
import { LoginView } from './components/LoginView';

const INITIAL_FILTERS: FilterState = {
  partner: 'Todas',
  product: 'Todos',
  status: 'Todos',
  period: 'all',
  search: '',
};

type SyncReason = 'initial' | 'poll' | 'manual' | 'visibility';

export default function App() {
  const [dashboardAuthPhase, setDashboardAuthPhase] = useState<
    'checking' | 'unauthenticated' | 'authenticated'
  >('checking');
  const [needsPasscodeSetup, setNeedsPasscodeSetup] = useState<boolean>(false);
  const [dashboardEmail, setDashboardEmail] = useState<string | null>(null);
  const [isLoginSubmitting, setIsLoginSubmitting] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [painelRows, setPainelRows] = useState<PainelSummaryRow[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [isManualSyncing, setIsManualSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [sessionCheckError, setSessionCheckError] = useState<boolean>(false);

  const [activeSection, setActiveSection] =
    useState<DashboardSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [granularity, setGranularity] = useState<ChartGranularity>('monthly');

  const [editingAppointment, setEditingAppointment] =
    useState<AppointmentRecord | null>(null);
  const [savingRowIds, setSavingRowIds] = useState<Record<string, boolean>>({});
  const [isModalSaving, setIsModalSaving] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const syncInFlightRef = useRef<boolean>(false);
  const pendingManualSyncRef = useRef<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);
  const consecutiveErrorsRef = useRef<number>(0);
  const lastFingerprintRef = useRef<string>('');
  const hasLoadedOnceRef = useRef<boolean>(false);

  const clearScheduledSync = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  }, []);

  const scheduleNextSyncRef = useRef<
    ((retryAfterSeconds?: number) => void) | null
  >(null);

  const performSync = useCallback(
    async (options?: { reason?: SyncReason }) => {
      if (dashboardAuthPhase !== 'authenticated') return;

      const reason = options?.reason ?? 'poll';
      if (reason === 'poll' && document.visibilityState === 'hidden') {
        return;
      }

      if (syncInFlightRef.current) {
        if (reason === 'manual') {
          pendingManualSyncRef.current = true;
          setIsManualSyncing(true);
        }
        return;
      }

      clearScheduledSync();
      syncInFlightRef.current = true;

      if (reason === 'initial' && !hasLoadedOnceRef.current) {
        setIsInitialLoading(true);
      }
      if (reason === 'manual') {
        setIsManualSyncing(true);
        setSyncError(null);
        consecutiveErrorsRef.current = 0;
      }

      let nextRetryAfterSeconds: number | undefined;
      let shouldScheduleNext = true;

      try {
        const response = await fetchBackendSheetsData({
          manual: reason === 'manual',
        });
        if (!response.configured) {
          shouldScheduleNext = false;
          hasLoadedOnceRef.current = false;
          lastFingerprintRef.current = '';
          setSyncError(response.message);
          setAppointments([]);
          setPainelRows([]);
          setLastSyncedAt(null);
          return;
        }

        const result = response.snapshot;
        consecutiveErrorsRef.current = 0;
        hasLoadedOnceRef.current = true;
        setSyncError(null);
        setLastSyncedAt(result.syncedAt);

        const nextFingerprint = computeSyncFingerprint(
          result.painelRows,
          result.appointments,
        );
        if (nextFingerprint !== lastFingerprintRef.current) {
          lastFingerprintRef.current = nextFingerprint;
          setAppointments(result.appointments);
          setPainelRows(result.painelRows);
        }
      } catch (err) {
        if (err instanceof SheetsProxyError && err.code === 'UNAUTHORIZED') {
          shouldScheduleNext = false;
          hasLoadedOnceRef.current = false;
          lastFingerprintRef.current = '';
          setSyncError(null);
          setDashboardAuthPhase('unauthenticated');
          setLoginError('Sua sessão expirou. Entre novamente para continuar.');
        } else {
          consecutiveErrorsRef.current += 1;
          nextRetryAfterSeconds =
            err instanceof SheetsProxyError ? err.retryAfterSeconds : undefined;
          if (!hasLoadedOnceRef.current || reason === 'manual') {
            setSyncError(
              err instanceof Error
                ? err.message
                : 'Não foi possível sincronizar os dados da planilha.',
            );
          }
        }
      } finally {
        syncInFlightRef.current = false;
        setIsInitialLoading(false);
        setIsManualSyncing(false);

        if (pendingManualSyncRef.current && shouldScheduleNext) {
          pendingManualSyncRef.current = false;
          void performSync({ reason: 'manual' });
        } else if (shouldScheduleNext) {
          scheduleNextSyncRef.current?.(nextRetryAfterSeconds);
        } else {
          pendingManualSyncRef.current = false;
        }
      }
    },
    [dashboardAuthPhase, clearScheduledSync],
  );

  const scheduleNextSync = useCallback(
    (retryAfterSeconds?: number) => {
      clearScheduledSync();
      if (
        dashboardAuthPhase !== 'authenticated' ||
        document.visibilityState === 'hidden'
      ) {
        return;
      }

      const delayMs = computeNextSyncDelayMs(
        consecutiveErrorsRef.current,
        retryAfterSeconds,
      );

      syncTimerRef.current = window.setTimeout(() => {
        void performSync({ reason: 'poll' });
      }, delayMs);
    },
    [clearScheduledSync, dashboardAuthPhase, performSync],
  );

  useEffect(() => {
    scheduleNextSyncRef.current = scheduleNextSync;
  }, [scheduleNextSync]);

  const verifyInitialSession = useCallback(async () => {
    setDashboardAuthPhase('checking');
    setLoginError(null);
    setSessionCheckError(false);
    try {
      const session = await fetchDashboardSession();
      setNeedsPasscodeSetup(session.needsSetup);
      setDashboardEmail(session.email);
      setDashboardAuthPhase(
        session.authenticated ? 'authenticated' : 'unauthenticated',
      );
    } catch {
      setSessionCheckError(true);
      setDashboardAuthPhase('unauthenticated');
      setLoginError(
        'Não foi possível verificar a sessão agora. Clique em "Tentar novamente" ou recarregue a página.',
      );
    }
  }, []);

  useEffect(() => {
    void verifyInitialSession();
  }, [verifyInitialSession]);

  useEffect(() => {
    if (dashboardAuthPhase !== 'authenticated') {
      clearScheduledSync();
      return;
    }

    void performSync({ reason: 'initial' });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearScheduledSync();
      } else if (document.visibilityState === 'visible') {
        void performSync({ reason: 'visibility' });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearScheduledSync();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [dashboardAuthPhase, clearScheduledSync, performSync]);

  const handleDashboardLogin = async (params: {
    email: string;
    passcode: string;
    remember: boolean;
  }) => {
    setIsLoginSubmitting(true);
    setLoginError(null);
    setSessionCheckError(false);
    try {
      const session = await loginDashboard(params);
      setNeedsPasscodeSetup(session.needsSetup);
      setDashboardEmail(session.email);
      setDashboardAuthPhase('authenticated');
    } catch (err) {
      if (err instanceof DashboardAuthError && err.status === 409) {
        try {
          const latest = await fetchDashboardSession();
          setNeedsPasscodeSetup(latest.needsSetup);
        } catch {
          setNeedsPasscodeSetup(true);
        }
      }
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Não foi possível validar suas credenciais.',
      );
    } finally {
      setIsLoginSubmitting(false);
    }
  };

  const handleDashboardSetup = async (params: {
    email: string;
    passcode: string;
    remember: boolean;
  }) => {
    setIsLoginSubmitting(true);
    setLoginError(null);
    try {
      const session = await setupDashboardPasscode(params);
      setNeedsPasscodeSetup(session.needsSetup);
      setDashboardEmail(session.email);
      setDashboardAuthPhase('authenticated');
    } catch (err) {
      if (err instanceof DashboardAuthError && err.status === 409) {
        try {
          const latest = await fetchDashboardSession();
          setNeedsPasscodeSetup(latest.needsSetup);
        } catch {
          setNeedsPasscodeSetup(false);
        }
      }
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar a senha de acesso.',
      );
    } finally {
      setIsLoginSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    clearScheduledSync();
    hasLoadedOnceRef.current = false;
    lastFingerprintRef.current = '';
    consecutiveErrorsRef.current = 0;
    try {
      await logoutDashboard();
    } catch {
      // ignora erro transitório ao limpar sessão
    }
    setDashboardAuthPhase('unauthenticated');
    setDashboardEmail(null);
    setLoginError(null);
    setSessionCheckError(false);
    setSyncError(null);
    setAppointments([]);
    setPainelRows([]);
    setLastSyncedAt(null);
    setWriteError(null);
  };

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const hasActiveFilters =
    filters.partner !== 'Todas' ||
    filters.product !== 'Todos' ||
    filters.status !== 'Todos' ||
    filters.period !== 'all' ||
    filters.search.trim().length > 0;

  const filteredAppointments = useMemo(
    () => filterAppointments(appointments, filters, todayIso),
    [appointments, filters, todayIso],
  );

  const kpis = useMemo(
    () => computeCommercialKPIs(filteredAppointments),
    [filteredAppointments],
  );

  const partnerProductData = useMemo(
    () => computePartnerProductBreakdown(filteredAppointments),
    [filteredAppointments],
  );

  const timeSeriesData = useMemo(
    () => computeTimeSeries(filteredAppointments, granularity),
    [filteredAppointments, granularity],
  );

  const statusDistribution = useMemo(
    () => computeStatusDistribution(filteredAppointments),
    [filteredAppointments],
  );

  const partnerRanking = useMemo(
    () => computePartnerRanking(filteredAppointments),
    [filteredAppointments],
  );

  const persistRowChange = useCallback(
    async (
      target: AppointmentRecord,
      nextStatus: MeetingStatus,
      nextSale: boolean,
      fromModal = false,
    ) => {
      const effectiveSale = nextStatus === 'Realizada' ? nextSale : false;

      setAppointments((prev) =>
        prev.map((item) =>
          item.id === target.id
            ? normalizeAppointmentUpdate(item, {
                status: nextStatus,
                sale: effectiveSale,
              })
            : item,
        ),
      );

      setWriteError(null);
      setModalError(null);
      setSavingRowIds((prev) => ({ ...prev, [target.id]: true }));
      if (fromModal) {
        setIsModalSaving(true);
      }

      try {
        const snapshot = await updateBackendAppointment(
          target.id,
          nextStatus,
          effectiveSale,
        );
        if (fromModal) {
          setEditingAppointment(null);
        }
        lastFingerprintRef.current = computeSyncFingerprint(
          snapshot.painelRows,
          snapshot.appointments,
        );
        setAppointments(snapshot.appointments);
        setPainelRows(snapshot.painelRows);
        setLastSyncedAt(snapshot.syncedAt);
        setSyncError(null);
      } catch (err) {
        setAppointments((prev) =>
          prev.map((item) => (item.id === target.id ? target : item)),
        );
        if (err instanceof SheetsProxyError && err.code === 'UNAUTHORIZED') {
          setEditingAppointment(null);
          setDashboardAuthPhase('unauthenticated');
          setLoginError('Sua sessão expirou. Entre novamente para continuar.');
        } else {
          const message =
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar a alteração.';
          if (fromModal) {
            setModalError(message);
          } else {
            setWriteError(message);
          }
        }
      } finally {
        setSavingRowIds((prev) => {
          const next = { ...prev };
          delete next[target.id];
          return next;
        });
        if (fromModal) {
          setIsModalSaving(false);
        }
      }
    },
    [],
  );

  const handleUpdateStatus = (id: string, nextStatus: MeetingStatus) => {
    const target = appointments.find((a) => a.id === id);
    if (!target || target.status === nextStatus) return;
    const nextSale = nextStatus === 'Realizada' ? target.sale : false;
    void persistRowChange(target, nextStatus, nextSale, false);
  };

  const handleUpdateSale = (id: string, nextSale: boolean) => {
    const target = appointments.find((a) => a.id === id);
    if (!target || target.status !== 'Realizada' || target.sale === nextSale) {
      return;
    }
    void persistRowChange(target, target.status, nextSale, false);
  };

  const handleSaveModalEdit = (
    appointment: AppointmentRecord,
    nextStatus: MeetingStatus,
    nextSale: boolean,
  ) => {
    const effectiveSale = nextStatus === 'Realizada' ? nextSale : false;
    if (
      appointment.status === nextStatus &&
      appointment.sale === effectiveSale
    ) {
      setEditingAppointment(null);
      return;
    }
    void persistRowChange(appointment, nextStatus, effectiveSale, true);
  };

  const handleClearFilters = () => {
    setFilters(INITIAL_FILTERS);
  };

  if (dashboardAuthPhase === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FCFCFE] px-4">
        <div className="w-full max-w-[420px] h-72 rounded-xl border border-slate-200/80 bg-white animate-pulse" />
      </div>
    );
  }

  if (dashboardAuthPhase === 'unauthenticated') {
    return (
      <LoginView
        needsSetup={needsPasscodeSetup}
        isSubmitting={isLoginSubmitting}
        errorMessage={loginError}
        onClearError={() => {
          setLoginError(null);
          setSessionCheckError(false);
        }}
        onRetrySession={
          sessionCheckError ? () => void verifyInitialSession() : undefined
        }
        onLogin={handleDashboardLogin}
        onSetup={handleDashboardSetup}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#FCFCFE] text-[#181B38]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        totalRecords={appointments.length}
        dashboardEmail={dashboardEmail}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <HeaderBar
          activeSection={activeSection}
          lastSyncedAt={lastSyncedAt}
          isManualSyncing={isManualSyncing}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onManualRefresh={() => void performSync({ reason: 'manual' })}
        />

        <main className="flex-1 mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-8 space-y-6">
          <FilterBar
            filters={filters}
            onChange={setFilters}
            onReset={handleClearFilters}
            filteredCount={filteredAppointments.length}
            totalCount={appointments.length}
          />

          {syncError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-800"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{syncError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void performSync({ reason: 'manual' })}
                  disabled={isManualSyncing}
                  className="font-medium underline underline-offset-2 hover:text-amber-950 disabled:opacity-50"
                >
                  Tentar novamente
                </button>
                <button
                  type="button"
                  onClick={() => setSyncError(null)}
                  aria-label="Fechar aviso de sincronização"
                  className="rounded p-1 hover:bg-amber-100/70 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {writeError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50/70 px-4 py-2.5 text-xs text-red-700"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{writeError}</span>
              </div>
              <button
                type="button"
                onClick={() => setWriteError(null)}
                aria-label="Fechar aviso de erro"
                className="rounded p-1 hover:bg-red-100/70 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isInitialLoading ? (
            <div className="h-44 rounded-xl border border-slate-200/80 bg-white animate-pulse" />
          ) : (
            <>
              {activeSection === 'overview' && (
                <div className="space-y-6">
                  <KpiGrid kpis={kpis} />
                  <ChartsSection
                    partnerProductData={partnerProductData}
                    timeSeriesData={timeSeriesData}
                    granularity={granularity}
                    onGranularityChange={setGranularity}
                    statusDistribution={statusDistribution}
                    totalCount={filteredAppointments.length}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-slate-400">
                      Gerencie registros individuais ou compare a performance das parceiras nas abas dedicadas.
                    </p>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setActiveSection('partners')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#242857] hover:text-[#74B42A] transition-colors duration-150"
                      >
                        <span>Ver ranking</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSection('appointments')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#242857] hover:text-[#74B42A] transition-colors duration-150"
                      >
                        <span>Gerenciar agendamentos</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeSection === 'appointments' && (
                <AppointmentsTable
                  appointments={filteredAppointments}
                  searchQuery={filters.search}
                  onSearchChange={(search) => setFilters({ ...filters, search })}
                  onUpdateStatus={handleUpdateStatus}
                  onUpdateSale={handleUpdateSale}
                  onEditAppointment={(record) => {
                    setModalError(null);
                    setEditingAppointment(record);
                  }}
                  onClearFilters={handleClearFilters}
                  savingRowIds={savingRowIds}
                />
              )}

              {activeSection === 'partners' && (
                <PartnerRankingSection
                  ranking={partnerRanking}
                  painelRows={painelRows}
                  hasActiveFilters={hasActiveFilters}
                />
              )}
            </>
          )}
        </main>
      </div>

      {editingAppointment && (
        <AppointmentModal
          appointment={editingAppointment}
          isSaving={isModalSaving}
          errorMessage={modalError}
          onClose={() => {
            if (!isModalSaving) {
              setEditingAppointment(null);
              setModalError(null);
            }
          }}
          onSaveEdit={handleSaveModalEdit}
        />
      )}
    </div>
  );
}
