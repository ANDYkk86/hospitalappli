import {
  ArrowRight,
  CalendarPlus,
  Clock,
  FlaskConical,
  MapPin,
  Minus,
  Phone,
  Pill,
  Plus,
  Search,
  ShoppingBag,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {createAppointment, createExamRequest, createPharmacyOrder, updateAppointment} from '../api';
import type {
  Appointment,
  ExamCategory,
  ExamPriority,
  ExamRequest,
  MedicalService,
  Patient,
  PharmacyCategory,
  PharmacyOrder,
  PharmacyProduct,
} from '../types';
import {SheetModal} from './SheetModal';
import {StatusText} from './StatusText';

export type PatientTab = 'home' | 'services' | 'appointments' | 'exams' | 'pharmacy';

interface PatientWorkspaceProps {
  activeTab: PatientTab;
  onNavigate: (tab: PatientTab) => void;
  patient: Patient;
  services: MedicalService[];
  appointments: Appointment[];
  exams: ExamRequest[];
  products: PharmacyProduct[];
  orders: PharmacyOrder[];
  onAppointmentCreated: (apt: Appointment) => void;
  onAppointmentUpdated: (apt: Appointment) => void;
  onExamCreated: (exam: ExamRequest) => void;
  onOrderCreated: (order: PharmacyOrder, updatedProducts: PharmacyProduct[]) => void;
  bookingTriggerCount: number;
}

const TIME_SLOTS = ['08:30', '09:30', '10:30', '11:30', '14:00', '15:15', '16:30', '17:30'];

const EXAM_PRESETS: {label: string; category: ExamCategory}[] = [
  {label: 'Bilan sanguin complet (NFS + Ionogramme)', category: 'Biologie'},
  {label: 'Dosage Glycémie & Hémoglobine glyquée', category: 'Biologie'},
  {label: 'IRM Cérébrale ou Lombaire', category: 'Imagerie'},
  {label: 'Échographie abdominale & pelvienne', category: 'Imagerie'},
  {label: 'Radiographie thoracique numérique', category: 'Imagerie'},
  {label: 'Électrocardiogramme (ECG) de repos', category: 'Cardiologie'},
];

function formatPrice(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} €`;
}

function formatDateFr(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function PatientWorkspace({
  activeTab,
  onNavigate,
  patient,
  services,
  appointments,
  exams,
  products,
  orders,
  onAppointmentCreated,
  onAppointmentUpdated,
  onExamCreated,
  onOrderCreated,
  bookingTriggerCount,
}: PatientWorkspaceProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [pharmaImgFailed, setPharmaImgFailed] = useState(false);
  const [failedDoctorImgs, setFailedDoctorImgs] = useState<Record<string, boolean>>({});
  const [failedProductImgs, setFailedProductImgs] = useState<Record<string, boolean>>({});

  // Services filtering
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState<'Tous' | 'Ouvert' | 'Sur rendez-vous' | 'Urgences 24/7'>('Tous');

  // Appointments & inline booking form
  const [aptSegment, setAptSegment] = useState<'upcoming' | 'history'>('upcoming');
  const [bookingServiceId, setBookingServiceId] = useState(services[0]?.id ?? 'srv-cardio');
  const [bookingDate, setBookingDate] = useState('2026-12-12');
  const [bookingTime, setBookingTime] = useState('09:30');
  const [bookingReason, setBookingReason] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  // Exams request modal & detail
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [examType, setExamType] = useState(EXAM_PRESETS[0].label);
  const [examCategory, setExamCategory] = useState<ExamCategory>('Biologie');
  const [examDate, setExamDate] = useState('2026-12-11');
  const [examPriority, setExamPriority] = useState<ExamPriority>('Standard');
  const [examNote, setExamNote] = useState('');
  const [examError, setExamError] = useState('');
  const [examSubmitting, setExamSubmitting] = useState(false);
  const [selectedExamResult, setSelectedExamResult] = useState<ExamRequest | null>(null);

  // Pharmacy cart & filters
  const [pharmaSearch, setPharmaSearch] = useState('');
  const [pharmaCategory, setPharmaCategory] = useState<'Toutes' | PharmacyCategory>('Toutes');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [prescriptionCode, setPrescriptionCode] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'Retrait au comptoir' | 'Livraison en chambre'>('Retrait au comptoir');
  const [roomOrNote, setRoomOrNote] = useState('');
  const [orderError, setOrderError] = useState('');
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  useEffect(() => {
    if (bookingTriggerCount > 0) {
      setBookingError('');
      onNavigate('appointments');
    }
  }, [bookingTriggerCount, onNavigate]);

  const patientAppointments = useMemo(
    () => appointments.filter((a) => a.patientId === patient.id),
    [appointments, patient.id]
  );

  const upcomingAppointments = useMemo(
    () => patientAppointments.filter((a) => a.status === 'En attente' || a.status === 'Confirmé'),
    [patientAppointments]
  );

  const historyAppointments = useMemo(
    () => patientAppointments.filter((a) => a.status === 'Terminé' || a.status === 'Annulé'),
    [patientAppointments]
  );

  const patientExams = useMemo(
    () => exams.filter((e) => e.patientId === patient.id),
    [exams, patient.id]
  );

  const patientOrders = useMemo(
    () => orders.filter((o) => o.patientId === patient.id),
    [orders, patient.id]
  );

  const nextAppointment = upcomingAppointments[0] ?? null;

  const selectedBookingService = useMemo(
    () => services.find((s) => s.id === bookingServiceId) ?? services[0],
    [services, bookingServiceId]
  );

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((s) => {
      const matchesStatus = serviceFilter === 'Tous' || s.status === serviceFilter;
      const matchesText =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q) ||
        s.leadDoctor.toLowerCase().includes(q);
      return matchesStatus && matchesText;
    });
  }, [services, serviceFilter, serviceSearch]);

  const filteredProducts = useMemo(() => {
    const q = pharmaSearch.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = pharmaCategory === 'Toutes' || p.category === pharmaCategory;
      const matchesText =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.molecule.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCat && matchesText;
    });
  }, [products, pharmaCategory, pharmaSearch]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => {
        const product = products.find((p) => p.id === productId);
        return product ? {product, quantity} : null;
      })
      .filter((item): item is {product: PharmacyProduct; quantity: number} => item !== null);
  }, [cart, products]);

  const cartCount = useMemo(() => cartItems.reduce((sum, item) => sum + item.quantity, 0), [cartItems]);
  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.product.unitPrice * item.quantity, 0),
    [cartItems]
  );
  const cartNeedsPrescription = useMemo(
    () => cartItems.some((item) => item.product.requiresPrescription),
    [cartItems]
  );

  function showBanner(message: string) {
    setFeedbackBanner(message);
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev === message ? null : prev));
    }, 4500);
  }

  function openBookingForService(serviceId?: string) {
    setBookingServiceId(serviceId || services[0]?.id || 'srv-cardio');
    setBookingError('');
    onNavigate('appointments');
  }

  async function handleSubmitAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingReason.trim()) {
      setBookingError('Veuillez préciser le motif de votre consultation.');
      return;
    }
    setBookingSubmitting(true);
    setBookingError('');
    try {
      const created = await createAppointment({
        patientId: patient.id,
        serviceId: bookingServiceId,
        date: bookingDate,
        time: bookingTime,
        reason: bookingReason.trim(),
      });
      onAppointmentCreated(created);
      setBookingReason('');
      setAptSegment('upcoming');
      showBanner(`Rendez-vous demandé pour le ${formatDateFr(created.date)} à ${created.time}.`);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Erreur lors de la prise de rendez-vous.');
    } finally {
      setBookingSubmitting(false);
    }
  }

  async function handleCancelAppointment(apt: Appointment) {
    try {
      const updated = await updateAppointment(apt.id, {status: 'Annulé'});
      onAppointmentUpdated(updated);
      showBanner(`Rendez-vous du ${formatDateFr(apt.date)} annulé.`);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Impossible d’annuler ce rendez-vous.');
    }
  }

  async function handleSubmitExam(e: React.FormEvent) {
    e.preventDefault();
    if (!examType.trim()) {
      setExamError('Veuillez sélectionner ou indiquer le type d’examen.');
      return;
    }
    setExamSubmitting(true);
    setExamError('');
    try {
      const created = await createExamRequest({
        patientId: patient.id,
        examType: examType.trim(),
        category: examCategory,
        requestedDate: examDate,
        priority: examPriority,
        clinicalNote: examNote.trim() || 'Demande enregistrée depuis l’application patient.',
      });
      onExamCreated(created);
      setExamModalOpen(false);
      setExamNote('');
      showBanner(`Demande d’examen « ${created.examType} » transmise au plateau technique.`);
      onNavigate('exams');
    } catch (err) {
      setExamError(err instanceof Error ? err.message : 'Erreur lors de la demande d’examen.');
    } finally {
      setExamSubmitting(false);
    }
  }

  function adjustCart(product: PharmacyProduct, delta: number) {
    setCart((prev) => {
      const current = prev[product.id] || 0;
      const next = Math.max(0, Math.min(product.stock, current + delta));
      if (next === 0) {
        const copy = {...prev};
        delete copy[product.id];
        return copy;
      }
      return {...prev, [product.id]: next};
    });
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (cartItems.length === 0) return;
    if (cartNeedsPrescription && !prescriptionCode.trim()) {
      setOrderError('Un numéro d’ordonnance est requis pour certains produits sélectionnés.');
      return;
    }
    setOrderSubmitting(true);
    setOrderError('');
    try {
      const res = await createPharmacyOrder({
        patientId: patient.id,
        items: cartItems.map((i) => ({productId: i.product.id, quantity: i.quantity})),
        prescriptionCode: prescriptionCode.trim() || undefined,
        deliveryMode,
        roomOrNote: roomOrNote.trim() || undefined,
      });
      onOrderCreated(res.order, res.products);
      setCart({});
      setPrescriptionCode('');
      setRoomOrNote('');
      setCartOpen(false);
      showBanner(`Commande pharmacie enregistrée (${formatPrice(res.order.totalAmount)}).`);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Erreur lors de la commande.');
    } finally {
      setOrderSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Patient summary header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Dossier patient · <span className="font-mono-num text-slate-700">{patient.dossierNumber}</span> · Groupe{' '}
            {patient.bloodGroup}
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight mt-0.5">
            Bonjour, {patient.fullName}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => openBookingForService()}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Prendre rendez-vous</span>
        </button>
      </div>

      {feedbackBanner && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-teal-900 flex items-center justify-between gap-4"
        >
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {/* TAB 1: ACCUEIL */}
      {activeTab === 'home' && (
        <div className="space-y-8">
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 min-h-[260px] flex flex-col justify-end">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/medikin_hospital_hero_1796642261274.jpg"
                  alt="Hall d’accueil moderne de l’hôpital MediKin"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-teal-900 via-slate-800 to-slate-900" />
              )}
              <div
                className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent"
                aria-hidden="true"
              />
              <div className="relative z-10 p-6 sm:p-8 space-y-3">
                <p className="text-xs font-medium text-teal-200">
                  Centre Hospitalier MediKin · Accueil & Soins Coordonnés
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold text-white leading-tight [text-wrap:balance] max-w-xl">
                  Vos rendez-vous, examens et pharmacie hospitalière au même endroit
                </h2>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openBookingForService()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    <span>Prendre rendez-vous</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamModalOpen(true)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <FlaskConical className="w-4 h-4" />
                    <span>Demander un examen</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">Prochain rendez-vous</h2>
                  {nextAppointment && <StatusText status={nextAppointment.status} />}
                </div>
                {nextAppointment ? (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <p className="text-lg font-semibold text-slate-900">{nextAppointment.serviceName}</p>
                    <p className="text-sm text-slate-600">{nextAppointment.doctorName}</p>
                    <p className="text-sm text-slate-700 font-mono-num">
                      {formatDateFr(nextAppointment.date)} · {nextAppointment.time} · {nextAppointment.room}
                    </p>
                    <p className="text-xs text-slate-500 pt-1">{nextAppointment.reason}</p>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <p className="text-sm text-slate-600">
                      Aucun rendez-vous actif n’est programmé pour votre dossier.
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onNavigate('services')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition-colors"
                >
                  <span className="block text-xs text-slate-500">Explorer</span>
                  <span className="block text-sm font-semibold text-slate-900 mt-0.5">
                    {services.length} services médicaux
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('pharmacy')}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition-colors"
                >
                  <span className="block text-xs text-slate-500">Pharmacie</span>
                  <span className="block text-sm font-semibold text-slate-900 mt-0.5">
                    {patientOrders.length} commande{patientOrders.length > 1 ? 's' : ''}
                  </span>
                </button>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Suivi biologique & imagerie</p>
                <h3 className="text-lg font-semibold text-slate-900 mt-1">
                  {patientExams.length} examen{patientExams.length > 1 ? 's' : ''} au dossier
                </h3>
                <p className="text-sm text-slate-600 mt-2">
                  Consultez vos comptes-rendus disponibles ou déposez une nouvelle demande d’analyse.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="min-h-[44px] inline-flex items-center justify-between text-sm font-semibold text-teal-800 hover:text-teal-700"
              >
                <span>Accéder aux examens</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Pharmacie hospitalière</p>
                <h3 className="text-lg font-semibold text-slate-900 mt-1">Commandes & ordonnances</h3>
                <p className="text-sm text-slate-600 mt-2">
                  Vérifiez la disponibilité des traitements en temps réel et préparez votre retrait.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pharmacy')}
                className="min-h-[44px] inline-flex items-center justify-between text-sm font-semibold text-teal-800 hover:text-teal-700"
              >
                <span>Ouvrir la pharmacie</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Informations médicales</p>
                <h3 className="text-lg font-semibold text-slate-900 mt-1">Allergies & repères</h3>
                <p className="text-sm text-slate-600 mt-2">
                  Allergies signalées : <strong className="font-semibold text-slate-900">{patient.allergies}</strong>
                </p>
                <p className="text-xs text-slate-500 mt-1">{patient.notes}</p>
              </div>
              <span className="text-xs text-slate-500 font-mono-num">
                Dernière visite : {formatDateFr(patient.lastVisit)}
              </span>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: SERVICES MEDICAUX */}
      {activeTab === 'services' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="Rechercher un service, un pôle ou un médecin..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
              {(['Tous', 'Ouvert', 'Sur rendez-vous', 'Urgences 24/7'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setServiceFilter(tab)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    serviceFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {filteredServices.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">Aucun service médical ne correspond à votre recherche.</p>
              <button
                type="button"
                onClick={() => {
                  setServiceSearch('');
                  setServiceFilter('Tous');
                }}
                className="text-xs font-semibold text-teal-800 hover:underline"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredServices.map((srv) => (
                <article
                  key={srv.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          {srv.department} · {srv.building}
                        </p>
                        <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{srv.name}</h2>
                      </div>
                      <StatusText status={srv.status} />
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{srv.description}</p>

                    <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                      {srv.doctorImage && !failedDoctorImgs[srv.id] ? (
                        <img
                          src={srv.doctorImage}
                          alt={srv.leadDoctor}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedDoctorImgs((prev) => ({...prev, [srv.id]: true}))}
                          className="w-11 h-11 rounded-xl object-cover shrink-0 border border-slate-200"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center shrink-0">
                          <Stethoscope className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{srv.leadDoctor}</p>
                        <p className="text-xs text-slate-500 truncate">{srv.leadDoctorTitle}</p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        {srv.floor}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        {srv.hours}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        {srv.phoneExt}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openBookingForService(srv.id)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      Prendre RDV ({srv.availableSlotsCount} créneaux)
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PRENDRE RENDEZ-VOUS (FORMULAIRE DIRECT + MES RENDEZ-VOUS) */}
      {activeTab === 'appointments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column: Direct booking form */}
          <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="space-y-1 pb-3 border-b border-slate-100">
              <h2 className="text-lg font-semibold text-slate-900">Prendre un rendez-vous</h2>
              <p className="text-xs text-slate-500">
                Choisissez un service, votre date et un créneau horaire disponible.
              </p>
            </div>

            <form onSubmit={handleSubmitAppointment} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="inline-apt-service" className="block text-xs font-semibold text-slate-700">
                  Service médical
                </label>
                <select
                  id="inline-apt-service"
                  value={bookingServiceId}
                  onChange={(e) => setBookingServiceId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.leadDoctor}
                    </option>
                  ))}
                </select>
                {selectedBookingService && (
                  <p className="text-xs text-slate-500">
                    {selectedBookingService.building} · {selectedBookingService.floor} · Attente estimée{' '}
                    <span className="font-mono-num">{selectedBookingService.waitTimeMinutes} min</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="inline-apt-date" className="block text-xs font-semibold text-slate-700">
                  Date souhaitée
                </label>
                <input
                  id="inline-apt-date"
                  type="date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-mono-num"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">Créneau horaire</span>
                <div className="grid grid-cols-4 gap-2">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setBookingTime(slot)}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-semibold font-mono-num transition-colors ${
                        bookingTime === slot
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="inline-apt-reason" className="block text-xs font-semibold text-slate-700">
                  Motif de la consultation
                </label>
                <textarea
                  id="inline-apt-reason"
                  rows={3}
                  value={bookingReason}
                  onChange={(e) => setBookingReason(e.target.value)}
                  placeholder="Décrivez brièvement vos symptômes ou l’objet de la visite..."
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400"
                />
              </div>

              {bookingError && <p className="text-xs font-medium text-rose-700">{bookingError}</p>}

              <button
                type="submit"
                disabled={bookingSubmitting}
                className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {bookingSubmitting ? 'Enregistrement...' : 'Confirmer la demande de RDV'}
              </button>
            </form>
          </section>

          {/* Right column: Patient appointments list */}
          <section className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Mes rendez-vous</h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAptSegment('upcoming')}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    aptSegment === 'upcoming' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  À venir ({upcomingAppointments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAptSegment('history')}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    aptSegment === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Historique ({historyAppointments.length})
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {(aptSegment === 'upcoming' ? upcomingAppointments : historyAppointments).length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm text-slate-600">
                    {aptSegment === 'upcoming'
                      ? 'Vous n’avez aucun rendez-vous à venir.'
                      : 'Aucun rendez-vous passé ou annulé dans votre historique.'}
                  </p>
                </div>
              ) : (
                (aptSegment === 'upcoming' ? upcomingAppointments : historyAppointments).map((apt) => (
                  <div
                    key={apt.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-sm font-semibold text-slate-900">{apt.serviceName}</span>
                        <StatusText status={apt.status} />
                      </div>
                      <p className="text-sm text-slate-600">
                        {apt.doctorName} ·{' '}
                        <span className="font-mono-num">
                          {formatDateFr(apt.date)} à {apt.time}
                        </span>{' '}
                        · {apt.room}
                      </p>
                      <p className="text-xs text-slate-500">{apt.reason}</p>
                    </div>
                    {(apt.status === 'En attente' || apt.status === 'Confirmé') && (
                      <button
                        type="button"
                        onClick={() => handleCancelAppointment(apt)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Annuler le RDV
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: EXAMENS MEDICAUX */}
      {activeTab === 'exams' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Mes examens & analyses</h2>
              <p className="text-xs text-slate-500">
                Demandez un examen de biologie ou d’imagerie et consultez vos comptes-rendus validés.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setExamError('');
                setExamModalOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Demander un examen</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {patientExams.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">Aucune demande d’examen enregistrée pour ce dossier.</p>
                <button
                  type="button"
                  onClick={() => setExamModalOpen(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                >
                  Créer une demande d’examen
                </button>
              </div>
            ) : (
              patientExams.map((exm) => (
                <div
                  key={exm.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-sm font-semibold text-slate-900">{exm.examType}</span>
                      <StatusText status={exm.status} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {exm.category} · Priorité {exm.priority} · Souhaité le{' '}
                      <span className="font-mono-num">{formatDateFr(exm.requestedDate)}</span>
                      {exm.scheduledSlot ? ` · Créneau : ${exm.scheduledSlot}` : ''}
                      {exm.room ? ` · ${exm.room}` : ''}
                    </p>
                    <p className="text-xs text-slate-600">{exm.clinicalNote}</p>
                  </div>

                  {exm.resultSummary ? (
                    <button
                      type="button"
                      onClick={() => setSelectedExamResult(exm)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Lire le compte-rendu
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                      Compte-rendu en attente
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: PHARMACIE */}
      {activeTab === 'pharmacy' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row items-center gap-5">
              <div className="w-full sm:w-44 h-32 rounded-xl overflow-hidden shrink-0 bg-slate-100">
                {!pharmaImgFailed ? (
                  <img
                    src="/src/assets/images/pharmacy_care_pack_1796642262563.jpg"
                    alt="Produits de la pharmacie hospitalière MediKin"
                    referrerPolicy="no-referrer"
                    onError={() => setPharmaImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-teal-800">
                    <Pill className="w-8 h-8" />
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Pharmacie Centrale · Hall A</p>
                <h2 className="text-lg font-semibold text-slate-900">
                  Commandez vos médicaments et soins essentiels
                </h2>
                <p className="text-sm text-slate-600">
                  Préparation rapide avec retrait au comptoir ou livraison directement en chambre hospitalière.
                </p>
              </div>
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Votre panier pharmacie</p>
                <p className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
                  {formatPrice(cartTotal)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {cartCount} article{cartCount > 1 ? 's' : ''} sélectionné{cartCount > 1 ? 's' : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={cartCount === 0}
                onClick={() => {
                  setOrderError('');
                  setCartOpen(true);
                }}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Valider la commande ({cartCount})</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={pharmaSearch}
                onChange={(e) => setPharmaSearch(e.target.value)}
                placeholder="Rechercher un médicament ou une molécule..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-700"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
              {(
                ['Toutes', 'Antalgiques', 'Antibiotiques', 'Pédiatrie', 'Cardiovasculaire', 'Premiers secours'] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPharmaCategory(cat)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    pharmaCategory === cat ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredProducts.map((product) => {
              const inCart = cart[product.id] || 0;
              const outOfStock = product.stock === 0;
              const lowStock = product.stock > 0 && product.stock <= product.minThreshold;
              const showImage = Boolean(product.imageUrl) && !failedProductImgs[product.id];
              return (
                <article
                  key={product.id}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[16/10] w-full bg-slate-100 border-b border-slate-100 overflow-hidden">
                      {showImage ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedProductImgs((prev) => ({...prev, [product.id]: true}))}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-50 to-teal-50/60 text-teal-800">
                          <Pill className="w-7 h-7" aria-hidden="true" />
                          <span className="text-xs font-medium text-slate-500">{product.category}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-5 space-y-2">
                      <p className="text-xs font-medium text-slate-500">
                        {product.category}
                        {product.requiresPrescription ? ' · Ordonnance requise' : ' · Sans ordonnance'}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900">{product.name}</h3>
                      <p className="text-xs text-slate-500">
                        {product.molecule} · {product.dosage}
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed pt-1">{product.description}</p>
                    </div>
                  </div>

                  <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-slate-900 font-mono-num">
                        {formatPrice(product.unitPrice)}
                      </p>
                      <p
                        className={`text-xs font-medium tabular-nums ${
                          outOfStock ? 'text-rose-700' : lowStock ? 'text-amber-700' : 'text-teal-800'
                        }`}
                      >
                        {outOfStock
                          ? 'Rupture de stock'
                          : lowStock
                            ? `Stock limité · ${product.stock} restants`
                            : `En stock · ${product.stock} unités`}
                      </p>
                    </div>

                    {inCart === 0 ? (
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => adjustCart(product, 1)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        {outOfStock ? 'Indisponible' : 'Ajouter'}
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1 border border-slate-200 rounded-xl p-0.5 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => adjustCart(product, -1)}
                          aria-label={`Retirer ${product.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white text-slate-700"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-7 text-center text-sm font-semibold text-slate-900 font-mono-num">
                          {inCart}
                        </span>
                        <button
                          type="button"
                          disabled={inCart >= product.stock}
                          onClick={() => adjustCart(product, 1)}
                          aria-label={`Ajouter ${product.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white text-slate-700 disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <section className="space-y-3 pt-2">
            <h3 className="text-base font-semibold text-slate-900">Mes commandes récentes</h3>
            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {patientOrders.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">Aucune commande pharmacie enregistrée pour l’instant.</p>
              ) : (
                patientOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-sm font-semibold text-slate-900">
                          {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                        </span>
                        <StatusText status={ord.status} />
                      </div>
                      <p className="text-xs text-slate-500">
                        {ord.deliveryMode}
                        {ord.roomOrNote ? ` · ${ord.roomOrNote}` : ''}
                        {ord.prescriptionCode ? ` · Ordonnance ${ord.prescriptionCode}` : ''}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 font-mono-num shrink-0">
                      {formatPrice(ord.totalAmount)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* MODAL: DEMANDE D'EXAMEN */}
      <SheetModal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        title="Demander un examen médical"
        subtitle={`Dossier : ${patient.fullName}`}
      >
        <form onSubmit={handleSubmitExam} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="exam-preset" className="block text-xs font-semibold text-slate-700">
              Type d’examen
            </label>
            <select
              id="exam-preset"
              value={examType}
              onChange={(e) => {
                const chosen = e.target.value;
                setExamType(chosen);
                const found = EXAM_PRESETS.find((p) => p.label === chosen);
                if (found) setExamCategory(found.category);
              }}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
            >
              {EXAM_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.label}>
                  {preset.label} ({preset.category})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="exam-date" className="block text-xs font-semibold text-slate-700">
                Date souhaitée
              </label>
              <input
                id="exam-date"
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-mono-num"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="exam-priority" className="block text-xs font-semibold text-slate-700">
                Niveau de priorité
              </label>
              <select
                id="exam-priority"
                value={examPriority}
                onChange={(e) => setExamPriority(e.target.value as ExamPriority)}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
              >
                <option value="Standard">Standard</option>
                <option value="Prioritaire">Prioritaire</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="exam-note" className="block text-xs font-semibold text-slate-700">
              Note clinique ou référence d’ordonnance
            </label>
            <textarea
              id="exam-note"
              rows={3}
              value={examNote}
              onChange={(e) => setExamNote(e.target.value)}
              placeholder="Ex. Contrôle prescrit par mon médecin traitant, à jeun..."
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400"
            />
          </div>

          {examError && <p className="text-xs font-medium text-rose-700">{examError}</p>}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setExamModalOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={examSubmitting}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {examSubmitting ? 'Envoi...' : 'Envoyer la demande'}
            </button>
          </div>
        </form>
      </SheetModal>

      {/* MODAL: COMPTE-RENDU EXAMEN */}
      <SheetModal
        open={selectedExamResult !== null}
        onClose={() => setSelectedExamResult(null)}
        title={selectedExamResult?.examType || 'Compte-rendu'}
        subtitle={
          selectedExamResult
            ? `${selectedExamResult.category} · ${selectedExamResult.scheduledSlot || formatDateFr(selectedExamResult.requestedDate)}`
            : undefined
        }
      >
        {selectedExamResult && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs text-slate-500">Prescripteur : {selectedExamResult.prescribedBy || 'Équipe médicale'}</span>
              <StatusText status={selectedExamResult.status} />
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <p className="text-xs font-semibold text-slate-700">Synthèse médicale validée</p>
              <p className="text-sm text-slate-800 leading-relaxed">{selectedExamResult.resultSummary}</p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedExamResult(null)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        )}
      </SheetModal>

      {/* MODAL: PANIER PHARMACIE */}
      <SheetModal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title="Validation de commande pharmacie"
        subtitle={`${cartCount} article${cartCount > 1 ? 's' : ''} · Total ${formatPrice(cartTotal)}`}
      >
        <form onSubmit={handleSubmitOrder} className="space-y-4">
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {cartItems.map(({product, quantity}) => (
              <div key={product.id} className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{product.name}</p>
                  <p className="text-xs text-slate-500 font-mono-num">
                    {quantity} × {formatPrice(product.unitPrice)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => adjustCart(product, -quantity)}
                  aria-label={`Supprimer ${product.name}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-rose-700"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Mode de remise</label>
            <div className="grid grid-cols-2 gap-2">
              {(['Retrait au comptoir', 'Livraison en chambre'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDeliveryMode(mode)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    deliveryMode === mode
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {cartNeedsPrescription && (
            <div className="space-y-1.5">
              <label htmlFor="ord-code" className="block text-xs font-semibold text-slate-700">
                Numéro d’ordonnance hospitalière (requis)
              </label>
              <input
                id="ord-code"
                type="text"
                value={prescriptionCode}
                onChange={(e) => setPrescriptionCode(e.target.value)}
                placeholder="Ex. ORD-2026-9012"
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-mono-num"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="ord-note" className="block text-xs font-semibold text-slate-700">
              {deliveryMode === 'Livraison en chambre' ? 'Numéro de chambre et service' : 'Précision pour le retrait (optionnel)'}
            </label>
            <input
              id="ord-note"
              type="text"
              value={roomOrNote}
              onChange={(e) => setRoomOrNote(e.target.value)}
              placeholder={
                deliveryMode === 'Livraison en chambre' ? 'Ex. Chambre A-214 · Cardiologie' : 'Ex. Passage vers 16h30'
              }
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
            />
          </div>

          {orderError && <p className="text-xs font-medium text-rose-700">{orderError}</p>}

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
            <div>
              <span className="text-xs text-slate-500">Total à régler</span>
              <p className="text-lg font-semibold text-slate-900 font-mono-num">{formatPrice(cartTotal)}</p>
            </div>
            <button
              type="submit"
              disabled={orderSubmitting}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {orderSubmitting ? 'Validation...' : 'Confirmer la commande'}
            </button>
          </div>
        </form>
      </SheetModal>
    </div>
  );
}
