import crypto from 'crypto';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'fs/promises';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';
import type {
  Appointment,
  AppointmentStatus,
  AuthSession,
  ExamRequest,
  ExamStatus,
  HospitalDatabase,
  Patient,
  PharmacyOrder,
  PharmacyOrderStatus,
  PharmacyProduct,
  UserRole,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'medikin-db.json');

interface StoredDatabase extends HospitalDatabase {
  agentCodeHash?: string;
  patientCodeHashes?: Record<string, string>;
}

interface ServerSession {
  token: string;
  role: UserRole;
  displayName: string;
  patientId?: string;
  expiresAt: number;
}

interface AuthenticatedRequest extends Request {
  session?: ServerSession;
}

const sessions = new Map<string, ServerSession>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function hashCode(code: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(code, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyHashedCode(code: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(code, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function verifyPlainEnvCode(candidate: string, envCode: string): boolean {
  const a = Buffer.from(candidate, 'utf-8');
  const b = Buffer.from(envCode, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isValidAccessCode(code: unknown): code is string {
  return typeof code === 'string' && code.trim().length >= 4 && code.trim().length <= 32;
}

function sanitizeImageUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/images/')) {
    return trimmed.slice(0, 300);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function createSession(role: UserRole, displayName: string, patientId?: string): AuthSession {
  const token = crypto.randomBytes(32).toString('hex');
  const session: ServerSession = {
    token,
    role,
    displayName,
    patientId,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return {token, role, displayName, patientId};
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authentification requise.'});
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({error: 'Session expirée. Veuillez vous reconnecter.'});
    return;
  }
  req.session = session;
  next();
}

function requireStaff(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.session?.role !== 'staff') {
      res.status(403).json({error: 'Accès réservé au personnel hospitalier.'});
      return;
    }
    next();
  });
}

function createSeedDatabase(): StoredDatabase {
  return {
    patientCodeHashes: {},
    services: [
      {
        id: 'srv-cardio',
        name: 'Cardiologie & Rythmologie',
        department: 'Pôle Cœur & Vaisseaux',
        building: 'Pavillon A',
        floor: '2e étage',
        hours: 'Lun - Sam · 08h00 - 18h30',
        phoneExt: 'Poste 2104',
        leadDoctor: 'Dr. Arthur Bennett',
        leadDoctorTitle: 'Chef de service · Cardiologue interventionnel',
        doctorImage: '/src/assets/images/doctor_cardiology_portrait_1796642262007.jpg',
        description:
          'Consultations cardiologiques, échocardiographie Doppler, suivi d’hypertension artérielle et bilan coronarien complet.',
        waitTimeMinutes: 15,
        availableSlotsCount: 6,
        status: 'Ouvert',
      },
      {
        id: 'srv-pedia',
        name: 'Pédiatrie & Néonatologie',
        department: 'Pôle Mère-Enfant',
        building: 'Pavillon B',
        floor: '1er étage',
        hours: 'Lun - Dim · 08h00 - 20h00',
        phoneExt: 'Poste 1420',
        leadDoctor: 'Dr. Claire Moreau',
        leadDoctorTitle: 'Pédiatre senior · Suivi du nourrisson',
        doctorImage: '/src/assets/images/doctor_pediatrics_portrait_1796642261645.jpg',
        description:
          'Suivi pédiatrique, vaccinations, urgences infantiles modérées, consultations allergologiques et accompagnement nutritionnel.',
        waitTimeMinutes: 10,
        availableSlotsCount: 8,
        status: 'Ouvert',
      },
      {
        id: 'srv-general',
        name: 'Médecine Générale & Interne',
        department: 'Pôle Consultations Externes',
        building: 'Pavillon Central',
        floor: 'Rez-de-chaussée',
        hours: 'Lun - Sam · 07h30 - 19h30',
        phoneExt: 'Poste 1012',
        leadDoctor: 'Dr. Thomas Kabasele',
        leadDoctorTitle: 'Médecin interniste · Diagnostics complexes',
        description:
          'Bilans de santé globaux, suivi des pathologies chroniques, orientation spécialisée et certificats médicaux.',
        waitTimeMinutes: 20,
        availableSlotsCount: 9,
        status: 'Ouvert',
      },
      {
        id: 'srv-radio',
        name: 'Imagerie Médicale & Radiologie',
        department: 'Plateau Technique',
        building: 'Pavillon Technique',
        floor: 'Sous-sol 1',
        hours: 'Lun - Sam · 07h00 - 20h00',
        phoneExt: 'Poste 3305',
        leadDoctor: 'Dr. Nadia El Amrani',
        leadDoctorTitle: 'Radiologue · IRM & Scanner',
        description:
          'IRM haute résolution, scanner multibarette, radiographie numérique basse dose et échographie diagnostique.',
        waitTimeMinutes: 25,
        availableSlotsCount: 4,
        status: 'Sur rendez-vous',
      },
      {
        id: 'srv-labo',
        name: 'Laboratoire d’Analyses Biomédicales',
        department: 'Biologie Clinique',
        building: 'Pavillon Technique',
        floor: 'Rez-de-chaussée',
        hours: 'Lun - Dim · 06h30 - 17h00',
        phoneExt: 'Poste 3108',
        leadDoctor: 'Dr. Henri Delacroix',
        leadDoctorTitle: 'Biologiste médical',
        description:
          'Prélèvements sanguins sans rendez-vous le matin, biochimie, hématologie, sérologies et analyses microbiologiques.',
        waitTimeMinutes: 12,
        availableSlotsCount: 14,
        status: 'Ouvert',
      },
      {
        id: 'srv-urgences',
        name: 'Urgences & Soins Continus',
        department: 'Médecine d’Urgence',
        building: 'Entrée Nord',
        floor: 'Rez-de-chaussée',
        hours: 'Ouvert 24h/24 · 7j/7',
        phoneExt: 'Poste 1500',
        leadDoctor: 'Dr. Samuel Diallo',
        leadDoctorTitle: 'Chef des urgences',
        description:
          'Accueil immédiat des urgences vitales et traumatologiques, circuit court pédiatrique et unité d’observation.',
        waitTimeMinutes: 18,
        availableSlotsCount: 3,
        status: 'Urgences 24/7',
      },
    ],
    patients: [
      {
        id: 'pat-1',
        dossierNumber: 'MK-2026-0142',
        fullName: 'Amélie Laurent',
        birthDate: '1989-04-17',
        gender: 'F',
        phone: '+33 6 42 18 90 11',
        email: 'amelie.laurent@exemple.fr',
        bloodGroup: 'A+',
        allergies: 'Pénicilline',
        notes: 'Suivi cardiologique annuel · Tension stabilisée sous traitement léger.',
        insuranceNumber: '2 89 04 75 112 084 19',
        lastVisit: '2026-11-28',
      },
      {
        id: 'pat-2',
        dossierNumber: 'MK-2026-0189',
        fullName: 'Lucas Ndiaye',
        birthDate: '2018-09-05',
        gender: 'M',
        phone: '+33 6 71 04 55 29',
        email: 'parent.ndiaye@exemple.fr',
        bloodGroup: 'O+',
        allergies: 'Aucune allergie connue',
        notes: 'Calendrier vaccinal à jour · Contrôle respiratoire saisonnier.',
        insuranceNumber: '1 18 09 69 044 201 72',
        lastVisit: '2026-12-02',
      },
      {
        id: 'pat-3',
        dossierNumber: 'MK-2026-0204',
        fullName: 'Marc-Antoine Lefèvre',
        birthDate: '1974-11-22',
        gender: 'M',
        phone: '+33 6 19 88 31 05',
        email: 'ma.lefevre@exemple.fr',
        bloodGroup: 'B-',
        allergies: 'Iode (produit de contraste)',
        notes: 'Antécédent d’entorse lombaire · Suivi IRM en cours.',
        insuranceNumber: '1 74 11 33 108 055 41',
        lastVisit: '2026-12-04',
      },
      {
        id: 'pat-4',
        dossierNumber: 'MK-2026-0218',
        fullName: 'Sofia Benali',
        birthDate: '1995-02-11',
        gender: 'F',
        phone: '+33 6 58 29 74 63',
        email: 'sofia.benali@exemple.fr',
        bloodGroup: 'AB+',
        allergies: 'Aucune allergie connue',
        notes: 'Bilan ferrique trimestriel prescrit par médecine interne.',
        insuranceNumber: '2 95 02 13 088 190 07',
        lastVisit: '2026-12-06',
      },
    ],
    appointments: [
      {
        id: 'apt-101',
        patientId: 'pat-1',
        patientName: 'Amélie Laurent',
        serviceId: 'srv-cardio',
        serviceName: 'Cardiologie & Rythmologie',
        doctorName: 'Dr. Arthur Bennett',
        date: '2026-12-09',
        time: '09:30',
        reason: 'Contrôle annuel et lecture ECG de repos',
        room: 'Salle A-204',
        status: 'Confirmé',
        createdAt: '2026-12-01T09:15:00.000Z',
      },
      {
        id: 'apt-102',
        patientId: 'pat-1',
        patientName: 'Amélie Laurent',
        serviceId: 'srv-general',
        serviceName: 'Médecine Générale & Interne',
        doctorName: 'Dr. Thomas Kabasele',
        date: '2026-12-14',
        time: '14:15',
        reason: 'Renouvellement d’ordonnance et bilan hivernal',
        room: 'Cabinet C-08',
        status: 'En attente',
        createdAt: '2026-12-06T16:40:00.000Z',
      },
      {
        id: 'apt-103',
        patientId: 'pat-2',
        patientName: 'Lucas Ndiaye',
        serviceId: 'srv-pedia',
        serviceName: 'Pédiatrie & Néonatologie',
        doctorName: 'Dr. Claire Moreau',
        date: '2026-12-08',
        time: '10:30',
        reason: 'Visite de croissance 8 ans et rappel vaccin',
        room: 'Box B-112',
        status: 'Confirmé',
        createdAt: '2026-12-03T11:20:00.000Z',
      },
      {
        id: 'apt-104',
        patientId: 'pat-3',
        patientName: 'Marc-Antoine Lefèvre',
        serviceId: 'srv-radio',
        serviceName: 'Imagerie Médicale & Radiologie',
        doctorName: 'Dr. Nadia El Amrani',
        date: '2026-12-07',
        time: '16:00',
        reason: 'Consultation pré-examen rachis lombaire',
        room: 'Unité IRM-2',
        status: 'En attente',
        createdAt: '2026-12-05T14:05:00.000Z',
      },
      {
        id: 'apt-105',
        patientId: 'pat-1',
        patientName: 'Amélie Laurent',
        serviceId: 'srv-labo',
        serviceName: 'Laboratoire d’Analyses Biomédicales',
        doctorName: 'Dr. Henri Delacroix',
        date: '2026-11-28',
        time: '08:00',
        reason: 'Prélèvement bilan lipidique à jeun',
        room: 'Accueil Labo 2',
        status: 'Terminé',
        createdAt: '2026-11-20T10:00:00.000Z',
      },
    ],
    exams: [
      {
        id: 'exm-201',
        patientId: 'pat-1',
        patientName: 'Amélie Laurent',
        examType: 'Bilan sanguin complet (NFS + Ionogramme)',
        category: 'Biologie',
        requestedDate: '2026-11-28',
        scheduledSlot: '2026-11-28 · 08:15',
        room: 'Labo Box 3',
        priority: 'Standard',
        clinicalNote: 'Bilan annuel à jeun demandé avant consultation cardiologique.',
        status: 'Résultat disponible',
        resultSummary:
          'Hémoglobine 13,6 g/dL, glycémie à jeun 0,91 g/L, bilan lipidique dans les valeurs de référence. Aucune anomalie détectée.',
        prescribedBy: 'Dr. Arthur Bennett',
        createdAt: '2026-11-24T09:00:00.000Z',
      },
      {
        id: 'exm-202',
        patientId: 'pat-1',
        patientName: 'Amélie Laurent',
        examType: 'Électrocardiogramme d’effort (ECG)',
        category: 'Cardiologie',
        requestedDate: '2026-12-10',
        scheduledSlot: '2026-12-10 · 11:00',
        room: 'Salle Cardio A-209',
        priority: 'Standard',
        clinicalNote: 'Évaluation de tolérance à l’effort physique modéré.',
        status: 'Programmé',
        prescribedBy: 'Dr. Arthur Bennett',
        createdAt: '2026-12-04T15:30:00.000Z',
      },
      {
        id: 'exm-203',
        patientId: 'pat-3',
        patientName: 'Marc-Antoine Lefèvre',
        examType: 'IRM Lombaire sans injection',
        category: 'Imagerie',
        requestedDate: '2026-12-09',
        priority: 'Prioritaire',
        clinicalNote: 'Douleur sciatique persistante depuis 3 semaines. Attention : allergie iode signalée.',
        status: 'Demandé',
        prescribedBy: 'Dr. Thomas Kabasele',
        createdAt: '2026-12-06T11:45:00.000Z',
      },
      {
        id: 'exm-204',
        patientId: 'pat-4',
        patientName: 'Sofia Benali',
        examType: 'Dosage Ferritine & Vitamine D',
        category: 'Biologie',
        requestedDate: '2026-12-07',
        scheduledSlot: '2026-12-07 · 08:45',
        room: 'Labo Box 1',
        priority: 'Standard',
        clinicalNote: 'Fatigue persistante automne-hiver.',
        status: 'En cours',
        prescribedBy: 'Dr. Thomas Kabasele',
        createdAt: '2026-12-06T08:10:00.000Z',
      },
    ],
    products: [
      {
        id: 'med-1',
        name: 'Paracétamol Hospitalier 500 mg',
        molecule: 'Paracétamol',
        category: 'Antalgiques',
        dosage: 'Boîte de 16 comprimés',
        unitPrice: 4.5,
        stock: 142,
        minThreshold: 30,
        requiresPrescription: false,
        locationShelf: 'Rayon A1 · Étagère 2',
        description:
          'Antalgique et antipyrétique de première intention pour douleurs légères à modérées et fièvre.',
        imageUrl: '/src/assets/images/pharmacy_care_pack_1796642262563.jpg',
      },
      {
        id: 'med-2',
        name: 'Amoxicilline Acide Clavulanique 1g',
        molecule: 'Amoxicilline / Ac. clavulanique',
        category: 'Antibiotiques',
        dosage: 'Boîte de 12 comprimés pelliculés',
        unitPrice: 12.8,
        stock: 18,
        minThreshold: 25,
        requiresPrescription: true,
        locationShelf: 'Rayon B3 · Réserve sécurisée',
        description: 'Antibiotique à large spectre délivré uniquement sur présentation d’ordonnance hospitalière.',
      },
      {
        id: 'med-3',
        name: 'Sérum Physiologique Stérile 0,9%',
        molecule: 'Chlorure de sodium',
        category: 'Premiers secours',
        dosage: 'Coffret de 30 unidoses 5 ml',
        unitPrice: 6.2,
        stock: 86,
        minThreshold: 20,
        requiresPrescription: false,
        locationShelf: 'Rayon C1 · Soins externes',
        description: 'Solution stérile pour lavage nasal, oculaire et nettoyage des plaies superficielles.',
      },
      {
        id: 'med-4',
        name: 'Sirop Pédiatrique Ibuprofène 20 mg/ml',
        molecule: 'Ibuprofène suspension buvable',
        category: 'Pédiatrie',
        dosage: 'Flacon 150 ml avec pipette graduée',
        unitPrice: 7.9,
        stock: 11,
        minThreshold: 15,
        requiresPrescription: false,
        locationShelf: 'Rayon P2 · Pédiatrie',
        description: 'Suspension buvable adaptée à l’enfant dès 3 mois pour fièvre et douleurs inflammatoires.',
        imageUrl: '/src/assets/images/pharmacy_care_pack_1796642262563.jpg',
      },
      {
        id: 'med-5',
        name: 'Bisoprolol Cardio 2,5 mg',
        molecule: 'Fumarate de bisoprolol',
        category: 'Cardiovasculaire',
        dosage: 'Boîte de 30 comprimés sécables',
        unitPrice: 9.4,
        stock: 54,
        minThreshold: 20,
        requiresPrescription: true,
        locationShelf: 'Rayon D4 · Cardiologie',
        description: 'Bêtabloquant sélectif indiqué dans l’hypertension artérielle et le suivi cardiaque chronique.',
      },
      {
        id: 'med-6',
        name: 'Trousse Pansements Stériles & Antiseptique',
        molecule: 'Chlorhexidine aqueuse 0,5% + Compresses',
        category: 'Premiers secours',
        dosage: 'Kit stérile 14 pièces',
        unitPrice: 14.0,
        stock: 0,
        minThreshold: 12,
        requiresPrescription: false,
        locationShelf: 'Rayon C2 · Soins externes',
        description: 'Kit complet de désinfection et protection post-acte ambulatoire.',
      },
    ],
    orders: [
      {
        id: 'ord-301',
        patientId: 'pat-1',
        patientName: 'Amélie Laurent',
        items: [
          {productId: 'med-5', name: 'Bisoprolol Cardio 2,5 mg', quantity: 1, unitPrice: 9.4},
          {productId: 'med-1', name: 'Paracétamol Hospitalier 500 mg', quantity: 2, unitPrice: 4.5},
        ],
        totalAmount: 18.4,
        prescriptionCode: 'ORD-2026-8841',
        deliveryMode: 'Retrait au comptoir',
        roomOrNote: 'Comptoir Pharmacie Centrale · Hall A',
        status: 'Prête au retrait',
        createdAt: '2026-12-06T17:10:00.000Z',
      },
      {
        id: 'ord-302',
        patientId: 'pat-2',
        patientName: 'Lucas Ndiaye',
        items: [
          {productId: 'med-3', name: 'Sérum Physiologique Stérile 0,9%', quantity: 1, unitPrice: 6.2},
          {productId: 'med-4', name: 'Sirop Pédiatrique Ibuprofène 20 mg/ml', quantity: 1, unitPrice: 7.9},
        ],
        totalAmount: 14.1,
        deliveryMode: 'Livraison en chambre',
        roomOrNote: 'Chambre B-104 · Service Pédiatrie',
        status: 'En préparation',
        createdAt: '2026-12-07T08:40:00.000Z',
      },
    ],
  };
}

let writeLock: Promise<void> = Promise.resolve();

async function ensureDb(): Promise<StoredDatabase> {
  await fs.mkdir(DATA_DIR, {recursive: true});
  await fs.mkdir(UPLOADS_DIR, {recursive: true});
  try {
    const raw = await fs.readFile(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as StoredDatabase;
    if (!parsed.patientCodeHashes) parsed.patientCodeHashes = {};
    return parsed;
  } catch {
    const seed = createSeedDatabase();
    await fs.writeFile(DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
}

async function withDb<T>(mutator: (db: StoredDatabase) => T | Promise<T>): Promise<T> {
  let result!: T;
  const next = writeLock.then(async () => {
    const db = await ensureDb();
    result = await mutator(db);
    await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
  });
  writeLock = next.catch(() => undefined);
  await next;
  return result;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function toPublicPatient(p: Patient, db: StoredDatabase): Patient {
  return {
    ...p,
    hasAccessCode: Boolean(db.patientCodeHashes?.[p.id]),
  };
}

function detectImageExtension(buf: Buffer): {ext: string; mime: string} | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return {ext: 'png', mime: 'image/png'};
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return {ext: 'jpg', mime: 'image/jpeg'};
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return {ext: 'webp', mime: 'image/webp'};
  }
  return null;
}

async function startServer() {
  await ensureDb();

  const app = express();
  app.use(express.json({limit: '4mb'}));

  // Serve validated uploaded medicine images securely
  app.get('/uploads/:filename', async (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
      res.status(400).json({error: 'Nom de fichier invalide.'});
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({error: 'Accès refusé.'});
      return;
    }
    try {
      const data = await fs.readFile(targetPath);
      const ext = path.extname(filename).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(data);
    } catch {
      res.status(404).json({error: 'Image introuvable.'});
    }
  });

  // Public auth status (exposes only non-sensitive patient selection summaries)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const db = await ensureDb();
      const envCode = (process.env.MEDIKIN_AGENT_CODE || '').trim();
      res.json({
        agentCodeConfigured: Boolean(envCode || db.agentCodeHash),
        patients: db.patients.map((p) => ({
          id: p.id,
          dossierNumber: p.dossierNumber,
          fullName: p.fullName,
          hasAccessCode: Boolean(db.patientCodeHashes?.[p.id]),
        })),
      });
    } catch {
      res.status(500).json({error: 'Impossible de vérifier l’état de connexion.'});
    }
  });

  // First-run atomic claim for hospital staff code (locked once configured or env set)
  app.post('/api/auth/claim-agent', async (req, res) => {
    const {code, displayName} = req.body ?? {};
    if (!isValidAccessCode(code)) {
      res.status(400).json({error: 'Le code d’accès doit contenir entre 4 et 32 caractères.'});
      return;
    }
    const envCode = (process.env.MEDIKIN_AGENT_CODE || '').trim();
    if (envCode) {
      res.status(409).json({error: 'Un code agent est déjà configuré par l’environnement.'});
      return;
    }

    try {
      const session = await withDb((db) => {
        if (db.agentCodeHash) {
          throw new Error('ALREADY_CLAIMED');
        }
        db.agentCodeHash = hashCode(code.trim());
        const name = String(displayName || 'Agent Hospitalier').trim().slice(0, 60) || 'Agent Hospitalier';
        return createSession('staff', name);
      });
      res.status(201).json(session);
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        res.status(409).json({error: 'Le code agent est déjà initialisé. Utilisez la connexion.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de l’initialisation du code agent.'});
    }
  });

  // First-run atomic claim for a patient who does not have a personal access code yet
  app.post('/api/auth/claim-patient', async (req, res) => {
    const {patientId, code} = req.body ?? {};
    if (!patientId || !isValidAccessCode(code)) {
      res.status(400).json({error: 'Veuillez choisir un code personnel (4 à 32 caractères).'});
      return;
    }

    try {
      const session = await withDb((db) => {
        const patient = db.patients.find((p) => p.id === patientId);
        if (!patient) throw new Error('NOT_FOUND');
        if (!db.patientCodeHashes) db.patientCodeHashes = {};
        if (db.patientCodeHashes[patient.id]) {
          throw new Error('ALREADY_CLAIMED');
        }
        db.patientCodeHashes[patient.id] = hashCode(code.trim());
        return createSession('patient', patient.fullName, patient.id);
      });
      res.status(201).json(session);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Dossier patient introuvable.'});
        return;
      }
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        res.status(409).json({error: 'Ce dossier possède déjà un code. Saisissez-le pour vous connecter.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de l’activation du code patient.'});
    }
  });

  // Login with access code (Patient or Agent)
  app.post('/api/auth/login', async (req, res) => {
    const {role, patientId, code, displayName} = req.body ?? {};
    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({error: 'Veuillez saisir votre code d’accès.'});
      return;
    }

    try {
      const db = await ensureDb();
      const trimmedCode = code.trim();

      if (role === 'staff') {
        const envCode = (process.env.MEDIKIN_AGENT_CODE || '').trim();
        let valid = false;
        if (envCode) {
          valid = verifyPlainEnvCode(trimmedCode, envCode);
        } else if (db.agentCodeHash) {
          valid = verifyHashedCode(trimmedCode, db.agentCodeHash);
        } else {
          res.status(400).json({error: 'Aucun code agent initialisé. Créez-le d’abord.'});
          return;
        }
        if (!valid) {
          res.status(401).json({error: 'Code agent incorrect.'});
          return;
        }
        const name = String(displayName || 'Agent Hospitalier').trim().slice(0, 60) || 'Agent Hospitalier';
        res.json(createSession('staff', name));
        return;
      }

      if (role === 'patient') {
        const patient = db.patients.find((p) => p.id === patientId);
        if (!patient) {
          res.status(404).json({error: 'Dossier patient introuvable.'});
          return;
        }
        const storedHash = db.patientCodeHashes?.[patient.id];
        if (!storedHash) {
          res.status(400).json({error: 'Aucun code n’est encore défini pour ce dossier.'});
          return;
        }
        if (!verifyHashedCode(trimmedCode, storedHash)) {
          res.status(401).json({error: 'Code patient incorrect.'});
          return;
        }
        res.json(createSession('patient', patient.fullName, patient.id));
        return;
      }

      res.status(400).json({error: 'Rôle de connexion invalide.'});
    } catch {
      res.status(500).json({error: 'Erreur lors de la connexion.'});
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      sessions.delete(header.slice('Bearer '.length).trim());
    }
    res.json({ok: true});
  });

  // Scoped bootstrap according to authenticated role
  app.get('/api/bootstrap', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = await ensureDb();
      const session = req.session!;
      if (session.role === 'staff') {
        res.json({
          services: db.services,
          patients: db.patients.map((p) => toPublicPatient(p, db)),
          appointments: db.appointments,
          exams: db.exams,
          products: db.products,
          orders: db.orders,
        });
        return;
      }

      const pid = session.patientId;
      res.json({
        services: db.services,
        patients: db.patients.filter((p) => p.id === pid).map((p) => toPublicPatient(p, db)),
        appointments: db.appointments.filter((a) => a.patientId === pid),
        exams: db.exams.filter((e) => e.patientId === pid),
        products: db.products,
        orders: db.orders.filter((o) => o.patientId === pid),
      });
    } catch {
      res.status(500).json({error: 'Impossible de charger les données hospitalières.'});
    }
  });

  app.post('/api/appointments', requireAuth, async (req: AuthenticatedRequest, res) => {
    const {patientId, serviceId, date, time, reason} = req.body ?? {};
    const session = req.session!;
    const effectivePatientId = session.role === 'patient' ? session.patientId : patientId;

    if (!effectivePatientId || !serviceId || !date || !time || !reason) {
      res.status(400).json({error: 'Tous les champs du rendez-vous sont requis.'});
      return;
    }

    try {
      const created = await withDb((db) => {
        const patient = db.patients.find((p) => p.id === effectivePatientId);
        const service = db.services.find((s) => s.id === serviceId);
        if (!patient || !service) {
          throw new Error('NOT_FOUND');
        }
        const appointment: Appointment = {
          id: makeId('apt'),
          patientId: patient.id,
          patientName: patient.fullName,
          serviceId: service.id,
          serviceName: service.name,
          doctorName: service.leadDoctor,
          date: String(date).slice(0, 10),
          time: String(time).slice(0, 5),
          reason: String(reason).trim().slice(0, 280),
          room: `${service.building} · ${service.floor}`,
          status: 'En attente',
          createdAt: new Date().toISOString(),
        };
        db.appointments.unshift(appointment);
        return appointment;
      });
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Patient ou service introuvable.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de la création du rendez-vous.'});
    }
  });

  app.patch('/api/appointments/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const {id} = req.params;
    const {status, date, time, room} = req.body ?? {};
    const session = req.session!;
    const allowedStatuses: AppointmentStatus[] = ['En attente', 'Confirmé', 'Terminé', 'Annulé'];

    try {
      const updated = await withDb((db) => {
        const apt = db.appointments.find((a) => a.id === id);
        if (!apt) throw new Error('NOT_FOUND');

        if (session.role === 'patient') {
          if (apt.patientId !== session.patientId) throw new Error('FORBIDDEN');
          if (status !== 'Annulé') throw new Error('FORBIDDEN');
          apt.status = 'Annulé';
          return apt;
        }

        if (status !== undefined) {
          if (!allowedStatuses.includes(status)) throw new Error('INVALID_STATUS');
          apt.status = status;
        }
        if (date) apt.date = String(date).slice(0, 10);
        if (time) apt.time = String(time).slice(0, 5);
        if (room) apt.room = String(room).trim().slice(0, 80);
        return apt;
      });
      res.json(updated);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'NOT_FOUND') {
          res.status(404).json({error: 'Rendez-vous introuvable.'});
          return;
        }
        if (err.message === 'FORBIDDEN') {
          res.status(403).json({error: 'Action non autorisée sur ce rendez-vous.'});
          return;
        }
        if (err.message === 'INVALID_STATUS') {
          res.status(400).json({error: 'Statut de rendez-vous invalide.'});
          return;
        }
      }
      res.status(500).json({error: 'Erreur lors de la mise à jour du rendez-vous.'});
    }
  });

  app.post('/api/exams', requireAuth, async (req: AuthenticatedRequest, res) => {
    const {patientId, examType, category, requestedDate, priority, clinicalNote} = req.body ?? {};
    const session = req.session!;
    const effectivePatientId = session.role === 'patient' ? session.patientId : patientId;

    if (!effectivePatientId || !examType || !category || !requestedDate) {
      res.status(400).json({error: 'Les informations de demande d’examen sont incomplètes.'});
      return;
    }

    try {
      const created = await withDb((db) => {
        const patient = db.patients.find((p) => p.id === effectivePatientId);
        if (!patient) throw new Error('NOT_FOUND');
        const exam: ExamRequest = {
          id: makeId('exm'),
          patientId: patient.id,
          patientName: patient.fullName,
          examType: String(examType).trim().slice(0, 140),
          category,
          requestedDate: String(requestedDate).slice(0, 10),
          priority: priority || 'Standard',
          clinicalNote: String(clinicalNote || 'Demande enregistrée via MediKin').trim().slice(0, 400),
          status: 'Demandé',
          prescribedBy: 'Demande patient / Orientation clinique',
          createdAt: new Date().toISOString(),
        };
        db.exams.unshift(exam);
        return exam;
      });
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Patient introuvable.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de la demande d’examen.'});
    }
  });

  app.patch('/api/exams/:id', requireStaff, async (req, res) => {
    const {id} = req.params;
    const {status, scheduledSlot, room, resultSummary} = req.body ?? {};
    const allowed: ExamStatus[] = ['Demandé', 'Programmé', 'En cours', 'Résultat disponible'];

    try {
      const updated = await withDb((db) => {
        const exam = db.exams.find((e) => e.id === id);
        if (!exam) throw new Error('NOT_FOUND');
        if (status !== undefined) {
          if (!allowed.includes(status)) throw new Error('INVALID_STATUS');
          exam.status = status;
        }
        if (scheduledSlot !== undefined) exam.scheduledSlot = String(scheduledSlot).trim().slice(0, 60);
        if (room !== undefined) exam.room = String(room).trim().slice(0, 60);
        if (resultSummary !== undefined) exam.resultSummary = String(resultSummary).trim().slice(0, 800);
        return exam;
      });
      res.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Examen introuvable.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de la mise à jour de l’examen.'});
    }
  });

  app.post('/api/patients', requireStaff, async (req, res) => {
    const {
      fullName,
      birthDate,
      gender,
      phone,
      email,
      bloodGroup,
      allergies,
      notes,
      insuranceNumber,
      accessCode,
    } = req.body ?? {};
    if (!fullName || !birthDate || !phone) {
      res.status(400).json({error: 'Nom complet, date de naissance et téléphone sont requis.'});
      return;
    }
    if (accessCode && !isValidAccessCode(accessCode)) {
      res.status(400).json({error: 'Le code d’accès patient doit contenir entre 4 et 32 caractères.'});
      return;
    }

    try {
      const created = await withDb((db) => {
        const nextNum = 220 + db.patients.length + 1;
        const patient: Patient = {
          id: makeId('pat'),
          dossierNumber: `MK-2026-0${nextNum}`,
          fullName: String(fullName).trim().slice(0, 100),
          birthDate: String(birthDate).slice(0, 10),
          gender: gender === 'M' ? 'M' : 'F',
          phone: String(phone).trim().slice(0, 30),
          email: String(email || '').trim().slice(0, 100),
          bloodGroup: String(bloodGroup || 'Non renseigné').trim().slice(0, 16),
          allergies: String(allergies || 'Aucune allergie connue').trim().slice(0, 200),
          notes: String(notes || '').trim().slice(0, 500),
          insuranceNumber: String(insuranceNumber || 'En cours de vérification').trim().slice(0, 40),
          lastVisit: new Date().toISOString().slice(0, 10),
        };
        db.patients.unshift(patient);
        if (!db.patientCodeHashes) db.patientCodeHashes = {};
        if (isValidAccessCode(accessCode)) {
          db.patientCodeHashes[patient.id] = hashCode(accessCode.trim());
        }
        return toPublicPatient(patient, db);
      });
      res.status(201).json(created);
    } catch {
      res.status(500).json({error: 'Impossible de créer le dossier patient.'});
    }
  });

  app.patch('/api/patients/:id', requireStaff, async (req, res) => {
    const {id} = req.params;
    const {
      fullName,
      birthDate,
      gender,
      phone,
      email,
      bloodGroup,
      allergies,
      notes,
      insuranceNumber,
      newAccessCode,
    } = req.body ?? {};
    if (newAccessCode && !isValidAccessCode(newAccessCode)) {
      res.status(400).json({error: 'Le nouveau code d’accès doit contenir entre 4 et 32 caractères.'});
      return;
    }

    try {
      const updated = await withDb((db) => {
        const patient = db.patients.find((p) => p.id === id);
        if (!patient) throw new Error('NOT_FOUND');
        if (fullName !== undefined && String(fullName).trim()) {
          patient.fullName = String(fullName).trim().slice(0, 100);
          for (const apt of db.appointments) {
            if (apt.patientId === patient.id) apt.patientName = patient.fullName;
          }
          for (const exm of db.exams) {
            if (exm.patientId === patient.id) exm.patientName = patient.fullName;
          }
          for (const ord of db.orders) {
            if (ord.patientId === patient.id) ord.patientName = patient.fullName;
          }
        }
        if (birthDate !== undefined) patient.birthDate = String(birthDate).slice(0, 10);
        if (gender === 'M' || gender === 'F') patient.gender = gender;
        if (phone !== undefined) patient.phone = String(phone).trim().slice(0, 30);
        if (email !== undefined) patient.email = String(email).trim().slice(0, 100);
        if (bloodGroup !== undefined) patient.bloodGroup = String(bloodGroup).trim().slice(0, 16);
        if (allergies !== undefined) patient.allergies = String(allergies).trim().slice(0, 200);
        if (notes !== undefined) patient.notes = String(notes).trim().slice(0, 500);
        if (insuranceNumber !== undefined) {
          patient.insuranceNumber = String(insuranceNumber).trim().slice(0, 40);
        }
        if (isValidAccessCode(newAccessCode)) {
          if (!db.patientCodeHashes) db.patientCodeHashes = {};
          db.patientCodeHashes[patient.id] = hashCode(newAccessCode.trim());
        }
        return toPublicPatient(patient, db);
      });
      res.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Dossier patient introuvable.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de la mise à jour du dossier.'});
    }
  });

  app.delete('/api/patients/:id', requireStaff, async (req, res) => {
    const {id} = req.params;
    try {
      await withDb((db) => {
        const idx = db.patients.findIndex((p) => p.id === id);
        if (idx === -1) throw new Error('NOT_FOUND');
        db.patients.splice(idx, 1);
        if (db.patientCodeHashes) delete db.patientCodeHashes[id];
        db.appointments = db.appointments.filter((a) => a.patientId !== id);
        db.exams = db.exams.filter((e) => e.patientId !== id);
        db.orders = db.orders.filter((o) => o.patientId !== id);
      });
      res.json({ok: true});
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Dossier patient introuvable.'});
        return;
      }
      res.status(500).json({error: 'Impossible de supprimer le dossier patient.'});
    }
  });

  // Upload a medicine image safely (validates magic bytes, confines to UPLOADS_DIR)
  app.post('/api/pharmacy/upload-image', requireStaff, async (req, res) => {
    const {dataUrl} = req.body ?? {};
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({error: 'Format d’image invalide.'});
      return;
    }
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      res.status(400).json({error: 'Contenu image invalide.'});
      return;
    }
    const base64Data = dataUrl.slice(commaIdx + 1);
    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({error: 'L’image doit être inférieure à 2 Mo.'});
      return;
    }
    const detected = detectImageExtension(buffer);
    if (!detected) {
      res.status(400).json({error: 'Seuls les formats JPEG, PNG et WebP sont acceptés.'});
      return;
    }

    try {
      await fs.mkdir(UPLOADS_DIR, {recursive: true});
      const filename = `med_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(403).json({error: 'Chemin de stockage invalide.'});
        return;
      }
      await fs.writeFile(targetPath, buffer);
      res.status(201).json({imageUrl: `/uploads/${filename}`});
    } catch {
      res.status(500).json({error: 'Erreur lors de l’enregistrement de l’image.'});
    }
  });

  app.post('/api/pharmacy/products', requireStaff, async (req, res) => {
    const {
      name,
      molecule,
      category,
      dosage,
      unitPrice,
      stock,
      minThreshold,
      requiresPrescription,
      locationShelf,
      description,
      imageUrl,
    } = req.body ?? {};
    if (!name || !molecule || !category || unitPrice === undefined || stock === undefined) {
      res.status(400).json({error: 'Informations produit incomplètes.'});
      return;
    }

    try {
      const created = await withDb((db) => {
        const product: PharmacyProduct = {
          id: makeId('med'),
          name: String(name).trim().slice(0, 120),
          molecule: String(molecule).trim().slice(0, 120),
          category,
          dosage: String(dosage || 'Conditionnement standard').trim().slice(0, 80),
          unitPrice: Math.max(0.5, Number(unitPrice)),
          stock: Math.max(0, Math.round(Number(stock))),
          minThreshold: Math.max(1, Math.round(Number(minThreshold ?? 15))),
          requiresPrescription: Boolean(requiresPrescription),
          locationShelf: String(locationShelf || 'Rayon Principal').trim().slice(0, 60),
          description: String(description || 'Produit pharmaceutique référencé à la pharmacie hospitalière.')
            .trim()
            .slice(0, 320),
          imageUrl: sanitizeImageUrl(imageUrl),
        };
        db.products.unshift(product);
        return product;
      });
      res.status(201).json(created);
    } catch {
      res.status(500).json({error: 'Impossible d’ajouter le produit.'});
    }
  });

  app.patch('/api/pharmacy/products/:id', requireStaff, async (req, res) => {
    const {id} = req.params;
    const {stockDelta, stock, minThreshold, unitPrice, imageUrl} = req.body ?? {};

    try {
      const updated = await withDb((db) => {
        const product = db.products.find((p) => p.id === id);
        if (!product) throw new Error('NOT_FOUND');
        if (typeof stockDelta === 'number' && Number.isFinite(stockDelta)) {
          product.stock = Math.max(0, product.stock + Math.round(stockDelta));
        }
        if (typeof stock === 'number' && Number.isFinite(stock)) {
          product.stock = Math.max(0, Math.round(stock));
        }
        if (typeof minThreshold === 'number' && Number.isFinite(minThreshold)) {
          product.minThreshold = Math.max(1, Math.round(minThreshold));
        }
        if (typeof unitPrice === 'number' && Number.isFinite(unitPrice)) {
          product.unitPrice = Math.max(0.1, Number(unitPrice));
        }
        if (imageUrl !== undefined) {
          product.imageUrl = imageUrl === '' ? undefined : sanitizeImageUrl(imageUrl);
        }
        return product;
      });
      res.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Produit introuvable.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de la mise à jour du produit.'});
    }
  });

  app.post('/api/pharmacy/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    const {patientId, items, prescriptionCode, deliveryMode, roomOrNote} = req.body ?? {};
    const session = req.session!;
    const effectivePatientId = session.role === 'patient' ? session.patientId : patientId;

    if (!effectivePatientId || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({error: 'Votre panier est vide ou le patient n’est pas identifié.'});
      return;
    }

    try {
      const payload = await withDb((db) => {
        const patient = db.patients.find((p) => p.id === effectivePatientId);
        if (!patient) throw new Error('PATIENT_NOT_FOUND');

        let totalAmount = 0;
        const resolvedItems: PharmacyOrder['items'] = [];

        for (const reqItem of items) {
          const qty = Math.max(1, Math.round(Number(reqItem.quantity || 1)));
          const product = db.products.find((p) => p.id === reqItem.productId);
          if (!product) throw new Error('PRODUCT_NOT_FOUND');
          if (product.stock < qty) {
            throw new Error(`INSUFFICIENT_STOCK:${product.name}`);
          }
          if (product.requiresPrescription && !String(prescriptionCode || '').trim()) {
            throw new Error(`PRESCRIPTION_REQUIRED:${product.name}`);
          }
          resolvedItems.push({
            productId: product.id,
            name: product.name,
            quantity: qty,
            unitPrice: product.unitPrice,
          });
          totalAmount += product.unitPrice * qty;
        }

        for (const item of resolvedItems) {
          const product = db.products.find((p) => p.id === item.productId)!;
          product.stock -= item.quantity;
        }

        const order: PharmacyOrder = {
          id: makeId('ord'),
          patientId: patient.id,
          patientName: patient.fullName,
          items: resolvedItems,
          totalAmount: Number(totalAmount.toFixed(2)),
          prescriptionCode: prescriptionCode ? String(prescriptionCode).trim().slice(0, 40) : undefined,
          deliveryMode: deliveryMode === 'Livraison en chambre' ? 'Livraison en chambre' : 'Retrait au comptoir',
          roomOrNote: roomOrNote ? String(roomOrNote).trim().slice(0, 120) : undefined,
          status: 'En préparation',
          createdAt: new Date().toISOString(),
        };
        db.orders.unshift(order);
        return {order, products: db.products};
      });

      res.status(201).json(payload);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'PATIENT_NOT_FOUND' || err.message === 'PRODUCT_NOT_FOUND') {
          res.status(404).json({error: 'Patient ou produit introuvable.'});
          return;
        }
        if (err.message.startsWith('INSUFFICIENT_STOCK:')) {
          res.status(409).json({error: `Stock insuffisant pour ${err.message.split(':')[1]}.`});
          return;
        }
        if (err.message.startsWith('PRESCRIPTION_REQUIRED:')) {
          res.status(400).json({error: `Un numéro d’ordonnance est requis pour ${err.message.split(':')[1]}.`});
          return;
        }
      }
      res.status(500).json({error: 'Impossible de valider la commande pharmacie.'});
    }
  });

  app.patch('/api/pharmacy/orders/:id', requireStaff, async (req, res) => {
    const {id} = req.params;
    const {status} = req.body ?? {};
    const allowed: PharmacyOrderStatus[] = ['En préparation', 'Prête au retrait', 'Délivrée', 'Annulée'];

    try {
      const payload = await withDb((db) => {
        const order = db.orders.find((o) => o.id === id);
        if (!order) throw new Error('NOT_FOUND');
        if (!allowed.includes(status)) throw new Error('INVALID_STATUS');

        const previousStatus = order.status;
        if (status === 'Annulée' && previousStatus !== 'Annulée' && previousStatus !== 'Délivrée') {
          for (const item of order.items) {
            const product = db.products.find((p) => p.id === item.productId);
            if (product) product.stock += item.quantity;
          }
        }
        order.status = status;
        return {order, products: db.products};
      });
      res.json(payload);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({error: 'Commande introuvable.'});
        return;
      }
      res.status(500).json({error: 'Erreur lors de la mise à jour de la commande.'});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MediKin server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
