import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, addDoc, getDocs, query, orderBy, limit, startAfter, serverTimestamp, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-firestore.js";

const mainFirebaseConfig = {
    apiKey: "AIzaSyBgOAO72ArbW8dO7OSYsTVEQtRHT049U20",
    authDomain: "points2026-f5e50.firebaseapp.com",
    projectId: "points2026-f5e50",
    storageBucket: "points2026-f5e50.firebasestorage.app",
    messagingSenderId: "248724251417",
    appId: "1:248724251417:web:02d85cdc4addac98069b88"
};

const cobyFirebaseConfig = {
    apiKey: "AIzaSyAiO65zYyeRfuf6fCzosuW7OAVV47o47Js",
    authDomain: "coby-ai-328dd.firebaseapp.com",
    projectId: "coby-ai-328dd",
    storageBucket: "coby-ai-328dd.firebasestorage.app",
    messagingSenderId: "865530259286",
    appId: "1:248724251417:web:6feaa5781dc538700b18f7"
};

// points2026 is the single source of truth for users/{studentId} profile data.
// Reuse the default app when the shared site telemetry script initialized it first.
const existingMainApp = getApps().find(app => app.name === "[DEFAULT]");
if (existingMainApp && (
    existingMainApp.options.projectId !== mainFirebaseConfig.projectId ||
    existingMainApp.options.apiKey !== mainFirebaseConfig.apiKey
)) {
    throw new Error("기본 Firebase 앱이 points2026 프로젝트와 일치하지 않습니다.");
}
export const mainApp = existingMainApp || initializeApp(mainFirebaseConfig);
// 로그인 지속성은 /signin에서 설정된 값을 그대로 사용한다.
// COBY에서는 setPersistence를 다시 호출하지 않아 기존 세션을 변경하지 않는다.
export const auth = getAuth(mainApp);
export const mainDb = getFirestore(mainApp);

// The COBY project remains only for chat history, conversations and projects.
// Student identity/profile fields must always be read from mainDb/users/{studentId}.
export const db = getFirestore(initializeApp(cobyFirebaseConfig, "cobyApp"));
export const API_URL = "https://two5withcoding.onrender.com/chat";

export { getAuth, onAuthStateChanged, doc, getDoc, setDoc, collection, addDoc, getDocs, query, orderBy, limit, startAfter, serverTimestamp, updateDoc, deleteDoc };
