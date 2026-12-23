import { useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Mic,
  Plus,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import {
  addLessonToCourse,
  createClassWithCode,
  deleteClassRecord,
  deleteCourseRecord,
  deleteLessonFromCourse,
  joinClassByAccessCode,
  loadCourseLessons,
  loadLessonNote,
  saveCourseRecord,
  saveLessonNote,
} from '../lib/firestoreSync';
import { getMediaKind, isSafeResourceUrl, uploadFileAuthenticated } from '../lib/uploads';
import type {
  ClassGroup,
  Course,
  CourseDomain,
  CourseLesson,
  ItSubcategory,
  SessionFormat,
  SkillLevel,
  UserProfile,
} from '../types/edu';
import { enqueueOfflineAction } from '../utils/offlineQueue';
import {
  filterCatalogCourses,
  formatDateTimeFr,
  generateAccessCode,
  getRoleLabel,
} from '../utils/savoir';
import { CodeBlock } from './CodeBlock';
import { MathFormula } from './MathFormula';

interface CoursesViewProps {
  profile: UserProfile;
  classes: ClassGroup[];
  courses: Course[];
  onOpenClassLive: (classId: string) => void;
}

const DOMAINS: CourseDomain[] = ['Informatique', 'Mathématiques', 'Physique'];
const IT_SECTIONS: ItSubcategory[] = [
  'Pentesting',
  'Programmation',
  'Hacking éthique',
  'Autres',
];
const LEVELS: SkillLevel[] = ['Débutant', 'Intermédiaire', 'Avancé'];

export function CoursesView({
  profile,
  classes,
  courses,
  onOpenClassLive,
}: CoursesViewProps) {
  const [joinCode, setJoinCode] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [showClassForm, setShowClassForm] = useState(false);
  const [showCourseForm, setShowCourseForm] = useState(false);

  // Filters
  const [domainFilter, setDomainFilter] = useState<'all' | CourseDomain>('all');
  const [itFilter, setItFilter] = useState<'all' | ItSubcategory>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | SkillLevel>('all');
  const [formatFilter, setFormatFilter] = useState<'all' | SessionFormat>('all');

  // New class form (available to teachers AND students for peer groups)
  const [clsTitle, setClsTitle] = useState('');
  const [clsDesc, setClsDesc] = useState('');
  const [clsDomain, setClsDomain] = useState<CourseDomain>('Informatique');
  const [clsItSection, setClsItSection] = useState<ItSubcategory>('Programmation');
  const [clsLevel, setClsLevel] = useState<SkillLevel>('Intermédiaire');
  const [clsFormat, setClsFormat] = useState<SessionFormat>('video');
  const [clsScheduled, setClsScheduled] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);

  // New course form (available to teachers AND students organizing peer courses)
  const [courseClassId, setCourseClassId] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDesc, setCourseDesc] = useState('');
  const [courseDomain, setCourseDomain] = useState<CourseDomain>('Informatique');
  const [courseItSection, setCourseItSection] = useState<ItSubcategory>('Programmation');
  const [courseLevel, setCourseLevel] = useState<SkillLevel>('Intermédiaire');
  const [courseFormat, setCourseFormat] = useState<SessionFormat>('video');
  const [courseScheduled, setCourseScheduled] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Expanded course lessons state
  const [openCourseId, setOpenCourseId] = useState<string | null>(null);
  const [lessonsByCourse, setLessonsByCourse] = useState<Record<string, CourseLesson[]>>({});
  const [loadingLessons, setLoadingLessons] = useState(false);

  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonLatex, setLessonLatex] = useState('');
  const [lessonCodeLang, setLessonCodeLang] = useState('python');
  const [lessonCode, setLessonCode] = useState('');
  const [lessonResourceUrl, setLessonResourceUrl] = useState('');
  const [lessonDuration, setLessonDuration] = useState(30);
  const [uploadingLessonFile, setUploadingLessonFile] = useState(false);

  // Personal owner-private notes per course
  const [courseNotes, setCourseNotes] = useState<Record<string, string>>({});
  const [savingNoteFor, setSavingNoteFor] = useState<string | null>(null);

  const filteredCourses = useMemo(
    () =>
      filterCatalogCourses(courses, {
        domain: domainFilter,
        itSection: domainFilter === 'Informatique' ? itFilter : 'all',
        skillLevel: levelFilter,
        sessionFormat: formatFilter,
      }),
    [courses, domainFilter, itFilter, levelFilter, formatFilter]
  );

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setFeedback(null);
    try {
      const res = await joinClassByAccessCode(joinCode, profile);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) setJoinCode('');
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de la vérification du code d’accès.' });
    }
  };

  const handleCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!clsTitle.trim()) return;
    setCreatingClass(true);
    setFeedback(null);
    const code = generateAccessCode('SAV');
    const id = `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await createClassWithCode({
        id,
        title: clsTitle.trim(),
        description: clsDesc.trim(),
        domain: clsDomain,
        itSection: clsDomain === 'Informatique' ? clsItSection : undefined,
        skillLevel: clsLevel,
        format: clsFormat,
        accessCode: code,
        creatorId: profile.uid,
        creatorName: profile.displayName,
        creatorRole: profile.role,
        scheduledIso: clsScheduled
          ? new Date(clsScheduled).toISOString()
          : new Date().toISOString(),
        status: 'scheduled',
      });
      setFeedback({
        ok: true,
        text: `Classe créée. Partagez le code d’accès ${code} à vos camarades ou étudiants.`,
      });
      setClsTitle('');
      setClsDesc('');
      setClsScheduled('');
      setCourseClassId(id);
      setShowClassForm(false);
    } catch {
      setFeedback({ ok: false, text: 'Impossible de créer cette classe.' });
    } finally {
      setCreatingClass(false);
    }
  };

  const handleCreateCourse = async (e: FormEvent) => {
    e.preventDefault();
    const targetClassId = courseClassId || classes[0]?.id;
    if (!targetClassId) {
      setFeedback({
        ok: false,
        text: 'Créez ou rejoignez d’abord une classe avant de programmer un cours.',
      });
      return;
    }
    if (!courseTitle.trim()) return;
    setCreatingCourse(true);
    setFeedback(null);
    try {
      await saveCourseRecord({
        id: `crs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        classId: targetClassId,
        title: courseTitle.trim(),
        description: courseDesc.trim(),
        domain: courseDomain,
        itSection: courseDomain === 'Informatique' ? courseItSection : undefined,
        skillLevel: courseLevel,
        sessionFormat: courseFormat,
        scheduledIso: courseScheduled
          ? new Date(courseScheduled).toISOString()
          : new Date().toISOString(),
        authorId: profile.uid,
        authorName: profile.displayName,
        authorRole: profile.role,
        status: 'scheduled',
      });
      setCourseTitle('');
      setCourseDesc('');
      setCourseScheduled('');
      setShowCourseForm(false);
      setFeedback({ ok: true, text: 'Cours programmé avec succès.' });
    } catch {
      setFeedback({ ok: false, text: 'Impossible de programmer ce cours.' });
    } finally {
      setCreatingCourse(false);
    }
  };

  const toggleOpenCourse = async (courseId: string) => {
    if (openCourseId === courseId) {
      setOpenCourseId(null);
      return;
    }
    setOpenCourseId(courseId);
    setLoadingLessons(true);
    try {
      const [list, savedNote] = await Promise.all([
        loadCourseLessons(courseId),
        loadLessonNote(profile.uid, courseId),
      ]);
      setLessonsByCourse((prev) => ({ ...prev, [courseId]: list }));
      setCourseNotes((prev) => ({ ...prev, [courseId]: savedNote }));
    } catch {
      setFeedback({ ok: false, text: 'Impossible de charger les leçons.' });
    } finally {
      setLoadingLessons(false);
    }
  };

  const handleSaveCourseNote = async (courseId: string) => {
    const content = courseNotes[courseId] ?? '';
    setSavingNoteFor(courseId);
    if (!navigator.onLine) {
      enqueueOfflineAction({
        id: `note-${courseId}-${Date.now()}`,
        kind: 'note',
        uid: profile.uid,
        courseId,
        content,
        createdAt: new Date().toISOString(),
      });
      setFeedback({
        ok: true,
        text: 'Note enregistrée hors-ligne. Elle sera synchronisée dès le retour d’Internet.',
      });
      setSavingNoteFor(null);
      return;
    }
    try {
      await saveLessonNote(profile.uid, courseId, content);
      setFeedback({ ok: true, text: 'Note personnelle sauvegardée.' });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de la sauvegarde de la note.' });
    } finally {
      setSavingNoteFor(null);
    }
  };

  const handleLessonFileUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingLessonFile(true);
    setFeedback(null);
    try {
      const res = await uploadFileAuthenticated(file);
      setLessonResourceUrl(res.url);
      setFeedback({ ok: true, text: `Fichier « ${res.filename} » téléversé.` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Échec du téléversement.',
      });
    } finally {
      setUploadingLessonFile(false);
    }
  };

  const handleAddLesson = async (e: FormEvent, courseId: string) => {
    e.preventDefault();
    if (!lessonTitle.trim()) return;
    const lesson: CourseLesson = {
      id: `lsn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: lessonTitle.trim(),
      content: lessonContent.trim(),
      formulaLatex: lessonLatex.trim() || undefined,
      codeLanguage: lessonCode.trim() ? lessonCodeLang : undefined,
      codeContent: lessonCode.trim() || undefined,
      resourceUrl: lessonResourceUrl.trim() || undefined,
      durationMinutes: Number(lessonDuration) || 30,
      authorId: profile.uid,
    };
    try {
      await addLessonToCourse(courseId, lesson);
      const list = await loadCourseLessons(courseId);
      setLessonsByCourse((prev) => ({ ...prev, [courseId]: list }));
      setLessonTitle('');
      setLessonContent('');
      setLessonLatex('');
      setLessonCode('');
      setLessonResourceUrl('');
      setFeedback({ ok: true, text: 'Leçon ajoutée au cours.' });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de l’ajout de la leçon.' });
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Classes & Cours
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Programmez des cours officiels ou des séances d’étude entre camarades et invitez par code d’accès.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowClassForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#0369A1] bg-white px-4 py-2 text-sm font-semibold text-[#0369A1] hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
          >
            <Users className="h-4 w-4" />
            Créer une classe
          </button>
          <button
            type="button"
            onClick={() => setShowCourseForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white hover:bg-[#075985]"
          >
            <Plus className="h-4 w-4" />
            Programmer un cours
          </button>
        </div>
      </div>

      {/* Join by code bar */}
      <form
        onSubmit={handleJoinByCode}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
          <KeyRound className="h-4 w-4 text-[#0369A1]" />
          Rejoindre une classe par code :
        </div>
        <input
          type="text"
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
          placeholder="Ex. SAV-AB12CD"
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm uppercase dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />
        <button
          type="submit"
          className="rounded-xl bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-[#0369A1]"
        >
          Rejoindre
        </button>
      </form>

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

      {/* Create class form */}
      {showClassForm ? (
        <form
          onSubmit={handleCreateClass}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Nouvelle classe / groupe d’étude (code d’accès généré automatiquement)
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <input
              type="text"
              required
              value={clsTitle}
              onChange={(e) => setClsTitle(e.target.value)}
              placeholder="Nom de la classe"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={clsDomain}
              onChange={(e) => setClsDomain(e.target.value as CourseDomain)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {clsDomain === 'Informatique' ? (
              <select
                value={clsItSection}
                onChange={(e) => setClsItSection(e.target.value as ItSubcategory)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {IT_SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={clsLevel}
              onChange={(e) => setClsLevel(e.target.value as SkillLevel)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={clsFormat}
              onChange={(e) => setClsFormat(e.target.value as SessionFormat)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="video">Vidéo en direct (WebRTC)</option>
              <option value="audio">Audio groupé (WebRTC)</option>
            </select>
            <input
              type="datetime-local"
              value={clsScheduled}
              onChange={(e) => setClsScheduled(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <textarea
            rows={2}
            value={clsDesc}
            onChange={(e) => setClsDesc(e.target.value)}
            placeholder="Objectifs de la classe ou consignes d’étude..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={creatingClass}
            className="rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            {creatingClass ? 'Création...' : 'Créer la classe'}
          </button>
        </form>
      ) : null}

      {/* Create course form */}
      {showCourseForm ? (
        <form
          onSubmit={handleCreateCourse}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Programmer un nouveau cours
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <select
              value={courseClassId || classes[0]?.id || ''}
              onChange={(e) => setCourseClassId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {classes.length === 0 ? (
                <option value="">Créez d’abord une classe</option>
              ) : (
                classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))
              )}
            </select>
            <input
              type="text"
              required
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              placeholder="Titre du cours"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={courseDomain}
              onChange={(e) => setCourseDomain(e.target.value as CourseDomain)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {courseDomain === 'Informatique' ? (
              <select
                value={courseItSection}
                onChange={(e) => setCourseItSection(e.target.value as ItSubcategory)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {IT_SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={courseLevel}
              onChange={(e) => setCourseLevel(e.target.value as SkillLevel)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={courseFormat}
              onChange={(e) => setCourseFormat(e.target.value as SessionFormat)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="video">Vidéo</option>
              <option value="audio">Audio groupé</option>
            </select>
            <input
              type="datetime-local"
              value={courseScheduled}
              onChange={(e) => setCourseScheduled(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <textarea
            rows={2}
            value={courseDesc}
            onChange={(e) => setCourseDesc(e.target.value)}
            placeholder="Programme et objectifs pédagogiques..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={creatingCourse || classes.length === 0}
            className="rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            {creatingCourse ? 'Programmation...' : 'Programmer ce cours'}
          </button>
        </form>
      ) : null}

      {/* Classes section */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Classes & groupes ({classes.length})
        </h2>
        {classes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <Users className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Aucune classe encore créée. Créez-en une ou saisissez un code d’invitation ci-dessus.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {classes.map((cls) => {
              const isCreatorOrAdmin = cls.creatorId === profile.uid || profile.role === 'admin';
              return (
                <article
                  key={cls.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#0369A1]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0369A1] dark:text-sky-300">
                        {cls.format === 'video' ? (
                          <Video className="h-3 w-3" />
                        ) : (
                          <Mic className="h-3 w-3" />
                        )}
                        {cls.domain}
                        {cls.itSection ? ` · ${cls.itSection}` : ''}
                      </span>
                      {isCreatorOrAdmin ? (
                        <button
                          type="button"
                          onClick={() => deleteClassRecord(cls.id, cls.accessCode)}
                          title="Supprimer la classe"
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                      {cls.title}
                    </h3>
                    {cls.description ? (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                        {cls.description}
                      </p>
                    ) : null}
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {cls.skillLevel} · Par {cls.creatorName} ({getRoleLabel(cls.creatorRole)})
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleCopyCode(cls.accessCode)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      {copiedCode === cls.accessCode ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-slate-500" />
                      )}
                      {cls.accessCode}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenClassLive(cls.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
                    >
                      <Video className="h-3.5 w-3.5" />
                      Salle Live
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Catalog filters & courses */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Cours programmés ({filteredCourses.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <select
              value={domainFilter}
              onChange={(e) => {
                setDomainFilter(e.target.value as 'all' | CourseDomain);
                setItFilter('all');
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Tous domaines</option>
              {DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {domainFilter === 'Informatique' ? (
              <select
                value={itFilter}
                onChange={(e) => setItFilter(e.target.value as 'all' | ItSubcategory)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">Toutes sections IT</option>
                {IT_SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as 'all' | SkillLevel)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Tous niveaux</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as 'all' | SessionFormat)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Vidéo & Audio</option>
              <option value="video">Vidéo</option>
              <option value="audio">Audio</option>
            </select>
          </div>
        </div>

        {filteredCourses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <BookOpen className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Aucun cours ne correspond à ces critères pour le moment.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredCourses.map((course) => {
              const cls = classes.find((c) => c.id === course.classId);
              const isOpen = openCourseId === course.id;
              const isAuthorOrAdmin =
                course.authorId === profile.uid || profile.role === 'admin';
              const lessons = lessonsByCourse[course.id] ?? [];

              return (
                <article
                  key={course.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span className="rounded-md bg-[#0369A1]/10 px-2 py-0.5 text-[#0369A1] dark:text-sky-300">
                          {course.domain}
                          {course.itSection ? ` · ${course.itSection}` : ''}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {course.skillLevel}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {course.sessionFormat === 'video' ? 'Vidéo' : 'Audio'}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {course.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {course.description}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Par {course.authorName} ({getRoleLabel(course.authorRole)})
                        {cls ? ` · Classe : ${cls.title}` : ''} ·{' '}
                        {formatDateTimeFr(course.scheduledIso)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleOpenCourse(course.id)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {isOpen ? 'Masquer les leçons' : 'Ouvrir les leçons'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenClassLive(course.classId)}
                        className="rounded-lg bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
                      >
                        Rejoindre Live
                      </button>
                      {isAuthorOrAdmin ? (
                        <button
                          type="button"
                          onClick={() => deleteCourseRecord(course.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {isOpen ? (
                    <div className="space-y-4 border-t border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/50">
                      {loadingLessons ? (
                        <p className="text-xs text-slate-500">Chargement des leçons...</p>
                      ) : lessons.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Aucune leçon ajoutée à ce cours pour le moment.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {lessons.map((lesson) => (
                            <div
                              key={lesson.id}
                              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {lesson.title}
                                  </h4>
                                  <p className="text-xs text-slate-500 tabular-nums">
                                    Durée : {lesson.durationMinutes} min
                                  </p>
                                </div>
                                {(lesson.authorId === profile.uid || profile.role === 'admin') ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await deleteLessonFromCourse(course.id, lesson.id);
                                      const list = await loadCourseLessons(course.id);
                                      setLessonsByCourse((prev) => ({ ...prev, [course.id]: list }));
                                    }}
                                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </div>
                              {lesson.content ? (
                                <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
                                  {lesson.content}
                                </p>
                              ) : null}
                              {lesson.formulaLatex ? (
                                <div className="overflow-x-auto rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                                  <MathFormula latex={lesson.formulaLatex} display />
                                </div>
                              ) : null}
                              {lesson.codeContent ? (
                                <CodeBlock
                                  code={lesson.codeContent}
                                  language={lesson.codeLanguage || 'python'}
                                />
                              ) : null}
                              {lesson.resourceUrl && isSafeResourceUrl(lesson.resourceUrl) ? (
                                <div className="space-y-2">
                                  {getMediaKind(lesson.resourceUrl) === 'video' ? (
                                    <video
                                      src={lesson.resourceUrl}
                                      controls
                                      className="max-h-72 w-full rounded-xl bg-slate-950"
                                    />
                                  ) : getMediaKind(lesson.resourceUrl) === 'audio' ? (
                                    <audio
                                      src={lesson.resourceUrl}
                                      controls
                                      className="w-full"
                                    />
                                  ) : getMediaKind(lesson.resourceUrl) === 'image' ? (
                                    <img
                                      src={lesson.resourceUrl}
                                      alt={lesson.title}
                                      className="max-h-72 rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                                    />
                                  ) : null}
                                  <a
                                    href={lesson.resourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    Ouvrir / télécharger la ressource
                                  </a>
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      )}

                      {isAuthorOrAdmin ? (
                        <form
                          onSubmit={(e) => handleAddLesson(e, course.id)}
                          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                        >
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Ajouter une leçon à ce cours
                          </p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <input
                              type="text"
                              required
                              value={lessonTitle}
                              onChange={(e) => setLessonTitle(e.target.value)}
                              placeholder="Titre de la leçon"
                              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <input
                              type="number"
                              min={1}
                              max={600}
                              value={lessonDuration}
                              onChange={(e) => setLessonDuration(Number(e.target.value))}
                              placeholder="Durée (min)"
                              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={lessonContent}
                            onChange={(e) => setLessonContent(e.target.value)}
                            placeholder="Contenu pédagogique de la leçon..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <input
                              type="text"
                              value={lessonLatex}
                              onChange={(e) => setLessonLatex(e.target.value)}
                              placeholder="Formule LaTeX (optionnel, ex. E = mc^2)"
                              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <div className="flex flex-col gap-2 sm:flex-row">
                              <input
                                type="text"
                                value={lessonResourceUrl}
                                onChange={(e) => setLessonResourceUrl(e.target.value)}
                                placeholder="Lien ressource ou fichier téléversé"
                                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                              />
                              <label className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#0369A1] bg-sky-50 px-3 py-2 text-xs font-semibold text-[#0369A1] hover:bg-sky-100 dark:bg-sky-950/30 dark:text-sky-300">
                                {uploadingLessonFile ? 'Envoi...' : 'Fichier'}
                                <input
                                  type="file"
                                  className="hidden"
                                  accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.wav,.mp4,.webm,.txt,.md,.py,.js,.ts,.sql,.zip"
                                  onChange={(e) =>
                                    handleLessonFileUpload(e.target.files?.[0] || null)
                                  }
                                />
                              </label>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                            <select
                              value={lessonCodeLang}
                              onChange={(e) => setLessonCodeLang(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            >
                              <option value="python">Python</option>
                              <option value="javascript">JavaScript</option>
                              <option value="typescript">TypeScript</option>
                              <option value="bash">Bash</option>
                              <option value="sql">SQL</option>
                            </select>
                            <textarea
                              rows={2}
                              value={lessonCode}
                              onChange={(e) => setLessonCode(e.target.value)}
                              placeholder="Extrait de code (optionnel)"
                              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                          </div>
                          <button
                            type="submit"
                            className="rounded-lg bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
                          >
                            Enregistrer la leçon
                          </button>
                        </form>
                      ) : null}

                      {/* Personal owner-private course notes */}
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Mes notes personnelles (privées, synchronisées hors-ligne)
                          </p>
                          <button
                            type="button"
                            disabled={savingNoteFor === course.id}
                            onClick={() => handleSaveCourseNote(course.id)}
                            className="rounded-lg bg-[#0F172A] px-3 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#0369A1]"
                          >
                            {savingNoteFor === course.id ? 'Enregistrement...' : 'Sauvegarder'}
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={courseNotes[course.id] ?? ''}
                          onChange={(e) =>
                            setCourseNotes((prev) => ({ ...prev, [course.id]: e.target.value }))
                          }
                          placeholder="Écrivez vos résumés, formules ou questions personnelles sur ce cours..."
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
