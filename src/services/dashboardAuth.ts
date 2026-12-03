import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection } from './firebase';
import { ensureUserProfile, isAuthorizedDashboardEmail } from './firestoreStore';

export class DashboardAuthError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DashboardAuthError';
    this.code = code;
  }
}

export function subscribeFirebaseAuth(
  onUserChange: (user: User | null, unauthorizedEmail?: string | null) => void,
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      onUserChange(null, null);
      return;
    }

    const email = user.email?.trim().toLowerCase() ?? '';
    if (!user.emailVerified || !isAuthorizedDashboardEmail(email)) {
      const blockedEmail = email || null;
      await signOut(auth).catch(() => {});
      onUserChange(null, blockedEmail);
      return;
    }

    onUserChange(user, null);
    void testFirestoreConnection();
    void ensureUserProfile(user).catch((err) => {
      console.error('Erro ao sincronizar perfil no Firestore:', err);
    });
  });
}

async function applyPersistence(remember: boolean): Promise<void> {
  try {
    await setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence,
    );
  } catch {
    // alguns contextos restritos de iframe podem manter persistência em memória
  }
}

function mapFirebaseAuthError(err: unknown): DashboardAuthError {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (rawCode) {
    case 'auth/popup-closed-by-user':
      return new DashboardAuthError(
        rawCode,
        'A janela de autenticação do Google foi fechada antes da conclusão.',
      );
    case 'auth/popup-blocked':
      return new DashboardAuthError(
        rawCode,
        'O navegador bloqueou o pop-up do Google. Permita pop-ups para este painel e tente novamente.',
      );
    case 'auth/operation-not-allowed':
      return new DashboardAuthError(
        rawCode,
        'O login por e-mail e senha ainda não está ativado no Firebase Authentication. Use "Entrar com Google" acima ou ative E-mail/Senha no Console do Firebase.',
      );
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new DashboardAuthError(
        rawCode,
        'E-mail ou senha incorretos no Firebase Authentication. Caso ainda não tenha cadastrado a senha lá, entre usando o botão "Entrar com Google".',
      );
    case 'auth/too-many-requests':
      return new DashboardAuthError(
        rawCode,
        'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.',
      );
    case 'auth/network-request-failed':
      return new DashboardAuthError(
        rawCode,
        'Falha de conexão com o Firebase Authentication. Verifique sua internet.',
      );
    default:
      return new DashboardAuthError(
        rawCode || 'AUTH_ERROR',
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a autenticação no Firebase.',
      );
  }
}

export async function signInWithGoogle(remember: boolean): Promise<User> {
  await applyPersistence(remember);
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const email = result.user.email?.trim().toLowerCase() ?? '';
    if (!result.user.emailVerified || !isAuthorizedDashboardEmail(email)) {
      await signOut(auth).catch(() => {});
      throw new DashboardAuthError(
        'UNAUTHORIZED_EMAIL',
        `A conta "${email || 'selecionada'}" não tem permissão neste painel. Entre com comercialagrovendedor@gmail.com ou cerutticonsultoria@gmail.com.`,
      );
    }
    await ensureUserProfile(result.user);
    return result.user;
  } catch (err) {
    if (err instanceof DashboardAuthError) throw err;
    throw mapFirebaseAuthError(err);
  }
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
  remember: boolean;
}): Promise<User> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!isAuthorizedDashboardEmail(normalizedEmail)) {
    throw new DashboardAuthError(
      'UNAUTHORIZED_EMAIL',
      'Apenas contas autorizadas (comercialagrovendedor@gmail.com ou cerutticonsultoria@gmail.com) podem acessar o painel.',
    );
  }

  await applyPersistence(params.remember);
  try {
    const result = await signInWithEmailAndPassword(
      auth,
      normalizedEmail,
      params.password,
    );
    if (!result.user.emailVerified) {
      await sendEmailVerification(result.user).catch(() => {});
      await signOut(auth).catch(() => {});
      throw new DashboardAuthError(
        'EMAIL_NOT_VERIFIED',
        'Confirme o link de verificação enviado para o seu e-mail ou acesse diretamente pelo botão "Entrar com Google".',
      );
    }
    await ensureUserProfile(result.user);
    return result.user;
  } catch (err) {
    if (err instanceof DashboardAuthError) throw err;
    throw mapFirebaseAuthError(err);
  }
}

export async function getFreshFirebaseIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function logoutDashboard(): Promise<void> {
  await signOut(auth);
}
