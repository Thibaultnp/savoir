import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { LogIn, ShieldCheck, Users, Video, ClipboardCheck } from 'lucide-react';
import { AdminView } from './components/AdminView';
import { AgendaView } from './components/AgendaView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { AssignmentsView } from './components/AssignmentsView';
import { CoursesView } from './components/CoursesView';
import { DashboardView } from './components/DashboardView';
import { DirectMessagesView } from './components/DirectMessagesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiveRoomView } from './components/LiveRoomView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileView } from './components/ProfileView';
import { RegistrationModal } from './components/RegistrationModal';
import { TopBar } from './components/TopBar';
import { ASSETS } from './data/seedData';
import {
  auth,
  captureGoogleAccessToken,
  clearGoogleAccessToken,
  db,
  googleProvider,
} from './lib/firebase';
import {
  ensureUserAccount,
  loadAllAdminUsers,
  parseQuestionsJson,
  saveClassChatMessage,
  saveLessonNote,
  saveRegistrationProfile,
  tsToIso,
} from './lib/firestoreSync';
import { clearOfflineQueue, readOfflineQueue } from './utils/offlineQueue';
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
  ThemeMode,
  UserPrivateProfile,
  UserProfile,
} from './types/edu';

const THEME_STORAGE_KEY = 'savoir_theme_mode';

function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else if (mode === 'light') {
    root.classList.remove('dark');
  } else {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', Boolean(prefersDark));
  }
}

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivateProfile | null>(null);
  const [needsRegistration, setNeedsRegistration] = useState(false);

  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [pendingDmPeerId, setPendingDmPeerId] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'light';
  });

  // Real Firestore collections
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [claims, setClaims] = useState<GradeClaim[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);

  const notifiedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    applyTheme(themeMode);
    localStorage.setItem(THEME_STORAGE_KEY, themeMode);
  }, [themeMode]);

  // Flush offline queue automatically when back online
  useEffect(() => {
    if (!profile) return;
    let flushing = false;
    const flushQueue = async () => {
      if (flushing || !navigator.onLine) return;
      const queue = readOfflineQueue();
      if (queue.length === 0) return;
      flushing = true;
      let allSucceeded = true;
      try {
        for (const item of queue) {
          try {
            if (item.kind === 'note' && item.uid === profile.uid) {
              await saveLessonNote(item.uid, item.courseId, item.content);
            } else if (item.kind === 'chat' && item.senderId === profile.uid) {
              await saveClassChatMessage(item.classId, {
                id: item.id,
                senderId: item.senderId,
                senderName: item.senderName,
                senderRole: item.senderRole,
                text: item.text,
              });
            }
          } catch {
            allSucceeded = false;
          }
        }
        if (allSucceeded) {
          clearOfflineQueue();
        }
      } finally {
        flushing = false;
      }
    };
    void flushQueue();
    const onOnline = () => {
      void flushQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [profile]);

  // Browser notification reminders for events/assignments within 30 minutes
  useEffect(() => {
    if (!profile) return;
    const checkReminders = () => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      const now = Date.now();
      const windowMs = 30 * 60 * 1000;

      for (const ev of events) {
        if (!ev.startIso) continue;
        const startMs = new Date(ev.startIso).getTime();
        const key = `evt_${ev.id}`;
        if (startMs > now && startMs - now <= windowMs && !notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          try {
            new Notification(`Bientôt : ${ev.title}`, {
              body: `Prévu dans moins de 30 minutes (${ev.subject}).`,
            });
          } catch {
            // Ignore notification errors in restricted contexts
          }
        }
      }

      for (const a of assignments) {
        if (a.status !== 'open' || !a.dueIso) continue;
        const dueMs = new Date(a.dueIso).getTime();
        const key = `asg_${a.id}`;
        if (dueMs > now && dueMs - now <= windowMs && !notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          try {
            new Notification(`Échéance proche : ${a.title}`, {
              body: 'À rendre dans moins de 30 minutes sur Savoir.',
            });
          } catch {
            // Ignore
          }
        }
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(interval);
  }, [profile, events, assignments]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthError(null);
      if (!user) {
        setProfile(null);
        setPrivateProfile(null);
        setNeedsRegistration(false);
        setClasses([]);
        setCourses([]);
        setAssignments([]);
        setSubmissions([]);
        setClaims([]);
        setAnnouncements([]);
        setEvents([]);
        setAdminUsers([]);
        setAuthLoading(false);
        return;
      }

      try {
        const res = await ensureUserAccount(user);
        setProfile(res.profile);
        setPrivateProfile(res.privateProfile);
        setNeedsRegistration(!res.privateProfile?.profileCompleted);
      } catch {
        setAuthError('Impossible de charger votre compte Savoir. Vérifiez votre connexion.');
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const refreshAdminUsers = useCallback(async () => {
    if (!profile || profile.role !== 'admin') return;
    try {
      const list = await loadAllAdminUsers();
      setAdminUsers(list);
    } catch {
      // Ignore transient permission error
    }
  }, [profile]);

  useEffect(() => {
    if (profile?.role === 'admin') {
      refreshAdminUsers();
    }
  }, [profile?.role, refreshAdminUsers]);

  // Real-time Firestore listeners once signed in
  useEffect(() => {
    if (!profile) return;
    const isAdmin = profile.role === 'admin';
    const isTeacherOrAdmin = profile.role === 'teacher' || isAdmin;

    const unsubClasses = onSnapshot(
      query(collection(db, 'classes'), limit(100)),
      (snap) => {
        const list: ClassGroup[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            title: String(data.title || 'Classe'),
            description: String(data.description || ''),
            domain: data.domain,
            itSection: data.itSection,
            skillLevel: data.skillLevel,
            format: data.format === 'audio' ? 'audio' : 'video',
            accessCode: String(data.accessCode || ''),
            meetUrl: typeof data.meetUrl === 'string' && data.meetUrl ? data.meetUrl : undefined,
            creatorId: String(data.creatorId || ''),
            creatorName: String(data.creatorName || ''),
            creatorRole: data.creatorRole || 'student',
            scheduledIso: String(data.scheduledIso || ''),
            status: data.status === 'live' || data.status === 'closed' ? data.status : 'scheduled',
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setClasses(list);
        setSelectedClassId((prev) => prev || list[0]?.id || '');
      },
      () => {}
    );

    const unsubCourses = onSnapshot(
      query(collection(db, 'courses'), limit(100)),
      (snap) => {
        setCourses(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              classId: String(data.classId || ''),
              title: String(data.title || 'Cours'),
              description: String(data.description || ''),
              domain: data.domain,
              itSection: data.itSection,
              skillLevel: data.skillLevel,
              sessionFormat: data.sessionFormat === 'audio' ? 'audio' : 'video',
              scheduledIso: String(data.scheduledIso || ''),
              authorId: String(data.authorId || ''),
              authorName: String(data.authorName || ''),
              authorRole: data.authorRole || 'student',
              status: data.status === 'completed' ? 'completed' : 'scheduled',
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          })
        );
      },
      () => {}
    );

    const unsubAssignments = onSnapshot(
      query(collection(db, 'assignments'), limit(100)),
      (snap) => {
        setAssignments(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              classId: String(data.classId || ''),
              courseId: typeof data.courseId === 'string' ? data.courseId : undefined,
              title: String(data.title || 'Devoir'),
              instructions: String(data.instructions || ''),
              kind: data.kind === 'exam' ? 'exam' : 'homework',
              dueIso: String(data.dueIso || ''),
              durationMinutes: typeof data.durationMinutes === 'number' ? data.durationMinutes : 0,
              maxScore: typeof data.maxScore === 'number' ? data.maxScore : 20,
              questions: parseQuestionsJson(data.questionsJson),
              allowSelfCorrection: Boolean(data.allowSelfCorrection),
              teacherId: String(data.teacherId || ''),
              teacherName: String(data.teacherName || ''),
              status: data.status === 'closed' ? 'closed' : 'open',
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          })
        );
      },
      () => {}
    );

    const subQuery = isTeacherOrAdmin
      ? query(collection(db, 'submissions'), limit(150))
      : query(collection(db, 'submissions'), where('studentId', '==', profile.uid), limit(100));

    const unsubSubs = onSnapshot(
      subQuery,
      (snap) => {
        setSubmissions(
          snap.docs.map((d) => {
            const data = d.data();
            let answers: Record<string, string> = {};
            if (typeof data.answersJson === 'string' && data.answersJson) {
              try {
                answers = JSON.parse(data.answersJson);
              } catch {
                answers = {};
              }
            }
            return {
              id: String(data.id || d.id),
              assignmentId: String(data.assignmentId || ''),
              classId: String(data.classId || ''),
              studentId: String(data.studentId || ''),
              studentName: String(data.studentName || ''),
              content: String(data.content || ''),
              answers,
              attachmentUrl: typeof data.attachmentUrl === 'string' ? data.attachmentUrl : undefined,
              attachmentName: typeof data.attachmentName === 'string' ? data.attachmentName : undefined,
              status: data.status || 'submitted',
              selfGradeOver20:
                typeof data.selfGradeOver20 === 'number' ? data.selfGradeOver20 : null,
              selfCorrectionNotes: String(data.selfCorrectionNotes || ''),
              gradeOver20: typeof data.gradeOver20 === 'number' ? data.gradeOver20 : null,
              teacherFeedback: String(data.teacherFeedback || ''),
              teacherId: typeof data.teacherId === 'string' ? data.teacherId : undefined,
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          })
        );
      },
      () => {}
    );

    const claimsQuery = isTeacherOrAdmin
      ? query(collection(db, 'claims'), limit(100))
      : query(collection(db, 'claims'), where('studentId', '==', profile.uid), limit(100));

    const unsubClaims = onSnapshot(
      claimsQuery,
      (snap) => {
        setClaims(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              submissionId: String(data.submissionId || ''),
              assignmentId: String(data.assignmentId || ''),
              assignmentTitle: String(data.assignmentTitle || 'Devoir'),
              classId: String(data.classId || ''),
              studentId: String(data.studentId || ''),
              studentName: String(data.studentName || ''),
              currentGradeOver20:
                typeof data.currentGradeOver20 === 'number' ? data.currentGradeOver20 : null,
              reason: String(data.reason || ''),
              status: data.status || 'pending',
              teacherResponse: String(data.teacherResponse || ''),
              reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          })
        );
      },
      () => {}
    );

    let approvedAnns: Announcement[] = [];
    let authoredAnns: Announcement[] = [];
    const mapAnnouncement = (d: { id: string; data: () => Record<string, unknown> }): Announcement => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        classId: typeof data.classId === 'string' ? data.classId : undefined,
        classTitle: typeof data.classTitle === 'string' ? data.classTitle : undefined,
        title: String(data.title || ''),
        body: String(data.body || ''),
        authorId: String(data.authorId || ''),
        authorName: String(data.authorName || ''),
        authorRole: (data.authorRole === 'admin' || data.authorRole === 'student' ? data.authorRole : 'teacher'),
        status: data.status === 'pending' || data.status === 'rejected' ? data.status : 'approved',
        adminNote: String(data.adminNote || ''),
        reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    };
    const emitAnnouncements = () => {
      if (isAdmin) {
        setAnnouncements(approvedAnns);
        return;
      }
      const merged = new Map<string, Announcement>();
      for (const a of approvedAnns) merged.set(a.id, a);
      for (const a of authoredAnns) merged.set(a.id, a);
      setAnnouncements(Array.from(merged.values()));
    };

    const annQuery = isAdmin
      ? query(collection(db, 'announcements'), limit(100))
      : query(collection(db, 'announcements'), where('status', '==', 'approved'), limit(100));

    const unsubAnn = onSnapshot(
      annQuery,
      (snap) => {
        approvedAnns = snap.docs.map(mapAnnouncement);
        emitAnnouncements();
      },
      () => {}
    );

    const unsubMyAnn = !isAdmin && isTeacherOrAdmin
      ? onSnapshot(
          query(collection(db, 'announcements'), where('authorId', '==', profile.uid), limit(50)),
          (snap) => {
            authoredAnns = snap.docs.map(mapAnnouncement);
            emitAnnouncements();
          },
          () => {}
        )
      : () => {};

    const unsubEvents = onSnapshot(
      query(collection(db, 'agendaEvents'), limit(100)),
      (snap) => {
        setEvents(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              title: String(data.title || ''),
              category: data.category || 'course',
              subject: String(data.subject || ''),
              classId: typeof data.classId === 'string' ? data.classId : undefined,
              startIso: String(data.startIso || ''),
              endIso: String(data.endIso || ''),
              description: String(data.description || ''),
              createdBy: String(data.createdBy || ''),
              createdByName: String(data.createdByName || ''),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          })
        );
      },
      () => {}
    );

    return () => {
      unsubClasses();
      unsubCourses();
      unsubAssignments();
      unsubSubs();
      unsubClaims();
      unsubAnn();
      unsubMyAnn();
      unsubEvents();
    };
  }, [profile]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      captureGoogleAccessToken(result);
    } catch {
      setAuthError('Connexion Google annulée ou bloquée par le navigateur.');
    }
  };

  const handleSignOut = async () => {
    clearGoogleAccessToken();
    await signOut(auth).catch(() => {});
    setActiveView('dashboard');
  };

  const handleOpenDirectMessage = (peerId: string) => {
    setPendingDmPeerId(peerId);
    setActiveView('messages');
  };

  const handleSaveProfile = async (
    displayName: string,
    requestedRole: 'student' | 'teacher',
    nextPrivate: UserPrivateProfile
  ) => {
    if (!authUser || !profile) return;
    await saveRegistrationProfile(authUser, displayName, requestedRole, nextPrivate);
    setProfile({ ...profile, displayName, requestedRole });
    setPrivateProfile(nextPrivate);
    setNeedsRegistration(false);
  };

  const handleOpenClassLive = (classId: string) => {
    setSelectedClassId(classId);
    setActiveView('live');
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-4">
          <img
            src={ASSETS.logoSavoir}
            alt="Logo Savoir"
            className="h-20 w-20 rounded-2xl object-cover shadow-md"
          />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Chargement de Savoir...
          </p>
        </div>
      </div>
    );
  }

  if (!authUser || !profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
        <div className="grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-2">
          <div className="flex flex-col justify-center space-y-6 p-8 sm:p-12">
            <div className="flex items-center gap-4">
              <img
                src={ASSETS.logoSavoir}
                alt="Logo Savoir"
                className="h-20 w-20 rounded-2xl object-cover shadow-md ring-1 ring-slate-200 dark:ring-slate-700"
              />
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Savoir
                </h1>
                <p className="text-sm font-medium text-[#0369A1] dark:text-sky-400">
                  Cours en direct & étude collaborative
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Rejoignez vos classes par code d’accès, participez à des visioconférences et sessions audio WebRTC en temps réel, composez vos devoirs, auto-corrigez vos exercices et échangez avec vos enseignants.
            </p>

            <div className="grid grid-cols-1 gap-3 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 shrink-0 text-[#0369A1]" />
                <span>Visio & audio WebRTC natif</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-[#0369A1]" />
                <span>Classes & cours entre pairs</span>
              </div>
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 shrink-0 text-[#0369A1]" />
                <span>Devoirs, auto-correction & revendications</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#0369A1]" />
                <span>Communiqués validés par l’admin</span>
              </div>
            </div>

            {authError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {authError}
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#0369A1] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#075985] sm:w-auto"
            >
              <LogIn className="h-4 w-4" />
              Continuer avec Google
            </button>
          </div>

          <div className="relative hidden min-h-[420px] bg-slate-900 lg:block">
            <img
              src={ASSETS.heroClassroom}
              alt="Salle de cours en ligne Savoir"
              className="h-full w-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-8 text-white">
              <p className="text-lg font-semibold leading-snug">
                Informatique, Mathématiques et Physique — un espace pensé pour les classes réelles.
              </p>
              <p className="mt-2 text-xs text-sky-200">
                Données authentifiées et synchronisées en temps réel sur Firebase.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pendingAnnouncementsCount = announcements.filter((a) => a.status === 'pending').length;
  const pendingClaimsCount = claims.filter((c) => c.status === 'pending').length;

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <TopBar
          activeView={activeView}
          onNavigate={setActiveView}
          profile={profile}
          pendingAnnouncementsCount={pendingAnnouncementsCount}
          pendingClaimsCount={pendingClaimsCount}
          onSignOut={handleSignOut}
        />

        <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12">
          {activeView === 'dashboard' ? (
            <DashboardView
              profile={profile}
              classes={classes}
              courses={courses}
              assignments={assignments}
              submissions={submissions}
              claims={claims}
              announcements={announcements}
              events={events}
              adminUsers={adminUsers}
              onNavigate={setActiveView}
              onOpenClassLive={handleOpenClassLive}
            />
          ) : null}

          {activeView === 'courses' ? (
            <CoursesView
              profile={profile}
              classes={classes}
              courses={courses}
              onOpenClassLive={handleOpenClassLive}
            />
          ) : null}

          {activeView === 'live' ? (
            <LiveRoomView
              profile={profile}
              classes={classes}
              selectedClassId={selectedClassId}
              onSelectClass={setSelectedClassId}
              onOpenDirectMessage={handleOpenDirectMessage}
            />
          ) : null}

          {activeView === 'messages' ? (
            <DirectMessagesView
              profile={profile}
              initialPeerId={pendingDmPeerId}
              onClearInitialPeer={() => setPendingDmPeerId(null)}
            />
          ) : null}

          {activeView === 'assignments' ? (
            <AssignmentsView
              profile={profile}
              classes={classes}
              assignments={assignments}
              submissions={submissions}
              claims={claims}
            />
          ) : null}

          {activeView === 'announcements' ? (
            <AnnouncementsView
              profile={profile}
              classes={classes}
              announcements={announcements}
            />
          ) : null}

          {activeView === 'agenda' ? (
            <AgendaView profile={profile} events={events} classes={classes} />
          ) : null}

          {activeView === 'profile' ? (
            <ProfileView
              authUser={authUser}
              profile={profile}
              privateProfile={privateProfile}
              email={authUser.email || ''}
              classesCount={classes.length}
              submissions={submissions}
              themeMode={themeMode}
              onChangeTheme={setThemeMode}
              onSaveProfile={handleSaveProfile}
              onSignOut={handleSignOut}
            />
          ) : null}

          {activeView === 'admin' && profile.role === 'admin' ? (
            <AdminView
              profile={profile}
              users={adminUsers}
              classes={classes}
              announcements={announcements}
              claims={claims}
              events={events}
              onRefreshUsers={refreshAdminUsers}
            />
          ) : null}
        </main>

        {needsRegistration ? (
          <RegistrationModal
            profile={profile}
            initialPrivate={privateProfile}
            email={authUser.email || ''}
            onSubmit={handleSaveProfile}
          />
        ) : null}
        <OfflineIndicator />
      </div>
    </ErrorBoundary>
  );
}
