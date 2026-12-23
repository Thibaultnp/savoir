import { jsPDF } from 'jspdf';
import type { AdminUserRecord, Submission } from '../types/edu';
import { getRoleLabel } from './savoir';

export function downloadParticipantsPdf(users: AdminUserRecord[]): void {
  const doc = new jsPDF();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Savoir — Registre des inscrits', 14, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(80, 90, 105);
  doc.text(`Généré le ${new Date().toLocaleString('fr-FR')} · ${users.length} inscrits`, 14, 28);

  let y = 38;
  doc.setTextColor(15, 23, 42);
  for (const u of users) {
    if (y > 270) {
      doc.addPage();
      y = 20;
    }
    const p = u.privateProfile;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`${u.displayName} (${getRoleLabel(u.role)})`, 14, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const details = [
      p?.email || 'Email masqué',
      p?.city ? `${p.city}${p.district ? ` / ${p.district}` : ''}` : 'Lieu non renseigné',
      p?.skillLevel || '',
      p?.isEmployed ? p.profession || 'Actif' : 'Étudiant / Sans emploi',
      p?.maritalStatus || '',
    ]
      .filter(Boolean)
      .join(' · ');
    doc.text(details, 14, y);
    y += 8;
  }
  doc.save('savoir-inscrits.pdf');
}

export function downloadGradesSummaryPdf(studentName: string, submissions: Submission[]): void {
  const doc = new jsPDF();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Savoir — Relevé de notes', 14, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`Élève : ${studentName}`, 14, 29);

  let y = 40;
  for (const sub of submissions) {
    if (y > 270) {
      doc.addPage();
      y = 20;
    }
    const note = sub.gradeOver20 !== null ? `${sub.gradeOver20}/20` : 'En attente';
    const selfNote = sub.selfGradeOver20 !== null ? ` (Auto-corr. ${sub.selfGradeOver20}/20)` : '';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`${sub.assignmentId} — ${note}${selfNote}`, 14, y);
    y += 5;
    if (sub.teacherFeedback) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(doc.splitTextToSize(`Retour : ${sub.teacherFeedback}`, 180), 14, y);
      y += 8;
    }
    y += 4;
  }
  doc.save('savoir-releve-notes.pdf');
}

export function downloadCertificatePdf(
  studentName: string,
  gradedSubmissions: Submission[],
  classesCount: number
): void {
  const doc = new jsPDF({ orientation: 'landscape' });

  doc.setDrawColor(3, 105, 161);
  doc.setLineWidth(2.5);
  doc.rect(12, 12, 273, 186);
  doc.setLineWidth(0.6);
  doc.rect(16, 16, 265, 178);

  doc.setTextColor(3, 105, 161);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('PLATEFORME ÉDUCATIVE SAVOIR', 148.5, 42, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(30);
  doc.text('ATTESTATION DE PARCOURS', 148.5, 68, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(71, 85, 105);
  doc.text('Certifie que le participant', 148.5, 88, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  doc.setTextColor(15, 23, 42);
  doc.text(studentName, 148.5, 106, { align: 'center' });

  const scored = gradedSubmissions.filter((s) => typeof s.gradeOver20 === 'number');
  const avg =
    scored.length > 0
      ? (scored.reduce((sum, s) => sum + (s.gradeOver20 ?? 0), 0) / scored.length).toFixed(2)
      : '—';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `a suivi activement ${classesCount} classe(s) et obtenu ${scored.length} évaluation(s) corrigée(s) (moyenne : ${avg}/20).`,
    148.5,
    128,
    { align: 'center' }
  );

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Délivrée le ${new Date().toLocaleDateString('fr-FR')}`, 148.5, 162, {
    align: 'center',
  });
  doc.text('Savoir — Enseignement & collaboration en direct', 148.5, 170, {
    align: 'center',
  });

  doc.save('savoir-attestation.pdf');
}
