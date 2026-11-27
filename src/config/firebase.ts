import { initializeApp, getApps } from 'firebase/app';
import { getDatabase } from 'firebase/database';

export const firebaseConfig = {
  apiKey: "AIzaSyC0znBY8IC-klVTEB1_RkrwgfujhSqFpjA",
  authDomain: "betola-c60ac.firebaseapp.com",
  databaseURL: "https://betola-c60ac-default-rtdb.firebaseio.com",
  projectId: "betola-c60ac",
  storageBucket: "betola-c60ac.firebasestorage.app",
  messagingSenderId: "596354836274",
  appId: "1:596354836274:web:dd3b5a17aefc94912a992b",
  measurementId: "G-436J2LMX7V",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const rtdb = getDatabase(app);
