# Spécification de sécurité Firestore — Atelier Cours

## 1. Invariants de données
1. **Isolation PII** : L'adresse e-mail d'un utilisateur est stockée uniquement dans `/users/{userId}/private/contact`, lisible uniquement par le propriétaire ou un enseignant vérifié.
2. **Intégrité des rôles (RBAC)** : Un étudiant ne peut jamais créer son profil avec `role: 'teacher'` ni modifier son champ `role`. Seul l'enseignant initial vérifié (`tiboperso08@gmail.com` avec `email_verified == true`) peut créer son profil enseignant ou promouvoir un utilisateur.
3. **Intégrité des devoirs et rendus** : Un rendu (`/submissions/{submissionId}`) ne peut être créé que pour un `assignmentId` existant et avec `studentId == request.auth.uid`, `status == 'submitted'`, et sans note (`gradeOver20`) ni commentaire enseignant pré-rempli.
4. **Séparation des actions de mise à jour** :
   - L'étudiant ne peut modifier que `content`, `attachmentName`, `status` (vers `'submitted'` si `'needs_revision'`) et `updatedAt`.
   - L'enseignant ne peut modifier que `status`, `gradeOver20`, `teacherFeedback`, `teacherId` et `updatedAt`.
5. **Verrouillage d'état terminal** : Une fois qu'un devoir est `closed`, l'étudiant ne peut plus modifier son rendu.
6. **Horodatage serveur** : `createdAt == request.time` à la création et `updatedAt == request.time` à la mise à jour.

## 2. Les 12 charges utiles malveillantes (« Dirty Dozen »)
1. **Auto-promotion enseignant à la création** : `{ uid: "stu1", displayName: "Eve", role: "teacher", createdAt: serverTime }` → `PERMISSION_DENIED`.
2. **Auto-promotion enseignant à la mise à jour** : `update /users/stu1 { role: "teacher" }` → `PERMISSION_DENIED`.
3. **Lecture PII d'un autre étudiant** : `get /users/stu2/private/contact` en tant que `stu1` → `PERMISSION_DENIED`.
4. **Usurpation d'identité sur un rendu** : `create /submissions/sub1 { studentId: "stu2", ... }` en tant que `stu1` → `PERMISSION_DENIED`.
5. **Auto-notation par un étudiant** : `create /submissions/sub1 { status: "graded", gradeOver20: 20, ... }` en tant que `stu1` → `PERMISSION_DENIED`.
6. **Modification de note par un étudiant** : `update /submissions/sub1 { gradeOver20: 20, updatedAt: serverTime }` en tant que `stu1` → `PERMISSION_DENIED`.
7. **Champ fantôme (« Shadow Update »)** : `update /submissions/sub1 { content: "ok", isVerified: true, updatedAt: serverTime }` → `PERMISSION_DENIED`.
8. **Empoisonnement d'ID (>128 car. ou caractères spéciaux)** : `create /courses/bad$id!...` → `PERMISSION_DENIED`.
9. **Création de rendu orphelin** : `create /submissions/sub2 { assignmentId: "missing_id", ... }` → `PERMISSION_DENIED`.
10. **Falsification d'horodatage client** : `create /courses/c1 { createdAt: "2020-01-01" }` → `PERMISSION_DENIED`.
11. **Usurpation d'e-mail non vérifié** : jeton avec `email: "tiboperso08@gmail.com"` mais `email_verified: false` → `PERMISSION_DENIED`.
12. **Écriture d'annotation par un étudiant** : `create /submissions/sub1/annotations/a1` en tant que `stu1` → `PERMISSION_DENIED`.
