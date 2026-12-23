import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  BOOTSTRAPPED_TEACHER_EMAIL,
  type AdminUserRecord,
  type Announcement,
  type Assignment,
  type AssignmentQuestion,
  type AssignmentSolution,
  type CalendarEvent,
  type ClassGroup,
  type ClassMember,
  type Course,
  type CourseLesson,
  type DirectConversation,
  type DirectoryUser,
  type GradeClaim,
  type Submission,
  type UserPrivateProfile,
  type UserProfile,
  type UserRole,
} from '../types/edu';
import { sanitizeId } from '../utils/savoir';
import { db, handleFirestoreError, OperationType } from './firebase';

export function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export async function ensureUserAccount(user: User): Promise<{
  profile: UserProfile;
  privateProfile: UserPrivateProfile | null;
}> {
  const userPath = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);

    let profile: UserProfile;
    if (snap.exists()) {
      const data = snap.data();
      const role: UserRole =
        user.emailVerified && user.email === ADMIN_EMAIL
          ? 'admin'
          : data.role === 'admin'
          ? 'admin'
          : data.role === 'teacher' || (user.emailVerified && user.email === BOOTSTRAPPED_TEACHER_EMAIL)
          ? 'teacher'
          : 'student';

      profile = {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Utilisateur'),
        role,
        requestedRole: data.requestedRole === 'teacher' ? 'teacher' : 'student',
        accountStatus:
          data.accountStatus === 'suspended'
            ? 'suspended'
            : data.accountStatus === 'pending'
            ? 'pending'
            : 'approved',
        photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
        createdAt: tsToIso(data.createdAt),
      };
    } else {
      const assignedRole: UserRole =
        user.emailVerified && user.email === ADMIN_EMAIL
          ? 'admin'
          : user.emailVerified && user.email === BOOTSTRAPPED_TEACHER_EMAIL
          ? 'teacher'
          : 'student';

      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || 'Utilisateur').slice(0, 80),
        role: assignedRole,
        accountStatus: 'approved',
        ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (user.email) {
        await setDoc(doc(db, 'users', user.uid, 'private', 'contact'), {
          uid: user.uid,
          email: user.email.slice(0, 180),
          updatedAt: serverTimestamp(),
        });
      }

      profile = {
        uid: user.uid,
        displayName: (user.displayName || 'Utilisateur').slice(0, 80),
        role: assignedRole,
        accountStatus: 'approved',
        photoUrl: user.photoURL?.slice(0, 500),
        createdAt: new Date().toISOString(),
      };
    }

    let privateProfile: UserPrivateProfile | null = null;
    try {
      const [privSnap, contactSnap] = await Promise.all([
        getDoc(doc(db, 'users', user.uid, 'private', 'profile')),
        getDoc(doc(db, 'users', user.uid, 'private', 'contact')),
      ]);
      if (privSnap.exists()) {
        const pd = privSnap.data();
        const email = contactSnap.exists()
          ? String(contactSnap.data().email || user.email || '')
          : user.email || '';
        privateProfile = {
          uid: user.uid,
          email,
          age: typeof pd.age === 'number' ? pd.age : undefined,
          city: String(pd.city || ''),
          district: String(pd.district || ''),
          isEmployed: Boolean(pd.isEmployed),
          profession: String(pd.profession || ''),
          maritalStatus: String(pd.maritalStatus || 'Non renseigné'),
          skillLevel:
            pd.skillLevel === 'Débutant' || pd.skillLevel === 'Avancé'
              ? pd.skillLevel
              : 'Intermédiaire',
          preferredDomains: Array.isArray(pd.preferredDomains) ? pd.preferredDomains : [],
          locationConsent: Boolean(pd.locationConsent),
          locationLat: typeof pd.locationLat === 'number' ? pd.locationLat : undefined,
          locationLng: typeof pd.locationLng === 'number' ? pd.locationLng : undefined,
          profileCompleted: Boolean(pd.profileCompleted),
          consentAcceptedAt: typeof pd.consentAcceptedAt === 'string' ? pd.consentAcceptedAt : undefined,
          updatedAt: tsToIso(pd.updatedAt),
        };
      }
    } catch {
      privateProfile = null;
    }

    // Keep minimal non-PII directory entry synchronized for direct messaging
    await setDoc(doc(db, 'directory', user.uid), {
      uid: user.uid,
      displayName: profile.displayName.slice(0, 80) || 'Utilisateur',
      role: profile.role,
      ...(profile.photoUrl ? { photoUrl: profile.photoUrl.slice(0, 500) } : {}),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return { profile, privateProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function saveRegistrationProfile(
  user: User,
  displayName: string,
  requestedRole: 'student' | 'teacher',
  priv: UserPrivateProfile
): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: displayName.trim().slice(0, 80) || 'Utilisateur',
      requestedRole,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', user.uid, 'private', 'contact'), {
      uid: user.uid,
      email: (priv.email || user.email || '').slice(0, 180),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
      uid: user.uid,
      ...(typeof priv.age === 'number' && priv.age >= 10 && priv.age <= 120
        ? { age: Math.round(priv.age) }
        : {}),
      city: priv.city.trim().slice(0, 80) || 'Non renseignée',
      district: priv.district.trim().slice(0, 80) || 'Centre',
      isEmployed: Boolean(priv.isEmployed),
      profession: (priv.isEmployed ? priv.profession : 'Sans emploi / Étudiant').slice(0, 100),
      maritalStatus: (priv.maritalStatus || 'Non renseigné').slice(0, 40),
      skillLevel: priv.skillLevel,
      preferredDomains: priv.preferredDomains.slice(0, 3),
      locationConsent: Boolean(priv.locationConsent),
      ...(priv.locationConsent && typeof priv.locationLat === 'number'
        ? { locationLat: priv.locationLat }
        : {}),
      ...(priv.locationConsent && typeof priv.locationLng === 'number'
        ? { locationLng: priv.locationLng }
        : {}),
      consentAcceptedAt: (priv.consentAcceptedAt || new Date().toISOString()).slice(0, 40),
      profileCompleted: true,
      updatedAt: serverTimestamp(),
    });

    const userSnap = await getDoc(doc(db, 'users', user.uid)).catch(() => null);
    const currentRole: UserRole =
      userSnap?.exists() &&
      (userSnap.data().role === 'admin' || userSnap.data().role === 'teacher')
        ? userSnap.data().role
        : 'student';
    await setDoc(doc(db, 'directory', user.uid), {
      uid: user.uid,
      displayName: displayName.trim().slice(0, 80) || 'Utilisateur',
      role: currentRole,
      ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 500) } : {}),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAllAdminUsers(): Promise<AdminUserRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    const records = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        const uid = String(data.uid || d.id);
        let privateProfile: UserPrivateProfile | null = null;
        try {
          const [privSnap, contactSnap] = await Promise.all([
            getDoc(doc(db, 'users', uid, 'private', 'profile')),
            getDoc(doc(db, 'users', uid, 'private', 'contact')),
          ]);
          const email = contactSnap.exists() ? String(contactSnap.data().email || '') : '';
          if (privSnap.exists()) {
            const pd = privSnap.data();
            privateProfile = {
              uid,
              email,
              age: typeof pd.age === 'number' ? pd.age : undefined,
              city: String(pd.city || ''),
              district: String(pd.district || ''),
              isEmployed: Boolean(pd.isEmployed),
              profession: String(pd.profession || ''),
              maritalStatus: String(pd.maritalStatus || 'Non renseigné'),
              skillLevel:
                pd.skillLevel === 'Débutant' || pd.skillLevel === 'Avancé'
                  ? pd.skillLevel
                  : 'Intermédiaire',
              preferredDomains: Array.isArray(pd.preferredDomains) ? pd.preferredDomains : [],
              locationConsent: Boolean(pd.locationConsent),
              locationLat: typeof pd.locationLat === 'number' ? pd.locationLat : undefined,
              locationLng: typeof pd.locationLng === 'number' ? pd.locationLng : undefined,
              profileCompleted: Boolean(pd.profileCompleted),
              consentAcceptedAt:
                typeof pd.consentAcceptedAt === 'string' ? pd.consentAcceptedAt : undefined,
              updatedAt: tsToIso(pd.updatedAt),
            };
          } else if (email) {
            privateProfile = {
              uid,
              email,
              city: '',
              district: '',
              isEmployed: false,
              profession: '',
              maritalStatus: 'Non renseigné',
              skillLevel: 'Intermédiaire',
              preferredDomains: [],
              locationConsent: false,
              profileCompleted: false,
            };
          }
        } catch {
          privateProfile = null;
        }
        return {
          uid,
          displayName: String(data.displayName || 'Utilisateur'),
          role: (data.role === 'admin' || data.role === 'teacher' ? data.role : 'student') as UserRole,
          requestedRole: data.requestedRole === 'teacher' ? 'teacher' : 'student',
          accountStatus:
            data.accountStatus === 'suspended'
              ? 'suspended'
              : data.accountStatus === 'pending'
              ? 'pending'
              : 'approved',
          photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
          createdAt: tsToIso(data.createdAt),
          privateProfile,
        } satisfies AdminUserRecord;
      })
    );
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminUpdateUserRoleStatus(
  uid: string,
  role: UserRole,
  accountStatus: 'approved' | 'pending' | 'suspended'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', sanitizeId(uid)), {
      role,
      accountStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createClassWithCode(cls: ClassGroup): Promise<void> {
  const classId = sanitizeId(cls.id);
  const code = sanitizeId(cls.accessCode.toUpperCase());
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'classes', classId), {
      id: classId,
      title: cls.title.trim().slice(0, 120),
      description: cls.description.trim().slice(0, 800),
      domain: cls.domain,
      ...(cls.itSection ? { itSection: cls.itSection } : {}),
      skillLevel: cls.skillLevel,
      format: cls.format,
      accessCode: code,
      creatorId: cls.creatorId,
      creatorName: cls.creatorName.slice(0, 80),
      creatorRole: cls.creatorRole,
      scheduledIso: cls.scheduledIso.slice(0, 40),
      status: cls.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'accessCodes', code), {
      code,
      classId,
      title: cls.title.trim().slice(0, 120),
      creatorId: cls.creatorId,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'classes', classId, 'members', cls.creatorId), {
      uid: cls.creatorId,
      displayName: cls.creatorName.slice(0, 80),
      role: cls.creatorRole,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classes/${classId}`);
  }
}

export async function joinClassByAccessCode(
  rawCode: string,
  user: UserProfile
): Promise<{ ok: boolean; message: string; classId?: string }> {
  const code = sanitizeId(rawCode.trim().toUpperCase());
  if (code.length < 4) {
    return { ok: false, message: 'Code invalide. Vérifiez le code d’accès.' };
  }
  try {
    const lookupSnap = await getDoc(doc(db, 'accessCodes', code));
    if (!lookupSnap.exists()) {
      return { ok: false, message: 'Aucune classe trouvée pour ce code d’accès.' };
    }
    const { classId, title } = lookupSnap.data();
    await setDoc(doc(db, 'classes', classId, 'members', user.uid), {
      uid: user.uid,
      displayName: user.displayName.slice(0, 80),
      role: user.role,
      joinedAt: serverTimestamp(),
    });
    return { ok: true, message: `Vous avez rejoint la classe « ${title} ».`, classId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accessCodes/${code}`);
  }
}

export async function updateClassStatus(
  classId: string,
  status: 'scheduled' | 'live' | 'closed'
): Promise<void> {
  const id = sanitizeId(classId);
  try {
    await updateDoc(doc(db, 'classes', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classes/${id}`);
  }
}

export async function deleteClassRecord(classId: string, accessCode: string): Promise<void> {
  const id = sanitizeId(classId);
  try {
    await deleteDoc(doc(db, 'classes', id));
    if (accessCode) {
      await deleteDoc(doc(db, 'accessCodes', sanitizeId(accessCode.toUpperCase()))).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${id}`);
  }
}

export async function loadClassMembers(classId: string): Promise<ClassMember[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'classes', sanitizeId(classId), 'members'), limit(100))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Membre'),
        role: (data.role === 'admin' || data.role === 'teacher' ? data.role : 'student') as UserRole,
        joinedAt: tsToIso(data.joinedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `classes/${classId}/members`);
  }
}

export async function saveCourseRecord(course: Course): Promise<void> {
  const id = sanitizeId(course.id);
  try {
    await setDoc(doc(db, 'courses', id), {
      id,
      classId: sanitizeId(course.classId),
      title: course.title.trim().slice(0, 140),
      description: course.description.trim().slice(0, 1200),
      domain: course.domain,
      ...(course.itSection ? { itSection: course.itSection } : {}),
      skillLevel: course.skillLevel,
      sessionFormat: course.sessionFormat,
      scheduledIso: course.scheduledIso.slice(0, 40),
      authorId: course.authorId,
      authorName: course.authorName.slice(0, 80),
      authorRole: course.authorRole,
      status: course.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `courses/${id}`);
  }
}

export async function deleteCourseRecord(courseId: string): Promise<void> {
  const id = sanitizeId(courseId);
  try {
    await deleteDoc(doc(db, 'courses', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `courses/${id}`);
  }
}

export async function addLessonToCourse(courseId: string, lesson: CourseLesson): Promise<void> {
  const cId = sanitizeId(courseId);
  const lId = sanitizeId(lesson.id);
  try {
    await setDoc(doc(db, 'courses', cId, 'lessons', lId), {
      id: lId,
      title: lesson.title.trim().slice(0, 140),
      content: lesson.content.trim().slice(0, 6000),
      ...(lesson.formulaLatex?.trim() ? { formulaLatex: lesson.formulaLatex.trim().slice(0, 500) } : {}),
      ...(lesson.codeLanguage?.trim() ? { codeLanguage: lesson.codeLanguage.trim().slice(0, 32) } : {}),
      ...(lesson.codeContent?.trim() ? { codeContent: lesson.codeContent.trim().slice(0, 4000) } : {}),
      ...(lesson.resourceUrl?.trim() ? { resourceUrl: lesson.resourceUrl.trim().slice(0, 500) } : {}),
      durationMinutes: Math.max(1, Math.min(600, Math.round(lesson.durationMinutes || 30))),
      authorId: lesson.authorId,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `courses/${cId}/lessons/${lId}`);
  }
}

export async function loadCourseLessons(courseId: string): Promise<CourseLesson[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'courses', sanitizeId(courseId), 'lessons'), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || 'Leçon'),
        content: String(data.content || ''),
        formulaLatex: typeof data.formulaLatex === 'string' ? data.formulaLatex : undefined,
        codeLanguage: typeof data.codeLanguage === 'string' ? data.codeLanguage : undefined,
        codeContent: typeof data.codeContent === 'string' ? data.codeContent : undefined,
        resourceUrl: typeof data.resourceUrl === 'string' ? data.resourceUrl : undefined,
        durationMinutes: typeof data.durationMinutes === 'number' ? data.durationMinutes : 30,
        authorId: String(data.authorId || ''),
        createdAt: tsToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `courses/${courseId}/lessons`);
  }
}

export async function deleteLessonFromCourse(courseId: string, lessonId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'courses', sanitizeId(courseId), 'lessons', sanitizeId(lessonId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `courses/${courseId}/lessons/${lessonId}`);
  }
}

export async function saveAssignmentRecord(asg: Assignment): Promise<void> {
  const id = sanitizeId(asg.id);
  try {
    await setDoc(doc(db, 'assignments', id), {
      id,
      classId: sanitizeId(asg.classId),
      ...(asg.courseId ? { courseId: sanitizeId(asg.courseId) } : {}),
      title: asg.title.trim().slice(0, 140),
      instructions: asg.instructions.trim().slice(0, 3000),
      kind: asg.kind,
      dueIso: asg.dueIso.slice(0, 40),
      durationMinutes: Math.max(0, Math.min(360, Math.round(asg.durationMinutes || 0))),
      maxScore: Math.max(1, Math.min(100, asg.maxScore || 20)),
      questionsJson: JSON.stringify(asg.questions).slice(0, 12000),
      allowSelfCorrection: Boolean(asg.allowSelfCorrection),
      teacherId: asg.teacherId,
      teacherName: asg.teacherName.slice(0, 80),
      status: asg.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assignments/${id}`);
  }
}

export async function deleteAssignmentRecord(assignmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'assignments', sanitizeId(assignmentId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `assignments/${assignmentId}`);
  }
}

export function parseQuestionsJson(raw: unknown): AssignmentQuestion[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function createSubmissionRecord(sub: Submission): Promise<void> {
  const id = sanitizeId(sub.id);
  try {
    await setDoc(doc(db, 'submissions', id), {
      id,
      assignmentId: sanitizeId(sub.assignmentId),
      classId: sanitizeId(sub.classId),
      studentId: sub.studentId,
      studentName: sub.studentName.slice(0, 80),
      content: sub.content.slice(0, 8000),
      answersJson: JSON.stringify(sub.answers).slice(0, 8000),
      ...(sub.attachmentUrl?.trim() ? { attachmentUrl: sub.attachmentUrl.trim().slice(0, 500) } : {}),
      ...(sub.attachmentName?.trim() ? { attachmentName: sub.attachmentName.trim().slice(0, 160) } : {}),
      status: sub.status === 'self_corrected' ? 'self_corrected' : 'submitted',
      ...(typeof sub.selfGradeOver20 === 'number'
        ? { selfGradeOver20: Math.max(0, Math.min(20, sub.selfGradeOver20)) }
        : {}),
      ...(sub.selfCorrectionNotes?.trim()
        ? { selfCorrectionNotes: sub.selfCorrectionNotes.trim().slice(0, 3000) }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `submissions/${id}`);
  }
}

export async function saveSelfCorrection(
  submissionId: string,
  selfGradeOver20: number,
  selfCorrectionNotes: string
): Promise<void> {
  const id = sanitizeId(submissionId);
  try {
    await updateDoc(doc(db, 'submissions', id), {
      selfGradeOver20: Math.max(0, Math.min(20, selfGradeOver20)),
      selfCorrectionNotes: selfCorrectionNotes.trim().slice(0, 3000),
      status: 'self_corrected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `submissions/${id}`);
  }
}

export async function gradeSubmissionRecord(
  submissionId: string,
  teacherId: string,
  status: 'graded' | 'needs_revision',
  gradeOver20: number,
  teacherFeedback: string
): Promise<void> {
  const id = sanitizeId(submissionId);
  try {
    await updateDoc(doc(db, 'submissions', id), {
      status,
      gradeOver20: Math.max(0, Math.min(20, gradeOver20)),
      teacherFeedback: teacherFeedback.trim().slice(0, 3000),
      teacherId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `submissions/${id}`);
  }
}

export async function createGradeClaim(claim: GradeClaim): Promise<void> {
  const id = sanitizeId(claim.id);
  try {
    await setDoc(doc(db, 'claims', id), {
      id,
      submissionId: sanitizeId(claim.submissionId),
      assignmentId: sanitizeId(claim.assignmentId),
      assignmentTitle: claim.assignmentTitle.slice(0, 140),
      classId: sanitizeId(claim.classId),
      studentId: claim.studentId,
      studentName: claim.studentName.slice(0, 80),
      ...(typeof claim.currentGradeOver20 === 'number'
        ? { currentGradeOver20: claim.currentGradeOver20 }
        : {}),
      reason: claim.reason.trim().slice(0, 2000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `claims/${id}`);
  }
}

export async function resolveGradeClaim(
  claimId: string,
  reviewerUid: string,
  status: 'accepted' | 'rejected',
  teacherResponse: string
): Promise<void> {
  const id = sanitizeId(claimId);
  try {
    await updateDoc(doc(db, 'claims', id), {
      status,
      teacherResponse: teacherResponse.trim().slice(0, 2000),
      reviewedBy: reviewerUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `claims/${id}`);
  }
}

export async function createAnnouncementRecord(ann: Announcement, isAdmin: boolean): Promise<void> {
  const id = sanitizeId(ann.id);
  try {
    await setDoc(doc(db, 'announcements', id), {
      id,
      ...(ann.classId ? { classId: sanitizeId(ann.classId) } : {}),
      ...(ann.classTitle ? { classTitle: ann.classTitle.slice(0, 120) } : {}),
      title: ann.title.trim().slice(0, 140),
      body: ann.body.trim().slice(0, 3000),
      authorId: ann.authorId,
      authorName: ann.authorName.slice(0, 80),
      authorRole: ann.authorRole,
      status: isAdmin ? 'approved' : 'pending',
      ...(isAdmin ? { reviewedBy: ann.authorId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function reviewAnnouncementRecord(
  announcementId: string,
  adminUid: string,
  status: 'approved' | 'rejected',
  adminNote: string
): Promise<void> {
  const id = sanitizeId(announcementId);
  try {
    await updateDoc(doc(db, 'announcements', id), {
      status,
      adminNote: adminNote.trim().slice(0, 600),
      reviewedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncementRecord(announcementId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', sanitizeId(announcementId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${announcementId}`);
  }
}

export async function saveAgendaEventRecord(ev: CalendarEvent): Promise<void> {
  const id = sanitizeId(ev.id);
  try {
    await setDoc(doc(db, 'agendaEvents', id), {
      id,
      title: ev.title.trim().slice(0, 140),
      category: ev.category,
      subject: ev.subject.trim().slice(0, 60),
      ...(ev.classId ? { classId: sanitizeId(ev.classId) } : {}),
      startIso: ev.startIso.slice(0, 40),
      endIso: ev.endIso.slice(0, 40),
      description: ev.description.trim().slice(0, 800),
      createdBy: ev.createdBy,
      createdByName: ev.createdByName.slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `agendaEvents/${id}`);
  }
}

export async function deleteAgendaEventRecord(eventId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'agendaEvents', sanitizeId(eventId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `agendaEvents/${eventId}`);
  }
}

export async function saveClassChatMessage(
  classId: string,
  msg: { id: string; senderId: string; senderName: string; senderRole: UserRole; text: string }
): Promise<void> {
  const cId = sanitizeId(classId);
  const mId = sanitizeId(msg.id);
  try {
    await setDoc(doc(db, 'classes', cId, 'messages', mId), {
      id: mId,
      classId: cId,
      senderId: msg.senderId,
      senderName: msg.senderName.trim().slice(0, 80) || 'Participant',
      senderRole: msg.senderRole,
      text: msg.text.trim().slice(0, 1000),
      sentAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classes/${cId}/messages/${mId}`);
  }
}

export async function deleteClassChatMessage(classId: string, messageId: string): Promise<void> {
  const cId = sanitizeId(classId);
  const mId = sanitizeId(messageId);
  try {
    await deleteDoc(doc(db, 'classes', cId, 'messages', mId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${cId}/messages/${mId}`);
  }
}

export async function recordClassAttendance(
  classId: string,
  profile: UserProfile,
  format: 'video' | 'audio'
): Promise<void> {
  const cId = sanitizeId(classId);
  const dayKey = new Date().toISOString().slice(0, 10);
  const recId = sanitizeId(`${profile.uid}_${dayKey}`);
  try {
    await setDoc(doc(db, 'classes', cId, 'attendance', recId), {
      id: recId,
      classId: cId,
      uid: profile.uid,
      displayName: profile.displayName.trim().slice(0, 80) || 'Participant',
      role: profile.role,
      format,
      joinedAt: serverTimestamp(),
    });
  } catch {
    // Ignore duplicate daily attendance create rejection
  }
}

export async function saveLessonNote(
  uid: string,
  courseId: string,
  content: string
): Promise<void> {
  const cId = sanitizeId(courseId);
  try {
    await setDoc(doc(db, 'users', uid, 'notes', cId), {
      courseId: cId,
      content: content.slice(0, 8000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/notes/${cId}`);
  }
}

export async function loadLessonNote(uid: string, courseId: string): Promise<string> {
  const cId = sanitizeId(courseId);
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'notes', cId));
    if (!snap.exists()) return '';
    return String(snap.data().content || '');
  } catch {
    return '';
  }
}

export async function deleteMyAccountData(user: User): Promise<void> {
  const uid = user.uid;
  try {
    await deleteDoc(doc(db, 'users', uid, 'private', 'contact')).catch(() => {});
    await deleteDoc(doc(db, 'users', uid, 'private', 'profile')).catch(() => {});
    await deleteDoc(doc(db, 'directory', uid)).catch(() => {});
    const notesSnap = await getDocs(collection(db, 'users', uid, 'notes')).catch(() => null);
    if (notesSnap) {
      await Promise.all(notesSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    }
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

export async function updateClassMeetUrl(classId: string, meetUrl: string): Promise<void> {
  const id = sanitizeId(classId);
  try {
    await updateDoc(doc(db, 'classes', id), {
      meetUrl: meetUrl.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classes/${id}`);
  }
}

export function getConversationId(uidA: string, uidB: string): string {
  const sorted = [sanitizeId(uidA), sanitizeId(uidB)].sort();
  return `${sorted[0]}_${sorted[1]}`.slice(0, 128);
}

export async function ensureDirectConversation(
  me: UserProfile,
  other: DirectoryUser
): Promise<DirectConversation> {
  const [first, second] = [me, other].sort((a, b) => a.uid.localeCompare(b.uid));
  const convId = getConversationId(first.uid, second.uid);
  const ref = doc(db, 'conversations', convId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: convId,
        participantIds: Array.isArray(data.participantIds) ? data.participantIds : [first.uid, second.uid],
        participantAId: String(data.participantAId || first.uid),
        participantAName: String(data.participantAName || first.displayName),
        participantARole: (data.participantARole || first.role) as UserRole,
        participantBId: String(data.participantBId || second.uid),
        participantBName: String(data.participantBName || second.displayName),
        participantBRole: (data.participantBRole || second.role) as UserRole,
        meetUrl: typeof data.meetUrl === 'string' && data.meetUrl ? data.meetUrl : undefined,
        lastMessageText: String(data.lastMessageText || ''),
        lastSenderId: String(data.lastSenderId || ''),
        updatedAt: tsToIso(data.updatedAt),
      };
    }

    await setDoc(ref, {
      id: convId,
      participantIds: [first.uid, second.uid],
      participantAId: first.uid,
      participantAName: first.displayName.slice(0, 80) || 'Utilisateur',
      participantARole: first.role,
      participantBId: second.uid,
      participantBName: second.displayName.slice(0, 80) || 'Utilisateur',
      participantBRole: second.role,
      lastMessageText: '',
      lastSenderId: me.uid,
      updatedAt: serverTimestamp(),
    });

    return {
      id: convId,
      participantIds: [first.uid, second.uid],
      participantAId: first.uid,
      participantAName: first.displayName.slice(0, 80) || 'Utilisateur',
      participantARole: first.role,
      participantBId: second.uid,
      participantBName: second.displayName.slice(0, 80) || 'Utilisateur',
      participantBRole: second.role,
      lastMessageText: '',
      lastSenderId: me.uid,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${convId}`);
  }
}

export async function sendDirectMessage(
  convId: string,
  sender: UserProfile,
  text: string,
  attachment?: { url: string; name: string }
): Promise<void> {
  const cId = sanitizeId(convId);
  const mId = sanitizeId(`dm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const trimmed = text.trim().slice(0, 1500);
  if (!trimmed && !attachment?.url) return;

  try {
    await setDoc(doc(db, 'conversations', cId, 'messages', mId), {
      id: mId,
      conversationId: cId,
      senderId: sender.uid,
      senderName: sender.displayName.trim().slice(0, 80) || 'Utilisateur',
      senderRole: sender.role,
      text: trimmed,
      ...(attachment?.url ? { attachmentUrl: attachment.url.slice(0, 500) } : {}),
      ...(attachment?.name ? { attachmentName: attachment.name.slice(0, 160) } : {}),
      sentAt: serverTimestamp(),
    });

    const preview = trimmed || `Fichier : ${attachment?.name || 'Pièce jointe'}`;
    await updateDoc(doc(db, 'conversations', cId), {
      lastMessageText: preview.slice(0, 500),
      lastSenderId: sender.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conversations/${cId}/messages/${mId}`);
  }
}

export async function deleteDirectMessage(convId: string, messageId: string): Promise<void> {
  const cId = sanitizeId(convId);
  const mId = sanitizeId(messageId);
  try {
    await deleteDoc(doc(db, 'conversations', cId, 'messages', mId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `conversations/${cId}/messages/${mId}`);
  }
}

export async function updateConversationMeetUrl(convId: string, meetUrl: string): Promise<void> {
  const cId = sanitizeId(convId);
  try {
    await updateDoc(doc(db, 'conversations', cId), {
      meetUrl: meetUrl.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `conversations/${cId}`);
  }
}

export async function saveAssignmentSolution(
  assignmentId: string,
  payload: {
    text: string;
    attachmentUrl?: string;
    attachmentName?: string;
    published: boolean;
    updatedBy: string;
    updatedByName: string;
  }
): Promise<void> {
  const aId = sanitizeId(assignmentId);
  try {
    await setDoc(doc(db, 'assignments', aId, 'solutions', 'official'), {
      assignmentId: aId,
      text: payload.text.trim().slice(0, 8000),
      ...(payload.attachmentUrl?.trim()
        ? { attachmentUrl: payload.attachmentUrl.trim().slice(0, 500) }
        : {}),
      ...(payload.attachmentName?.trim()
        ? { attachmentName: payload.attachmentName.trim().slice(0, 160) }
        : {}),
      published: Boolean(payload.published),
      updatedBy: payload.updatedBy,
      updatedByName: payload.updatedByName.trim().slice(0, 80) || 'Enseignant',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `assignments/${aId}/solutions/official`);
  }
}

export async function loadAssignmentSolution(
  assignmentId: string
): Promise<AssignmentSolution | null> {
  const aId = sanitizeId(assignmentId);
  try {
    const snap = await getDoc(doc(db, 'assignments', aId, 'solutions', 'official'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      assignmentId: String(data.assignmentId || aId),
      text: String(data.text || ''),
      attachmentUrl: typeof data.attachmentUrl === 'string' ? data.attachmentUrl : undefined,
      attachmentName: typeof data.attachmentName === 'string' ? data.attachmentName : undefined,
      published: Boolean(data.published),
      updatedBy: String(data.updatedBy || ''),
      updatedByName: String(data.updatedByName || 'Enseignant'),
      updatedAt: tsToIso(data.updatedAt),
    };
  } catch {
    return null;
  }
}

