import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  KeyRound,
  Plus,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import type {
  AdminUserRecord,
  Announcement,
  Assignment,
  CalendarEvent,
  ClassGroup,
  Course,
  GradeClaim,
  NavView,
  Submission,
  UserProfile,
} from '../types/edu';
import { formatDateTimeFr, getAgendaCategoryLabel } from '../utils/savoir';

interface DashboardViewProps {
  profile: UserProfile;
  classes: ClassGroup[];
  courses: Course[];
  assignments: Assignment[];
  submissions: Submission[];
  claims: GradeClaim[];
  announcements: Announcement[];
  events: CalendarEvent[];
  adminUsers: AdminUserRecord[];
  onNavigate: (view: NavView) => void;
  onOpenClassLive: (classId: string) => void;
}

export function DashboardView({
  profile,
  classes,
  courses,
  assignments,
  submissions,
  claims,
  announcements,
  events,
  adminUsers,
  onNavigate,
  onOpenClassLive,
}: DashboardViewProps) {
  const approvedAnnouncements = announcements
    .filter((a) => a.status === 'approved')
    .slice(0, 3);
  const upcomingEvents = events
    .slice()
    .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime())
    .slice(0, 4);

  if (profile.role === 'admin') {
    const pendingAnnouncements = announcements.filter((a) => a.status === 'pending');
    const pendingTeachers = adminUsers.filter(
      (u) => u.requestedRole === 'teacher' && u.role !== 'teacher' && u.role !== 'admin'
    );
    const pendingClaims = claims.filter((c) => c.status === 'pending');

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#0F172A] to-[#0369A1] p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                Tableau de bord Administrateur
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Bienvenue, {profile.displayName}
              </h1>
              <p className="mt-1.5 text-sm text-sky-100">
                Supervisez les inscriptions, validez les communiqués enseignants et pilotez la plateforme Savoir.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] shadow-sm hover:bg-sky-50"
            >
              <ShieldCheck className="h-4 w-4 text-[#0369A1]" />
              Ouvrir le panneau Admin
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard
            label="Inscrits totaux"
            value={adminUsers.length}
            icon={Users}
            onClick={() => onNavigate('admin')}
          />
          <KpiCard
            label="Demandes enseignant"
            value={pendingTeachers.length}
            icon={CheckCircle2}
            highlight={pendingTeachers.length > 0}
            onClick={() => onNavigate('admin')}
          />
          <KpiCard
            label="Communiqués à valider"
            value={pendingAnnouncements.length}
            icon={Bell}
            highlight={pendingAnnouncements.length > 0}
            onClick={() => onNavigate('announcements')}
          />
          <KpiCard
            label="Revendications ouvertes"
            value={pendingClaims.length}
            icon={AlertCircle}
            highlight={pendingClaims.length > 0}
            onClick={() => onNavigate('admin')}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Communiqués en attente de validation
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
              >
                Gérer
              </button>
            </div>
            {pendingAnnouncements.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucun communiqué en attente pour le moment.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingAnnouncements.slice(0, 4).map((ann) => (
                  <div
                    key={ann.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20"
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {ann.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Par {ann.authorName} · {ann.createdAt ? formatDateTimeFr(ann.createdAt) : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Activité des classes ({classes.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
              >
                Voir tout
              </button>
            </div>
            {classes.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucune classe créée pour le moment.
              </p>
            ) : (
              <div className="space-y-2.5">
                {classes.slice(0, 5).map((cls) => (
                  <div
                    key={cls.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {cls.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Code : <span className="font-mono">{cls.accessCode}</span> · {cls.creatorName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenClassLive(cls.id)}
                      className="shrink-0 rounded-lg bg-[#0369A1]/10 px-2.5 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-[#0369A1]/20 dark:text-sky-300"
                    >
                      Live
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  if (profile.role === 'teacher') {
    const myClasses = classes.filter((c) => c.creatorId === profile.uid);
    const myCourses = courses.filter((c) => c.authorId === profile.uid);
    const toGrade = submissions.filter((s) => s.status !== 'graded');
    const pendingClaims = claims.filter((c) => c.status === 'pending');

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#0F172A] to-[#0369A1] p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                Tableau de bord Enseignant
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Bonjour, {profile.displayName}
              </h1>
              <p className="mt-1.5 text-sm text-sky-100">
                Programmez vos cours, lancez vos visioconférences WebRTC et corrigez les devoirs de vos classes.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-sky-50"
              >
                <Plus className="h-4 w-4 text-[#0369A1]" />
                Programmer un cours
              </button>
              <button
                type="button"
                onClick={() => onNavigate('live')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
              >
                <Video className="h-4 w-4" />
                Lancer un live
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard label="Mes classes" value={myClasses.length} icon={Users} onClick={() => onNavigate('courses')} />
          <KpiCard label="Cours programmés" value={myCourses.length} icon={BookOpen} onClick={() => onNavigate('courses')} />
          <KpiCard
            label="Copies à corriger"
            value={toGrade.length}
            icon={ClipboardCheck}
            highlight={toGrade.length > 0}
            onClick={() => onNavigate('assignments')}
          />
          <KpiCard
            label="Revendications"
            value={pendingClaims.length}
            icon={AlertCircle}
            highlight={pendingClaims.length > 0}
            onClick={() => onNavigate('assignments')}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Mes classes & codes d’invitation
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
              >
                Gérer
              </button>
            </div>
            {myClasses.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Créez votre première classe dans l’onglet Cours pour obtenir un code d’accès étudiant.
              </p>
            ) : (
              <div className="space-y-2.5">
                {myClasses.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {cls.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Code : <span className="font-mono font-semibold text-[#0369A1] dark:text-sky-300">{cls.accessCode}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenClassLive(cls.id)}
                      className="shrink-0 rounded-lg bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
                    >
                      Ouvrir Live
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
              Actions rapides
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <QuickAction
                title="Créer un devoir"
                desc="QCM ou examen chronométré"
                icon={ClipboardCheck}
                onClick={() => onNavigate('assignments')}
              />
              <QuickAction
                title="Publier un communiqué"
                desc="Soumis à validation admin"
                icon={Bell}
                onClick={() => onNavigate('announcements')}
              />
              <QuickAction
                title="Planifier l’agenda"
                desc="Examens, TP, révisions"
                icon={CalendarDays}
                onClick={() => onNavigate('agenda')}
              />
              <QuickAction
                title="Salles en direct"
                desc="Audio/Vidéo WebRTC natif"
                icon={Video}
                onClick={() => onNavigate('live')}
              />
            </div>
          </section>
        </div>
      </div>
    );
  }

  // Student Dashboard
  const mySubmissions = submissions.filter((s) => s.studentId === profile.uid);
  const myClaims = claims.filter((c) => c.studentId === profile.uid);
  const openAssignments = assignments.filter((a) => a.status === 'open');

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#0F172A] to-[#0369A1] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
              Tableau de bord Étudiant
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Bienvenue, {profile.displayName}
            </h1>
            <p className="mt-1.5 text-sm text-sky-100">
              Rejoignez vos classes par code, composez vos devoirs, organisez des révisions entre camarades et suivez vos résultats.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-sky-50"
            >
              <KeyRound className="h-4 w-4 text-[#0369A1]" />
              Rejoindre par code
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
            >
              <ClipboardCheck className="h-4 w-4" />
              Composer
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Classes actives" value={classes.length} icon={Users} onClick={() => onNavigate('courses')} />
        <KpiCard label="Devoirs ouverts" value={openAssignments.length} icon={ClipboardCheck} onClick={() => onNavigate('assignments')} />
        <KpiCard label="Mes copies rendues" value={mySubmissions.length} icon={CheckCircle2} onClick={() => onNavigate('assignments')} />
        <KpiCard label="Mes revendications" value={myClaims.length} icon={AlertCircle} onClick={() => onNavigate('assignments')} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Communiqués validés
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
            >
              Tout lire
            </button>
          </div>
          {approvedAnnouncements.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucun communiqué officiel pour le moment.
            </p>
          ) : (
            <div className="space-y-3">
              {approvedAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {ann.title}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                    {ann.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Prochaines échéances
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('agenda')}
              className="text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
            >
              Agenda
            </button>
          </div>
          {upcomingEvents.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucune activité planifiée pour le moment.
            </p>
          ) : (
            <div className="space-y-2.5">
              {upcomingEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {ev.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {getAgendaCategoryLabel(ev.category)} · {formatDateTimeFr(ev.startIso)}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  highlight = false,
  onClick,
}: {
  label: string;
  value: number;
  icon: typeof Users;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border p-4 text-left shadow-sm transition-colors sm:p-5 ${
        highlight
          ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30'
          : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/80'
      }`}
    >
      <div className="flex items-center justify-between">
        <Icon
          className={`h-5 w-5 ${
            highlight
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-[#0369A1] dark:text-sky-400'
          }`}
        />
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white sm:text-3xl">
        {value}
      </p>
      <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
    </button>
  );
}

function QuickAction({
  title,
  desc,
  icon: Icon,
  onClick,
}: {
  title: string;
  desc: string;
  icon: typeof Users;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-left transition-colors hover:border-[#0369A1] hover:bg-sky-50/40 dark:border-slate-800 dark:hover:border-sky-700 dark:hover:bg-slate-800"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0369A1]/10 text-[#0369A1] dark:text-sky-300">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900 dark:text-white">
          {title}
        </span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{desc}</span>
      </span>
    </button>
  );
}
