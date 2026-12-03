import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import type { AppointmentRecord, MeetingStatus } from '../types/commercial';
import { formatDatePtBr, MEETING_STATUSES } from '../services/metrics';

interface AppointmentModalProps {
  appointment: AppointmentRecord;
  isSaving?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSaveEdit: (
    appointment: AppointmentRecord,
    nextStatus: MeetingStatus,
    nextSale: boolean,
  ) => void;
}

export function AppointmentModal({
  appointment,
  isSaving = false,
  errorMessage = null,
  onClose,
  onSaveEdit,
}: AppointmentModalProps) {
  const [editStatus, setEditStatus] = useState<MeetingStatus>(appointment.status);
  const [editSale, setEditSale] = useState<boolean>(appointment.sale);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSaving, onClose]);

  const handleStatusChange = (nextStatus: MeetingStatus) => {
    setEditStatus(nextStatus);
    if (nextStatus !== 'Realizada') {
      setEditSale(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSaveEdit(
      appointment,
      editStatus,
      editStatus === 'Realizada' ? editSale : false,
    );
  };

  const inputClass =
    'h-9 w-full rounded-lg border border-slate-200/90 bg-white px-3 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:outline-none transition-colors duration-150';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appointment-modal-title"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 bg-[#181B38]/35 backdrop-blur-xs"
        onClick={isSaving ? undefined : onClose}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200/90 bg-white shadow-lg max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="appointment-modal-title"
              className="text-sm font-medium text-[#242857] truncate"
            >
              Editar agendamento
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {appointment.clientName} · {appointment.company}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Fechar janela"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#242857] transition-colors duration-150 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-lg bg-[#FCFCFE] px-4 py-3 text-xs text-slate-500 space-y-1.5 border border-slate-100">
            <p className="truncate">
              <span className="text-slate-400">ID do evento:</span>{' '}
              <span className="font-mono text-[#242857]">{appointment.id}</span>
            </p>
            {appointment.eventTitle && (
              <p>
                <span className="text-slate-400">Título do evento:</span>{' '}
                <span className="text-[#242857]">{appointment.eventTitle}</span>
              </p>
            )}
            <p>
              <span className="text-slate-400">Parceira e produto:</span>{' '}
              <span className="font-medium text-[#242857]">
                {appointment.partner} · {appointment.product}
              </span>
            </p>
            <p>
              <span className="text-slate-400">Reunião:</span>{' '}
              <span className="tabular-nums text-[#242857]">
                {appointment.meetingDate
                  ? `${formatDatePtBr(appointment.meetingDate)} às ${appointment.meetingTime}`
                  : appointment.rawMeetingDateTime || '—'}
              </span>
            </p>
            {appointment.bookingDate && (
              <p>
                <span className="text-slate-400">Data da reserva:</span>{' '}
                <span className="tabular-nums text-[#242857]">
                  {appointment.bookingDate}
                </span>
              </p>
            )}
            <p>
              <span className="text-slate-400">Contato:</span>{' '}
              {appointment.email} · {appointment.whatsapp}
            </p>
            <p>
              <span className="text-slate-400">Cargo:</span> {appointment.role}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-status"
                className="block text-xs font-medium text-slate-600"
              >
                Status da reunião (Coluna I)
              </label>
              <select
                id="edit-status"
                value={editStatus}
                disabled={isSaving}
                onChange={(e) =>
                  handleStatusChange(e.target.value as MeetingStatus)
                }
                className={inputClass}
              >
                {MEETING_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-sale"
                className="block text-xs font-medium text-slate-600"
              >
                Venda fechada (Coluna J)
              </label>
              <select
                id="edit-sale"
                value={editSale ? 'Sim' : 'Não'}
                disabled={editStatus !== 'Realizada' || isSaving}
                onChange={(e) => setEditSale(e.target.value === 'Sim')}
                className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-400`}
              >
                <option value="Não">Não</option>
                <option value="Sim">Sim</option>
              </select>
            </div>
          </div>

          {editStatus !== 'Realizada' && (
            <p className="text-[11px] text-slate-400">
              Apenas reuniões realizadas contabilizam venda fechada.
            </p>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-700"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-[#242857] transition-colors duration-150 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-[#242857] px-4 py-2 text-xs font-medium text-white hover:bg-[#1A1D42] transition-colors duration-150 disabled:opacity-60"
            >
              {isSaving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
