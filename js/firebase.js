import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  setDoc,
  updateDoc,
  getDocs
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDw0Gjm1ShSTqsDHUHaqZdk77Hs9_QaiTI",
  authDomain: "depenses-couple-5223b.firebaseapp.com",
  projectId: "depenses-couple-5223b",
  storageBucket: "depenses-couple-5223b.firebasestorage.app",
  messagingSenderId: "853304581483",
  appId: "1:853304581483:web:0ca3fc1ecff3a17c06c02e",
  measurementId: "G-LF6R77FV4W"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Coleções e documentos
export const coupleRef = collection(db, "depenses");
export const personalRef = collection(db, "depenses_gabriel");
export const debtsRef = collection(db, "dividas_gabriel");
export const historyRef = collection(db, "historico_mensal_gabriel");
export const settingsDoc = doc(db, "settings_gabriel", "config");

// Re-exporta funções úteis do Firestore
export {
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  setDoc,
  updateDoc,
  getDocs
};