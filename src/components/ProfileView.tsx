import type { User } from 'firebase/auth';
import { deleteUser } from 'firebase/auth';
import { useState } from 'react';
import {
  Award,
  Download,
  LogOut,
  MapPin,
  MapPinOff,
  Monitor,
  Moon,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { deleteMyAccountData } from '../lib/firestoreSync';
import type {
  CourseDomain,
  SkillLevel,
  Submission,
  ThemeMode,
  UserPrivateProfile,
  UserProfile,
} from '../types/edu';
import { downloadCertificatePdf } from '../utils/pdfExport';
import { getRoleLabel, roundCoarseCoordinate } from '../utils/savoir';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  authUser: User;
  profile: UserProfile;
  privateProfile: UserPrivateProfile | null;
  email: string;
  classesCount: number;
  submissions: Submission[];
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  onSaveProfile: (
    displayName: string,
    requestedRole: 'student' | 'teacher',
    privateProfile: UserPrivateProfile
  ) => Promise<void>;
  onSignOut: () => void;
}

const DOMAINS: CourseDomain[] = ['Informatique', 'Mathématiques', 'Physique'];
const LEVELS: SkillLevel[] = ['Débutant', 'Intermédiaire', 'Avancé'];

export function ProfileView({
  authUser,
  profile,
  privateProfile,
  email,
  classesCount,
  submissions,
  themeMode,
  onChangeTheme,
  onSaveProfile,
  onSignOut,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [city, setCity] = useState(privateProfile?.city || '');
  const [district, setDistrict] = useState(privateProfile?.district || '');
  const [age, setAge] = useState(privateProfile?.age ? String(privateProfile.age) : '');
  const [isEmployed, setIsEmployed] = useState(Boolean(privateProfile?.isEmployed));
  const [profession, setProfession] = useState(privateProfile?.profession || '');
  const [maritalStatus, setMaritalStatus] = useState(
    privateProfile?.maritalStatus || 'Non renseigné'
  );
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(
    privateProfile?.skillLevel || 'Intermédiaire'
  );
  const [preferredDomains, setPreferredDomains] = useState<CourseDomain[]>(
    privateProfile?.preferredDomains?.length ? privateProfile.preferredDomains : ['Informatique']
  );
  const [locationConsent, setLocationConsent] = useState(Boolean(privateProfile?.locationConsent));
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    typeof privateProfile?.locationLat === 'number' &&
      typeof privateProfile?.locationLng === 'number'
      ? { lat: privateProfile.locationLat, lng: privateProfile.locationLng }
      : null
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Account deletion confirmation modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const toggleDomain = (d: CourseDomain) => {
    setPreferredDomains((prev) =>
      prev.includes(d) ? prev.filter((item) => item !== d) : [...prev, d]
    );
  };

  const handleEnableLocation = () => {
    if (!navigator.geolocation) {
      setFeedback({ ok: false, text: 'Géolocalisation indisponible sur cet appareil.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: roundCoarseCoordinate(pos.coords.latitude),
          lng: roundCoarseCoordinate(pos.coords.longitude),
        });
        setLocationConsent(true);
        setFeedback({
          ok: true,
          text: 'Position approximative prête. Cliquez sur « Enregistrer » pour valider.',
        });
      },
      () => {
        setFeedback({ ok: false, text: 'Autorisation de localisation refusée.' });
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleDisableLocation = () => {
    setLocationConsent(false);
    setCoords(null);
    setFeedback({
      ok: true,
      text: 'Partage de position retiré. Cliquez sur « Enregistrer » pour appliquer.',
    });
  };

  const handleSave = async () => {
    if (!displayName.trim() || !city.trim() || !district.trim()) {
      setFeedback({ ok: false, text: 'Nom, ville et quartier sont obligatoires.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveProfile(
        displayName.trim(),
        profile.role === 'teacher' || profile.requestedRole === 'teacher' ? 'teacher' : 'student',
        {
          uid: profile.uid,
          email,
          age: age.trim() ? Number(age) : undefined,
          city: city.trim(),
          district: district.trim(),
          isEmployed,
          profession: isEmployed ? profession.trim() : 'Sans emploi / Étudiant',
          maritalStatus,
          skillLevel,
          preferredDomains: preferredDomains.length ? preferredDomains : ['Informatique'],
          locationConsent,
          locationLat: locationConsent ? coords?.lat : undefined,
          locationLng: locationConsent ? coords?.lng : undefined,
          profileCompleted: true,
          consentAcceptedAt: privateProfile?.consentAcceptedAt || new Date().toISOString(),
        }
      );
      setFeedback({ ok: true, text: 'Votre profil sécurisé a été mis à jour.' });
    } catch {
      setFeedback({ ok: false, text: 'Erreur lors de la sauvegarde du profil.' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const payload = { profile, privateProfile, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'savoir-mes-donnees.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER') return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteMyAccountData(authUser);
      try {
        await deleteUser(authUser);
      } catch {
        // Requires recent login — Firestore records are already removed, sign out cleanly
        setFeedback({
          ok: true,
          text: 'Vos données Savoir ont été supprimées. Reconnectez-vous si vous souhaitez aussi supprimer l’identifiant Google Firebase.',
        });
      }
      onSignOut();
    } catch {
      setFeedback({ ok: false, text: 'Impossible de supprimer le compte pour le moment.' });
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const mySubmissions = submissions.filter((s) => s.studentId === profile.uid);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Mon profil & confidentialité
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Rôle actuel : <strong className="text-slate-800 dark:text-slate-200">{getRoleLabel(profile.role)}</strong> · {email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => downloadCertificatePdf(profile.displayName, mySubmissions, classesCount)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Award className="h-4 w-4 text-[#0369A1]" />
            Attestation PDF
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-4 w-4" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
            Déconnexion
          </button>
        </div>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#0369A1] dark:text-sky-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Informations personnelles sécurisées
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Nom complet
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Âge
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Ville
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Quartier
              </label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Situation matrimoniale
              </label>
              <input
                type="text"
                value={maritalStatus}
                onChange={(e) => setMaritalStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Niveau
              </label>
              <select
                value={skillLevel}
                onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={isEmployed}
                onChange={(e) => setIsEmployed(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0369A1]"
              />
              Activité professionnelle en cours
            </label>
            {isEmployed ? (
              <input
                type="text"
                value={profession}
                onChange={(e) => setProfession(e.target.value)}
                placeholder="Votre profession"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            ) : null}
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              Domaines suivis
            </p>
            <div className="flex flex-wrap gap-2">
              {DOMAINS.map((d) => {
                const active = preferredDomains.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDomain(d)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      active
                        ? 'border-[#0369A1] bg-[#0369A1] text-white'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Sauvegarde...' : 'Enregistrer les modifications'}
          </button>
        </section>

        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Apparence
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Clair', icon: Sun },
                  { id: 'dark', label: 'Sombre', icon: Moon },
                  { id: 'system', label: 'Système', icon: Monitor },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTheme(id)}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold transition-colors ${
                    themeMode === id
                      ? 'border-[#0369A1] bg-[#0369A1]/10 text-[#0369A1] dark:text-sky-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-[#0369A1] dark:text-sky-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Localisation approximative
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Partage volontaire arrondi au quartier (ACCESS_COARSE_LOCATION). Aucun suivi en arrière-plan.
            </p>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Statut :{' '}
              {locationConsent && coords
                ? `Partagée (${coords.lat}, ${coords.lng})`
                : 'Non partagée'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEnableLocation}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0369A1] px-3 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
              >
                <MapPin className="h-3.5 w-3.5" />
                Activer
              </button>
              {locationConsent ? (
                <button
                  type="button"
                  onClick={handleDisableLocation}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  <MapPinOff className="h-3.5 w-3.5" />
                  Retirer
                </button>
              ) : null}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/50 p-6 shadow-sm dark:border-rose-900/50 dark:bg-rose-950/20">
            <h2 className="text-base font-semibold text-rose-800 dark:text-rose-300">
              Suppression du compte
            </h2>
            <p className="text-xs text-rose-700/90 dark:text-rose-300/80">
              Supprime définitivement votre profil personnel, vos notes privées et vos coordonnées.
            </p>
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText('');
                setShowDeleteModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer mon compte
            </button>
          </section>
        </div>
      </div>

      {showDeleteModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl dark:border-rose-900 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Confirmer la suppression définitive
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Tapez <strong>SUPPRIMER</strong> ci-dessous pour effacer définitivement vos données personnelles Savoir.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="SUPPRIMER"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER'}
                onClick={handleDeleteAccount}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? 'Suppression...' : 'Supprimer définitivement'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
