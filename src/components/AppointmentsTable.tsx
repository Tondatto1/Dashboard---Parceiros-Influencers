import { motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Pencil,
  Search,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import type { AppointmentRecord, MeetingStatus } from '../types/commercial';
import { formatDatePtBr, MEETING_STATUSES } from '../services/metrics';

interface AppointmentsTableProps {
  appointments: AppointmentRecord[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onUpdateStatus: (id: string, status: MeetingStatus) => void;
  onUpdateSale: (id: string, sale: boolean) => void;
  onEditAppointment: (record: AppointmentRecord) => void;
  onClearFilters: () => void;
  savingRowIds?: Record<string, boolean>;
}

function StatusIcon({ status }: { status: MeetingStatus }) {
  switch (status) {
    case 'Realizada':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#74B42A] shrink-0" aria-hidden="true" />;
    case 'Agendada':
      return <Clock className="h-3.5 w-3.5 text-[#242857] shrink-0" aria-hidden="true" />;
    case 'Não compareceu':
      return <UserX className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />;
    case 'Cancelada':
      return <XCircle className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
  }
}

function getStatusSelectClasses(status: MeetingStatus): string {
  switch (status) {
    case 'Realizada':
      return 'border-[#74B42A]/35 bg-[#74B42A]/[0.06] text-[#3F6613]';
    case 'Agendada':
      return 'border-slate-200 bg-white text-[#242857]';
    case 'Não compareceu':
      return 'border-amber-200 bg-amber-50/50 text-amber-800';
    case 'Cancelada':
      return 'border-slate-200 bg-slate-50 text-slate-500';
  }
}

export function AppointmentsTable({
  appointments,
  searchQuery,
  onSearchChange,
  onUpdateStatus,
  onUpdateSale,
  onEditAppointment,
  onClearFilters,
  savingRowIds = {},
}: AppointmentsTableProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Gestão dos agendamentos"
      className="rounded-xl border border-slate-200/80 bg-white overflow-hidden"
    >
      {/* Cabeçalho compacto */}
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-medium text-[#242857]">
            Espelho da aba Agendamentos
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Todas as 13 colunas da planilha · edite Status (Coluna I) ou Venda (Coluna J)
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar ID, cliente ou empresa..."
            aria-label="Pesquisar agendamentos"
            className="h-9 w-full rounded-lg border border-slate-200/80 bg-[#FCFCFE] pl-8.5 pr-8 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none transition-colors duration-150"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-[#242857]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1320px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
              <th scope="col" className="py-2.5 pl-4 pr-2 whitespace-nowrap">
                ID do evento
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Parceira
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Produto
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Nome completo
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                E-mail
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Data da reserva
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Data e hora da reunião
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Título do evento
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Status
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Venda
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Telefone
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Nome da empresa
              </th>
              <th scope="col" className="py-2.5 px-2 whitespace-nowrap">
                Cargo/função
              </th>
              <th scope="col" className="sticky right-0 z-10 border-l border-slate-100 bg-white py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                Ação
              </th>
            </tr>
          </thead>

          {appointments.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={14} className="px-6 py-14 text-center">
                  <div className="flex flex-col items-center justify-center">
                    <p className="text-sm font-medium text-[#242857]">
                      Nenhum agendamento encontrado
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-slate-400">
                      Os agendamentos sincronizados da aba Agendamentos aparecerão aqui com todas as 13 colunas.
                    </p>
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="mt-4 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-[#242857] hover:bg-slate-50 transition-colors duration-150"
                    >
                      Limpar filtros
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          ) : (
            <tbody className="divide-y divide-slate-100 text-xs">
              {appointments.map((row) => {
                const canCloseSale = row.status === 'Realizada';
                const isRowSaving = Boolean(savingRowIds[row.id]);
                return (
                  <tr
                    key={row.id}
                    data-testid={`appointment-row-${row.id}`}
                    className={`hover:bg-[#FCFCFE] transition-colors duration-150 ${
                      isRowSaving ? 'opacity-70' : ''
                    }`}
                  >
                    {/* Coluna A: ID do evento */}
                    <td
                      className="py-3 pl-4 pr-2 align-middle font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap max-w-[105px] truncate"
                      title={row.id}
                    >
                      {row.id}
                    </td>

                    {/* Coluna B: Parceira */}
                    <td className="py-3 px-2 align-middle font-medium text-[#242857] whitespace-nowrap">
                      {row.partner}
                    </td>

                    {/* Coluna C: Produto */}
                    <td className="py-3 px-2 align-middle text-slate-600 whitespace-nowrap">
                      {row.product}
                    </td>

                    {/* Coluna D: Nome completo */}
                    <td
                      className="py-3 px-2 align-middle font-medium text-[#242857] max-w-[150px] truncate"
                      title={row.clientName}
                    >
                      {row.clientName}
                    </td>

                    {/* Coluna E: E-mail */}
                    <td
                      className="py-3 px-2 align-middle text-slate-500 max-w-[155px] truncate"
                      title={row.email}
                    >
                      {row.email}
                    </td>

                    {/* Coluna F: Data da reserva */}
                    <td className="py-3 px-2 align-middle tabular-nums whitespace-nowrap text-slate-500">
                      {row.bookingDate || '—'}
                    </td>

                    {/* Coluna G: Data e hora da reunião */}
                    <td className="py-3 px-2 align-middle tabular-nums whitespace-nowrap text-slate-600">
                      {row.meetingDate ? (
                        <>
                          <span>{formatDatePtBr(row.meetingDate)}</span>
                          <span className="mx-1 text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-400">{row.meetingTime || '00:00'}</span>
                        </>
                      ) : row.rawMeetingDateTime ? (
                        <span>{row.rawMeetingDateTime}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Coluna H: Título do evento */}
                    <td
                      className="py-3 px-2 align-middle text-slate-600 max-w-[165px] truncate"
                      title={row.eventTitle || '—'}
                    >
                      {row.eventTitle || '—'}
                    </td>

                    {/* Coluna I: Status (editável) */}
                    <td className="py-3 px-2 align-middle whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <StatusIcon status={row.status} />
                        <select
                          aria-label={`Status de ${row.clientName}`}
                          value={row.status}
                          disabled={isRowSaving}
                          onChange={(e) =>
                            onUpdateStatus(row.id, e.target.value as MeetingStatus)
                          }
                          className={`h-7 rounded-md border px-2 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-[#242857]/15 transition-colors duration-150 disabled:cursor-wait disabled:opacity-60 ${getStatusSelectClasses(
                            row.status,
                          )}`}
                        >
                          {MEETING_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    {/* Coluna J: Venda (editável) */}
                    <td className="py-3 px-2 align-middle whitespace-nowrap">
                      <div
                        role="group"
                        aria-label={`Venda de ${row.clientName}`}
                        className="inline-flex items-center rounded-md border border-slate-200/80 bg-[#FCFCFE] p-0.5"
                      >
                        <button
                          type="button"
                          disabled={!canCloseSale || isRowSaving}
                          onClick={() => onUpdateSale(row.id, true)}
                          aria-pressed={row.sale}
                          title={
                            canCloseSale
                              ? 'Marcar venda como Sim'
                              : 'Disponível apenas para reuniões Realizadas'
                          }
                          className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                            row.sale && canCloseSale
                              ? 'bg-[#74B42A] text-white'
                              : 'text-slate-500 hover:text-[#242857]'
                          } disabled:cursor-not-allowed disabled:opacity-40`}
                        >
                          Sim
                        </button>
                        <button
                          type="button"
                          disabled={!canCloseSale || isRowSaving}
                          onClick={() => onUpdateSale(row.id, false)}
                          aria-pressed={!row.sale}
                          title={
                            canCloseSale
                              ? 'Marcar venda como Não'
                              : 'Reunião não realizada não contabiliza venda'
                          }
                          className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                            !row.sale
                              ? 'bg-slate-200/80 text-[#242857]'
                              : 'text-slate-500 hover:text-[#242857]'
                          } disabled:cursor-not-allowed disabled:opacity-40`}
                        >
                          Não
                        </button>
                      </div>
                    </td>

                    {/* Coluna K: Telefone */}
                    <td className="py-3 px-2 align-middle tabular-nums whitespace-nowrap text-slate-600">
                      {row.whatsapp}
                    </td>

                    {/* Coluna L: Nome da empresa */}
                    <td
                      className="py-3 px-2 align-middle text-slate-700 max-w-[140px] truncate"
                      title={row.company}
                    >
                      {row.company}
                    </td>

                    {/* Coluna M: Cargo/função */}
                    <td
                      className="py-3 px-2 align-middle text-slate-500 max-w-[130px] truncate"
                      title={row.role}
                    >
                      {row.role}
                    </td>

                    {/* Ação */}
                    <td className="sticky right-0 z-10 border-l border-slate-100 bg-white py-3 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                      {isRowSaving ? (
                        <span className="text-[11px] text-slate-400">
                          Salvando...
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEditAppointment(row)}
                          aria-label={`Editar agendamento ${row.id} de ${row.clientName}`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-[#242857] transition-colors duration-150"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </table>
      </div>
    </motion.section>
  );
}
