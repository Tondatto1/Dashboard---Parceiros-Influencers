import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { MeetingStatus } from '../types/commercial';

export const AUTHORIZED_DASHBOARD_EMAILS = [
  'cerutticonsultoria@gmail.com',
  'comercialagrovendedor@gmail.com',
] as const;

export function isAuthorizedDashboardEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (AUTHORIZED_DASHBOARD_EMAILS as readonly string[]).includes(normalized);
}

export interface PersistedSheetsIntegration {
  webAppUrl: string;
  token: string;
  spreadsheetTitle: string;
  updatedByEmail: string;
}

const SHEETS_INTEGRATION_PATH = 'settings/sheetsIntegration';
const APPS_SCRIPT_URL_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/.+/;

function clampStr(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function isValidAppsScriptWebAppUrl(raw: string): boolean {
  const cleaned = raw.trim();
  if (cleaned.length < 20 || cleaned.length > 512) return false;
  return APPS_SCRIPT_URL_PATTERN.test(cleaned);
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;
  const normalizedEmail = clampStr(user.email.toLowerCase(), 160);
  if (!isAuthorizedDashboardEmail(normalizedEmail)) return;

  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampStr(user.displayName || normalizedEmail.split('@')[0] || 'Usuário', 120);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: normalizedEmail,
        displayName,
        role: normalizedEmail === 'cerutticonsultoria@gmail.com' ? 'admin' : 'commercial',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function subscribeSheetsIntegration(
  onUpdate: (config: PersistedSheetsIntegration | null) => void,
  onPermissionError?: (err: Error) => void,
): Unsubscribe {
  const ref = doc(db, 'settings', 'sheetsIntegration');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      const data = snapshot.data();
      const webAppUrl = typeof data.webAppUrl === 'string' ? data.webAppUrl.trim() : '';
      if (!isValidAppsScriptWebAppUrl(webAppUrl)) {
        onUpdate(null);
        return;
      }
      onUpdate({
        webAppUrl,
        token: typeof data.token === 'string' ? data.token.trim() : '',
        spreadsheetTitle:
          typeof data.spreadsheetTitle === 'string'
            ? data.spreadsheetTitle.trim()
            : 'RASTREAMENTO',
        updatedByEmail:
          typeof data.updatedByEmail === 'string' ? data.updatedByEmail : '',
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, SHEETS_INTEGRATION_PATH);
      } catch (wrapped) {
        onPermissionError?.(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );
}

export async function saveSheetsIntegration(
  user: User,
  params: {
    webAppUrl: string;
    token?: string;
    spreadsheetTitle?: string;
  },
): Promise<PersistedSheetsIntegration> {
  if (!user.email || !user.emailVerified) {
    throw new Error('Usuário autenticado com e-mail verificado é obrigatório.');
  }

  const webAppUrl = clampStr(params.webAppUrl, 512);
  if (!isValidAppsScriptWebAppUrl(webAppUrl)) {
    throw new Error(
      'Informe uma URL válida do Web App do Google Apps Script (https://script.google.com/macros/s/.../exec).',
    );
  }

  const token = clampStr(params.token ?? '', 256);
  const spreadsheetTitle = clampStr(params.spreadsheetTitle || 'RASTREAMENTO', 160);
  const updatedByEmail = clampStr(user.email.toLowerCase(), 160);

  const ref = doc(db, 'settings', 'sheetsIntegration');
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        webAppUrl,
        token,
        spreadsheetTitle,
        updatedByUid: user.uid,
        updatedByEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        webAppUrl,
        token,
        spreadsheetTitle,
        updatedByUid: user.uid,
        updatedByEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SHEETS_INTEGRATION_PATH);
  }

  return {
    webAppUrl,
    token,
    spreadsheetTitle,
    updatedByEmail,
  };
}

export async function recordStatusAudit(
  user: User,
  params: {
    eventId: string;
    clientName: string;
    partner: string;
    previousStatus: MeetingStatus;
    nextStatus: MeetingStatus;
    previousSale: boolean;
    nextSale: boolean;
  },
): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const auditId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const auditPath = `statusAudit/${auditId}`;
  const effectiveNextSale = params.nextStatus === 'Realizada' ? Boolean(params.nextSale) : false;

  try {
    await setDoc(doc(db, 'statusAudit', auditId), {
      eventId: clampStr(params.eventId, 160),
      clientName: clampStr(params.clientName, 160),
      partner: clampStr(params.partner, 80),
      previousStatus: params.previousStatus,
      nextStatus: params.nextStatus,
      previousSale: Boolean(params.previousSale),
      nextSale: effectiveNextSale,
      updatedByUid: user.uid,
      updatedByEmail: clampStr(user.email.toLowerCase(), 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, auditPath);
  }
}
