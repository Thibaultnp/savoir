import { useState, type FormEvent } from 'react';
import { Bell, CheckCircle2, Clock, Send, Trash2, XCircle } from 'lucide-react';
import {
  createAnnouncementRecord,
  deleteAnnouncementRecord,
  reviewAnnouncementRecord,
} from '../lib/firestoreSync';
import type { Announcement, ClassGroup, UserProfile } from '../types/edu';
import { formatDateTimeFr, getRoleLabel } from '../utils/savoir';

interface AnnouncementsViewProps {
  profile: UserProfile;
  classes: ClassGroup[];
  announcements: Announcement[];
}

export function AnnouncementsView({
  profile,
  classes,
  announcements,
}: AnnouncementsViewProps) {
  const isAdmin = profile.role === 'admin';
  const canCreate = profile.role === 'teacher' || isAdmin;

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [classId, setClassId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});

  const visibleAnnouncements = isAdmin
    ? announcements
    : announcements.filter((a) => a.status === 'approved' || a.authorId === profile.uid);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || body.trim().length < 5) {
      setFeedback({ ok: false, text: 'Saisissez un titre et un message (au moins 5 caractères).' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    const chosenClass = classes.find((c) => c.id === classId);
    try {
      await createAnnouncementRecord(
        {
          id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          classId: chosenClass?.id,
          classTitle: chosenClass?.title,
          title: title.trim(),
          body: body.trim(),
          authorId: profile.uid,
          authorName: profile.displayName,
          authorRole: profile.role,
          status: isAdmin ? 'approved' : 'pending',
          adminNote: '',
        },
        isAdmin
      );
      setTitle('');
      setBody('');
      setClassId('');
      setFeedback({
        ok: true,
        text: isAdmin
          ? 'Communiqué publié immédiatement.'
          : 'Communiqué envoyé pour validation par l’administrateur.',
      });
    } catch {
      setFeedback({ ok: false, text: 'Impossible de publier ce communiqué.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (ann: Announcement, status: 'approved' | 'rejected') => {
    try {
      await reviewAnnouncementRecord(ann.id, profile.uid, status, adminNotes[ann.id] || '');
      setFeedback({
        ok: true,
        text: status === 'approved' ? 'Communiqué validé et visible par tous.' : 'Communiqué refusé.',
      });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de la validation.' });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAnnouncementRecord(id);
    } catch {
      setFeedback({ ok: false, text: 'Impossible de supprimer ce communiqué.' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Communiqués officiels
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Les communiqués des enseignants sont publiés après validation par l’administrateur.
        </p>
      </div>

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {canCreate ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Send className="h-4 w-4 text-[#0369A1]" />
            {isAdmin ? 'Publier un communiqué' : 'Soumettre un communiqué à validation'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre du communiqué"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Toute la plateforme</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Classe : {c.title}
                </option>
              ))}
            </select>
          </div>
          <textarea
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Contenu du communiqué..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? 'Envoi...'
              : isAdmin
              ? 'Publier'
              : 'Envoyer à l’administrateur'}
          </button>
        </form>
      ) : null}

      {visibleAnnouncements.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <Bell className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Aucun communiqué publié pour le moment.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleAnnouncements.map((ann) => {
            const isPending = ann.status === 'pending';
            const isRejected = ann.status === 'rejected';
            return (
              <article
                key={ann.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {ann.title}
                      </h3>
                      {ann.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Validé
                        </span>
                      ) : isPending ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                          <Clock className="h-3.5 w-3.5" />
                          En attente admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          <XCircle className="h-3.5 w-3.5" />
                          Refusé
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Par {ann.authorName} ({getRoleLabel(ann.authorRole)})
                      {ann.classTitle ? ` · ${ann.classTitle}` : ''} ·{' '}
                      {ann.createdAt ? formatDateTimeFr(ann.createdAt) : ''}
                    </p>
                  </div>
                  {(isAdmin || ann.authorId === profile.uid) ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(ann.id)}
                      title="Supprimer"
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {ann.body}
                </p>

                {ann.adminNote ? (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                    Note admin : {ann.adminNote}
                  </p>
                ) : null}

                {isAdmin && isPending ? (
                  <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center dark:border-slate-800">
                    <input
                      type="text"
                      value={adminNotes[ann.id] || ''}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({ ...prev, [ann.id]: e.target.value }))
                      }
                      placeholder="Note de validation ou motif de refus (optionnel)"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleReview(ann, 'approved')}
                        className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Valider
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReview(ann, 'rejected')}
                        className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                ) : null}
                {isRejected && !isAdmin ? (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                    Ce communiqué n’a pas été publié aux étudiants.
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
