import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCsvContent,
  buildIcsCalendar,
  filterCatalogCourses,
  generateAccessCode,
  roundCoarseCoordinate,
  scoreAssignmentQuestions,
  searchAdminUsers,
} from './savoir.ts';

test('generateAccessCode creates unique-format uppercase prefixed code', () => {
  const code = generateAccessCode('SAV');
  assert.match(code, /^SAV-[A-Z0-9]{6}$/);
});

test('roundCoarseCoordinate anonymizes coordinates to ~0.02 grid', () => {
  assert.equal(roundCoarseCoordinate(48.8566), 48.86);
  assert.equal(roundCoarseCoordinate(2.3522), 2.36);
});

test('filterCatalogCourses filters by domain, IT section, level, format, and class', () => {
  const courses = [
    {
      id: 'c1',
      classId: 'cls1',
      title: 'Audit réseau autorisé',
      description: 'Lab local',
      domain: 'Informatique' as const,
      itSection: 'Pentesting' as const,
      skillLevel: 'Intermédiaire' as const,
      sessionFormat: 'video' as const,
      scheduledIso: '2026-12-28T10:00:00Z',
      authorId: 'u1',
      authorName: 'Prof',
      authorRole: 'teacher' as const,
      status: 'scheduled' as const,
    },
    {
      id: 'c2',
      classId: 'cls2',
      title: 'Analyse réelle',
      description: 'Suites et limites',
      domain: 'Mathématiques' as const,
      skillLevel: 'Avancé' as const,
      sessionFormat: 'audio' as const,
      scheduledIso: '2026-12-29T10:00:00Z',
      authorId: 'u1',
      authorName: 'Prof',
      authorRole: 'teacher' as const,
      status: 'scheduled' as const,
    },
  ];
  assert.equal(
    filterCatalogCourses(courses, { domain: 'Informatique', itSection: 'Pentesting' }).length,
    1
  );
  assert.equal(
    filterCatalogCourses(courses, { sessionFormat: 'audio', skillLevel: 'Avancé' }).length,
    1
  );
  assert.equal(filterCatalogCourses(courses, { classId: 'cls1' })[0]?.id, 'c1');
});

test('searchAdminUsers matches display name, email, city, and profession', () => {
  const users = [
    {
      uid: 'u1',
      displayName: 'Amina Koné',
      role: 'student' as const,
      accountStatus: 'approved' as const,
      privateProfile: {
        uid: 'u1',
        email: 'amina@example.org',
        city: 'Abidjan',
        district: 'Cocody',
        isEmployed: true,
        profession: 'Analyste sécurité',
        maritalStatus: 'Célibataire',
        skillLevel: 'Intermédiaire' as const,
        preferredDomains: ['Informatique' as const],
        locationConsent: false,
        profileCompleted: true,
      },
    },
  ];
  assert.equal(searchAdminUsers(users, 'cocody').length, 1);
  assert.equal(searchAdminUsers(users, 'analyste').length, 1);
  assert.equal(searchAdminUsers(users, 'introuvable').length, 0);
});

test('scoreAssignmentQuestions scores MCQ items on /20 accurately', () => {
  const res = scoreAssignmentQuestions(
    {
      id: 'a1',
      classId: 'cls1',
      title: 'Quiz SQL défensif',
      instructions: 'Répondre aux questions',
      kind: 'exam',
      dueIso: '2026-12-30T12:00:00Z',
      durationMinutes: 15,
      maxScore: 20,
      allowSelfCorrection: true,
      teacherId: 't1',
      teacherName: 'Prof',
      status: 'open',
      questions: [
        {
          id: 'q1',
          prompt: 'Quelle méthode prévient une injection SQL ?',
          type: 'mcq',
          options: ['Requêtes préparées', 'Concaténation'],
          correctOptionIndex: 0,
          points: 2,
        },
        {
          id: 'q2',
          prompt: 'Expliquez le moindre privilège',
          type: 'text',
          points: 2,
        },
      ],
    },
    { q1: 'Requêtes préparées', q2: 'Donner uniquement les droits nécessaires.' }
  );
  assert.equal(res.autoGradableCount, 1);
  assert.equal(res.correctCount, 1);
  assert.equal(res.scoreOver20, 20);
});

test('buildCsvContent and buildIcsCalendar produce valid formatted output', () => {
  const csv = buildCsvContent(['Nom', 'Note'], [['Élève; "A"', 18]]);
  assert.equal(csv, 'Nom;Note\n"Élève; ""A""";18');
  const ics = buildIcsCalendar([
    {
      id: 'ev1',
      title: 'Cours live',
      category: 'course',
      subject: 'Informatique',
      startIso: '2026-12-28T10:00:00Z',
      endIso: '2026-12-28T11:00:00Z',
      description: 'Séance audio',
      createdBy: 't1',
      createdByName: 'Prof',
    },
  ]);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Cours live/);
});
