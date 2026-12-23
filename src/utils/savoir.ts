import type {
  AdminUserRecord,
  AgendaCategory,
  Assignment,
  CalendarEvent,
  CoarseLocation,
  Course,
  CourseDomain,
  ItSubcategory,
  SessionFormat,
  SkillLevel,
} from '../types/edu';

export interface CourseFilterOptions {
  domain?: 'all' | CourseDomain;
  itSection?: 'all' | ItSubcategory;
  skillLevel?: 'all' | SkillLevel;
  sessionFormat?: 'all' | SessionFormat;
  classId?: 'all' | string;
}

export interface CityCluster {
  key: string;
  city: string;
  district: string;
  lat: number;
  lng: number;
  users: AdminUserRecord[];
}

export function generateAccessCode(prefix = 'SAV'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${prefix}-${suffix}`;
}

export function roundCoarseCoordinate(value: number): number {
  return Math.round(value * 50) / 50;
}

export function buildCoarseLocation(
  city: string,
  district: string,
  rawLat: number,
  rawLng: number
): CoarseLocation {
  return {
    city: city.trim() || 'Non renseignée',
    district: district.trim() || 'Centre',
    lat: roundCoarseCoordinate(rawLat),
    lng: roundCoarseCoordinate(rawLng),
    updatedAt: new Date().toISOString(),
    consentGranted: true,
  };
}

export function groupUsersByCity(users: AdminUserRecord[]): CityCluster[] {
  const map = new Map<string, CityCluster>();
  for (const user of users) {
    const p = user.privateProfile;
    if (
      !p ||
      !p.locationConsent ||
      typeof p.locationLat !== 'number' ||
      typeof p.locationLng !== 'number'
    ) {
      continue;
    }
    const city = p.city || 'Autre';
    const district = p.district || 'Centre';
    const key = `${city.toLowerCase()}__${district.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.users.push(user);
    } else {
      map.set(key, {
        key,
        city,
        district,
        lat: p.locationLat,
        lng: p.locationLng,
        users: [user],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.users.length - a.users.length);
}

export function filterCatalogCourses(courses: Course[], opts: CourseFilterOptions): Course[] {
  return courses.filter((course) => {
    if (opts.classId && opts.classId !== 'all' && course.classId !== opts.classId) return false;
    if (opts.domain && opts.domain !== 'all' && course.domain !== opts.domain) return false;
    if (opts.itSection && opts.itSection !== 'all' && course.itSection !== opts.itSection) {
      return false;
    }
    if (opts.skillLevel && opts.skillLevel !== 'all' && course.skillLevel !== opts.skillLevel) {
      return false;
    }
    if (
      opts.sessionFormat &&
      opts.sessionFormat !== 'all' &&
      course.sessionFormat !== opts.sessionFormat
    ) {
      return false;
    }
    return true;
  });
}

export function searchAdminUsers(users: AdminUserRecord[], query: string): AdminUserRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return users;
  return users.filter((u) => {
    const p = u.privateProfile;
    const fields = [
      u.displayName,
      u.role,
      u.accountStatus,
      p?.email ?? '',
      p?.city ?? '',
      p?.district ?? '',
      p?.profession ?? '',
      p?.maritalStatus ?? '',
      p?.skillLevel ?? '',
      ...(p?.preferredDomains ?? []),
    ];
    return fields.some((f) => f.toLowerCase().includes(q));
  });
}

export function getAgendaCategoryLabel(category: AgendaCategory): string {
  switch (category) {
    case 'course':
      return 'Cours';
    case 'exam':
      return 'Examen';
    case 'homework':
      return 'Devoir';
    case 'tp':
      return 'TP';
    case 'atelier':
      return 'Atelier';
    case 'revision':
      return 'Révision';
    case 'conference':
      return 'Conférence';
  }
}

export function getRoleLabel(role: string): string {
  if (role === 'admin') return 'Administrateur';
  if (role === 'teacher') return 'Enseignant';
  return 'Étudiant';
}

export function scoreAssignmentQuestions(
  assignment: Assignment,
  answers: Record<string, string>
): { scoreOver20: number | null; correctCount: number; autoGradableCount: number } {
  const mcqQuestions = assignment.questions.filter(
    (q) => q.type === 'mcq' && typeof q.correctOptionIndex === 'number' && q.options?.length
  );
  if (mcqQuestions.length === 0) {
    return { scoreOver20: null, correctCount: 0, autoGradableCount: 0 };
  }
  let earned = 0;
  let total = 0;
  let correctCount = 0;
  for (const q of mcqQuestions) {
    total += q.points || 1;
    const expected = q.options?.[q.correctOptionIndex as number];
    if (expected && answers[q.id] === expected) {
      earned += q.points || 1;
      correctCount += 1;
    }
  }
  const scoreOver20 = total > 0 ? Math.round((earned / total) * 20 * 2) / 2 : 0;
  return { scoreOver20, correctCount, autoGradableCount: mcqQuestions.length };
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function formatRemainingSeconds(endsAtIso: string, nowMs: number): string {
  const diff = Math.max(0, Math.floor((new Date(endsAtIso).getTime() - nowMs) / 1000));
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTimeFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date à définir';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[;"\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): string {
  return [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((row) => row.map(escapeCsvCell).join(';')),
  ].join('\n');
}

function formatIcsDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '20261224T120000Z';
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function buildIcsCalendar(events: CalendarEvent[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Savoir//Agenda//FR',
    'CALSCALE:GREGORIAN',
  ];
  for (const ev of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@savoir.app`,
      `DTSTART:${formatIcsDate(ev.startIso)}`,
      `DTEND:${formatIcsDate(ev.endIso)}`,
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `DESCRIPTION:${escapeIcsText(ev.description)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT30M',
      'ACTION:DISPLAY',
      `DESCRIPTION:Rappel Savoir : ${escapeIcsText(ev.title)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
