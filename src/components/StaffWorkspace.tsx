import {
  Check,
  Edit3,
  ImagePlus,
  PackagePlus,
  Pill,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {
  createPatient,
  createPharmacyProduct,
  deletePatient,
  updateAppointment,
  updateExamRequest,
  updatePatient,
  updatePharmacyOrder,
  updatePharmacyProduct,
  uploadMedicineImage,
} from '../api';
import type {
  Appointment,
  AppointmentStatus,
  ExamRequest,
  ExamStatus,
  Patient,
  PharmacyCategory,
  PharmacyOrder,
  PharmacyOrderStatus,
  PharmacyProduct,
} from '../types';
import {SheetModal} from './SheetModal';
import {StatusText} from './StatusText';

export type StaffTab = 'overview' | 'appointments' | 'exams' | 'patients' | 'pharmacy';

interface StaffWorkspaceProps {
  activeTab: StaffTab;
  onNavigate: (tab: StaffTab) => void;
  patients: Patient[];
  appointments: Appointment[];
  exams: ExamRequest[];
  products: PharmacyProduct[];
  orders: PharmacyOrder[];
  onAppointmentUpdated: (apt: Appointment) => void;
  onExamUpdated: (exam: ExamRequest) => void;
  onPatientCreated: (patient: Patient) => void;
  onPatientUpdated: (patient: Patient) => void;
  onPatientDeleted: (patientId: string) => void;
  onProductCreated: (product: PharmacyProduct) => void;
  onProductUpdated: (product: PharmacyProduct) => void;
  onOrderUpdated: (order: PharmacyOrder, products: PharmacyProduct[]) => void;
  newPatientTrigger: number;
}

function formatDateFr(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatPrice(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} €`;
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Image illisible.'));
      image.src = objectUrl;
    });
    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Traitement image indisponible.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function StaffWorkspace({
  activeTab,
  onNavigate,
  patients,
  appointments,
  exams,
  products,
  orders,
  onAppointmentUpdated,
  onExamUpdated,
  onPatientCreated,
  onPatientUpdated,
  onPatientDeleted,
  onProductCreated,
  onProductUpdated,
  onOrderUpdated,
  newPatientTrigger,
}: StaffWorkspaceProps) {
  const [banner, setBanner] = useState<string | null>(null);
  const [failedProductImgs, setFailedProductImgs] = useState<Record<string, boolean>>({});

  // Appointments filters & reschedule modal
  const [aptFilter, setAptFilter] = useState<'Tous' | AppointmentStatus>('Tous');
  const [aptSearch, setAptSearch] = useState('');
  const [rescheduleApt, setRescheduleApt] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleRoom, setRescheduleRoom] = useState('');

  // Exams filters & modal
  const [examFilter, setExamFilter] = useState<'Tous' | ExamStatus>('Tous');
  const [editingExam, setEditingExam] = useState<ExamRequest | null>(null);
  const [examSlotInput, setExamSlotInput] = useState('');
  const [examRoomInput, setExamRoomInput] = useState('');
  const [examResultInput, setExamResultInput] = useState('');
  const [examStatusInput, setExamStatusInput] = useState<ExamStatus>('Programmé');

  // Patients search, filter, detail edit & create modal
  const [patientSearch, setPatientSearch] = useState('');
  const [bloodFilter, setBloodFilter] = useState('Tous');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editGender, setEditGender] = useState<'F' | 'M'>('F');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editBlood, setEditBlood] = useState('O+');
  const [editInsurance, setEditInsurance] = useState('');
  const [editAllergies, setEditAllergies] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editNewCode, setEditNewCode] = useState('');
  const [confirmDeletePatient, setConfirmDeletePatient] = useState(false);

  const [newPatientOpen, setNewPatientOpen] = useState(false);
  const [npName, setNpName] = useState('');
  const [npBirth, setNpBirth] = useState('1990-01-15');
  const [npGender, setNpGender] = useState<'F' | 'M'>('F');
  const [npPhone, setNpPhone] = useState('');
  const [npEmail, setNpEmail] = useState('');
  const [npBlood, setNpBlood] = useState('O+');
  const [npAllergies, setNpAllergies] = useState('');
  const [npInsurance, setNpInsurance] = useState('');
  const [npNotes, setNpNotes] = useState('');
  const [npAccessCode, setNpAccessCode] = useState('');

  // Pharmacy sub-view, image modal & new product modal
  const [pharmaView, setPharmaView] = useState<'inventory' | 'orders'>('inventory');
  const [pharmaSearch, setPharmaSearch] = useState('');
  const [imageModalProduct, setImageModalProduct] = useState<PharmacyProduct | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState('');

  const [newProductOpen, setNewProductOpen] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodMolecule, setProdMolecule] = useState('');
  const [prodCategory, setProdCategory] = useState<PharmacyCategory>('Antalgiques');
  const [prodDosage, setProdDosage] = useState('');
  const [prodPrice, setProdPrice] = useState('8.50');
  const [prodStock, setProdStock] = useState('40');
  const [prodThreshold, setProdThreshold] = useState('15');
  const [prodShelf, setProdShelf] = useState('Rayon A2');
  const [prodRx, setProdRx] = useState(false);
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodImageUploading, setProdImageUploading] = useState(false);

  useEffect(() => {
    if (newPatientTrigger > 0) {
      setNewPatientOpen(true);
    }
  }, [newPatientTrigger]);

  function notify(message: string) {
    setBanner(message);
    window.setTimeout(() => {
      setBanner((prev) => (prev === message ? null : prev));
    }, 4500);
  }

  const pendingAppointments = useMemo(
    () => appointments.filter((a) => a.status === 'En attente'),
    [appointments]
  );

  const pendingExams = useMemo(
    () => exams.filter((e) => e.status === 'Demandé' || e.status === 'En cours'),
    [exams]
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= p.minThreshold),
    [products]
  );

  const openOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'En préparation' || o.status === 'Prête au retrait').length,
    [orders]
  );

  const filteredAppointments = useMemo(() => {
    const q = aptSearch.trim().toLowerCase();
    return appointments.filter((a) => {
      const matchStatus = aptFilter === 'Tous' || a.status === aptFilter;
      const matchText =
        !q ||
        a.patientName.toLowerCase().includes(q) ||
        a.serviceName.toLowerCase().includes(q) ||
        a.doctorName.toLowerCase().includes(q);
      return matchStatus && matchText;
    });
  }, [appointments, aptFilter, aptSearch]);

  const filteredExams = useMemo(() => {
    return exams.filter((e) => examFilter === 'Tous' || e.status === examFilter);
  }, [exams, examFilter]);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    return patients.filter((p) => {
      const matchBlood = bloodFilter === 'Tous' || p.bloodGroup === bloodFilter;
      const matchText =
        !q ||
        p.fullName.toLowerCase().includes(q) ||
        p.dossierNumber.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.allergies.toLowerCase().includes(q);
      return matchBlood && matchText;
    });
  }, [patients, patientSearch, bloodFilter]);

  const filteredProducts = useMemo(() => {
    const q = pharmaSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.molecule.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, pharmaSearch]);

  const selectedPatientAppointments = useMemo(
    () => (selectedPatient ? appointments.filter((a) => a.patientId === selectedPatient.id) : []),
    [appointments, selectedPatient]
  );

  const selectedPatientExams = useMemo(
    () => (selectedPatient ? exams.filter((e) => e.patientId === selectedPatient.id) : []),
    [exams, selectedPatient]
  );

  async function handleAptStatus(apt: Appointment, status: AppointmentStatus) {
    try {
      const updated = await updateAppointment(apt.id, {status});
      onAppointmentUpdated(updated);
      notify(`Rendez-vous de ${apt.patientName} passé à « ${status} ».`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  }

  function openReschedule(apt: Appointment) {
    setRescheduleApt(apt);
    setRescheduleDate(apt.date);
    setRescheduleTime(apt.time);
    setRescheduleRoom(apt.room);
  }

  async function handleRescheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleApt) return;
    try {
      const updated = await updateAppointment(rescheduleApt.id, {
        date: rescheduleDate,
        time: rescheduleTime,
        room: rescheduleRoom,
        status: 'Confirmé',
      });
      onAppointmentUpdated(updated);
      setRescheduleApt(null);
      notify(`Rendez-vous de ${updated.patientName} reprogrammé.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors du report.');
    }
  }

  function openExamEditor(exam: ExamRequest, targetStatus: ExamStatus) {
    setEditingExam(exam);
    setExamStatusInput(targetStatus);
    setExamSlotInput(exam.scheduledSlot || `${exam.requestedDate} · 10:00`);
    setExamRoomInput(exam.room || 'Plateau Technique · Salle 2');
    setExamResultInput(exam.resultSummary || '');
  }

  async function handleExamSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingExam) return;
    try {
      const updated = await updateExamRequest(editingExam.id, {
        status: examStatusInput,
        scheduledSlot: examSlotInput,
        room: examRoomInput,
        resultSummary: examResultInput.trim() || undefined,
      });
      onExamUpdated(updated);
      setEditingExam(null);
      notify(`Examen « ${updated.examType} » mis à jour (${updated.status}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de la mise à jour de l’examen.');
    }
  }

  function openPatientDetail(patient: Patient) {
    setSelectedPatient(patient);
    setEditFullName(patient.fullName);
    setEditBirthDate(patient.birthDate);
    setEditGender(patient.gender);
    setEditPhone(patient.phone);
    setEditEmail(patient.email);
    setEditBlood(patient.bloodGroup);
    setEditInsurance(patient.insuranceNumber);
    setEditAllergies(patient.allergies);
    setEditNotes(patient.notes);
    setEditNewCode('');
    setConfirmDeletePatient(false);
  }

  async function handleSavePatientDetail(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatient) return;
    try {
      const updated = await updatePatient(selectedPatient.id, {
        fullName: editFullName,
        birthDate: editBirthDate,
        gender: editGender,
        phone: editPhone,
        email: editEmail,
        bloodGroup: editBlood,
        insuranceNumber: editInsurance,
        allergies: editAllergies,
        notes: editNotes,
        newAccessCode: editNewCode.trim() || undefined,
      });
      onPatientUpdated(updated);
      setSelectedPatient(null);
      notify(`Dossier de ${updated.fullName} enregistré.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Impossible de mettre à jour le dossier.');
    }
  }

  async function handleDeletePatient() {
    if (!selectedPatient) return;
    try {
      await deletePatient(selectedPatient.id);
      onPatientDeleted(selectedPatient.id);
      const removedName = selectedPatient.fullName;
      setSelectedPatient(null);
      notify(`Dossier de ${removedName} supprimé.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Impossible de supprimer ce dossier.');
    }
  }

  async function handleCreatePatient(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await createPatient({
        fullName: npName,
        birthDate: npBirth,
        gender: npGender,
        phone: npPhone,
        email: npEmail,
        bloodGroup: npBlood,
        allergies: npAllergies || 'Aucune allergie connue',
        notes: npNotes,
        insuranceNumber: npInsurance || 'En cours de vérification',
        accessCode: npAccessCode.trim() || undefined,
      });
      onPatientCreated(created);
      setNewPatientOpen(false);
      setNpName('');
      setNpPhone('');
      setNpEmail('');
      setNpAllergies('');
      setNpNotes('');
      setNpInsurance('');
      setNpAccessCode('');
      notify(`Nouveau dossier patient créé : ${created.dossierNumber}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de la création.');
    }
  }

  async function handleAdjustStock(product: PharmacyProduct, delta: number) {
    try {
      const updated = await updatePharmacyProduct(product.id, {stockDelta: delta});
      onProductUpdated(updated);
      notify(`Stock de ${updated.name} mis à jour : ${updated.stock} unités.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Impossible d’ajuster le stock.');
    }
  }

  function openImageModal(product: PharmacyProduct) {
    setImageModalProduct(product);
    setImageUrlInput(product.imageUrl || '');
    setImageError('');
  }

  async function handleMedicineFileSelect(file: File | undefined, target: 'existing' | 'new') {
    if (!file) return;
    if (target === 'existing') {
      setImageUploading(true);
      setImageError('');
    } else {
      setProdImageUploading(true);
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const {imageUrl} = await uploadMedicineImage(dataUrl);
      if (target === 'existing') {
        setImageUrlInput(imageUrl);
      } else {
        setProdImageUrl(imageUrl);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Échec du téléversement.';
      if (target === 'existing') {
        setImageError(msg);
      } else {
        notify(msg);
      }
    } finally {
      setImageUploading(false);
      setProdImageUploading(false);
    }
  }

  async function handleSaveProductImage(e: React.FormEvent) {
    e.preventDefault();
    if (!imageModalProduct) return;
    try {
      const updated = await updatePharmacyProduct(imageModalProduct.id, {
        imageUrl: imageUrlInput.trim(),
      });
      setFailedProductImgs((prev) => ({...prev, [updated.id]: false}));
      onProductUpdated(updated);
      setImageModalProduct(null);
      notify(`Image de « ${updated.name} » mise à jour.`);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Impossible de mettre à jour l’image.');
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await createPharmacyProduct({
        name: prodName,
        molecule: prodMolecule,
        category: prodCategory,
        dosage: prodDosage || 'Boîte standard',
        unitPrice: Number(prodPrice) || 5,
        stock: Number(prodStock) || 0,
        minThreshold: Number(prodThreshold) || 15,
        requiresPrescription: prodRx,
        locationShelf: prodShelf,
        description: `Référencé au stock central (${prodShelf}).`,
        imageUrl: prodImageUrl.trim() || undefined,
      });
      onProductCreated(created);
      setNewProductOpen(false);
      setProdName('');
      setProdMolecule('');
      setProdDosage('');
      setProdImageUrl('');
      notify(`Produit « ${created.name} » ajouté à l’inventaire.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de l’ajout produit.');
    }
  }

  async function handleOrderStatus(order: PharmacyOrder, status: PharmacyOrderStatus) {
    try {
      const res = await updatePharmacyOrder(order.id, {status});
      onOrderUpdated(res.order, res.products);
      notify(`Commande de ${order.patientName} passée à « ${status} ».`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur de mise à jour commande.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Espace Agent Hospitalier · Pilotage des soins, patients & pharmacie
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight mt-0.5">
            Gestion clinique MediKin
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setNewPatientOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Nouveau patient</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-teal-900 flex items-center justify-between gap-4"
        >
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {/* TAB 1: TABLEAU DE BORD */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-slate-300 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">RDV en attente</p>
              <p className="text-3xl font-semibold text-slate-900 font-mono-num mt-2">
                {pendingAppointments.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                sur {appointments.length} rendez-vous
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-slate-300 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Examens à traiter</p>
              <p className="text-3xl font-semibold text-slate-900 font-mono-num mt-2">
                {pendingExams.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">sur {exams.length} demandes</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('patients')}
              className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-slate-300 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Gestion des patients</p>
              <p className="text-3xl font-semibold text-slate-900 font-mono-num mt-2">
                {patients.length}
              </p>
              <p className="text-xs text-slate-500 mt-1">Dossiers hospitaliers actifs</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pharmacy')}
              className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-slate-300 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Alertes stock & commandes</p>
              <p className="text-3xl font-semibold text-slate-900 font-mono-num mt-2">
                {lowStockProducts.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {openOrdersCount} commande{openOrdersCount > 1 ? 's' : ''} en cours
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Rendez-vous à confirmer</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('appointments')}
                  className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap"
                >
                  Tout gérer
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {pendingAppointments.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">Tous les rendez-vous demandés ont été traités.</p>
                ) : (
                  pendingAppointments.map((apt) => (
                    <div key={apt.id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{apt.patientName}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {apt.serviceName} ·{' '}
                          <span className="font-mono-num">
                            {formatDateFr(apt.date)} {apt.time}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAptStatus(apt, 'Confirmé')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirmer</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Réapprovisionnement pharmacie</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('pharmacy')}
                  className="text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap"
                >
                  Ouvrir les stocks
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {lowStockProducts.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">Tous les stocks pharmaceutiques sont au-dessus du seuil.</p>
                ) : (
                  lowStockProducts.map((prod) => (
                    <div key={prod.id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{prod.name}</p>
                        <p
                          className={`text-xs font-medium tabular-nums ${
                            prod.stock === 0 ? 'text-rose-700' : 'text-amber-700'
                          }`}
                        >
                          {prod.stock === 0 ? 'Rupture' : `Stock faible (${prod.stock})`} · Seuil {prod.minThreshold}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAdjustStock(prod, 25)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0 font-mono-num"
                      >
                        +25 unités
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: GESTION RENDEZ-VOUS */}
      {activeTab === 'appointments' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={aptSearch}
                onChange={(e) => setAptSearch(e.target.value)}
                placeholder="Filtrer par patient, service ou médecin..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
              {(['Tous', 'En attente', 'Confirmé', 'Terminé', 'Annulé'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setAptFilter(status)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    aptFilter === status ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {filteredAppointments.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Aucun rendez-vous trouvé pour ce filtre.</p>
            ) : (
              filteredAppointments.map((apt) => (
                <div
                  key={apt.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-sm font-semibold text-slate-900">{apt.patientName}</span>
                      <StatusText status={apt.status} />
                    </div>
                    <p className="text-xs text-slate-600">
                      {apt.serviceName} · {apt.doctorName} ·{' '}
                      <span className="font-mono-num">
                        {formatDateFr(apt.date)} à {apt.time}
                      </span>{' '}
                      · {apt.room}
                    </p>
                    <p className="text-xs text-slate-500">{apt.reason}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {apt.status === 'En attente' && (
                      <button
                        type="button"
                        onClick={() => handleAptStatus(apt, 'Confirmé')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Confirmer
                      </button>
                    )}
                    {apt.status === 'Confirmé' && (
                      <button
                        type="button"
                        onClick={() => handleAptStatus(apt, 'Terminé')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Marquer terminé
                      </button>
                    )}
                    {(apt.status === 'En attente' || apt.status === 'Confirmé') && (
                      <>
                        <button
                          type="button"
                          onClick={() => openReschedule(apt)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                        >
                          Reprogrammer
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAptStatus(apt, 'Annulé')}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700 whitespace-nowrap"
                        >
                          Annuler
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: GESTION EXAMENS */}
      {activeTab === 'exams' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">File des examens médicaux</h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
              {(['Tous', 'Demandé', 'Programmé', 'En cours', 'Résultat disponible'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setExamFilter(st)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    examFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {filteredExams.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Aucun examen dans cette catégorie.</p>
            ) : (
              filteredExams.map((exm) => (
                <div
                  key={exm.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-sm font-semibold text-slate-900">
                        {exm.patientName} — {exm.examType}
                      </span>
                      <StatusText status={exm.status} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {exm.category} · Priorité {exm.priority} · Demandé pour le{' '}
                      <span className="font-mono-num">{formatDateFr(exm.requestedDate)}</span>
                      {exm.scheduledSlot ? ` · Créneau : ${exm.scheduledSlot}` : ''}
                      {exm.room ? ` · ${exm.room}` : ''}
                    </p>
                    <p className="text-xs text-slate-600">{exm.clinicalNote}</p>
                    {exm.resultSummary && (
                      <p className="text-xs text-teal-900 pt-1">Compte-rendu : {exm.resultSummary}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {exm.status === 'Demandé' && (
                      <button
                        type="button"
                        onClick={() => openExamEditor(exm, 'Programmé')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Programmer
                      </button>
                    )}
                    {(exm.status === 'Programmé' || exm.status === 'Demandé') && (
                      <button
                        type="button"
                        onClick={() => openExamEditor(exm, 'En cours')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        Démarrer
                      </button>
                    )}
                    {exm.status !== 'Résultat disponible' && (
                      <button
                        type="button"
                        onClick={() => openExamEditor(exm, 'Résultat disponible')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Publier résultat
                      </button>
                    )}
                    {exm.status === 'Résultat disponible' && (
                      <button
                        type="button"
                        onClick={() => openExamEditor(exm, 'Résultat disponible')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                      >
                        Modifier le compte-rendu
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: GESTION DES PATIENTS */}
      {activeTab === 'patients' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Rechercher par nom, n° dossier, téléphone ou allergie..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
                {(['Tous', 'O+', 'A+', 'B-', 'AB+'] as const).map((grp) => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setBloodFilter(grp)}
                    className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      bloodFilter === grp ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {grp === 'Tous' ? 'Tous groupes' : grp}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNewPatientOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap self-start lg:self-auto"
            >
              <UserPlus className="w-4 h-4" />
              <span>Ajouter un dossier patient</span>
            </button>
          </div>

          {filteredPatients.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">Aucun dossier patient trouvé.</p>
              <button
                type="button"
                onClick={() => {
                  setPatientSearch('');
                  setBloodFilter('Tous');
                }}
                className="text-xs font-semibold text-teal-800 hover:underline"
              >
                Réinitialiser la recherche
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPatients.map((p) => {
                const aptCount = appointments.filter((a) => a.patientId === p.id).length;
                const exmCount = exams.filter((e) => e.patientId === p.id).length;
                const ordCount = orders.filter((o) => o.patientId === p.id).length;
                return (
                  <article
                    key={p.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-mono-num text-slate-500">
                            {p.dossierNumber} · Groupe {p.bloodGroup} ·{' '}
                            {p.hasAccessCode ? 'Code actif' : 'Code non activé'}
                          </p>
                          <h3 className="text-base font-semibold text-slate-900 mt-0.5">{p.fullName}</h3>
                        </div>
                        <span className="text-xs text-slate-500 font-mono-num">
                          Né(e) {formatDateFr(p.birthDate)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Tél : <span className="font-mono-num">{p.phone}</span> · Sécu :{' '}
                        <span className="font-mono-num">{p.insuranceNumber}</span>
                      </p>
                      <p className="text-xs text-slate-600">
                        Allergies : <strong className="font-semibold text-slate-900">{p.allergies}</strong>
                      </p>
                      <p className="text-xs text-slate-500">{p.notes || 'Aucune note clinique enregistrée.'}</p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {aptCount} RDV · {exmCount} examens · {ordCount} cmd
                      </span>
                      <button
                        type="button"
                        onClick={() => openPatientDetail(p)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Gérer le dossier</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: STOCKS PHARMACIE, IMAGES & COMMANDES */}
      {activeTab === 'pharmacy' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
              <button
                type="button"
                onClick={() => setPharmaView('inventory')}
                className={`min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  pharmaView === 'inventory' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Stocks produits ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setPharmaView('orders')}
                className={`min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  pharmaView === 'orders' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Commandes patients ({orders.length})
              </button>
            </div>

            {pharmaView === 'inventory' && (
              <button
                type="button"
                onClick={() => setNewProductOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
              >
                <PackagePlus className="w-4 h-4" />
                <span>Référencer un produit</span>
              </button>
            )}
          </div>

          {pharmaView === 'inventory' ? (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={pharmaSearch}
                  onChange={(e) => setPharmaSearch(e.target.value)}
                  placeholder="Rechercher un produit ou une molécule..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900"
                />
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {filteredProducts.map((prod) => {
                  const isOut = prod.stock === 0;
                  const isLow = prod.stock > 0 && prod.stock <= prod.minThreshold;
                  const showImage = Boolean(prod.imageUrl) && !failedProductImgs[prod.id];
                  return (
                    <div
                      key={prod.id}
                      className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                          {showImage ? (
                            <img
                              src={prod.imageUrl}
                              alt={prod.name}
                              referrerPolicy="no-referrer"
                              onError={() => setFailedProductImgs((prev) => ({...prev, [prod.id]: true}))}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Pill className="w-5 h-5 text-teal-800" aria-hidden="true" />
                          )}
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="text-sm font-semibold text-slate-900">{prod.name}</span>
                            <span
                              className={`text-xs font-semibold tabular-nums ${
                                isOut ? 'text-rose-700' : isLow ? 'text-amber-700' : 'text-teal-800'
                              }`}
                            >
                              {isOut
                                ? 'Rupture (0)'
                                : isLow
                                  ? `Stock faible (${prod.stock} / seuil ${prod.minThreshold})`
                                  : `Nominal (${prod.stock} unités)`}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {prod.category} · {prod.locationShelf} ·{' '}
                            <span className="font-mono-num">{formatPrice(prod.unitPrice)}</span>
                            {prod.requiresPrescription ? ' · Ordonnance obligatoire' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openImageModal(prod)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{prod.imageUrl ? 'Modifier image' : 'Ajouter image'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={prod.stock === 0}
                          onClick={() => handleAdjustStock(prod, -1)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 font-mono-num"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustStock(prod, 10)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-900 font-mono-num inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>10</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustStock(prod, 50)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold font-mono-num"
                        >
                          +50 réappro
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {orders.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">Aucune commande patient en cours.</p>
              ) : (
                orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-sm font-semibold text-slate-900">{ord.patientName}</span>
                        <StatusText status={ord.status} />
                      </div>
                      <p className="text-xs text-slate-700">
                        {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {ord.deliveryMode}
                        {ord.roomOrNote ? ` · ${ord.roomOrNote}` : ''}
                        {ord.prescriptionCode ? ` · Ordonnance ${ord.prescriptionCode}` : ''} ·{' '}
                        <span className="font-mono-num font-semibold text-slate-800">
                          {formatPrice(ord.totalAmount)}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {ord.status === 'En préparation' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(ord, 'Prête au retrait')}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Marquer prête
                        </button>
                      )}
                      {(ord.status === 'En préparation' || ord.status === 'Prête au retrait') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOrderStatus(ord, 'Délivrée')}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            Valider remise
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOrderStatus(ord, 'Annulée')}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700 whitespace-nowrap"
                          >
                            Annuler (restaurer stock)
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL: REPROGRAMMER RDV */}
      <SheetModal
        open={rescheduleApt !== null}
        onClose={() => setRescheduleApt(null)}
        title="Reprogrammer le rendez-vous"
        subtitle={rescheduleApt ? `${rescheduleApt.patientName} · ${rescheduleApt.serviceName}` : undefined}
      >
        <form onSubmit={handleRescheduleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Nouvelle date</label>
              <input
                type="date"
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Horaire</label>
              <input
                type="time"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Salle / Localisation</label>
            <input
              type="text"
              value={rescheduleRoom}
              onChange={(e) => setRescheduleRoom(e.target.value)}
              required
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRescheduleApt(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold"
            >
              Enregistrer et confirmer
            </button>
          </div>
        </form>
      </SheetModal>

      {/* MODAL: TRAITER EXAMEN */}
      <SheetModal
        open={editingExam !== null}
        onClose={() => setEditingExam(null)}
        title="Gestion de l’examen"
        subtitle={editingExam ? `${editingExam.patientName} · ${editingExam.examType}` : undefined}
      >
        <form onSubmit={handleExamSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Statut</label>
            <select
              value={examStatusInput}
              onChange={(e) => setExamStatusInput(e.target.value as ExamStatus)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="Demandé">Demandé</option>
              <option value="Programmé">Programmé</option>
              <option value="En cours">En cours</option>
              <option value="Résultat disponible">Résultat disponible</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Créneau attribué</label>
              <input
                type="text"
                value={examSlotInput}
                onChange={(e) => setExamSlotInput(e.target.value)}
                placeholder="Ex. 2026-12-11 · 09:30"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Salle / Plateau</label>
              <input
                type="text"
                value={examRoomInput}
                onChange={(e) => setExamRoomInput(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Compte-rendu clinique {examStatusInput === 'Résultat disponible' ? '(visible par le patient)' : '(optionnel)'}
            </label>
            <textarea
              rows={4}
              value={examResultInput}
              onChange={(e) => setExamResultInput(e.target.value)}
              placeholder="Saisissez les observations, valeurs mesurées et conclusions..."
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditingExam(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
            >
              Fermer
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold"
            >
              Enregistrer
            </button>
          </div>
        </form>
      </SheetModal>

      {/* MODAL: GESTION COMPLETE DU DOSSIER PATIENT */}
      <SheetModal
        open={selectedPatient !== null}
        onClose={() => setSelectedPatient(null)}
        title={selectedPatient?.fullName || 'Dossier patient'}
        subtitle={
          selectedPatient
            ? `${selectedPatient.dossierNumber} · Sécu ${selectedPatient.insuranceNumber}`
            : undefined
        }
      >
        {selectedPatient && (
          <form onSubmit={handleSavePatientDetail} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Nom complet</label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Date de naissance</label>
                <input
                  type="date"
                  value={editBirthDate}
                  onChange={(e) => setEditBirthDate(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Sexe</label>
                <select
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value as 'F' | 'M')}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="F">F</option>
                  <option value="M">M</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Groupe sanguin</label>
                <select
                  value={editBlood}
                  onChange={(e) => setEditBlood(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-1 space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Téléphone</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">E-mail</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">N° Sécurité sociale / Assurance</label>
                <input
                  type="text"
                  value={editInsurance}
                  onChange={(e) => setEditInsurance(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Allergies connues</label>
              <input
                type="text"
                value={editAllergies}
                onChange={(e) => setEditAllergies(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Notes médicales</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Définir / Réinitialiser le code d’accès patient (optionnel)
              </label>
              <input
                type="password"
                value={editNewCode}
                onChange={(e) => setEditNewCode(e.target.value)}
                placeholder="Laisser vide pour conserver le code actuel"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>

            {/* Linked medical activity */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                Activité liée ({selectedPatientAppointments.length} RDV · {selectedPatientExams.length} examens)
              </p>
              {selectedPatientAppointments.slice(0, 3).map((a) => (
                <p key={a.id} className="text-xs text-slate-600">
                  RDV · {a.serviceName} · <span className="font-mono-num">{formatDateFr(a.date)}</span> · {a.status}
                </p>
              ))}
              {selectedPatientExams.slice(0, 3).map((ex) => (
                <p key={ex.id} className="text-xs text-slate-600">
                  Examen · {ex.examType} · {ex.status}
                </p>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              {!confirmDeletePatient ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePatient(true)}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Supprimer le dossier</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDeletePatient}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
                >
                  Confirmer la suppression
                </button>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setSelectedPatient(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold"
                >
                  Sauvegarder
                </button>
              </div>
            </div>
          </form>
        )}
      </SheetModal>

      {/* MODAL: NOUVEAU PATIENT */}
      <SheetModal
        open={newPatientOpen}
        onClose={() => setNewPatientOpen(false)}
        title="Créer un dossier patient"
        subtitle="Enregistrement administratif, clinique et code d’accès"
      >
        <form onSubmit={handleCreatePatient} className="space-y-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">Nom complet</label>
            <input
              type="text"
              value={npName}
              onChange={(e) => setNpName(e.target.value)}
              required
              placeholder="Ex. Camille Deschamps"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Date de naissance</label>
              <input
                type="date"
                value={npBirth}
                onChange={(e) => setNpBirth(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Sexe & Groupe</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={npGender}
                  onChange={(e) => setNpGender(e.target.value as 'F' | 'M')}
                  className="min-h-[44px] px-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="F">F</option>
                  <option value="M">M</option>
                </select>
                <select
                  value={npBlood}
                  onChange={(e) => setNpBlood(e.target.value)}
                  className="min-h-[44px] px-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Téléphone</label>
              <input
                type="tel"
                value={npPhone}
                onChange={(e) => setNpPhone(e.target.value)}
                required
                placeholder="+33 6 00 00 00 00"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">E-mail</label>
              <input
                type="email"
                value={npEmail}
                onChange={(e) => setNpEmail(e.target.value)}
                placeholder="patient@exemple.fr"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">N° Sécurité sociale</label>
              <input
                type="text"
                value={npInsurance}
                onChange={(e) => setNpInsurance(e.target.value)}
                placeholder="Optionnel"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Code d’accès initial (optionnel)</label>
              <input
                type="password"
                value={npAccessCode}
                onChange={(e) => setNpAccessCode(e.target.value)}
                placeholder="4 caractères min."
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">Allergies & antécédents</label>
            <input
              type="text"
              value={npAllergies}
              onChange={(e) => setNpAllergies(e.target.value)}
              placeholder="Ex. Aucune allergie connue"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">Notes initiales</label>
            <textarea
              rows={2}
              value={npNotes}
              onChange={(e) => setNpNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setNewPatientOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold"
            >
              Créer le dossier
            </button>
          </div>
        </form>
      </SheetModal>

      {/* MODAL: IMAGE D'UN MEDICAMENT */}
      <SheetModal
        open={imageModalProduct !== null}
        onClose={() => setImageModalProduct(null)}
        title="Image du médicament"
        subtitle={imageModalProduct?.name}
      >
        {imageModalProduct && (
          <form onSubmit={handleSaveProductImage} className="space-y-4">
            <div className="aspect-[16/10] w-full rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
              {imageUrlInput ? (
                <img
                  src={imageUrlInput}
                  alt={imageModalProduct.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center text-slate-400 space-y-1">
                  <Pill className="w-8 h-8 mx-auto" />
                  <p className="text-xs">Aucune image définie</p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Importer une photo depuis l’appareil (JPEG, PNG, WebP)
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleMedicineFileSelect(e.target.files?.[0], 'existing')}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-white file:text-slate-800 hover:file:bg-slate-50"
              />
              {imageUploading && <p className="text-xs text-teal-800">Envoi de l’image en cours...</p>}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Ou lien image HTTPS (optionnel)
              </label>
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="https://... ou /uploads/..."
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            {imageError && <p className="text-xs font-medium text-rose-700">{imageError}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {imageUrlInput && (
                <button
                  type="button"
                  onClick={() => setImageUrlInput('')}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Retirer l’image
                </button>
              )}
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setImageModalProduct(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={imageUploading}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  Enregistrer l’image
                </button>
              </div>
            </div>
          </form>
        )}
      </SheetModal>

      {/* MODAL: NOUVEAU PRODUIT PHARMACIE */}
      <SheetModal
        open={newProductOpen}
        onClose={() => setNewProductOpen(false)}
        title="Référencer un produit pharmaceutique"
        subtitle="Ajout à l’inventaire de la pharmacie centrale"
      >
        <form onSubmit={handleCreateProduct} className="space-y-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">Nom du produit</label>
            <input
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              required
              placeholder="Ex. Doliprane Pédiatrique 2,4%"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Molécule / Principe actif</label>
              <input
                type="text"
                value={prodMolecule}
                onChange={(e) => setProdMolecule(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Catégorie</label>
              <select
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value as PharmacyCategory)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="Antalgiques">Antalgiques</option>
                <option value="Antibiotiques">Antibiotiques</option>
                <option value="Pédiatrie">Pédiatrie</option>
                <option value="Cardiovasculaire">Cardiovasculaire</option>
                <option value="Premiers secours">Premiers secours</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Prix (€)</label>
              <input
                type="number"
                step="0.1"
                min="0.5"
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Stock initial</label>
              <input
                type="number"
                min="0"
                value={prodStock}
                onChange={(e) => setProdStock(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Seuil alerte</label>
              <input
                type="number"
                min="1"
                value={prodThreshold}
                onChange={(e) => setProdThreshold(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Conditionnement</label>
              <input
                type="text"
                value={prodDosage}
                onChange={(e) => setProdDosage(e.target.value)}
                placeholder="Ex. Flacon 100 ml"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Emplacement rayon</label>
              <input
                type="text"
                value={prodShelf}
                onChange={(e) => setProdShelf(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">Photo du produit (optionnelle)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => handleMedicineFileSelect(e.target.files?.[0], 'new')}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-white file:text-slate-800"
            />
            {prodImageUploading && <p className="text-xs text-teal-800">Téléversement...</p>}
            {prodImageUrl && (
              <p className="text-xs text-teal-800 truncate">Image prête : {prodImageUrl}</p>
            )}
          </div>
          <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-700 min-h-[44px]">
            <input
              type="checkbox"
              checked={prodRx}
              onChange={(e) => setProdRx(e.target.checked)}
              className="w-4 h-4 accent-teal-700"
            />
            <span>Délivrance uniquement sur ordonnance hospitalière</span>
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setNewProductOpen(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={prodImageUploading}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              Ajouter au stock
            </button>
          </div>
        </form>
      </SheetModal>
    </div>
  );
}
