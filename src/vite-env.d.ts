/// <reference types="vite/client" />

interface RuntimeFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
  databaseId?: string;
}

interface RuntimeBackendConfig {
  provider?: 'firebase' | 'pocketbase';
  pocketbaseUrl?: string;
  operatorEmail?: string;
}

interface ImportMetaEnv {
  readonly VITE_BACKEND_PROVIDER?: string;
  readonly VITE_POCKETBASE_URL?: string;
  readonly VITE_OPERATOR_EMAIL?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
  readonly VITE_FIREBASE_DATABASE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  __RELAYDESK_FIREBASE_CONFIG__?: RuntimeFirebaseConfig;
  __RELAYDESK_BACKEND__?: RuntimeBackendConfig;
}
