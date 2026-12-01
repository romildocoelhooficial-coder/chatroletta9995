import React, { useState, useEffect, useMemo } from 'react';
import { TeacherAgendaSlot, TeachSubject } from '../types/index.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { socketService } from '../services/socket.ts';
import { localDb } from '../services/localDatabase.ts';
import { resolveAvatarUrl } from '../services/avatar.ts';
import { getLocalizedTeachSubject } from '../constants/packages.ts';
import {
  Calendar,
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  BookmarkCheck,
  Phone,
  Sparkles,
  UserCheck,
  AlertCircle,
  Lock,
  Unlock,
} from 'lucide-react';

export interface AgendaTeacherInfo {
  id: string;
  unique_code: string;
  username: string;
  avatar?: string;
  country?: string;
  teach_subjects?: TeachSubject[];
  teach_description?: string;
  agenda_slots?: TeacherAgendaSlot[];
}

interface TeacherAgendaModalProps {
  isOpen: boolean;
  mode: 'manage' | 'book';
  teacher?: AgendaTeacherInfo | null;
  onClose: () => void;
  onAgendaUpdated?: (teacherCode: string, slots: TeacherAgendaSlot[]) => void;
  onDialCode?: (code: string) => void;
}

// Locale-aware weekday & month names computed dynamically via Intl.DateTimeFormat

const PRESET_TIMES = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '19:00',
  '20:00',
  '21:00',
];

function toYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateLocalized(ymd: string, locale = 'pt-BR'): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3) return ymd;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString(locale, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatShortDateLocalized(ymd: string, locale = 'pt-BR'): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3) return ymd;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
  });
}

export const TeacherAgendaModal: React.FC<TeacherAgendaModalProps> = ({
  isOpen,
  mode,
  teacher,
  onClose,
  onAgendaUpdated,
  onDialCode,
}) => {
  const { user, saveTeacherAgenda } = useAuth();
  const { tr, languageInfo } = useLanguage();
  const socket = socketService.getSocket();

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(languageInfo.locale, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => {
      const label = fmt.format(new Date(2024, 0, 7 + i));
      return label.charAt(0).toUpperCase() + label.slice(1);
    });
  }, [languageInfo.locale]);

  const months = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(languageInfo.locale, { month: 'long' });
    return Array.from({ length: 12 }, (_, i) => {
      const label = fmt.format(new Date(2024, i, 15));
      return label.charAt(0).toUpperCase() + label.slice(1);
    });
  }, [languageInfo.locale]);

  const todayYmd = useMemo(() => toYMD(new Date()), []);
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);

  // Manage mode inputs
  const [customTime, setCustomTime] = useState('10:00');
  const [newSlotMode, setNewSlotMode] = useState<'available' | 'reserved'>('available');
  const [manualReservedCode, setManualReservedCode] = useState('');
  const [manualReservedNote, setManualReservedNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Book mode states
  const [remoteSlots, setRemoteSlots] = useState<TeacherAgendaSlot[]>([]);
  const [isLoadingRemote, setIsLoadingRemote] = useState(false);
  const [selectedBookingSlot, setSelectedBookingSlot] = useState<TeacherAgendaSlot | null>(null);
  const [guestCodeInput, setGuestCodeInput] = useState('');
  const [guestNameInput, setGuestNameInput] = useState('');
  const [bookingNote, setBookingNote] = useState('');
  const [isBooking, setIsBooking] = useState(false);
  const [bookedConfirmation, setBookedConfirmation] = useState<TeacherAgendaSlot | null>(null);

  const activeTeacherCode =
    mode === 'manage' ? user?.unique_code || '' : teacher?.unique_code || '';

  // Hydrate slots when modal opens or changes target
  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setSelectedBookingSlot(null);
    setBookedConfirmation(null);
    setBookingNote('');

    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());

    if (mode === 'manage') {
      const ownSlots = user?.agenda_slots || [];
      const firstOpen = ownSlots.find((s) => s.date >= todayYmd);
      setSelectedDate(firstOpen?.date || todayYmd);
      return;
    }

    if (mode === 'book' && teacher) {
      const initial = Array.isArray(teacher.agenda_slots) ? teacher.agenda_slots : [];
      setRemoteSlots(initial);
      const firstOpen = initial.find((s) => s.status === 'available' && s.date >= todayYmd);
      if (firstOpen) {
        setSelectedDate(firstOpen.date);
        const [y, m] = firstOpen.date.split('-').map(Number);
        if (y && m) {
          setViewYear(y);
          setViewMonth(m - 1);
        }
      } else {
        setSelectedDate(todayYmd);
      }

      // Fetch freshest agenda from server or localDb
      setIsLoadingRemote(true);
      const loadFresh = async () => {
        if (socketService.isApiAvailable()) {
          try {
            const res = await fetch(
              socketService.apiUrl(`/api/teachers/${encodeURIComponent(teacher.unique_code)}/agenda`)
            );
            const contentType = res.headers.get('content-type');
            if (res.ok && contentType && contentType.includes('application/json')) {
              const data = await res.json();
              if (Array.isArray(data?.agenda_slots)) {
                setRemoteSlots(data.agenda_slots);
                const nextOpen = data.agenda_slots.find(
                  (s: TeacherAgendaSlot) => s.status === 'available' && s.date >= todayYmd
                );
                if (nextOpen) {
                  setSelectedDate(nextOpen.date);
                }
                setIsLoadingRemote(false);
                return;
              }
            }
          } catch {
            // fallback below
          }
        }
        const localSlots = localDb.getTeacherAgendaByCode(teacher.unique_code);
        if (localSlots.length > 0) {
          setRemoteSlots(localSlots);
        }
        setIsLoadingRemote(false);
      };
      loadFresh();
    }
  }, [isOpen, mode, teacher?.unique_code, todayYmd]);

  // Real-time socket updates while modal is open
  useEffect(() => {
    if (!isOpen || !activeTeacherCode) return;
    const onAgendaUpdated = (data: {
      teacherCode?: string;
      agenda_slots?: TeacherAgendaSlot[];
    }) => {
      if (
        data?.teacherCode &&
        data.teacherCode.toUpperCase() === activeTeacherCode.toUpperCase() &&
        Array.isArray(data.agenda_slots)
      ) {
        if (mode === 'book') {
          setRemoteSlots(data.agenda_slots);
        }
      }
    };
    socket.on('teacher:agenda_updated', onAgendaUpdated);
    socket.on('teacher:reservation_received', onAgendaUpdated);
    return () => {
      socket.off('teacher:agenda_updated', onAgendaUpdated);
      socket.off('teacher:reservation_received', onAgendaUpdated);
    };
  }, [isOpen, activeTeacherCode, mode, socket]);

  const slots: TeacherAgendaSlot[] = useMemo(() => {
    const raw = mode === 'manage' ? user?.agenda_slots || [] : remoteSlots;
    return [...raw].sort((a, b) =>
      a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)
    );
  }, [mode, user?.agenda_slots, remoteSlots]);

  const slotsByDate = useMemo(() => {
    const map = new Map<string, TeacherAgendaSlot[]>();
    slots.forEach((s) => {
      const list = map.get(s.date) || [];
      list.push(s);
      map.set(s.date, list);
    });
    return map;
  }, [slots]);

  const selectedDateSlots = useMemo(() => {
    return slotsByDate.get(selectedDate) || [];
  }, [slotsByDate, selectedDate]);

  const reservedSlots = useMemo(() => {
    return slots.filter((s) => s.status === 'reserved');
  }, [slots]);

  const upcomingAvailableSlots = useMemo(() => {
    return slots.filter((s) => s.status === 'available' && s.date >= todayYmd);
  }, [slots, todayYmd]);

  // Build calendar grid cells for current viewMonth / viewYear
  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: { ymd: string | null; day: number | null }[] = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ ymd: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(viewMonth + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      cells.push({ ymd: `${viewYear}-${mStr}-${dStr}`, day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ ymd: null, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!isOpen) return null;

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(todayYmd);
  };

  const persistManageSlots = async (nextSlots: TeacherAgendaSlot[], successMsg: string) => {
    setIsSaving(true);
    setFeedback(null);
    const sorted = [...nextSlots].sort((a, b) =>
      a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)
    );
    const res = await saveTeacherAgenda(sorted);
    setIsSaving(false);
    if (res.success) {
      setFeedback({ type: 'success', text: successMsg });
      if (user?.unique_code && onAgendaUpdated) {
        onAgendaUpdated(user.unique_code, res.agenda_slots || sorted);
      }
      setTimeout(() => setFeedback(null), 3200);
    } else {
      setFeedback({ type: 'error', text: res.error || tr('Erro ao salvar agenda.', 'Error saving schedule.', 'Error al guardar la agenda.', 'Erreur lors de l’enregistrement.') });
    }
  };

  const handleAddSlot = async (timeToAdd: string, forceStatus?: 'available' | 'reserved') => {
    const cleanTime = timeToAdd.trim();
    if (!/^\d{2}:\d{2}$/.test(cleanTime)) {
      setFeedback({ type: 'error', text: tr('Informe um horário válido no formato HH:MM.', 'Enter a valid time in HH:MM format.', 'Ingresa un horario válido en formato HH:MM.', 'Entrez une heure valide au format HH:MM.') });
      return;
    }

    const desiredStatus = forceStatus || newSlotMode;
    const existingIdx = slots.findIndex(
      (s) => s.date === selectedDate && s.time === cleanTime
    );

    if (existingIdx !== -1) {
      setFeedback({
        type: 'error',
        text: `${tr('O horário', 'The slot', 'El horario', 'Le créneau')} ${cleanTime} ${tr('já existe em', 'already exists on', 'ya existe en', 'existe déjà le')} ${formatShortDateLocalized(selectedDate, languageInfo.locale)}.`,
      });
      return;
    }

    const formattedManualCode = manualReservedCode.trim()
      ? manualReservedCode.trim().toUpperCase().startsWith('#')
        ? manualReservedCode.trim().toUpperCase()
        : `#${manualReservedCode.trim().toUpperCase()}`
      : undefined;

    const newSlot: TeacherAgendaSlot = {
      id: `slot_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      date: selectedDate,
      time: cleanTime,
      status: desiredStatus,
      ...(desiredStatus === 'reserved'
        ? {
            booked_by_code: formattedManualCode || 'RESERVADO',
            booked_by_name: formattedManualCode
              ? `${tr('Usuário', 'User', 'Usuario', 'Utilisateur')} ${formattedManualCode}`
              : tr('Marcado manualmente pelo profissional', 'Marked manually by professional', 'Marcado manualmente por el profesional', 'Marqué manuellement par le professionnel'),
            booked_at: new Date().toISOString(),
            ...(manualReservedNote.trim() ? { note: manualReservedNote.trim() } : {}),
          }
        : {}),
    };

    await persistManageSlots(
      [...slots, newSlot],
      desiredStatus === 'reserved'
        ? `${tr('Horário', 'Time slot', 'Horario', 'Créneau')} ${cleanTime} ${tr('marcado como reservado em', 'marked as reserved on', 'marcado como reservado el', 'marqué comme réservé le')} ${formatShortDateLocalized(selectedDate, languageInfo.locale)}.`
        : `${tr('Horário', 'Time slot', 'Horario', 'Créneau')} ${cleanTime} ${tr('liberado para aula em', 'opened for class on', 'disponible para clase el', 'libéré pour cours le')} ${formatShortDateLocalized(selectedDate, languageInfo.locale)}.`
    );
    if (desiredStatus === 'reserved') {
      setManualReservedCode('');
      setManualReservedNote('');
    }
  };

  const handleToggleSlotStatus = async (slotId: string) => {
    const target = slots.find((s) => s.id === slotId);
    if (!target) return;
    const nextStatus: 'available' | 'reserved' =
      target.status === 'available' ? 'reserved' : 'available';

    const nextSlots = slots.map((s) => {
      if (s.id !== slotId) return s;
      if (nextStatus === 'available') {
        return {
          id: s.id,
          date: s.date,
          time: s.time,
          status: 'available' as const,
        };
      }
      return {
        ...s,
        status: 'reserved' as const,
        booked_by_code: s.booked_by_code || 'RESERVADO',
        booked_by_name: s.booked_by_name || tr('Marcado pelo profissional', 'Marked by professional', 'Marcado por el profesional', 'Marqué par le professionnel'),
        booked_at: new Date().toISOString(),
      };
    });

    await persistManageSlots(
      nextSlots,
      nextStatus === 'reserved'
        ? `${tr('Horário', 'Time', 'Horario', 'Créneau')} ${target.time} ${tr('marcado como Reservado.', 'marked as Reserved.', 'marcado como Reservado.', 'marqué comme Réservé.')}`
        : `${tr('Horário', 'Time', 'Horario', 'Créneau')} ${target.time} ${tr('liberado como Disponível.', 'released as Available.', 'liberado como Disponible.', 'libéré comme Disponible.')}`
    );
  };

  const handleDeleteSlot = async (slotId: string) => {
    const target = slots.find((s) => s.id === slotId);
    const nextSlots = slots.filter((s) => s.id !== slotId);
    await persistManageSlots(
      nextSlots,
      target ? `${tr('Horário', 'Time', 'Horario', 'Créneau')} ${target.time} ${tr('removido da agenda.', 'removed from schedule.', 'eliminado de la agenda.', 'supprimé de l’agenda.')}` : tr('Horário removido.', 'Slot removed.', 'Horario eliminado.', 'Créneau supprimé.')
    );
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacher || !selectedBookingSlot) return;

    const studentCodeRaw = (user?.unique_code || guestCodeInput).trim().toUpperCase();
    if (!studentCodeRaw) {
      setFeedback({
        type: 'error',
        text: tr('Informe seu código único (#CR-XXXXXX) ou faça login para solicitar a reserva.', 'Enter your unique code (#CR-XXXXXX) or sign in to request a booking.', 'Ingresa tu código único (#CR-XXXXXX) o inicia sesión para reservar.', 'Entrez votre code unique (#CR-XXXXXX) ou connectez-vous pour réserver.'),
      });
      return;
    }
    const formattedStudentCode = studentCodeRaw.startsWith('#')
      ? studentCodeRaw
      : `#${studentCodeRaw}`;

    if (formattedStudentCode === teacher.unique_code.toUpperCase()) {
      setFeedback({
        type: 'error',
        text: tr('Você não pode solicitar reserva na sua própria agenda.', 'You cannot book a slot on your own schedule.', 'No puedes reservar en tu propia agenda.', 'Vous ne pouvez pas réserver sur votre propre agenda.'),
      });
      return;
    }

    const studentName =
      user?.username || guestNameInput.trim() || `${tr('Usuário', 'User', 'Usuario', 'Utilisateur')} ${formattedStudentCode}`;

    setIsBooking(true);
    setFeedback(null);

    if (socketService.isApiAvailable()) {
      try {
        const res = await fetch(
          socketService.apiUrl(
            `/api/teachers/${encodeURIComponent(teacher.unique_code)}/agenda/book`
          ),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              slotId: selectedBookingSlot.id,
              studentId: user?.id,
              studentCode: formattedStudentCode,
              studentName,
              note: bookingNote.trim(),
            }),
          }
        );
        const contentType = res.headers.get('content-type');
        if (res.ok && contentType && contentType.includes('application/json')) {
          const data = await res.json();
          const updatedSlots: TeacherAgendaSlot[] = Array.isArray(data?.agenda_slots)
            ? data.agenda_slots
            : remoteSlots;
          setRemoteSlots(updatedSlots);
          setBookedConfirmation(data.slot || { ...selectedBookingSlot, status: 'reserved', booked_by_code: formattedStudentCode, booked_by_name: studentName });
          setSelectedBookingSlot(null);
          setBookingNote('');
          if (onAgendaUpdated) {
            onAgendaUpdated(teacher.unique_code, updatedSlots);
          }
          setIsBooking(false);
          return;
        }
        if (contentType && contentType.includes('application/json')) {
          const err = await res.json();
          setFeedback({ type: 'error', text: err.error || 'Não foi possível concluir a reserva.' });
          setIsBooking(false);
          return;
        }
      } catch {
        // Fallback to localDb below
      }
    }

    try {
      const localRes = localDb.bookTeacherAgendaSlot(teacher.unique_code, {
        slotId: selectedBookingSlot.id,
        studentId: user?.id,
        studentCode: formattedStudentCode,
        studentName,
        note: bookingNote.trim(),
      });
      setRemoteSlots(localRes.agenda_slots);
      setBookedConfirmation(localRes.slot);
      setSelectedBookingSlot(null);
      setBookingNote('');
      socketService.broadcastLocal('teacher:agenda_local_update', {
        teacherCode: teacher.unique_code,
        agenda_slots: localRes.agenda_slots,
        slot: localRes.slot,
      });
      if (onAgendaUpdated) {
        onAgendaUpdated(teacher.unique_code, localRes.agenda_slots);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao reservar horário.' });
    } finally {
      setIsBooking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="relative w-full max-w-4xl max-h-[92vh] bg-zinc-900 border border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-zinc-950/90 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          {mode === 'manage' ? (
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                  {tr('Minha Agenda de Aulas & Atendimentos (Plano 4)', 'My Class & Session Calendar (Plan 4)', 'Mi Agenda de Clases y Sesiones (Plan 4)', 'Mon Agenda de Cours & Séances (Forfait 4)')}
                </h3>
                <p className="text-[11px] text-zinc-400 truncate">
                  {tr(
                    'Adicione datas/horários disponíveis, marque horários já reservados e acompanhe solicitações pelo código do aluno.',
                    'Add available dates/times, mark already booked slots, and track requests by student code.',
                    'Agrega fechas/horarios disponibles, marca reservados y sigue solicitudes por código.',
                    'Ajoutez des disponibilités, marquez les créneaux réservés et suivez les demandes par code.'
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={resolveAvatarUrl(teacher?.avatar, teacher?.username || 'Profissional')}
                alt={teacher?.username || 'Profissional'}
                className="w-11 h-11 rounded-2xl object-cover border border-emerald-500/40 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                    {tr('Agenda de', 'Schedule of', 'Agenda de', 'Agenda de')} {teacher?.username}
                  </h3>
                  <span className="font-mono text-[11px] font-bold text-emerald-400 px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 rounded-lg">
                    {teacher?.unique_code}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate">
                  {teacher?.teach_description ||
                    (teacher?.teach_subjects || [])
                      .map((s) => getLocalizedTeachSubject(s, tr))
                      .join(', ') ||
                    tr(
                      'Escolha uma data em destaque para solicitar reserva de horário.',
                      'Select a highlighted date to request a time slot.',
                      'Elige una fecha destacada para solicitar reserva.',
                      'Choisissez une date en surbrillance pour demander un créneau.'
                    )}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition shrink-0 cursor-pointer"
            aria-label={tr('Fechar agenda', 'Close schedule', 'Cerrar agenda', 'Fermer l’agenda')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`p-3 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-red-500/15 border-red-500/40 text-red-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Student Booking Success Card */}
          {mode === 'book' && bookedConfirmation && (
            <div className="p-4 bg-gradient-to-r from-emerald-950/70 via-zinc-900 to-indigo-950/70 border border-emerald-500/50 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <CalendarCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-white">
                    {tr('Reserva Solicitada com Sucesso!', 'Booking Requested Successfully!', '¡Reserva Solicitada con Éxito!', 'Réservation Demandée avec Succès !')}
                  </h4>
                  <p className="text-[11px] text-emerald-200 mt-0.5">
                    {tr('Dia', 'Date', 'Día', 'Jour')} <span className="font-bold">{formatDateLocalized(bookedConfirmation.date, languageInfo.locale)}</span> {tr('às', 'at', 'a las', 'à')}{' '}
                    <span className="font-bold">{bookedConfirmation.time}</span> • {tr('Código registrado:', 'Registered code:', 'Código registrado:', 'Code enregistré :')}{' '}
                    <span className="font-mono font-extrabold text-emerald-300">
                      {bookedConfirmation.booked_by_code}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {tr(
                      'O profissional já visualiza sua reserva com seu código único na agenda dele.',
                      'The professional can now see your booking with your unique code on their calendar.',
                      'El profesional ya ve tu reserva con tu código único en su agenda.',
                      'Le professionnel voit déjà votre réservation avec votre code unique sur son agenda.'
                    )}
                  </p>
                </div>
              </div>
              {onDialCode && teacher && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDialCode(teacher.unique_code);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shrink-0 cursor-pointer shadow"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{tr('Chamar Agora', 'Call Now', 'Llamar Ahora', 'Appeler')}</span>
                </button>
              )}
            </div>
          )}

          {/* Student Quick Next Available Slots Strip */}
          {mode === 'book' && upcomingAvailableSlots.length > 0 && !bookedConfirmation && (
            <div className="p-3.5 bg-zinc-950/80 border border-zinc-800 rounded-2xl">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {tr('Próximos Horários Disponíveis', 'Next Available Slots', 'Próximos Horarios Disponibles', 'Prochains Créneaux Disponibles')} ({upcomingAvailableSlots.length})
                </span>
                <span className="text-[10px] text-zinc-400">
                  {tr('Clique para selecionar direto', 'Click to select directly', 'Clic para seleccionar', 'Cliquez pour sélectionner')}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {upcomingAvailableSlots.slice(0, 6).map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => {
                      setSelectedDate(slot.date);
                      const [y, m] = slot.date.split('-').map(Number);
                      if (y && m) {
                        setViewYear(y);
                        setViewMonth(m - 1);
                      }
                      setSelectedBookingSlot(slot);
                      setFeedback(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                      selectedBookingSlot?.id === slot.id
                        ? 'bg-emerald-600 text-white border-emerald-400 shadow'
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    <Calendar className="w-3 h-3" />
                    <span>{formatShortDateLocalized(slot.date, languageInfo.locale)}</span>
                    <span className="font-mono">{slot.time}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Main 2-Column Calendar + Day Slots Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Interactive Monthly Calendar */}
            <div className="lg:col-span-7 bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    className="p-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-xl text-zinc-300 hover:text-white transition cursor-pointer"
                    aria-label={tr('Mês anterior', 'Previous month', 'Mes anterior', 'Mois précédent')}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h4 className="text-sm font-extrabold text-white min-w-[140px] text-center">
                    {months[viewMonth]} {viewYear}
                  </h4>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    className="p-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-xl text-zinc-300 hover:text-white transition cursor-pointer"
                    aria-label={tr('Próximo mês', 'Next month', 'Próximo mes', 'Mois suivant')}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white rounded-lg text-[11px] font-bold transition cursor-pointer"
                >
                  {tr('Hoje', 'Today', 'Hoy', 'Aujourd’hui')}
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1.5 mb-2">
                {weekdays.map((wd) => (
                  <div
                    key={wd}
                    className="text-center text-[10px] font-bold uppercase tracking-wider text-zinc-500 py-1"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Day Cells */}
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell.ymd || !cell.day) {
                    return <div key={`empty_${idx}`} className="h-12 sm:h-14 rounded-xl bg-zinc-900/20" />;
                  }

                  const daySlots = slotsByDate.get(cell.ymd) || [];
                  const availCount = daySlots.filter((s) => s.status === 'available').length;
                  const resCount = daySlots.filter((s) => s.status === 'reserved').length;
                  const isSelected = cell.ymd === selectedDate;
                  const isToday = cell.ymd === todayYmd;

                  return (
                    <button
                      key={cell.ymd}
                      type="button"
                      onClick={() => {
                        setSelectedDate(cell.ymd!);
                        setSelectedBookingSlot(null);
                      }}
                      className={`h-12 sm:h-14 rounded-xl border p-1 flex flex-col items-center justify-between transition cursor-pointer relative ${
                        isSelected
                          ? 'bg-indigo-600/25 border-indigo-400 ring-2 ring-indigo-500/40'
                          : availCount > 0
                          ? 'bg-emerald-950/30 border-emerald-500/40 hover:border-emerald-400'
                          : resCount > 0
                          ? 'bg-amber-950/25 border-amber-500/35 hover:border-amber-400'
                          : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <span
                        className={`text-xs font-bold leading-none mt-0.5 ${
                          isSelected
                            ? 'text-white'
                            : isToday
                            ? 'text-indigo-400'
                            : 'text-zinc-200'
                        }`}
                      >
                        {cell.day}
                      </span>

                      <div className="flex items-center gap-1 mb-0.5">
                        {availCount > 0 && (
                          <span
                            className="text-[9px] font-extrabold px-1 rounded bg-emerald-500/25 text-emerald-300 leading-tight"
                            title={`${availCount} ${tr('disponível(is)', 'available', 'disponible(s)', 'disponible(s)')}`}
                          >
                            {availCount}L
                          </span>
                        )}
                        {resCount > 0 && (
                          <span
                            className="text-[9px] font-extrabold px-1 rounded bg-amber-500/25 text-amber-300 leading-tight"
                            title={`${resCount} ${tr('reservado(s)', 'reserved', 'reservado(s)', 'réservé(s)')}`}
                          >
                            {resCount}R
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="mt-3 pt-3 border-t border-zinc-800/80 flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 font-bold text-[9px]">
                    L
                  </span>
                  {tr('Disponível para aula', 'Available for class', 'Disponible para clase', 'Disponible pour cours')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 font-bold text-[9px]">
                    R
                  </span>
                  {tr('Já reservado', 'Already booked', 'Ya reservado', 'Déjà réservé')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded border border-indigo-400 bg-indigo-500/30 inline-block" />
                  {tr('Dia selecionado', 'Selected day', 'Día seleccionado', 'Jour sélectionné')}
                </span>
              </div>
            </div>

            {/* Right: Selected Day Controls & Slots */}
            <div className="lg:col-span-5 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-800 mb-3">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-400 block">
                    {tr('Data Selecionada', 'Selected Date', 'Fecha Seleccionada', 'Date Sélectionnée')}
                  </span>
                  <h4 className="text-sm font-extrabold text-white capitalize">
                    {formatDateLocalized(selectedDate, languageInfo.locale)}
                  </h4>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-300">
                  {selectedDateSlots.length} {tr('horário(s)', 'slot(s)', 'horario(s)', 'créneau(x)')}
                </span>
              </div>

              {/* Manage Mode: Add Time Slots & Status Mode */}
              {mode === 'manage' && (
                <div className="mb-4 p-3 bg-zinc-900/90 border border-zinc-800 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-zinc-300">
                      {tr('Adicionar horário neste dia:', 'Add time slot on this day:', 'Agregar horario en este día:', 'Ajouter un créneau ce jour :')}
                    </span>
                    <div className="flex items-center gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setNewSlotMode('available')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                          newSlotMode === 'available'
                            ? 'bg-emerald-600 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {tr('Disponível', 'Available', 'Disponible', 'Disponible')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewSlotMode('reserved')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                          newSlotMode === 'reserved'
                            ? 'bg-amber-600 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {tr('Já Reservado', 'Booked', 'Reservado', 'Réservé')}
                      </button>
                    </div>
                  </div>

                  {newSlotMode === 'reserved' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={manualReservedCode}
                        onChange={(e) => setManualReservedCode(e.target.value)}
                        placeholder={tr('Código do aluno (opcional)', 'Student code (optional)', 'Código alumno (opcional)', 'Code élève (facultatif)')}
                        className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-[11px] text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        value={manualReservedNote}
                        onChange={(e) => setManualReservedNote(e.target.value)}
                        placeholder={tr('Observação (ex: Inglês)', 'Note (e.g. English)', 'Nota (ej: Inglés)', 'Note (ex : Anglais)')}
                        className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-[11px] text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  )}

                  {/* Quick Time Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_TIMES.map((t) => {
                      const exists = selectedDateSlots.some((s) => s.time === t);
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={exists || isSaving}
                          onClick={() => handleAddSlot(t)}
                          className={`px-2 py-1 rounded-lg font-mono text-[11px] font-bold border transition cursor-pointer ${
                            exists
                              ? 'bg-zinc-800/50 text-zinc-600 border-zinc-800 cursor-not-allowed'
                              : newSlotMode === 'reserved'
                              ? 'bg-amber-500/10 hover:bg-amber-500/25 text-amber-300 border-amber-500/30'
                              : 'bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          + {t}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Time Input */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="time"
                      value={customTime}
                      onChange={(e) => setCustomTime(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleAddSlot(customTime)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1 transition cursor-pointer shrink-0 ${
                        newSlotMode === 'reserved'
                          ? 'bg-amber-600 hover:bg-amber-500'
                          : 'bg-indigo-600 hover:bg-indigo-500'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr('Adicionar', 'Add', 'Agregar', 'Ajouter')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Day Slots List */}
              <div className="flex-1 space-y-2 max-h-60 overflow-y-auto pr-1">
                {mode === 'book' && isLoadingRemote && selectedDateSlots.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-6">
                    {tr('Carregando horários da agenda...', 'Loading schedule slots...', 'Cargando horarios...', 'Chargement des créneaux...')}
                  </p>
                ) : selectedDateSlots.length === 0 ? (
                  <div className="text-center py-6 px-3 bg-zinc-900/50 border border-zinc-800/80 rounded-xl">
                    <Clock className="w-6 h-6 text-zinc-600 mx-auto mb-1.5" />
                    <p className="text-xs text-zinc-400">
                      {mode === 'manage'
                        ? tr('Nenhum horário configurado neste dia. Clique em um horário acima para adicionar.', 'No slots configured for this day. Click a time above to add.', 'Sin horarios configurados este día. Haz clic arriba para agregar.', 'Aucun créneau configuré ce jour. Cliquez ci-dessus pour ajouter.')
                        : tr('Nenhum horário publicado para este dia. Selecione um dia com marcador verde "L".', 'No slots published for this day. Pick a day with a green "L" badge.', 'No hay horarios publicados este día. Elige un día con marca verde "L".', 'Aucun créneau publié ce jour. Choisissez un jour marqué "L" en vert.')}
                    </p>
                  </div>
                ) : (
                  selectedDateSlots.map((slot) => {
                    const isBooked = slot.status === 'reserved';
                    const isSelectedToBook = selectedBookingSlot?.id === slot.id;

                    return (
                      <div
                        key={slot.id}
                        className={`p-3 rounded-xl border transition ${
                          isBooked
                            ? 'bg-amber-950/20 border-amber-500/35'
                            : isSelectedToBook
                            ? 'bg-emerald-950/40 border-emerald-400 ring-1 ring-emerald-400/50'
                            : 'bg-zinc-900/80 border-zinc-800 hover:border-emerald-500/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-sm font-extrabold text-white">
                              {slot.time}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                                isBooked
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              }`}
                            >
                              {isBooked ? tr('Reservado', 'Booked', 'Reservado', 'Réservé') : tr('Disponível', 'Available', 'Disponible', 'Disponible')}
                            </span>
                          </div>

                          {mode === 'manage' ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleToggleSlotStatus(slot.id)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                                  isBooked
                                    ? 'bg-zinc-800 hover:bg-emerald-600/25 text-zinc-200 hover:text-emerald-300 border-zinc-700'
                                    : 'bg-zinc-800 hover:bg-amber-600/25 text-zinc-200 hover:text-amber-300 border-zinc-700'
                                }`}
                                title={
                                  isBooked
                                    ? tr('Marcar como disponível novamente', 'Mark as available again', 'Marcar como disponible', 'Marquer disponible')
                                    : tr('Marcar como já reservado', 'Mark as already booked', 'Marcar como reservado', 'Marquer réservé')
                                }
                              >
                                {isBooked ? (
                                  <>
                                    <Unlock className="w-3 h-3" />
                                    <span>{tr('Liberar', 'Free up', 'Liberar', 'Libérer')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="w-3 h-3" />
                                    <span>{tr('Reservar', 'Reserve', 'Reservar', 'Réserver')}</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleDeleteSlot(slot.id)}
                                className="p-1 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition cursor-pointer"
                                title={tr('Remover horário', 'Remove slot', 'Eliminar horario', 'Supprimer')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            !isBooked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBookingSlot(slot);
                                  setBookedConfirmation(null);
                                  setFeedback(null);
                                }}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                                  isSelectedToBook
                                    ? 'bg-emerald-500 text-zinc-950'
                                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                }`}
                              >
                                {isSelectedToBook
                                  ? tr('Selecionado', 'Selected', 'Seleccionado', 'Sélectionné')
                                  : tr('Solicitar Reserva', 'Request Booking', 'Solicitar Reserva', 'Demander Réservation')}
                              </button>
                            )
                          )}
                        </div>

                        {isBooked && (slot.booked_by_code || slot.booked_by_name) && (
                          <div className="mt-2 pt-2 border-t border-amber-500/20 text-[11px] text-amber-200/90 flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold">
                                {slot.booked_by_name || tr('Reservado', 'Booked', 'Reservado', 'Réservé')}
                              </span>
                              {slot.booked_by_code && (
                                <span className="ml-1.5 font-mono font-extrabold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
                                  {slot.booked_by_code}
                                </span>
                              )}
                              {slot.note && (
                                <p className="text-[10px] text-zinc-400 mt-0.5 truncate">
                                  {tr('Obs:', 'Note:', 'Nota:', 'Note :')} {slot.note}
                                </p>
                              )}
                            </div>
                            {mode === 'manage' &&
                              onDialCode &&
                              slot.booked_by_code?.startsWith('#CR-') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onDialCode(slot.booked_by_code!);
                                  }}
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>{tr('Chamar', 'Call', 'Llamar', 'Appeler')}</span>
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Student Booking Confirmation Form */}
              {mode === 'book' && selectedBookingSlot && (
                <form
                  onSubmit={handleConfirmBooking}
                  className="mt-4 p-3.5 bg-indigo-950/40 border border-indigo-500/40 rounded-2xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <BookmarkCheck className="w-4 h-4 text-emerald-400" />
                      {tr('Confirmar Reserva', 'Confirm Booking', 'Confirmar Reserva', 'Confirmer Réservation')} • {formatShortDateLocalized(selectedBookingSlot.date, languageInfo.locale)} {tr('às', 'at', 'a las', 'à')}{' '}
                      {selectedBookingSlot.time}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedBookingSlot(null)}
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {user ? (
                    <div className="p-2 bg-zinc-950/80 border border-zinc-800 rounded-xl flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300">
                        {tr('Solicitante:', 'Requester:', 'Solicitante:', 'Demandeur :')} <strong className="text-white">{user.username}</strong>
                      </span>
                      <span className="font-mono font-extrabold text-emerald-400">
                        {user.unique_code}
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={guestCodeInput}
                        onChange={(e) => setGuestCodeInput(e.target.value)}
                        placeholder={tr('Seu código (ex: #CR-193852)', 'Your code (e.g. #CR-193852)', 'Tu código (ej: #CR-193852)', 'Votre code (ex : #CR-193852)')}
                        className="px-2.5 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        value={guestNameInput}
                        onChange={(e) => setGuestNameInput(e.target.value)}
                        placeholder={tr('Seu nome (opcional)', 'Your name (optional)', 'Tu nombre (opcional)', 'Votre nom (facultatif)')}
                        className="px-2.5 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={bookingNote}
                    onChange={(e) => setBookingNote(e.target.value)}
                    placeholder={tr('Tema da aula ou recado rápido (opcional)...', 'Class topic or quick note (optional)...', 'Tema de la clase o mensaje (opcional)...', 'Sujet du cours ou message (facultatif)...')}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />

                  <button
                    type="submit"
                    disabled={isBooking}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-extrabold rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 cursor-pointer"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    <span>
                      {isBooking
                        ? tr('Enviando reserva...', 'Sending request...', 'Enviando reserva...', 'Envoi...')
                        : tr('Solicitar Reserva de Horário', 'Request Time Slot Booking', 'Solicitar Reserva de Horario', 'Demander la Réservation')}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Manage Mode: Full Chronological List of Reservations with User Codes */}
          {mode === 'manage' && (
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs sm:text-sm font-extrabold text-white">
                    {tr('Reservas & Horários Marcados na Sua Agenda', 'Bookings & Reserved Slots on Your Schedule', 'Reservas y Horarios Marcados en Tu Agenda', 'Réservations et Créneaux Bloqués')}
                  </h4>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-lg font-bold">
                  {reservedSlots.length} {tr('reserva(s)', 'booking(s)', 'reserva(s)', 'réservation(s)')}
                </span>
              </div>

              {reservedSlots.length === 0 ? (
                <p className="text-xs text-zinc-500 py-2">
                  {tr(
                    'Nenhuma reserva recebida ou marcada ainda. Quando um usuário solicitar um horário no card de busca, aparecerá aqui com o código #CR dele.',
                    'No bookings received or marked yet. When a user requests a slot from the search card, it will appear here with their #CR code.',
                    'Sin reservas aún. Cuando un usuario solicite un horario, aparecerá aquí con su código #CR.',
                    'Aucune réservation pour le moment. Lorsqu’un utilisateur réserve, son code #CR apparaîtra ici.'
                  )}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                  {reservedSlots.map((resSlot) => (
                    <div
                      key={resSlot.id}
                      className="p-3 bg-zinc-900 border border-amber-500/30 rounded-xl flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-bold text-white">
                            {formatShortDateLocalized(resSlot.date, languageInfo.locale)} • {resSlot.time}
                          </span>
                          {resSlot.booked_by_code && (
                            <span className="font-mono text-[11px] font-extrabold text-emerald-400 bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-500/30">
                              {resSlot.booked_by_code}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                          {resSlot.booked_by_name || tr('Usuário reservado', 'Booked user', 'Usuario reservado', 'Utilisateur réservé')}
                        </p>
                        {resSlot.note && (
                          <p className="text-[10px] text-zinc-400 truncate">{resSlot.note}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {onDialCode && resSlot.booked_by_code?.startsWith('#CR-') && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onDialCode(resSlot.booked_by_code!);
                            }}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            title={tr('Iniciar chamada direta com este usuário', 'Start direct call with this user', 'Iniciar llamada directa con este usuario', 'Lancer un appel direct')}
                          >
                            <Phone className="w-3 h-3" />
                            <span>{tr('Chamar', 'Call', 'Llamar', 'Appeler')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleSlotStatus(resSlot.id)}
                          className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg border border-zinc-700 cursor-pointer"
                          title={tr('Liberar horário novamente', 'Release slot again', 'Liberar horario nuevamente', 'Libérer ce créneau')}
                        >
                          <Unlock className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
