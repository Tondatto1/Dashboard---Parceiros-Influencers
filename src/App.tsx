import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle, ArrowRight, Link2, X } from 'lucide-react';
import {
  logoutDashboard,
  signInWithEmail,
  signInWithGoogle,
  subscribeFirebaseAuth,
} from './services/dashboardAuth';
import {
  recordStatusAudit,
  saveSheetsIntegration,
  subscribeSheetsIntegration,
  type PersistedSheetsIntegration,
} from './services/firestoreStore';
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
import { SheetsConfigModal } from './components/SheetsConfigModal';

const INITIAL_FILTERS: FilterState = {
  partner: 'Todas',
  product: 'Todos',
  status: 'Todos',
  period: 'all',
  search: '',
};

type SyncReason = 'initial' | 'poll' | 'manual' | 'visibility';

export default function App() {
  const [authPhase, setAuthPhase] = useState<
    'checking' | 'unauthenticated' | 'authenticated'
  >('checking');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoginSubmitting, setIsLoginSubmitting] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [sheetsConfig, setSheetsConfig] =
    useState<PersistedSheetsIntegration | null>(null);
  const [sheetsConfigLoaded, setSheetsConfigLoaded] = useState<boolean>(false);
  const [isSheetsConfigOpen, setIsSheetsConfigOpen] = useState<boolean>(false);
  const [isSavingSheetsConfig, setIsSavingSheetsConfig] = useState<boolean>(false);
  const [notConfiguredMessage, setNotConfiguredMessage] = useState<string | null>(null);

  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [painelRows, setPainelRows] = useState<PainelSummaryRow[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [isManualSyncing, setIsManualSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);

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

  const sheetsConfigRef = useRef<PersistedSheetsIntegration | null>(null);
  const syncInFlightRef = useRef<boolean>(false);
  const pendingManualSyncRef = useRef<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);
  const consecutiveErrorsRef = useRef<number>(0);
  const lastFingerprintRef = useRef<string>('');
  const hasLoadedOnceRef = useRef<boolean>(false);

  useEffect(() => {
    sheetsConfigRef.current = sheetsConfig;
  }, [sheetsConfig]);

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
    async (options?: {
      reason?: SyncReason;
      overrideConfig?: PersistedSheetsIntegration | null;
    }) => {
      if (authPhase !== 'authenticated') return;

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

      const activeConfig =
        options?.overrideConfig !== undefined
          ? options.overrideConfig
          : sheetsConfigRef.current;

      try {
        const response = await fetchBackendSheetsData({
          manual: reason === 'manual',
          sheetsConfig: activeConfig,
        });
        if (!response.configured) {
          shouldScheduleNext = false;
          hasLoadedOnceRef.current = false;
          lastFingerprintRef.current = '';
          setSyncError(null);
          setNotConfiguredMessage(response.message);
          setAppointments([]);
          setPainelRows([]);
          setLastSyncedAt(null);
          return;
        }

        const result = response.snapshot;
        consecutiveErrorsRef.current = 0;
        hasLoadedOnceRef.current = true;
        setNotConfiguredMessage(null);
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
          setNotConfiguredMessage(null);
          setAuthPhase('unauthenticated');
          setCurrentUser(null);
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
    [authPhase, clearScheduledSync],
  );

  const scheduleNextSync = useCallback(
    (retryAfterSeconds?: number) => {
      clearScheduledSync();
      if (
        authPhase !== 'authenticated' ||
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
    [clearScheduledSync, authPhase, performSync],
  );

  useEffect(() => {
    scheduleNextSyncRef.current = scheduleNextSync;
  }, [scheduleNextSync]);

  useEffect(() => {
    const unsubscribe = subscribeFirebaseAuth((user, unauthorizedEmail) => {
      if (user) {
        setCurrentUser(user);
        setAuthPhase('authenticated');
        setLoginError(null);
      } else {
        clearScheduledSync();
        hasLoadedOnceRef.current = false;
        lastFingerprintRef.current = '';
        consecutiveErrorsRef.current = 0;
        sheetsConfigRef.current = null;
        setCurrentUser(null);
        setSheetsConfig(null);
        setSheetsConfigLoaded(false);
        setNotConfiguredMessage(null);
        setAuthPhase('unauthenticated');
        if (unauthorizedEmail) {
          setLoginError(
            `A conta "${unauthorizedEmail}" não possui permissão ou verificação de e-mail ativa para acessar este painel.`,
          );
        }
      }
    });

    return () => unsubscribe();
  }, [clearScheduledSync]);

  useEffect(() => {
    if (authPhase !== 'authenticated' || !currentUser) {
      return;
    }

    setSheetsConfigLoaded(false);
    const unsubscribe = subscribeSheetsIntegration(
      (config) => {
        sheetsConfigRef.current = config;
        setSheetsConfig(config);
        setSheetsConfigLoaded(true);
      },
      (err) => {
        setSheetsConfigLoaded(true);
        setSyncError(
          err.message ||
            'Não foi possível ler a configuração da planilha no Firestore.',
        );
      },
    );

    return () => unsubscribe();
  }, [authPhase, currentUser]);

  const sheetsConfigKey = `${sheetsConfig?.webAppUrl ?? ''}|${sheetsConfig?.token ?? ''}`;

  useEffect(() => {
    if (authPhase !== 'authenticated' || !sheetsConfigLoaded) {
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
  }, [
    authPhase,
    sheetsConfigLoaded,
    sheetsConfigKey,
    clearScheduledSync,
    performSync,
  ]);

  const handleGoogleLogin = async (remember: boolean) => {
    setIsLoginSubmitting(true);
    setLoginError(null);
    try {
      await signInWithGoogle(remember);
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir o login com Google.',
      );
    } finally {
      setIsLoginSubmitting(false);
    }
  };

  const handleEmailLogin = async (params: {
    email: string;
    password: string;
    remember: boolean;
  }) => {
    setIsLoginSubmitting(true);
    setLoginError(null);
    try {
      await signInWithEmail(params);
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Não foi possível validar suas credenciais no Firebase.',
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
    sheetsConfigRef.current = null;
    try {
      await logoutDashboard();
    } catch {
      // ignora erro transitório ao encerrar sessão Firebase
    }
    setAuthPhase('unauthenticated');
    setCurrentUser(null);
    setSheetsConfig(null);
    setSheetsConfigLoaded(false);
    setNotConfiguredMessage(null);
    setLoginError(null);
    setSyncError(null);
    setAppointments([]);
    setPainelRows([]);
    setLastSyncedAt(null);
    setWriteError(null);
    setIsSheetsConfigOpen(false);
  };

  const handleSaveSheetsConfig = async (params: {
    webAppUrl: string;
    token: string;
    spreadsheetTitle: string;
  }) => {
    if (!currentUser) {
      throw new Error('Faça login novamente antes de salvar a configuração.');
    }
    setIsSavingSheetsConfig(true);
    try {
      const saved = await saveSheetsIntegration(currentUser, params);
      sheetsConfigRef.current = saved;
      setSheetsConfig(saved);
      setNotConfiguredMessage(null);
      setSyncError(null);
      setIsSheetsConfigOpen(false);
      await performSync({ reason: 'manual', overrideConfig: saved });
    } finally {
      setIsSavingSheetsConfig(false);
    }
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
          sheetsConfigRef.current,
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

        if (currentUser) {
          void recordStatusAudit(currentUser, {
            eventId: target.id,
            clientName: target.clientName,
            partner: target.partner,
            previousStatus: target.status,
            nextStatus,
            previousSale: target.sale,
            nextSale: effectiveSale,
          }).catch((auditErr) => {
            console.warn('Falha ao registrar auditoria no Firestore:', auditErr);
          });
        }
      } catch (err) {
        setAppointments((prev) =>
          prev.map((item) => (item.id === target.id ? target : item)),
        );
        if (err instanceof SheetsProxyError && err.code === 'UNAUTHORIZED') {
          setEditingAppointment(null);
          setAuthPhase('unauthenticated');
          setCurrentUser(null);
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
    [currentUser],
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

  if (authPhase === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FCFCFE] px-4">
        <div className="w-full max-w-[420px] h-72 rounded-xl border border-slate-200/80 bg-white animate-pulse" />
      </div>
    );
  }

  if (authPhase === 'unauthenticated') {
    return (
      <LoginView
        isSubmitting={isLoginSubmitting}
        errorMessage={loginError}
        onClearError={() => setLoginError(null)}
        onGoogleLogin={handleGoogleLogin}
        onEmailLogin={handleEmailLogin}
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
        dashboardEmail={currentUser?.email ?? null}
        sheetsConfigured={Boolean(sheetsConfig?.webAppUrl)}
        onOpenSheetsConfig={() => setIsSheetsConfigOpen(true)}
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

          {notConfiguredMessage && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#242857]/[0.06] text-[#242857]">
                  <Link2 className="h-4.5 w-4.5 text-[#74B42A]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-medium text-[#242857]">
                    Conecte sua planilha do Google Sheets
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {notConfiguredMessage}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSheetsConfigOpen(true)}
                className="shrink-0 inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#242857] px-4 text-xs font-medium text-[#FCFCFE] hover:bg-[#1A1D42] transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Conectar planilha</span>
              </button>
            </div>
          )}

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
                  onClick={() => setIsSheetsConfigOpen(true)}
                  className="font-medium underline underline-offset-2 hover:text-amber-950"
                >
                  Editar conexão
                </button>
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

      {isSheetsConfigOpen && (
        <SheetsConfigModal
          currentConfig={sheetsConfig}
          isSaving={isSavingSheetsConfig}
          onSave={handleSaveSheetsConfig}
          onClose={() => {
            if (!isSavingSheetsConfig) {
              setIsSheetsConfigOpen(false);
            }
          }}
        />
      )}
    </div>
  );
}
