import { useState, type FormEvent } from 'react';
import { MapPin, ShieldCheck } from 'lucide-react';
import { ASSETS } from '../data/seedData';
import type { CourseDomain, SkillLevel, UserPrivateProfile, UserProfile } from '../types/edu';
import { roundCoarseCoordinate } from '../utils/savoir';

interface RegistrationModalProps {
  profile: UserProfile;
  initialPrivate: UserPrivateProfile | null;
  email: string;
  onSubmit: (
    displayName: string,
    requestedRole: 'student' | 'teacher',
    privateProfile: UserPrivateProfile
  ) => Promise<void>;
}

const ALL_DOMAINS: CourseDomain[] = ['Informatique', 'Mathématiques', 'Physique'];
const LEVELS: SkillLevel[] = ['Débutant', 'Intermédiaire', 'Avancé'];
const MARITAL_OPTIONS = [
  'Célibataire',
  'Marié(e)',
  'En couple / PACS',
  'Divorcé(e)',
  'Veuf / Veuve',
  'Non renseigné',
];

export function RegistrationModal({
  profile,
  initialPrivate,
  email,
  onSubmit,
}: RegistrationModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [requestedRole, setRequestedRole] = useState<'student' | 'teacher'>(
    profile.role === 'teacher' || profile.requestedRole === 'teacher' ? 'teacher' : 'student'
  );
  const [age, setAge] = useState(initialPrivate?.age ? String(initialPrivate.age) : '');
  const [city, setCity] = useState(initialPrivate?.city || '');
  const [district, setDistrict] = useState(initialPrivate?.district || '');
  const [isEmployed, setIsEmployed] = useState(Boolean(initialPrivate?.isEmployed));
  const [profession, setProfession] = useState(initialPrivate?.profession || '');
  const [maritalStatus, setMaritalStatus] = useState(initialPrivate?.maritalStatus || 'Célibataire');
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(
    initialPrivate?.skillLevel || 'Intermédiaire'
  );
  const [preferredDomains, setPreferredDomains] = useState<CourseDomain[]>(
    initialPrivate?.preferredDomains?.length ? initialPrivate.preferredDomains : ['Informatique']
  );
  const [locationConsent, setLocationConsent] = useState(Boolean(initialPrivate?.locationConsent));
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    typeof initialPrivate?.locationLat === 'number' &&
      typeof initialPrivate?.locationLng === 'number'
      ? { lat: initialPrivate.locationLat, lng: initialPrivate.locationLng }
      : null
  );
  const [consentChecked, setConsentChecked] = useState(false);
  const [locLoading, setLocLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleDomain = (domain: CourseDomain) => {
    setPreferredDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setError('La géolocalisation n’est pas disponible sur cet appareil.');
      return;
    }
    setLocLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: roundCoarseCoordinate(pos.coords.latitude),
          lng: roundCoarseCoordinate(pos.coords.longitude),
        });
        setLocationConsent(true);
        setLocLoading(false);
      },
      () => {
        setLocationConsent(false);
        setLocLoading(false);
        setError('Autorisation de position refusée. Vous pouvez continuer sans la partager.');
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim()) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }
    if (!city.trim() || !district.trim()) {
      setError('Veuillez indiquer votre ville et votre quartier.');
      return;
    }
    if (isEmployed && !profession.trim()) {
      setError('Veuillez préciser votre profession.');
      return;
    }
    if (preferredDomains.length === 0) {
      setError('Choisissez au moins un domaine d’étude.');
      return;
    }
    if (!consentChecked) {
      setError('Veuillez accepter le traitement sécurisé de vos données d’inscription.');
      return;
    }

    const parsedAge = age.trim() ? Number(age) : undefined;
    if (parsedAge !== undefined && (!Number.isFinite(parsedAge) || parsedAge < 10 || parsedAge > 120)) {
      setError('L’âge saisi doit être compris entre 10 et 120 ans.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit(displayName.trim(), requestedRole, {
        uid: profile.uid,
        email,
        age: parsedAge,
        city: city.trim(),
        district: district.trim(),
        isEmployed,
        profession: isEmployed ? profession.trim() : 'Sans emploi / Étudiant',
        maritalStatus,
        skillLevel,
        preferredDomains,
        locationConsent,
        locationLat: locationConsent ? coords?.lat : undefined,
        locationLng: locationConsent ? coords?.lng : undefined,
        profileCompleted: true,
        consentAcceptedAt: new Date().toISOString(),
      });
    } catch {
      setError('Impossible d’enregistrer votre inscription pour le moment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <img
            src={ASSETS.logoSavoir}
            alt="Savoir"
            className="h-12 w-12 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-700"
          />
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Finaliser votre inscription Savoir
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Vos informations personnelles restent privées et réservées à vous et à l’administration.
            </p>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="max-h-[75vh] space-y-5 overflow-y-auto p-6">
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Nom complet *
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex. Nadia Koné"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Âge
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Ex. 22"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Ville / Lieu *
              </label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex. Abidjan, Paris, Dakar"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Quartier *
              </label>
              <input
                type="text"
                required
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Ex. Cocody"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Situation matrimoniale
              </label>
              <select
                value={maritalStatus}
                onChange={(e) => setMaritalStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {MARITAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Statut souhaité
              </label>
              <select
                value={requestedRole}
                onChange={(e) =>
                  setRequestedRole(e.target.value === 'teacher' ? 'teacher' : 'student')
                }
                disabled={profile.role === 'admin' || profile.role === 'teacher'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none disabled:opacity-70 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="student">Étudiant</option>
                <option value="teacher">Enseignant (validation admin si nouveau)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={isEmployed}
                onChange={(e) => setIsEmployed(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0369A1] focus:ring-[#0369A1]"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Je travaille actuellement (activité professionnelle)
              </span>
            </label>
            {isEmployed ? (
              <div className="mt-3">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Votre profession *
                </label>
                <input
                  type="text"
                  required
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                  placeholder="Ex. Développeur web, Enseignant, Technicien réseau"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0369A1] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Niveau choisi
              </label>
              <div className="grid grid-cols-3 gap-2">
                {LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSkillLevel(lvl)}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                      skillLevel === lvl
                        ? 'border-[#0369A1] bg-[#0369A1] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                Domaines d’étude *
              </label>
              <div className="flex flex-wrap gap-2">
                {ALL_DOMAINS.map((domain) => {
                  const active = preferredDomains.includes(domain);
                  return (
                    <button
                      key={domain}
                      type="button"
                      onClick={() => toggleDomain(domain)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#0369A1] bg-[#0369A1]/10 text-[#0369A1] dark:text-sky-300'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                      }`}
                    >
                      {domain}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#0369A1] dark:text-sky-400" />
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  Position approximative volontaire (optionnel)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Arrondie au quartier, sans suivi en arrière-plan. Retirable à tout moment.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRequestLocation}
              disabled={locLoading}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {locationConsent && coords
                ? `Activée (${coords.lat}, ${coords.lng})`
                : locLoading
                ? 'Localisation...'
                : 'Partager ma zone'}
            </button>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-sky-50/60 p-4 dark:border-sky-900/50 dark:bg-sky-950/20">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0369A1]"
            />
            <span className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <strong className="inline-flex items-center gap-1 text-slate-900 dark:text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0369A1]" />
                Consentement confidentialité :
              </strong>{' '}
              j’accepte que mes données d’inscription (âge, ville, quartier, profession, situation matrimoniale) soient stockées de façon sécurisée dans mon profil privé Savoir, accessibles uniquement à moi et à l’administrateur.
            </span>
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#0369A1] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#075985] disabled:opacity-60 sm:w-auto"
            >
              {saving ? 'Enregistrement...' : 'Valider mon inscription'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
