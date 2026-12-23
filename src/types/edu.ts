export const ADMIN_EMAIL = 'paulgoliath79@gmail.com';
export const BOOTSTRAPPED_TEACHER_EMAIL = 'tiboperso08@gmail.com';

export type UserRole = 'student' | 'teacher' | 'admin';
export type AccountStatus = 'approved' | 'pending' | 'suspended';

export type NavView =
  | 'dashboard'
  | 'courses'
  | 'live'
  | 'messages'
  | 'assignments'
  | 'announcements'
  | 'agenda'
  | 'profile'
  | 'admin';

export type ThemeMode = 'light' | 'dark' | 'system';

export type CourseDomain = 'Informatique' | 'Mathématiques' | 'Physique';
export type ItSubcategory = 'Pentesting' | 'Programmation' | 'Hacking éthique' | 'Autres';
export type SkillLevel = 'Débutant' | 'Intermédiaire' | 'Avancé';
export type SessionFormat = 'video' | 'audio';

export type AgendaCategory =
  | 'course'
  | 'exam'
  | 'homework'
  | 'tp'
  | 'atelier'
  | 'revision'
  | 'conference';

export interface CoarseLocation {
  city: string;
  district: string;
  lat: number;
  lng: number;
  updatedAt: string;
  consentGranted: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  requestedRole?: 'student' | 'teacher';
  accountStatus: AccountStatus;
  photoUrl?: string;
  createdAt?: string;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  age?: number;
  city: string;
  district: string;
  isEmployed: boolean;
  profession: string;
  maritalStatus: string;
  skillLevel: SkillLevel;
  preferredDomains: CourseDomain[];
  locationConsent: boolean;
  locationLat?: number;
  locationLng?: number;
  profileCompleted: boolean;
  consentAcceptedAt?: string;
  updatedAt?: string;
}

export interface AdminUserRecord extends UserProfile {
  privateProfile: UserPrivateProfile | null;
}

export interface ClassGroup {
  id: string;
  title: string;
  description: string;
  domain: CourseDomain;
  itSection?: ItSubcategory;
  skillLevel: SkillLevel;
  format: SessionFormat;
  accessCode: string;
  meetUrl?: string;
  creatorId: string;
  creatorName: string;
  creatorRole: UserRole;
  scheduledIso: string;
  status: 'scheduled' | 'live' | 'closed';
  createdAt?: string;
  updatedAt?: string;
}

export interface ClassMember {
  uid: string;
  displayName: string;
  role: UserRole;
  joinedAt?: string;
}

export interface CourseLesson {
  id: string;
  title: string;
  content: string;
  formulaLatex?: string;
  codeLanguage?: string;
  codeContent?: string;
  resourceUrl?: string;
  durationMinutes: number;
  authorId: string;
  createdAt?: string;
}

export interface Course {
  id: string;
  classId: string;
  title: string;
  description: string;
  domain: CourseDomain;
  itSection?: ItSubcategory;
  skillLevel: SkillLevel;
  sessionFormat: SessionFormat;
  scheduledIso: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  status: 'scheduled' | 'completed';
  createdAt?: string;
  updatedAt?: string;
}

export interface AssignmentQuestion {
  id: string;
  prompt: string;
  type: 'mcq' | 'text';
  options?: string[];
  correctOptionIndex?: number;
  points: number;
}

export interface Assignment {
  id: string;
  classId: string;
  courseId?: string;
  title: string;
  instructions: string;
  kind: 'homework' | 'exam';
  dueIso: string;
  durationMinutes: number;
  maxScore: number;
  questions: AssignmentQuestion[];
  allowSelfCorrection: boolean;
  teacherId: string;
  teacherName: string;
  status: 'open' | 'closed';
  createdAt?: string;
  updatedAt?: string;
}

export type SubmissionStatus = 'submitted' | 'self_corrected' | 'needs_revision' | 'graded';

export interface Submission {
  id: string;
  assignmentId: string;
  classId: string;
  studentId: string;
  studentName: string;
  content: string;
  answers: Record<string, string>;
  attachmentUrl?: string;
  attachmentName?: string;
  status: SubmissionStatus;
  selfGradeOver20: number | null;
  selfCorrectionNotes: string;
  gradeOver20: number | null;
  teacherFeedback: string;
  teacherId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GradeClaim {
  id: string;
  submissionId: string;
  assignmentId: string;
  assignmentTitle: string;
  classId: string;
  studentId: string;
  studentName: string;
  currentGradeOver20: number | null;
  reason: string;
  status: 'pending' | 'accepted' | 'rejected';
  teacherResponse: string;
  reviewedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Announcement {
  id: string;
  classId?: string;
  classTitle?: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  reviewedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  category: AgendaCategory;
  subject: string;
  classId?: string;
  startIso: string;
  endIso: string;
  description: string;
  createdBy: string;
  createdByName: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RoomUser {
  id: string;
  name: string;
  role: UserRole;
  avatar: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  joinedAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  sentAt: string;
}

export interface BoardStroke {
  id: string;
  color: string;
  width: number;
  tool: 'pen' | 'highlighter' | 'eraser';
  points: { x: number; y: number }[];
  authorId: string;
}

export interface LiveQuestion {
  id: string;
  prompt: string;
  type: 'mcq' | 'text';
  options?: string[];
  correctOptionIndex?: number;
}

export interface LiveResponse {
  studentId: string;
  studentName: string;
  answers: Record<string, string>;
  submittedAt: string;
}

export interface LiveHomeworkState {
  id: string;
  title: string;
  subject: string;
  instructions: string;
  questions: LiveQuestion[];
  startedAt: string;
  endsAt: string;
  status: 'live' | 'ended';
  createdBy: string;
  responses: LiveResponse[];
}

export interface AttendanceRecord {
  id: string;
  classId: string;
  uid: string;
  displayName: string;
  role: UserRole;
  format: SessionFormat;
  joinedAt: string;
}

export interface LessonNote {
  courseId: string;
  content: string;
  updatedAt: string;
}

export interface PersistentChatMessage {
  id: string;
  classId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  sentAt: string;
}

export interface DirectoryUser {
  uid: string;
  displayName: string;
  role: UserRole;
  photoUrl?: string;
  updatedAt?: string;
}

export interface DirectConversation {
  id: string;
  participantIds: string[];
  participantAId: string;
  participantAName: string;
  participantARole: UserRole;
  participantBId: string;
  participantBName: string;
  participantBRole: UserRole;
  meetUrl?: string;
  lastMessageText: string;
  lastSenderId: string;
  updatedAt: string;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  sentAt: string;
}

export interface AssignmentSolution {
  assignmentId: string;
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  published: boolean;
  updatedBy: string;
  updatedByName: string;
  updatedAt: string;
}

