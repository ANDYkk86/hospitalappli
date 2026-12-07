import {Building2, KeyRound, ShieldCheck, UserCheck} from 'lucide-react';
import {useEffect, useState} from 'react';
import {claimAgentCode, claimPatientCode, fetchAuthStatus, loginWithCode, setAuthToken} from '../api';
import type {AuthSession, AuthStatusResponse, UserRole} from '../types';

interface AuthScreenProps {
  onAuthenticated: (session: AuthSession) => void;
}

export function AuthScreen({onAuthenticated}: AuthScreenProps) {
  const [role, setRole] = useState<UserRole>('patient');
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [heroFailed, setHeroFailed] = useState(false);

  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [agentName, setAgentName] = useState('Dr. Claire Moreau');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (!active) return;
        setStatus(res);
        if (res.patients.length > 0) {
          setSelectedPatientId(res.patients[0].id);
        }
      })
      .catch(() => {
        if (active) setError('Impossible de joindre le serveur MediKin.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedPatient = status?.patients.find((p) => p.id === selectedPatientId) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length < 4) {
      setError('Le code d’accès doit comporter au moins 4 caractères.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let session: AuthSession;
      if (role === 'patient') {
        if (!selectedPatient) {
          throw new Error('Veuillez sélectionner votre dossier patient.');
        }
        if (!selectedPatient.hasAccessCode) {
          session = await claimPatientCode({
            patientId: selectedPatient.id,
            code: code.trim(),
          });
        } else {
          session = await loginWithCode({
            role: 'patient',
            patientId: selectedPatient.id,
            code: code.trim(),
          });
        }
      } else {
        if (!status?.agentCodeConfigured) {
          session = await claimAgentCode({
            code: code.trim(),
            displayName: agentName.trim() || 'Agent Hospitalier',
          });
        } else {
          session = await loginWithCode({
            role: 'staff',
            code: code.trim(),
            displayName: agentName.trim() || 'Agent Hospitalier',
          });
        }
      }

      setAuthToken(session.token);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de connexion.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900">MediKin</span>
        <span className="text-xs text-slate-500">Portail sécurisé de l’établissement</span>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left visual & context column */}
          <section className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[260px] lg:min-h-[480px] flex flex-col justify-end">
            {!heroFailed ? (
              <img
                src="/src/assets/images/medikin_hospital_hero_1796642261274.jpg"
                alt="Centre Hospitalier MediKin"
                referrerPolicy="no-referrer"
                onError={() => setHeroFailed(true)}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-teal-900 via-slate-800 to-slate-900" />
            )}
            <div
              className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent"
              aria-hidden="true"
            />
            <div className="relative z-10 p-6 sm:p-8 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-200">
                <Building2 className="w-4 h-4" aria-hidden="true" />
                <span>Centre Hospitalier MediKin · Accès Patient & Personnel</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-white leading-tight [text-wrap:balance]">
                Connexion par code d’accès personnel
              </h1>
              <p className="text-sm text-slate-200 leading-relaxed max-w-md">
                Accédez à vos rendez-vous, résultats d’examens et commandes pharmacie, ou gérez l’activité clinique depuis votre espace agent.
              </p>
            </div>
          </section>

          {/* Right login form card */}
          <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 flex flex-col justify-center">
            {loading ? (
              <div className="space-y-4" aria-busy="true">
                <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
                <div className="h-12 bg-slate-100 rounded-xl animate-pulse" />
                <div className="h-12 bg-slate-100 rounded-xl animate-pulse" />
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-1">
                  <h2 className="text-xl font-semibold text-slate-900">Ouvrir une session</h2>
                  <p className="text-xs text-slate-500">
                    Choisissez votre profil puis saisissez votre code d’accès.
                  </p>
                </div>

                {/* Role Switch */}
                <div
                  role="tablist"
                  aria-label="Profil de connexion"
                  className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={role === 'patient'}
                    onClick={() => {
                      setRole('patient');
                      setCode('');
                      setError('');
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      role === 'patient' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <UserCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Patient</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={role === 'staff'}
                    onClick={() => {
                      setRole('staff');
                      setCode('');
                      setError('');
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      role === 'staff' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Agent hospitalier</span>
                  </button>
                </div>

                {role === 'patient' ? (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="login-patient" className="block text-xs font-semibold text-slate-700">
                        Dossier patient
                      </label>
                      <select
                        id="login-patient"
                        value={selectedPatientId}
                        onChange={(e) => {
                          setSelectedPatientId(e.target.value);
                          setCode('');
                          setError('');
                        }}
                        className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
                      >
                        {status?.patients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} · {p.dossierNumber}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="login-patient-code" className="block text-xs font-semibold text-slate-700">
                        {selectedPatient && !selectedPatient.hasAccessCode
                          ? 'Première connexion : créez votre code personnel'
                          : 'Code d’accès personnel'}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="login-patient-code"
                          type="password"
                          inputMode="numeric"
                          autoComplete="current-password"
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                          placeholder={
                            selectedPatient && !selectedPatient.hasAccessCode
                              ? 'Choisissez un code (ex. 4 à 8 chiffres)'
                              : 'Entrez votre code confidentiel'
                          }
                          required
                          className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-mono-num"
                        />
                      </div>
                      {selectedPatient && !selectedPatient.hasAccessCode && (
                        <p className="text-xs text-slate-500">
                          Aucun code n’est encore actif pour ce dossier. Le code saisi sera enregistré pour vos prochaines connexions.
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="login-agent-name" className="block text-xs font-semibold text-slate-700">
                        Nom de l’agent / praticien
                      </label>
                      <input
                        id="login-agent-name"
                        type="text"
                        value={agentName}
                        onChange={(e) => setAgentName(e.target.value)}
                        placeholder="Ex. Dr. Claire Moreau"
                        className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="login-agent-code" className="block text-xs font-semibold text-slate-700">
                        {status?.agentCodeConfigured
                          ? 'Code d’accès Agent'
                          : 'Initialiser le code d’accès Agent'}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="login-agent-code"
                          type="password"
                          autoComplete="current-password"
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                          placeholder={
                            status?.agentCodeConfigured
                              ? 'Saisissez le code agent de l’établissement'
                              : 'Définissez le code agent (4 caractères min.)'
                          }
                          required
                          className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-mono-num"
                        />
                      </div>
                      {!status?.agentCodeConfigured && (
                        <p className="text-xs text-slate-500">
                          Premier lancement : définissez le code de sécurité qui protégera l’espace du personnel hospitalier.
                        </p>
                      )}
                    </div>
                  </>
                )}

                {error && (
                  <p role="alert" className="text-xs font-medium text-rose-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {submitting
                    ? 'Vérification...'
                    : role === 'patient'
                      ? selectedPatient && !selectedPatient.hasAccessCode
                        ? 'Activer mon code et entrer'
                        : 'Se connecter (Patient)'
                      : status?.agentCodeConfigured
                        ? 'Se connecter (Agent)'
                        : 'Initialiser et entrer (Agent)'}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
