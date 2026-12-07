export type UserRole = 'patient' | 'staff';

export type ServiceStatus = 'Ouvert' | 'Urgences 24/7' | 'Sur rendez-vous';

export interface MedicalService {
  id: string;
  name: string;
  department: string;
  building: string;
  floor: string;
  hours: string;
  phoneExt: string;
  leadDoctor: string;
  leadDoctorTitle: string;
  doctorImage?: string;
  description: string;
  waitTimeMinutes: number;
  availableSlotsCount: number;
  status: ServiceStatus;
}

export interface Patient {
  id: string;
  dossierNumber: string;
  fullName: string;
  birthDate: string;
  gender: 'F' | 'M';
  phone: string;
  email: string;
  bloodGroup: string;
  allergies: string;
  notes: string;
  insuranceNumber: string;
  lastVisit: string;
  hasAccessCode?: boolean;
}

export type AppointmentStatus = 'En attente' | 'Confirmé' | 'Terminé' | 'Annulé';

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  serviceId: string;
  serviceName: string;
  doctorName: string;
  date: string;
  time: string;
  reason: string;
  room: string;
  status: AppointmentStatus;
  createdAt: string;
}

export type ExamCategory = 'Biologie' | 'Imagerie' | 'Cardiologie';
export type ExamPriority = 'Standard' | 'Prioritaire' | 'Urgent';
export type ExamStatus = 'Demandé' | 'Programmé' | 'En cours' | 'Résultat disponible';

export interface ExamRequest {
  id: string;
  patientId: string;
  patientName: string;
  examType: string;
  category: ExamCategory;
  requestedDate: string;
  scheduledSlot?: string;
  room?: string;
  priority: ExamPriority;
  clinicalNote: string;
  status: ExamStatus;
  resultSummary?: string;
  prescribedBy?: string;
  createdAt: string;
}

export type PharmacyCategory =
  | 'Antalgiques'
  | 'Antibiotiques'
  | 'Pédiatrie'
  | 'Cardiovasculaire'
  | 'Premiers secours';

export interface PharmacyProduct {
  id: string;
  name: string;
  molecule: string;
  category: PharmacyCategory;
  dosage: string;
  unitPrice: number;
  stock: number;
  minThreshold: number;
  requiresPrescription: boolean;
  locationShelf: string;
  description: string;
  imageUrl?: string;
}

export type PharmacyOrderStatus =
  | 'En préparation'
  | 'Prête au retrait'
  | 'Délivrée'
  | 'Annulée';

export interface PharmacyOrderItem {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface PharmacyOrder {
  id: string;
  patientId: string;
  patientName: string;
  items: PharmacyOrderItem[];
  totalAmount: number;
  prescriptionCode?: string;
  deliveryMode: 'Retrait au comptoir' | 'Livraison en chambre';
  roomOrNote?: string;
  status: PharmacyOrderStatus;
  createdAt: string;
}

export interface HospitalDatabase {
  services: MedicalService[];
  patients: Patient[];
  appointments: Appointment[];
  exams: ExamRequest[];
  products: PharmacyProduct[];
  orders: PharmacyOrder[];
}

export interface AuthSession {
  token: string;
  role: UserRole;
  displayName: string;
  patientId?: string;
}

export interface PatientLoginSummary {
  id: string;
  dossierNumber: string;
  fullName: string;
  hasAccessCode: boolean;
}

export interface AuthStatusResponse {
  agentCodeConfigured: boolean;
  patients: PatientLoginSummary[];
}
