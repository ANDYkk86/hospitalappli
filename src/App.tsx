import {
  Building2,
  Calendar,
  FlaskConical,
  Home,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  Pill,
  RefreshCw,
  Stethoscope,
  Users,
} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {fetchBootstrap, logoutSession, setAuthToken} from './api';
import {AuthScreen} from './components/AuthScreen';
import {PatientWorkspace, type PatientTab} from './components/PatientWorkspace';
import {StaffWorkspace, type StaffTab} from './components/StaffWorkspace';
import type {AuthSession, HospitalDatabase} from './types';

const PATIENT_NAV: {id: PatientTab; label: string; icon: typeof Home}[] = [
  {id: 'home', label: 'Accueil', icon: Home},
  {id: 'services', label: 'Services', icon: Stethoscope},
  {id: 'appointments', label: 'Prendre RDV', icon: Calendar},
  {id: 'exams', label: 'Examens', icon: FlaskConical},
  {id: 'pharmacy', label: 'Pharmacie', icon: Pill},
];

const STAFF_NAV: {id: StaffTab; label: string; icon: typeof LayoutDashboard}[] = [
  {id: 'overview', label: 'Synthèse', icon: LayoutDashboard},
  {id: 'appointments', label: 'Rendez-vous', icon: Calendar},
  {id: 'exams', label: 'Examens', icon: FlaskConical},
  {id: 'patients', label: 'Patients', icon: Users},
  {id: 'pharmacy', label: 'Pharmacie', icon: PackageCheck},
];

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [patientTab, setPatientTab] = useState<PatientTab>('home');
  const [staffTab, setStaffTab] = useState<StaffTab>('overview');

  const [db, setDb] = useState<HospitalDatabase | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [bookingTriggerCount, setBookingTriggerCount] = useState(0);
  const [newPatientTrigger, setNewPatientTrigger] = useState(0);

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchBootstrap();
      setDb(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Erreur de connexion au serveur.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      loadData();
    }
  }, [session, loadData]);

  async function handleLogout() {
    await logoutSession().catch(() => undefined);
    setAuthToken(null);
    setSession(null);
    setDb(null);
    setPatientTab('home');
    setStaffTab('overview');
  }

  if (!session) {
    return (
      <AuthScreen
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setPatientTab('home');
          setStaffTab('overview');
        }}
      />
    );
  }

  const role = session.role;
  const activePatient =
    role === 'patient'
      ? db?.patients.find((p) => p.id === session.patientId) ?? db?.patients[0] ?? null
      : null;

  function handlePrimaryHeaderAction() {
    if (role === 'patient') {
      setBookingTriggerCount((c) => c + 1);
    } else {
      setNewPatientTrigger((c) => c + 1);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: Zone 1 (1-line wordmark) — Zone 2 (5 single-line nav links) — Zone 3 (1 primary CTA) */}
      <header className="sticky top-0 z-30 h-12 md:h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => (role === 'patient' ? setPatientTab('home') : setStaffTab('overview'))}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700 rounded"
          >
            MediKin
          </button>

          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {role === 'patient'
              ? PATIENT_NAV.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPatientTab(item.id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      patientTab === item.id
                        ? 'border-teal-700 text-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))
              : STAFF_NAV.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStaffTab(item.id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      staffTab === item.id
                        ? 'border-teal-700 text-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handlePrimaryHeaderAction}
              disabled={!db}
              className="px-3.5 py-1.5 min-h-[36px] md:min-h-[40px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {role === 'patient' ? 'Prendre RDV' : 'Nouveau patient'}
            </button>
          </div>
        </div>
      </header>

      {/* Session & Logout Bar (below header) */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Building2 className="w-4 h-4 text-teal-800 shrink-0" aria-hidden="true" />
            <span>
              {session.displayName} · {role === 'patient' ? 'Espace Patient' : 'Agent Hospitalier'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-12">
        {loading ? (
          <div className="space-y-6" aria-busy="true" aria-label="Chargement des données hospitalières">
            <div className="h-16 bg-slate-200/70 rounded-2xl animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 h-64 bg-slate-200/70 rounded-2xl animate-pulse" />
              <div className="lg:col-span-5 h-64 bg-slate-200/70 rounded-2xl animate-pulse" />
            </div>
          </div>
        ) : loadError || !db || (role === 'patient' && !activePatient) ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 max-w-lg mx-auto my-8">
            <p className="text-base font-semibold text-slate-900">
              Impossible de charger l’espace hospitalier
            </p>
            <p className="text-sm text-slate-600">{loadError || 'Données indisponibles.'}</p>
            <button
              type="button"
              onClick={loadData}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Réessayer</span>
            </button>
          </div>
        ) : role === 'patient' && activePatient ? (
          <PatientWorkspace
            activeTab={patientTab}
            onNavigate={setPatientTab}
            patient={activePatient}
            services={db.services}
            appointments={db.appointments}
            exams={db.exams}
            products={db.products}
            orders={db.orders}
            bookingTriggerCount={bookingTriggerCount}
            onAppointmentCreated={(apt) =>
              setDb((prev) => (prev ? {...prev, appointments: [apt, ...prev.appointments]} : prev))
            }
            onAppointmentUpdated={(apt) =>
              setDb((prev) =>
                prev
                  ? {
                      ...prev,
                      appointments: prev.appointments.map((a) => (a.id === apt.id ? apt : a)),
                    }
                  : prev
              )
            }
            onExamCreated={(exam) =>
              setDb((prev) => (prev ? {...prev, exams: [exam, ...prev.exams]} : prev))
            }
            onOrderCreated={(order, updatedProducts) =>
              setDb((prev) =>
                prev
                  ? {
                      ...prev,
                      orders: [order, ...prev.orders],
                      products: updatedProducts,
                    }
                  : prev
              )
            }
          />
        ) : (
          <StaffWorkspace
            activeTab={staffTab}
            onNavigate={setStaffTab}
            patients={db.patients}
            appointments={db.appointments}
            exams={db.exams}
            products={db.products}
            orders={db.orders}
            newPatientTrigger={newPatientTrigger}
            onAppointmentUpdated={(apt) =>
              setDb((prev) =>
                prev
                  ? {
                      ...prev,
                      appointments: prev.appointments.map((a) => (a.id === apt.id ? apt : a)),
                    }
                  : prev
              )
            }
            onExamUpdated={(exam) =>
              setDb((prev) =>
                prev ? {...prev, exams: prev.exams.map((e) => (e.id === exam.id ? exam : e))} : prev
              )
            }
            onPatientCreated={(patient) =>
              setDb((prev) => (prev ? {...prev, patients: [patient, ...prev.patients]} : prev))
            }
            onPatientUpdated={(patient) =>
              setDb((prev) =>
                prev
                  ? {...prev, patients: prev.patients.map((p) => (p.id === patient.id ? patient : p))}
                  : prev
              )
            }
            onPatientDeleted={(patientId) =>
              setDb((prev) =>
                prev
                  ? {
                      ...prev,
                      patients: prev.patients.filter((p) => p.id !== patientId),
                      appointments: prev.appointments.filter((a) => a.patientId !== patientId),
                      exams: prev.exams.filter((e) => e.patientId !== patientId),
                      orders: prev.orders.filter((o) => o.patientId !== patientId),
                    }
                  : prev
              )
            }
            onProductCreated={(product) =>
              setDb((prev) => (prev ? {...prev, products: [product, ...prev.products]} : prev))
            }
            onProductUpdated={(product) =>
              setDb((prev) =>
                prev
                  ? {...prev, products: prev.products.map((p) => (p.id === product.id ? product : p))}
                  : prev
              )
            }
            onOrderUpdated={(order, updatedProducts) =>
              setDb((prev) =>
                prev
                  ? {
                      ...prev,
                      orders: prev.orders.map((o) => (o.id === order.id ? order : o)),
                      products: updatedProducts,
                    }
                  : prev
              )
            }
          />
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Tab Bar (< md) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {(role === 'patient' ? PATIENT_NAV : STAFF_NAV).map((item) => {
            const Icon = item.icon;
            const isActive = role === 'patient' ? patientTab === item.id : staffTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  role === 'patient'
                    ? setPatientTab(item.id as PatientTab)
                    : setStaffTab(item.id as StaffTab)
                }
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive ? 'text-teal-800 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-[10px] tracking-tight whitespace-nowrap truncate max-w-[68px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
