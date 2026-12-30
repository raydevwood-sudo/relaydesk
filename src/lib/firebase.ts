import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import appletFirebaseConfig from '../../firebase-applet-config.json';
import { resolveBackendConfig } from './backend/config';
import { resolveFirebaseSettings } from './firebaseConfig';

const backendCfg = resolveBackendConfig({
  runtime: typeof window !== 'undefined' ? window.__RELAYDESK_BACKEND__ : undefined,
  env: {
    provider: import.meta.env.VITE_BACKEND_PROVIDER,
    pocketbaseUrl: import.meta.env.VITE_POCKETBASE_URL,
    operatorEmail: import.meta.env.VITE_OPERATOR_EMAIL,
  },
});

const fallbackPlaceholder: FirebaseOptions = {
  apiKey: 'unused-in-pocketbase-mode',
  authDomain: 'localhost',
  projectId: 'unused-in-pocketbase-mode',
  appId: '1:0:web:0',
};

let resolved: ReturnType<typeof resolveFirebaseSettings> | null = null;
try {
  resolved = resolveFirebaseSettings({
    runtime: typeof window !== 'undefined' ? window.__RELAYDESK_FIREBASE_CONFIG__ : undefined,
    env: {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
      databaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID,
    },
    appletConfig: appletFirebaseConfig,
  });
} catch (err) {
  if (backendCfg.provider === 'firebase') {
    throw err;
  }
}

if (resolved?.warning && backendCfg.provider === 'firebase') {
  console.warn(resolved.warning);
}

const firebaseConfig: FirebaseOptions = resolved?.config ?? fallbackPlaceholder;
const firestoreDatabaseId = resolved?.databaseId ?? '(default)';

const app = initializeApp(firebaseConfig);
export const db =
  firestoreDatabaseId === '(default)' ? getFirestore(app) : getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = firebaseConfig.storageBucket
  ? getStorage(app, `gs://${firebaseConfig.storageBucket.replace(/^gs:\/\//, '')}`)
  : getStorage(app);
export const googleProvider = new GoogleAuthProvider();
export const OPERATOR_EMAIL = backendCfg.operatorEmail;
export const FIREBASE_META = {
  projectId: firebaseConfig.projectId ?? '',
  databaseId: firestoreDatabaseId,
  storageBucket: firebaseConfig.storageBucket ?? '',
};

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
