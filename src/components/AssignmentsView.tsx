import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createGradeClaim,
  createSubmissionRecord,
  deleteAssignmentRecord,
  gradeSubmissionRecord,
  loadAssignmentSolution,
  resolveGradeClaim,
  saveAssignmentRecord,
  saveAssignmentSolution,
  saveSelfCorrection,
} from '../lib/firestoreSync';
import { isSafeResourceUrl, uploadFileAuthenticated } from '../lib/uploads';
import type {
  Assignment,
  AssignmentQuestion,
  AssignmentSolution,
  ClassGroup,
  GradeClaim,
  Submission,
  UserProfile,
} from '../types/edu';
import { downloadCertificatePdf, downloadGradesSummaryPdf } from '../utils/pdfExport';
import {
  formatDateTimeFr,
  formatRemainingSeconds,
  scoreAssignmentQuestions,
} from '../utils/savoir';

interface AssignmentsViewProps {
  profile: UserProfile;
  classes: ClassGroup[];
  assignments: Assignment[];
  submissions: Submission[];
  claims: GradeClaim[];
}

export function AssignmentsView({
  profile,
  classes,
  assignments,
  submissions,
  claims,
}: AssignmentsViewProps) {
  const isTeacherOrAdmin = profile.role === 'teacher' || profile.role === 'admin';

  const [tab, setTab] = useState<'list' | 'submissions' | 'solutions' | 'claims'>('list');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Official answer keys ("corrigés")
  const [solutions, setSolutions] = useState<Record<string, AssignmentSolution | null>>({});
  const [editingSolutionAsg, setEditingSolutionAsg] = useState<Assignment | null>(null);
  const [solText, setSolText] = useState('');
  const [solAttachUrl, setSolAttachUrl] = useState('');
  const [solAttachName, setSolAttachName] = useState('');
  const [solPublished, setSolPublished] = useState(true);
  const [solUploading, setSolUploading] = useState(false);
  const [solSaving, setSolSaving] = useState(false);

  // Teacher assignment creator
  const [showCreator, setShowCreator] = useState(false);
  const [asgClassId, setAsgClassId] = useState('');
  const [asgTitle, setAsgTitle] = useState('');
  const [asgInstructions, setAsgInstructions] = useState('');
  const [asgKind, setAsgKind] = useState<'homework' | 'exam'>('homework');
  const [asgDue, setAsgDue] = useState('');
  const [asgDuration, setAsgDuration] = useState(30);
  const [asgAllowSelf, setAsgAllowSelf] = useState(true);
  const [questions, setQuestions] = useState<AssignmentQuestion[]>([]);
  const [qPrompt, setQPrompt] = useState('');
  const [qType, setQType] = useState<'mcq' | 'text'>('mcq');
  const [qOptions, setQOptions] = useState('Option A;Option B;Option C');
  const [qCorrectIdx, setQCorrectIdx] = useState(0);
  const [qPoints, setQPoints] = useState(2);

  // Student compose state
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [composeContent, setComposeContent] = useState('');
  const [composeAnswers, setComposeAnswers] = useState<Record<string, string>>({});
  const [composeAttachUrl, setComposeAttachUrl] = useState('');
  const [composeAttachName, setComposeAttachName] = useState('');
  const [uploadingSubmission, setUploadingSubmission] = useState(false);
  const [composeEndsAt, setComposeEndsAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  // Self-correction state
  const [selfSubId, setSelfSubId] = useState<string | null>(null);
  const [selfGrade, setSelfGrade] = useState('15');
  const [selfNotes, setSelfNotes] = useState('');

  // Claim state
  const [claimSub, setClaimSub] = useState<Submission | null>(null);
  const [claimReason, setClaimReason] = useState('');

  // Teacher grading & claim response state
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; feedback: string }>>({});
  const [claimResponses, setClaimResponses] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!composeEndsAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [composeEndsAt]);

  // Load published solutions (or drafts for teachers/admin)
  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      const entries = await Promise.all(
        assignments.map(async (asg) => [asg.id, await loadAssignmentSolution(asg.id)] as const)
      );
      if (!active) return;
      const next: Record<string, AssignmentSolution | null> = {};
      for (const [id, sol] of entries) {
        next[id] = sol;
      }
      setSolutions(next);
    };
    if (assignments.length > 0) {
      void loadAll();
    } else {
      setSolutions({});
    }
    return () => {
      active = false;
    };
  }, [assignments]);

  const openSolutionEditor = (asg: Assignment) => {
    const existing = solutions[asg.id];
    setEditingSolutionAsg(asg);
    setSolText(existing?.text || '');
    setSolAttachUrl(existing?.attachmentUrl || '');
    setSolAttachName(existing?.attachmentName || '');
    setSolPublished(existing ? existing.published : true);
  };

  const handleSolutionFileUpload = async (file: File | null) => {
    if (!file) return;
    setSolUploading(true);
    setFeedback(null);
    try {
      const uploaded = await uploadFileAuthenticated(file);
      setSolAttachUrl(uploaded.url);
      setSolAttachName(uploaded.filename);
      setFeedback({ ok: true, text: `Fichier de corrigé « ${uploaded.filename} » prêt.` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Échec du téléversement.',
      });
    } finally {
      setSolUploading(false);
    }
  };

  const handleSaveSolution = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSolutionAsg) return;
    if (!solText.trim() && !solAttachUrl.trim()) {
      setFeedback({ ok: false, text: 'Saisissez le corrigé ou joignez un fichier.' });
      return;
    }
    setSolSaving(true);
    setFeedback(null);
    try {
      await saveAssignmentSolution(editingSolutionAsg.id, {
        text: solText,
        attachmentUrl: solAttachUrl.trim() || undefined,
        attachmentName: solAttachName || (solAttachUrl.trim() ? 'Corrigé' : undefined),
        published: solPublished,
        updatedBy: profile.uid,
        updatedByName: profile.displayName,
      });
      const updated = await loadAssignmentSolution(editingSolutionAsg.id);
      setSolutions((prev) => ({ ...prev, [editingSolutionAsg.id]: updated }));
      setEditingSolutionAsg(null);
      setTab('solutions');
      setFeedback({
        ok: true,
        text: solPublished
          ? 'Corrigé publié et visible par les élèves.'
          : 'Corrigé enregistré en brouillon (visible uniquement par les enseignants).',
      });
    } catch {
      setFeedback({ ok: false, text: 'Impossible d’enregistrer le corrigé.' });
    } finally {
      setSolSaving(false);
    }
  };

  const addQuestionDraft = () => {
    if (!qPrompt.trim()) return;
    const opts =
      qType === 'mcq'
        ? qOptions
            .split(';')
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined;
    setQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${prev.length}`,
        prompt: qPrompt.trim(),
        type: qType,
        options: opts,
        correctOptionIndex:
          qType === 'mcq' && opts?.length
            ? Math.min(Math.max(0, qCorrectIdx), opts.length - 1)
            : undefined,
        points: Math.max(1, qPoints || 1),
      },
    ]);
    setQPrompt('');
  };

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    const targetClassId = asgClassId || classes[0]?.id;
    if (!targetClassId || !asgTitle.trim()) {
      setFeedback({ ok: false, text: 'Choisissez une classe et saisissez un titre.' });
      return;
    }
    try {
      await saveAssignmentRecord({
        id: `asg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        classId: targetClassId,
        title: asgTitle.trim(),
        instructions: asgInstructions.trim(),
        kind: asgKind,
        dueIso: asgDue
          ? new Date(asgDue).toISOString()
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        durationMinutes: asgKind === 'exam' ? Math.max(5, asgDuration) : 0,
        maxScore: 20,
        questions,
        allowSelfCorrection: asgAllowSelf,
        teacherId: profile.uid,
        teacherName: profile.displayName,
        status: 'open',
      });
      setAsgTitle('');
      setAsgInstructions('');
      setQuestions([]);
      setShowCreator(false);
      setFeedback({ ok: true, text: 'Devoir / examen publié pour la classe.' });
    } catch {
      setFeedback({ ok: false, text: 'Impossible de créer ce devoir.' });
    }
  };

  const startComposing = (asg: Assignment) => {
    setActiveAssignment(asg);
    setComposeContent('');
    setComposeAnswers({});
    setComposeAttachUrl('');
    setComposeAttachName('');
    setComposeEndsAt(
      asg.durationMinutes > 0
        ? new Date(Date.now() + asg.durationMinutes * 60 * 1000).toISOString()
        : null
    );
  };

  const handleSubmissionFileUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingSubmission(true);
    setFeedback(null);
    try {
      const res = await uploadFileAuthenticated(file);
      setComposeAttachUrl(res.url);
      setComposeAttachName(res.filename);
      setFeedback({ ok: true, text: `Pièce jointe « ${res.filename} » prête.` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Échec du téléversement.',
      });
    } finally {
      setUploadingSubmission(false);
    }
  };

  const handleSubmitComposition = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeAssignment) return;
    const autoScore = scoreAssignmentQuestions(activeAssignment, composeAnswers);
    // Deterministic ID enforces single-attempt lock for timed exams in Firestore!
    const subId =
      activeAssignment.kind === 'exam'
        ? `${activeAssignment.id}_${profile.uid}`
        : `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await createSubmissionRecord({
        id: subId,
        assignmentId: activeAssignment.id,
        classId: activeAssignment.classId,
        studentId: profile.uid,
        studentName: profile.displayName,
        content: composeContent.trim() || 'Réponses enregistrées via le formulaire.',
        answers: composeAnswers,
        attachmentUrl: composeAttachUrl.trim() || undefined,
        attachmentName: composeAttachName || (composeAttachUrl.trim() ? 'Pièce jointe' : undefined),
        status: autoScore.scoreOver20 !== null ? 'self_corrected' : 'submitted',
        selfGradeOver20: autoScore.scoreOver20,
        selfCorrectionNotes:
          autoScore.autoGradableCount > 0
            ? `Score QCM automatique : ${autoScore.correctCount}/${autoScore.autoGradableCount} bonne(s) réponse(s).`
            : '',
        gradeOver20: null,
        teacherFeedback: '',
      });
      setActiveAssignment(null);
      setComposeEndsAt(null);
      setTab('submissions');
      setFeedback({
        ok: true,
        text:
          autoScore.scoreOver20 !== null
            ? `Copie envoyée. Auto-score QCM calculé : ${autoScore.scoreOver20}/20.`
            : 'Copie envoyée avec succès.',
      });
    } catch {
      setFeedback({
        ok: false,
        text:
          activeAssignment.kind === 'exam'
            ? 'Vous avez déjà soumis une tentative pour cet examen (tentative unique).'
            : 'Erreur lors de l’envoi de votre copie.',
      });
    }
  };

  const handleSaveSelfCorrection = async (subId: string) => {
    const score = Number(selfGrade);
    if (!Number.isFinite(score) || score < 0 || score > 20) {
      setFeedback({ ok: false, text: 'La note d’auto-correction doit être comprise entre 0 et 20.' });
      return;
    }
    try {
      await saveSelfCorrection(subId, score, selfNotes);
      setSelfSubId(null);
      setSelfNotes('');
      setFeedback({ ok: true, text: 'Auto-correction enregistrée.' });
    } catch {
      setFeedback({ ok: false, text: 'Impossible d’enregistrer l’auto-correction.' });
    }
  };

  const handleCreateClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!claimSub || claimReason.trim().length < 5) {
      setFeedback({ ok: false, text: 'Expliquez le motif de votre revendication (min. 5 caractères).' });
      return;
    }
    const asg = assignments.find((a) => a.id === claimSub.assignmentId);
    try {
      await createGradeClaim({
        id: `clm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        submissionId: claimSub.id,
        assignmentId: claimSub.assignmentId,
        assignmentTitle: asg?.title || 'Devoir',
        classId: claimSub.classId,
        studentId: profile.uid,
        studentName: profile.displayName,
        currentGradeOver20: claimSub.gradeOver20 ?? claimSub.selfGradeOver20,
        reason: claimReason.trim(),
        status: 'pending',
        teacherResponse: '',
      });
      setClaimSub(null);
      setClaimReason('');
      setTab('claims');
      setFeedback({ ok: true, text: 'Revendication envoyée à l’enseignant.' });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de l’envoi de la revendication.' });
    }
  };

  const handleTeacherGrade = async (sub: Submission) => {
    const draft = gradeInputs[sub.id];
    const score = Number(draft?.score ?? '');
    if (!Number.isFinite(score) || score < 0 || score > 20) {
      setFeedback({ ok: false, text: 'Saisissez une note entre 0 et 20.' });
      return;
    }
    try {
      await gradeSubmissionRecord(sub.id, profile.uid, 'graded', score, draft?.feedback || '');
      setFeedback({ ok: true, text: `Note de ${score}/20 enregistrée pour ${sub.studentName}.` });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de la correction.' });
    }
  };

  const mySubmissions = isTeacherOrAdmin
    ? submissions
    : submissions.filter((s) => s.studentId === profile.uid);
  const myClaims = isTeacherOrAdmin
    ? claims
    : claims.filter((c) => c.studentId === profile.uid);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Devoirs, compositions & revendications
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Composez vos devoirs, effectuez votre auto-correction et soumettez vos revendications de notes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isTeacherOrAdmin && mySubmissions.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => downloadGradesSummaryPdf(profile.displayName, mySubmissions)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Download className="h-4 w-4" />
                Relevé PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCertificatePdf(profile.displayName, mySubmissions, classes.length)
                }
                className="inline-flex items-center gap-2 rounded-xl border border-[#0369A1] bg-white px-3.5 py-2 text-sm font-medium text-[#0369A1] hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-300"
              >
                <Award className="h-4 w-4" />
                Attestation
              </button>
            </>
          ) : null}
          {isTeacherOrAdmin ? (
            <button
              type="button"
              onClick={() => setShowCreator((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white hover:bg-[#075985]"
            >
              <Plus className="h-4 w-4" />
              Créer un devoir
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {(
          [
            { id: 'list', label: `Devoirs (${assignments.length})` },
            { id: 'submissions', label: `Copies (${mySubmissions.length})` },
            {
              id: 'solutions',
              label: `Corrigés (${Object.values(solutions).filter(Boolean).length})`,
            },
            { id: 'claims', label: `Revendications (${myClaims.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              tab === t.id
                ? 'bg-[#0369A1] text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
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

      {/* Teacher Assignment Creator */}
      {showCreator && isTeacherOrAdmin ? (
        <form
          onSubmit={handleCreateAssignment}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Programmer un devoir ou examen
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={asgClassId || classes[0]?.id || ''}
              onChange={(e) => setAsgClassId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={asgTitle}
              onChange={(e) => setAsgTitle(e.target.value)}
              placeholder="Titre du devoir"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={asgKind}
              onChange={(e) => setAsgKind(e.target.value === 'exam' ? 'exam' : 'homework')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="homework">Devoir</option>
              <option value="exam">Examen chronométré</option>
            </select>
            <input
              type="datetime-local"
              value={asgDue}
              onChange={(e) => setAsgDue(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <textarea
            rows={2}
            value={asgInstructions}
            onChange={(e) => setAsgInstructions(e.target.value)}
            placeholder="Consignes du devoir ou barème..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />

          <div className="flex flex-wrap items-center gap-4">
            {asgKind === 'exam' ? (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                Durée (minutes) :
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={asgDuration}
                  onChange={(e) => setAsgDuration(Number(e.target.value))}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
            ) : null}
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={asgAllowSelf}
                onChange={(e) => setAsgAllowSelf(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0369A1]"
              />
              Autoriser l’auto-correction étudiante
            </label>
          </div>

          {/* Dynamic Questions */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Questions interactives ({questions.length})
            </p>
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs dark:bg-slate-900"
              >
                <span>
                  {idx + 1}. {q.prompt} ({q.type === 'mcq' ? 'QCM' : 'Ouverte'} · {q.points} pt)
                </span>
                <button
                  type="button"
                  onClick={() => setQuestions((prev) => prev.filter((item) => item.id !== q.id))}
                  className="text-rose-500 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="Énoncé de la question"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value === 'text' ? 'text' : 'mcq')}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="mcq">QCM (auto-corrigé)</option>
                <option value="text">Réponse libre</option>
              </select>
              <input
                type="number"
                min={1}
                value={qPoints}
                onChange={(e) => setQPoints(Number(e.target.value))}
                placeholder="Points"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            {qType === 'mcq' ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={qOptions}
                  onChange={(e) => setQOptions(e.target.value)}
                  placeholder="Options séparées par ;"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={qCorrectIdx}
                  onChange={(e) => setQCorrectIdx(Number(e.target.value))}
                  placeholder="Index bonne rép. (0,1..)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            ) : null}
            <button
              type="button"
              onClick={addQuestionDraft}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              + Ajouter la question
            </button>
          </div>

          <button
            type="submit"
            disabled={classes.length === 0}
            className="rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            Publier le devoir
          </button>
        </form>
      ) : null}

      {/* Student Composer Modal */}
      {activeAssignment ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSubmitComposition}
            className="my-auto w-full max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Composer : {activeAssignment.title}
                </h2>
                <p className="text-xs text-slate-500">{activeAssignment.instructions}</p>
              </div>
              {composeEndsAt ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/15 px-3 py-1 font-mono text-sm font-bold text-amber-700 dark:text-amber-300">
                  <Clock className="h-4 w-4" />
                  {formatRemainingSeconds(composeEndsAt, nowMs)}
                </span>
              ) : null}
            </div>

            {activeAssignment.questions.length > 0 ? (
              <div className="max-h-72 space-y-4 overflow-y-auto pr-1">
                {activeAssignment.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {idx + 1}. {q.prompt} ({q.points} pt)
                    </p>
                    {q.type === 'mcq' && q.options ? (
                      <div className="space-y-1.5">
                        {q.options.map((opt) => (
                          <label
                            key={opt}
                            className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200"
                          >
                            <input
                              type="radio"
                              name={q.id}
                              checked={composeAnswers[q.id] === opt}
                              onChange={() =>
                                setComposeAnswers((prev) => ({ ...prev, [q.id]: opt }))
                              }
                            />
                            {opt}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        value={composeAnswers[q.id] || ''}
                        onChange={(e) =>
                          setComposeAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Votre réponse..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : null}

            <textarea
              rows={3}
              value={composeContent}
              onChange={(e) => setComposeContent(e.target.value)}
              placeholder="Rédaction libre, démonstration ou code source..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={composeAttachUrl}
                onChange={(e) => setComposeAttachUrl(e.target.value)}
                placeholder="Lien vers un fichier ou fichier téléversé (optionnel)"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#0369A1] bg-sky-50 px-4 py-2 text-xs font-semibold text-[#0369A1] hover:bg-sky-100 dark:bg-sky-950/30 dark:text-sky-300">
                <Upload className="h-3.5 w-3.5" />
                {uploadingSubmission ? 'Envoi...' : 'Joindre fichier'}
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.wav,.mp4,.webm,.txt,.md,.py,.js,.ts,.sql,.zip"
                  onChange={(e) => handleSubmissionFileUpload(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveAssignment(null);
                  setComposeEndsAt(null);
                }}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-5 py-2 text-sm font-semibold text-white hover:bg-[#075985]"
              >
                <Send className="h-4 w-4" />
                Soumettre ma copie
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Claim Modal */}
      {claimSub ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateClaim}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Revendiquer ma note
            </h2>
            <p className="text-xs text-slate-500">
              Expliquez précisément les points à réévaluer sur votre copie.
            </p>
            <textarea
              required
              rows={4}
              value={claimReason}
              onChange={(e) => setClaimReason(e.target.value)}
              placeholder="Ex. À la question 2, ma démonstration correspond au théorème vu en cours..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClaimSub(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                Envoyer la revendication
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Official Answer Key Editor Modal (Teacher / Admin) */}
      {editingSolutionAsg && isTeacherOrAdmin ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveSolution}
            className="my-auto w-full max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Corrigé officiel : {editingSolutionAsg.title}
              </h2>
              <p className="text-xs text-slate-500">
                Rédigez le corrigé détaillé ou joignez un fichier PDF/image/code. En brouillon, seuls les enseignants le voient.
              </p>
            </div>
            <textarea
              rows={6}
              value={solText}
              onChange={(e) => setSolText(e.target.value)}
              placeholder="Démarche complète, réponses attendues, barème détaillé..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={solAttachUrl}
                onChange={(e) => setSolAttachUrl(e.target.value)}
                placeholder="Lien du fichier corrigé (ou téléversez ci-contre)"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#0369A1] bg-sky-50 px-4 py-2 text-xs font-semibold text-[#0369A1] hover:bg-sky-100 dark:bg-sky-950/30 dark:text-sky-300">
                <Upload className="h-3.5 w-3.5" />
                {solUploading ? 'Envoi...' : 'Joindre corrigé'}
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.wav,.mp4,.webm,.txt,.md,.py,.js,.ts,.sql,.zip"
                  onChange={(e) => handleSolutionFileUpload(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={solPublished}
                onChange={(e) => setSolPublished(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0369A1]"
              />
              Publier immédiatement ce corrigé pour les élèves
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSolutionAsg(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={solSaving || solUploading}
                className="rounded-xl bg-[#0369A1] px-5 py-2 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
              >
                {solSaving ? 'Enregistrement...' : 'Enregistrer le corrigé'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Tab Contents */}
      {tab === 'list' ? (
        assignments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <ClipboardCheck className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Aucun devoir programmé pour le moment.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {assignments.map((asg) => {
              const cls = classes.find((c) => c.id === asg.classId);
              const canDelete = asg.teacherId === profile.uid || profile.role === 'admin';
              return (
                <article
                  key={asg.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-md bg-[#0369A1]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0369A1] dark:text-sky-300">
                        {asg.kind === 'exam' ? `Examen (${asg.durationMinutes} min)` : 'Devoir'}
                        {cls ? ` · ${cls.title}` : ''}
                      </span>
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => deleteAssignmentRecord(asg.id)}
                          className="rounded p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-slate-900 dark:text-white">
                      {asg.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {asg.instructions}
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      Échéance : {formatDateTimeFr(asg.dueIso)} · {asg.questions.length} question(s)
                      {asg.allowSelfCorrection ? ' · Auto-correction autorisée' : ''}
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {asg.kind === 'exam' &&
                    submissions.some(
                      (s) => s.assignmentId === asg.id && s.studentId === profile.uid
                    ) ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        Déjà composé
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startComposing(asg)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
                      >
                        <ClipboardCheck className="h-4 w-4" />
                        Composer
                      </button>
                    )}
                    {solutions[asg.id]?.published ? (
                      <button
                        type="button"
                        onClick={() => setTab('solutions')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                      >
                        <BookOpenCheck className="h-4 w-4" />
                        Voir le corrigé
                      </button>
                    ) : null}
                    {isTeacherOrAdmin ? (
                      <button
                        type="button"
                        onClick={() => openSolutionEditor(asg)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <BookOpenCheck className="h-4 w-4" />
                        {solutions[asg.id] ? 'Modifier corrigé' : 'Ajouter corrigé'}
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : tab === 'submissions' ? (
        mySubmissions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Aucune copie soumise pour le moment.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {mySubmissions.map((sub) => {
              const asg = assignments.find((a) => a.id === sub.assignmentId);
              const draft = gradeInputs[sub.id] ?? {
                score: sub.gradeOver20 !== null ? String(sub.gradeOver20) : '',
                feedback: sub.teacherFeedback || '',
              };
              const isMine = sub.studentId === profile.uid;

              return (
                <article
                  key={sub.id}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {asg?.title || 'Devoir'} — {sub.studentName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Statut :{' '}
                        <strong>
                          {sub.status === 'graded'
                            ? 'Corrigé par enseignant'
                            : sub.status === 'self_corrected'
                            ? 'Auto-corrigé'
                            : 'Soumis'}
                        </strong>
                        {sub.selfGradeOver20 !== null ? ` · Auto-note : ${sub.selfGradeOver20}/20` : ''}
                        {sub.gradeOver20 !== null ? ` · Note finale : ${sub.gradeOver20}/20` : ''}
                      </p>
                    </div>
                    {sub.attachmentUrl && isSafeResourceUrl(sub.attachmentUrl) ? (
                      <a
                        href={sub.attachmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {sub.attachmentName || 'Ouvrir la pièce jointe'}
                      </a>
                    ) : null}
                    {isMine ? (
                      <div className="flex flex-wrap gap-2">
                        {sub.status !== 'graded' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelfSubId(selfSubId === sub.id ? null : sub.id);
                              setSelfGrade(String(sub.selfGradeOver20 ?? 15));
                              setSelfNotes(sub.selfCorrectionNotes || '');
                            }}
                            className="rounded-lg border border-[#0369A1] px-3 py-1.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300"
                          >
                            Auto-corriger
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            setClaimSub(sub);
                            setClaimReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300"
                        >
                          <AlertCircle className="h-3.5 w-3.5" />
                          Revendiquer
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-950 dark:text-slate-200">
                    {sub.content}
                  </p>
                  {sub.selfCorrectionNotes ? (
                    <p className="text-xs text-sky-700 dark:text-sky-300">
                      Notes d’auto-correction : {sub.selfCorrectionNotes}
                    </p>
                  ) : null}
                  {sub.teacherFeedback ? (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      Retour enseignant : {sub.teacherFeedback}
                    </p>
                  ) : null}

                  {selfSubId === sub.id && isMine ? (
                    <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 dark:border-sky-900 dark:bg-sky-950/20">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Auto-note (/20) :
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          step={0.5}
                          value={selfGrade}
                          onChange={(e) => setSelfGrade(e.target.value)}
                          className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={selfNotes}
                        onChange={(e) => setSelfNotes(e.target.value)}
                        placeholder="Ce que vous avez réussi et les erreurs repérées..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveSelfCorrection(sub.id)}
                        className="rounded-lg bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Enregistrer mon auto-correction
                      </button>
                    </div>
                  ) : null}

                  {isTeacherOrAdmin ? (
                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center dark:border-slate-800">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step={0.5}
                        value={draft.score}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...draft, score: e.target.value },
                          }))
                        }
                        placeholder="Note /20"
                        className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      <input
                        type="text"
                        value={draft.feedback}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...draft, feedback: e.target.value },
                          }))
                        }
                        placeholder="Commentaire de correction..."
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleTeacherGrade(sub)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Corriger
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )
      ) : tab === 'solutions' ? (
        (() => {
          const items = assignments.filter((asg) => isTeacherOrAdmin || Boolean(solutions[asg.id]));
          if (items.length === 0) {
            return (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
                <BookOpenCheck className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Aucun corrigé officiel publié pour le moment.
                </p>
              </div>
            );
          }
          return (
            <div className="space-y-4">
              {items.map((asg) => {
                const sol = solutions[asg.id];
                const cls = classes.find((c) => c.id === asg.classId);
                return (
                  <article
                    key={asg.id}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            sol?.published
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : sol
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {sol?.published
                            ? 'Publié'
                            : sol
                            ? 'Brouillon enseignant'
                            : 'Corrigé non rédigé'}
                          {cls ? ` · ${cls.title}` : ''}
                        </span>
                        <h3 className="mt-2 text-lg font-semibold text-slate-900 dark:text-white">
                          {asg.title}
                        </h3>
                      </div>
                      {isTeacherOrAdmin ? (
                        <button
                          type="button"
                          onClick={() => openSolutionEditor(asg)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0369A1] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
                        >
                          <BookOpenCheck className="h-3.5 w-3.5" />
                          {sol ? 'Modifier / Publier' : 'Rédiger le corrigé'}
                        </button>
                      ) : null}
                    </div>

                    {sol ? (
                      <>
                        {sol.text ? (
                          <div className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                            {sol.text}
                          </div>
                        ) : null}
                        {sol.attachmentUrl && isSafeResourceUrl(sol.attachmentUrl) ? (
                          <a
                            href={sol.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] hover:underline dark:text-sky-400"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {sol.attachmentName || 'Télécharger le fichier corrigé'}
                          </a>
                        ) : null}
                        <p className="text-[11px] text-slate-400">
                          Mis à jour par {sol.updatedByName} · {formatDateTimeFr(sol.updatedAt)}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Cliquez sur « Rédiger le corrigé » pour publier la correction officielle de ce devoir.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          );
        })()
      ) : myClaims.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Aucune revendication enregistrée.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {myClaims.map((claim) => (
            <article
              key={claim.id}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {claim.assignmentTitle} — {claim.studentName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Note contestée :{' '}
                    {claim.currentGradeOver20 !== null ? `${claim.currentGradeOver20}/20` : 'Non notée'}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                    claim.status === 'accepted'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : claim.status === 'rejected'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {claim.status === 'accepted'
                    ? 'Acceptée'
                    : claim.status === 'rejected'
                    ? 'Rejetée'
                    : 'En attente'}
                </span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200">{claim.reason}</p>
              {claim.teacherResponse ? (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                  Réponse : {claim.teacherResponse}
                </p>
              ) : null}
              {isTeacherOrAdmin && claim.status === 'pending' ? (
                <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row dark:border-slate-800">
                  <input
                    type="text"
                    value={claimResponses[claim.id] || ''}
                    onChange={(e) =>
                      setClaimResponses((prev) => ({ ...prev, [claim.id]: e.target.value }))
                    }
                    placeholder="Réponse motivée..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        resolveGradeClaim(
                          claim.id,
                          profile.uid,
                          'accepted',
                          claimResponses[claim.id] || 'Revendication acceptée.'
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
                          claim.id,
                          profile.uid,
                          'rejected',
                          claimResponses[claim.id] || 'Note maintenue.'
                        )
                      }
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Rejeter
                    </button>
                  </div>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
