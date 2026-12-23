import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  adminUpdateUserRoleStatus,
  deleteAgendaEventRecord,
  resolveGradeClaim,
  reviewAnnouncementRecord,
  saveAgendaEventRecord,
} from '../lib/firestoreSync';
import type {
  AdminUserRecord,
  AgendaCategory,
  Announcement,
  CalendarEvent,
  ClassGroup,
  GradeClaim,
  UserProfile,
  UserRole,
} from '../types/edu';
import { downloadParticipantsPdf } from '../utils/pdfExport';
import {
  buildCsvContent,
  formatDateTimeFr,
  getAgendaCategoryLabel,
  getRoleLabel,
  groupUsersByCity,
  searchAdminUsers,
} from '../utils/savoir';

interface AdminViewProps {
  profile: UserProfile;
  users: AdminUserRecord[];
  classes: ClassGroup[];
  announcements: Announcement[];
  claims: GradeClaim[];
  events: CalendarEvent[];
  onRefreshUsers: () => Promise<void>;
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

export function AdminView({
  profile,
  users,
  classes,
  announcements,
  claims,
  events,
  onRefreshUsers,
}: AdminViewProps) {
  const [tab, setTab] = useState<'users' | 'announcements' | 'claims' | 'agenda' | 'map'>('users');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Announcement review notes
  const [notes, setNotes] = useState<Record<string, string>>({});
  // Claim review notes
  const [claimNotes, setClaimNotes] = useState<Record<string, string>>({});

  // Agenda form
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<AgendaCategory>('conference');
  const [evSubject, setEvSubject] = useState('Informatique');
  const [evClassId, setEvClassId] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evDesc, setEvDesc] = useState('');

  const filteredUsers = useMemo(() => searchAdminUsers(users, search), [users, search]);
  const clusters = useMemo(() => groupUsersByCity(users), [users]);
  const pendingAnnouncements = announcements.filter((a) => a.status === 'pending');
  const pendingClaims = claims.filter((c) => c.status === 'pending');

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshUsers();
      setFeedback({ ok: true, text: 'Liste des inscrits actualisée.' });
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvContent(
      [
        'Nom',
        'Rôle',
        'Statut',
        'Email',
        'Âge',
        'Ville',
        'Quartier',
        'Actif',
        'Profession',
        'Situation matrimoniale',
        'Niveau',
        'Domaines',
      ],
      filteredUsers.map((u) => [
        u.displayName,
        getRoleLabel(u.role),
        u.accountStatus,
        u.privateProfile?.email ?? '',
        u.privateProfile?.age ?? '',
        u.privateProfile?.city ?? '',
        u.privateProfile?.district ?? '',
        u.privateProfile?.isEmployed ? 'Oui' : 'Non',
        u.privateProfile?.profession ?? '',
        u.privateProfile?.maritalStatus ?? '',
        u.privateProfile?.skillLevel ?? '',
        u.privateProfile?.preferredDomains.join(', ') ?? '',
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'savoir-inscrits.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRoleChange = async (
    uid: string,
    role: UserRole,
    accountStatus: 'approved' | 'pending' | 'suspended'
  ) => {
    try {
      await adminUpdateUserRoleStatus(uid, role, accountStatus);
      await onRefreshUsers();
      setFeedback({ ok: true, text: 'Compte mis à jour.' });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de la mise à jour du compte.' });
    }
  };

  const handleCreateAgenda = async (e: FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evStart) return;
    try {
      const start = new Date(evStart).toISOString();
      const end = new Date(new Date(evStart).getTime() + 60 * 60 * 1000).toISOString();
      await saveAgendaEventRecord({
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: evTitle.trim(),
        category: evCategory,
        subject: evSubject.trim() || 'Général',
        classId: evClassId || undefined,
        startIso: start,
        endIso: end,
        description: evDesc.trim(),
        createdBy: profile.uid,
        createdByName: profile.displayName,
      });
      setEvTitle('');
      setEvStart('');
      setEvDesc('');
      setFeedback({ ok: true, text: 'Événement ajouté à l’agenda.' });
    } catch {
      setFeedback({ ok: false, text: 'Impossible de créer l’événement.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            <ShieldCheck className="h-6 w-6 text-[#0369A1]" />
            Administration Savoir
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Accès réservé à l’administrateur · Toutes les fiches personnelles, validations et agenda.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => downloadParticipantsPdf(filteredUsers)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0369A1] px-3 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
          >
            <FileText className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {(
          [
            { id: 'users', label: `Inscrits (${users.length})`, icon: Users },
            { id: 'announcements', label: `Communiqués (${pendingAnnouncements.length})`, icon: Bell },
            { id: 'claims', label: `Revendications (${pendingClaims.length})`, icon: AlertCircle },
            { id: 'agenda', label: `Agenda (${events.length})`, icon: CalendarDays },
            { id: 'map', label: `Carte (${clusters.length})`, icon: MapPin },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === id
                ? 'bg-[#0369A1] text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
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

      {tab === 'users' ? (
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, email, ville, quartier, profession, niveau..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          {filteredUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <p className="text-sm text-slate-500">Aucun inscrit trouvé.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredUsers.map((u) => {
                const p = u.privateProfile;
                return (
                  <article
                    key={u.uid}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {u.displayName}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {p?.email || 'Email non renseigné'} · {getRoleLabel(u.role)}
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          u.accountStatus === 'suspended'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {u.accountStatus === 'suspended' ? 'Suspendu' : 'Actif'}
                      </span>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950/60">
                      <div>
                        <dt className="text-slate-400">Âge</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {p?.age ? `${p.age} ans` : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Lieu / Quartier</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {p?.city ? `${p.city}${p.district ? `, ${p.district}` : ''}` : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Profession</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {p?.isEmployed ? p.profession || 'Actif' : 'Sans emploi / Étudiant'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Situation matrimoniale</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {p?.maritalStatus || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Niveau</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {p?.skillLevel || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Domaines</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {p?.preferredDomains.length ? p.preferredDomains.join(', ') : '—'}
                        </dd>
                      </div>
                    </dl>

                    {u.role !== 'admin' ? (
                      <div className="flex flex-wrap gap-2">
                        {u.requestedRole === 'teacher' && u.role !== 'teacher' ? (
                          <button
                            type="button"
                            onClick={() => handleRoleChange(u.uid, 'teacher', 'approved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Valider enseignant
                          </button>
                        ) : null}
                        {u.role === 'student' ? (
                          <button
                            type="button"
                            onClick={() => handleRoleChange(u.uid, 'teacher', 'approved')}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                          >
                            Promouvoir enseignant
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRoleChange(u.uid, 'student', 'approved')}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                          >
                            Passer étudiant
                          </button>
                        )}
                        {u.accountStatus !== 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => handleRoleChange(u.uid, u.role, 'suspended')}
                            className="rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:text-rose-300"
                          >
                            Suspendre
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRoleChange(u.uid, u.role, 'approved')}
                            className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:text-emerald-300"
                          >
                            Réactiver
                          </button>
                        )}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'announcements' ? (
        <div className="space-y-4">
          {announcements.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Aucun communiqué.</p>
          ) : (
            announcements.map((ann) => (
              <article
                key={ann.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {ann.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Par {ann.authorName} · Statut : {ann.status}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200">{ann.body}</p>
                {ann.status === 'pending' ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={notes[ann.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [ann.id]: e.target.value }))}
                      placeholder="Note de validation (optionnel)"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        reviewAnnouncementRecord(ann.id, profile.uid, 'approved', notes[ann.id] || '')
                      }
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Valider
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewAnnouncementRecord(ann.id, profile.uid, 'rejected', notes[ann.id] || '')
                      }
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Refuser
                    </button>
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      ) : tab === 'claims' ? (
        <div className="space-y-4">
          {claims.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Aucune revendication.</p>
          ) : (
            claims.map((c) => (
              <article
                key={c.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {c.assignmentTitle} — {c.studentName} ({c.status})
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-200">{c.reason}</p>
                {c.status === 'pending' ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={claimNotes[c.id] || ''}
                      onChange={(e) =>
                        setClaimNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Décision / réponse..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        resolveGradeClaim(
                          c.id,
                          profile.uid,
                          'accepted',
                          claimNotes[c.id] || 'Acceptée par l’administration.'
                        )
                      }
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Accepter
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        resolveGradeClaim(
                          c.id,
                          profile.uid,
                          'rejected',
                          claimNotes[c.id] || 'Rejetée.'
                        )
                      }
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Rejeter
                    </button>
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      ) : tab === 'agenda' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateAgenda}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              type="text"
              required
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Titre"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={evCategory}
              onChange={(e) => setEvCategory(e.target.value as AgendaCategory)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {getAgendaCategoryLabel(c)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={evSubject}
              onChange={(e) => setEvSubject(e.target.value)}
              placeholder="Matière"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <input
              type="datetime-local"
              required
              value={evStart}
              onChange={(e) => setEvStart(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={evClassId}
              onChange={(e) => setEvClassId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Toutes les classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={evDesc}
              onChange={(e) => setEvDesc(e.target.value)}
              placeholder="Description..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white"
            >
              Ajouter
            </button>
          </form>

          <div className="space-y-2.5">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {ev.title} ({getAgendaCategoryLabel(ev.category)})
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateTimeFr(ev.startIso)} · {ev.subject}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteAgendaEventRecord(ev.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {clusters.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <MapPin className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500">
                Aucun participant n’a encore consenti à partager sa zone approximative.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {clusters.map((cluster) => (
                <article
                  key={cluster.key}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {cluster.city} — {cluster.district}
                      </h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {cluster.users.length} inscrit(s) · {cluster.lat}, {cluster.lng}
                      </p>
                    </div>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${cluster.lat}&mlon=${cluster.lng}#map=13/${cluster.lat}/${cluster.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0369A1]/10 px-2.5 py-1.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Carte
                    </a>
                  </div>
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                    {cluster.users.map((u) => u.displayName).join(', ')}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
