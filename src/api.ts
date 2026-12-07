import type {
  Appointment,
  AppointmentStatus,
  AuthSession,
  AuthStatusResponse,
  ExamCategory,
  ExamPriority,
  ExamRequest,
  ExamStatus,
  HospitalDatabase,
  Patient,
  PharmacyCategory,
  PharmacyOrder,
  PharmacyOrderStatus,
  PharmacyProduct,
  UserRole,
} from './types';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const authHeader: Record<string, string> = inMemoryAuthToken
    ? {Authorization: `Bearer ${inMemoryAuthToken}`}
    : {};

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
      ...(options?.headers ?? {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Une erreur serveur est survenue.');
  }
  return data as T;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return request<AuthStatusResponse>('/api/auth/status');
}

export function claimAgentCode(payload: {code: string; displayName?: string}): Promise<AuthSession> {
  return request<AuthSession>('/api/auth/claim-agent', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function claimPatientCode(payload: {patientId: string; code: string}): Promise<AuthSession> {
  return request<AuthSession>('/api/auth/claim-patient', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithCode(payload: {
  role: UserRole;
  code: string;
  patientId?: string;
  displayName?: string;
}): Promise<AuthSession> {
  return request<AuthSession>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutSession(): Promise<{ok: boolean}> {
  return request<{ok: boolean}>('/api/auth/logout', {
    method: 'POST',
  });
}

export function fetchBootstrap(): Promise<HospitalDatabase> {
  return request<HospitalDatabase>('/api/bootstrap');
}

export function createAppointment(payload: {
  patientId: string;
  serviceId: string;
  date: string;
  time: string;
  reason: string;
}): Promise<Appointment> {
  return request<Appointment>('/api/appointments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAppointment(
  id: string,
  payload: {
    status?: AppointmentStatus;
    date?: string;
    time?: string;
    room?: string;
  }
): Promise<Appointment> {
  return request<Appointment>(`/api/appointments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createExamRequest(payload: {
  patientId: string;
  examType: string;
  category: ExamCategory;
  requestedDate: string;
  priority: ExamPriority;
  clinicalNote: string;
}): Promise<ExamRequest> {
  return request<ExamRequest>('/api/exams', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateExamRequest(
  id: string,
  payload: {
    status?: ExamStatus;
    scheduledSlot?: string;
    room?: string;
    resultSummary?: string;
  }
): Promise<ExamRequest> {
  return request<ExamRequest>(`/api/exams/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createPatient(payload: {
  fullName: string;
  birthDate: string;
  gender: 'F' | 'M';
  phone: string;
  email: string;
  bloodGroup: string;
  allergies: string;
  notes: string;
  insuranceNumber: string;
  accessCode?: string;
}): Promise<Patient> {
  return request<Patient>('/api/patients', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updatePatient(
  id: string,
  payload: {
    fullName?: string;
    birthDate?: string;
    gender?: 'F' | 'M';
    phone?: string;
    email?: string;
    bloodGroup?: string;
    allergies?: string;
    notes?: string;
    insuranceNumber?: string;
    newAccessCode?: string;
  }
): Promise<Patient> {
  return request<Patient>(`/api/patients/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deletePatient(id: string): Promise<{ok: boolean}> {
  return request<{ok: boolean}>(`/api/patients/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function uploadMedicineImage(dataUrl: string): Promise<{imageUrl: string}> {
  return request<{imageUrl: string}>('/api/pharmacy/upload-image', {
    method: 'POST',
    body: JSON.stringify({dataUrl}),
  });
}

export function createPharmacyProduct(payload: {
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
}): Promise<PharmacyProduct> {
  return request<PharmacyProduct>('/api/pharmacy/products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updatePharmacyProduct(
  id: string,
  payload: {
    stockDelta?: number;
    stock?: number;
    minThreshold?: number;
    unitPrice?: number;
    imageUrl?: string;
  }
): Promise<PharmacyProduct> {
  return request<PharmacyProduct>(`/api/pharmacy/products/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createPharmacyOrder(payload: {
  patientId: string;
  items: {productId: string; quantity: number}[];
  prescriptionCode?: string;
  deliveryMode: 'Retrait au comptoir' | 'Livraison en chambre';
  roomOrNote?: string;
}): Promise<{order: PharmacyOrder; products: PharmacyProduct[]}> {
  return request<{order: PharmacyOrder; products: PharmacyProduct[]}>('/api/pharmacy/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updatePharmacyOrder(
  id: string,
  payload: {status: PharmacyOrderStatus}
): Promise<{order: PharmacyOrder; products: PharmacyProduct[]}> {
  return request<{order: PharmacyOrder; products: PharmacyProduct[]}>(
    `/api/pharmacy/orders/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}
