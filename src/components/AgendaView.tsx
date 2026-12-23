import { useMemo, useState, type FormEvent } from 'react';
import { Bell, CalendarDays, Download, Plus, Trash2 } from 'lucide-react';
import { deleteAgendaEventRecord, saveAgendaEventRecord } from '../lib/firestoreSync';
import type { AgendaCategory, CalendarEvent, ClassGroup, UserProfile } from '../types/edu';
import { buildIcsCalendar, formatDateTimeFr, getAgendaCategoryLabel } from '../utils/savoir';

interface AgendaViewProps {
  profile: UserProfile;
  events: CalendarEvent[];
  classes: ClassGroup[];
}

const CATEGORIES: AgendaCategory[] = [
  'course',
  'exam',
  'homework',
  'tp',
  'atelier',
  'revision',
  'conference',
];

export function AgendaView({ profile, events, classes }: AgendaViewProps) {
  const canManage = profile.role === 'teacher' || profile.role === 'admin';
  const [filterCat, setFilterCat] = useState<'all' | AgendaCategory>('all');
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AgendaCategory>('course');
  const [subject, setSubject] = useState('Informatique');
  const [classId, setClassId] = useState('');
  const [startIso, setStartIso] = useState('');
  const [endIso, setEndIso] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notifStatus, setNotifStatus] = useState<'unsupported' | NotificationPermission>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [notifMessage, setNotifMessage] = useState<string | null>(null);

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('unsupported');
      setNotifMessage('Les notifications du navigateur ne sont pas prises en charge sur cet appareil.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifStatus(perm);
      if (perm === 'granted') {
        setNotifMessage('Rappels activés : vous serez alerté 30 min avant chaque activité.');
        new Notification('Savoir — Rappels activés', {
          body: 'Vous recevrez une alerte avant le début des cours et échéances.',
        });
      } else if (perm === 'denied') {
        setNotifMessage('Notifications bloquées. Autorisez-les dans les réglages du navigateur.');
      }
    } catch {
      setNotifMessage('Impossible d’activer les notifications pour le moment.');
    }
  };

  const sortedEvents = useMemo(() => {
    return events
      .filter((e) => filterCat === 'all' || e.category === filterCat)
      .slice()
      .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime());
  }, [events, filterCat]);

  const handleExportIcs = () => {
    const ics = buildIcsCalendar(sortedEvents);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'savoir-agenda.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startIso) {
      setError('Veuillez renseigner un titre et une date de début.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const start = new Date(startIso).toISOString();
      const end = endIso
        ? new Date(endIso).toISOString()
        : new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString();

      await saveAgendaEventRecord({
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim(),
        category,
        subject: subject.trim() || 'Général',
        classId: classId || undefined,
        startIso: start,
        endIso: end,
        description: description.trim(),
        createdBy: profile.uid,
        createdByName: profile.displayName,
      });
      setTitle('');
      setDescription('');
      setStartIso('');
      setEndIso('');
      setClassId('');
      setShowForm(false);
    } catch {
      setError('Impossible d’ajouter cet événement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Agenda académique
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Cours, examens, devoirs, TP, ateliers, révisions et conférences programmés.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleEnableNotifications}
            disabled={notifStatus === 'unsupported'}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
              notifStatus === 'granted'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Bell className="h-4 w-4" />
            {notifStatus === 'granted' ? 'Rappels actifs' : 'Activer les rappels'}
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            disabled={sortedEvents.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-4 w-4" />
            Export .ics
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white hover:bg-[#075985]"
            >
              <Plus className="h-4 w-4" />
              Planifier
            </button>
          ) : null}
        </div>
      </div>

      {notifMessage ? (
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
          {notifMessage}
        </p>
      ) : null}

      {showForm && canManage ? (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          {error ? (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre de l’activité"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AgendaCategory)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {getAgendaCategoryLabel(c)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Matière / Domaine"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <input
              type="datetime-local"
              required
              value={startIso}
              onChange={(e) => setStartIso(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <input
              type="datetime-local"
              value={endIso}
              onChange={(e) => setEndIso(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Toutes les classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Détails, consignes ou objectifs..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            {saving ? 'Planification...' : 'Enregistrer à l’agenda'}
          </button>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilterCat('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
            filterCat === 'all'
              ? 'bg-[#0369A1] text-white'
              : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          Tout ({events.length})
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilterCat(c)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              filterCat === c
                ? 'bg-[#0369A1] text-white'
                : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {getAgendaCategoryLabel(c)}
          </button>
        ))}
      </div>

      {sortedEvents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <CalendarDays className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Aucun événement programmé dans cette catégorie.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {sortedEvents.map((ev) => (
            <article
              key={ev.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-md bg-[#0369A1]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0369A1] dark:text-sky-300">
                      {getAgendaCategoryLabel(ev.category)} · {ev.subject}
                    </span>
                    <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                      {ev.title}
                    </h3>
                  </div>
                  {(profile.role === 'admin' || ev.createdBy === profile.uid) ? (
                    <button
                      type="button"
                      onClick={() => deleteAgendaEventRecord(ev.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
                {ev.description ? (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    {ev.description}
                  </p>
                ) : null}
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <p className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatDateTimeFr(ev.startIso)}
                </p>
                <p className="mt-0.5">Planifié par {ev.createdByName}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
