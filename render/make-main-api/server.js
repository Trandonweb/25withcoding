import express from "express";
import { randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import iconv from "iconv-lite";

const app = express();
const PORT = Number(process.env.PORT || 10000);

const PROJECT_ID = "points2026-f5e50";
const ALLOWED_ORIGIN = "https://25withcoding.kr";
const REPOSITORY = "Trandonweb/25withcoding";
const GITHUB_API = "https://api.github.com";
const FIRESTORE_API = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const ALLOWED_FILE =
  /^(?:make_main\/page[1-9][0-9]*\.json|make_main\/assets\/[A-Za-z0-9._-]{1,120}|data\/main-page\.json)$/;
const ALLOWED_DIRECTORY = new Set(["make_main", "make_main/assets"]);
const ADMIN_ROLES = new Set(["admin", "president", "vice", "committee_chair"]);

let adminApp;
function getFirebaseAdmin() {
  if (adminApp) return adminApp;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("Render 환경변수 FIREBASE_SERVICE_ACCOUNT_JSON이 설정되어 있지 않습니다.");
  let serviceAccount;
  try { serviceAccount = JSON.parse(raw); }
  catch { throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON 형식이 올바르지 않습니다."); }
  adminApp = getApps().find(item => item.name === "25withcoding-admin")
    || initializeApp({ credential: cert(serviceAccount), projectId: PROJECT_ID }, "25withcoding-admin");
  return adminApp;
}

const firebaseKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");

  const origin = req.get("Origin");
  if (origin) {
    if (origin !== ALLOWED_ORIGIN) {
      return res.status(403).json({ error: "허용되지 않은 출처입니다." });
    }
    res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }

  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.use(express.json({ limit: "6mb", strict: true }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "25withcoding-make-main-api" });
});

async function verifyFirebaseToken(token) {
  const { payload } = await jwtVerify(token, firebaseKeys, {
    issuer: `https://securetoken.google.com/${PROJECT_ID}`,
    audience: PROJECT_ID,
    algorithms: ["RS256"],
    clockTolerance: 60
  });

  const now = Math.floor(Date.now() / 1000);
  if (
    typeof payload.sub !== "string" ||
    !payload.sub ||
    typeof payload.exp !== "number" ||
    typeof payload.iat !== "number" ||
    typeof payload.auth_time !== "number" ||
    payload.exp <= now ||
    payload.iat > now + 60 ||
    payload.auth_time > now + 60
  ) {
    throw new Error("Firebase 로그인 정보가 유효하지 않습니다.");
  }

  const emailMatch = String(payload.email || "").match(
    /^(\d{5})@auth\.25withcoding\.kr$/i
  );
  if (!emailMatch) {
    throw new Error("동아리 계정으로 로그인해 주세요.");
  }

  return { studentId: emailMatch[1], uid: payload.sub };
}

async function verifyAdmin(token, studentId) {
  const response = await fetch(
    `${FIRESTORE_API}/users/${encodeURIComponent(studentId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    }
  );

  if (response.status === 401 || response.status === 403) {
    throw new Error("Firestore 사용자 권한을 확인할 수 없습니다. 로그인 상태와 Firestore 읽기 규칙을 확인해 주세요.");
  }
  if (response.status === 404) {
    throw new Error("사용자 계정 정보를 찾을 수 없습니다.");
  }
  if (!response.ok) {
    throw new Error("Firestore 관리자 권한 조회에 실패했습니다.");
  }

  const document = await response.json();
  const role = document.fields?.role?.stringValue;
  if (!ADMIN_ROLES.has(role)) {
    throw new Error("관리자 권한이 없습니다.");
  }
  return { studentId, role };
}

async function requireAdmin(req) {
  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Firebase 로그인이 필요합니다."), { status: 401 });
  const identity = await verifyFirebaseToken(match[1]);
  const admin = await verifyAdmin(match[1], identity.studentId);
  return { ...identity, ...admin };
}

function makeTemporaryPassword() {
  return randomBytes(18).toString("base64url") + "Aa1!";
}

app.post("/admin/users", async (req, res) => {
  try {
    const admin = await requireAdmin(req);
    const studentId = String(req.body?.studentId || "").trim();
    const name = String(req.body?.name || "").trim().slice(0, 40);
    const role = String(req.body?.role || "student");
    if (!/^\d{5}$/.test(studentId) || !name) return res.status(400).json({ error: "학번은 숫자 5자리, 이름은 필수입니다." });
    if (!["student", "vice", "president", "committee_chair"].includes(role)) return res.status(400).json({ error: "허용되지 않은 권한입니다." });
    if (admin.role === "vice" && role !== "student") return res.status(403).json({ error: "부회장은 학생 계정만 추가할 수 있습니다." });
    const firebaseAdmin = getFirebaseAdmin();
    const auth = getAuth(firebaseAdmin);
    const db = getAdminFirestore(firebaseAdmin);
    const userRef = db.collection("users").doc(studentId);
    if ((await userRef.get()).exists) return res.status(409).json({ error: "이미 등록된 학번입니다." });
    const email = studentId + "@auth.25withcoding.kr";
    const password = makeTemporaryPassword();
    const created = await auth.createUser({ email, password, displayName: name, emailVerified: true, disabled: false });
    try {
      await userRef.create({ name, role, settings: {}, createdAt: new Date().toISOString() });
    } catch (error) {
      await auth.deleteUser(created.uid).catch(() => {});
      throw error;
    }
    return res.status(201).json({ success: true, studentId, email, temporaryPassword: password });
  } catch (error) {
    console.error("Admin account creation failed", error);
    return res.status(error.status || (/로그인|토큰|인증/.test(error.message) ? 401 : 500)).json({ error: error.message || "계정을 생성하지 못했습니다." });
  }
});

app.post("/admin/users/reset-password", async (req, res) => {
  try {
    const admin = await requireAdmin(req);
    const ids = [...new Set((Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).map(value => String(value)))];
    if (!ids.length || ids.length > 100 || ids.some(id => !/^\d{5}$/.test(id))) {
      return res.status(400).json({ error: "초기화할 학번을 확인해 주세요. 한 번에 최대 100명까지 가능합니다." });
    }
    if (ids.includes(admin.studentId)) return res.status(409).json({ error: "현재 로그인한 관리자 본인의 비밀번호는 이 기능으로 초기화할 수 없습니다." });
    const firebaseAdmin = getFirebaseAdmin();
    const auth = getAuth(firebaseAdmin);
    const db = getAdminFirestore(firebaseAdmin);
    const results = [];
    for (const studentId of ids) {
      const ref = db.collection("users").doc(studentId);
      const snap = await ref.get();
      if (!snap.exists) { results.push({ studentId, success: false, error: "Firestore 계정 없음" }); continue; }
      if (admin.role === "vice" && snap.data()?.role !== "student") {
        results.push({ studentId, success: false, error: "권한 없음" }); continue;
      }
      try {
        const user = await auth.getUserByEmail(studentId + "@auth.25withcoding.kr");
        await auth.updateUser(user.uid, { password: "qwer1234)(*&^" });
        await auth.revokeRefreshTokens(user.uid);
        await ref.set({ mustChangePassword: true, passwordResetAt: new Date().toISOString() }, { merge: true });
        results.push({ studentId, success: true });
      } catch (error) {
        results.push({ studentId, success: false, error: error.code === "auth/user-not-found" ? "Authentication 계정 없음" : "초기화 실패" });
      }
    }
    return res.json({ success: results.every(item => item.success), results });
  } catch (error) {
    console.error("Admin password reset failed", error);
    return res.status(error.status || (/로그인|토큰|인증/.test(error.message) ? 401 : 500))
      .json({ error: error.message || "비밀번호 초기화에 실패했습니다." });
  }
});

app.post("/account/password-changed", async (req, res) => {
  try {
    const authorization = req.get("Authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ error: "Firebase 로그인이 필요합니다." });
    const identity = await verifyFirebaseToken(match[1]);
    const firebaseAdmin = getFirebaseAdmin();
    const authUser = await getAuth(firebaseAdmin).getUser(identity.uid);
    const emailId = String(authUser.email || "").match(/^(\d{5})@auth\.25withcoding\.kr$/i)?.[1];
    if (!emailId || emailId !== identity.studentId) return res.status(403).json({ error: "계정 정보가 일치하지 않습니다." });
    await getAdminFirestore(firebaseAdmin).collection("users").doc(identity.studentId)
      .set({ mustChangePassword: false, passwordChangedAt: new Date().toISOString() }, { merge: true });
    return res.json({ success: true });
  } catch (error) {
    console.error("Password change confirmation failed", error);
    return res.status(401).json({ error: "비밀번호 변경 확인에 실패했습니다. 다시 로그인해 주세요." });
  }
});

app.delete("/admin/users/:studentId", async (req, res) => {
  try {
    const admin = await requireAdmin(req);
    const studentId = String(req.params.studentId || "");
    if (!/^\d{5}$/.test(studentId)) return res.status(400).json({ error: "학번 형식이 올바르지 않습니다." });
    if (studentId === admin.studentId) return res.status(409).json({ error: "현재 로그인한 관리자 계정은 삭제할 수 없습니다." });
    const firebaseAdmin = getFirebaseAdmin();
    const auth = getAuth(firebaseAdmin);
    const db = getAdminFirestore(firebaseAdmin);
    const userRef = db.collection("users").doc(studentId);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return res.status(404).json({ error: "Firestore 사용자 정보를 찾을 수 없습니다." });
    if (admin.role === "vice" && userSnap.data()?.role !== "student") return res.status(403).json({ error: "부회장은 학생 계정만 삭제할 수 있습니다." });
    const target = await auth.getUserByEmail(studentId + "@auth.25withcoding.kr");
    await auth.deleteUser(target.uid);
    try {
      await userRef.delete();
    } catch (error) {
      console.error("Auth account deleted but Firestore cleanup failed", error);
      return res.status(500).json({ error: "Authentication 계정은 삭제됐지만 Firestore 정리에 실패했습니다. 관리자에게 문의하세요." });
    }
    return res.json({ success: true, studentId });
  } catch (error) {
    console.error("Admin account deletion failed", error);
    const status = error.status || (error.code === "auth/user-not-found" ? 404 : (/로그인|토큰|인증/.test(error.message) ? 401 : 500));
    return res.status(status).json({ error: error.message || "계정을 삭제하지 못했습니다." });
  }
});

function encodeEucKrForm(fields) {
  const encodeValue = value => [...iconv.encode(String(value), "euc-kr")]
    .map(byte => (
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      (byte >= 0x30 && byte <= 0x39) ||
      [0x2a, 0x2d, 0x2e, 0x5f].includes(byte)
        ? String.fromCharCode(byte)
        : "%" + byte.toString(16).toUpperCase().padStart(2, "0")
    )).join("");
  return Object.entries(fields)
    .map(([key, value]) => encodeURIComponent(key) + "=" + encodeValue(value))
    .join("&");
}

async function requireApplyApplicant(req) {
  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("지원자 로그인이 필요합니다."), { status: 401 });

  const { payload } = await jwtVerify(match[1], firebaseKeys, {
    issuer: "https://securetoken.google.com/" + PROJECT_ID,
    audience: PROJECT_ID,
    algorithms: ["RS256"],
    clockTolerance: 60
  });
  const now = Math.floor(Date.now() / 1000);
  if (
    typeof payload.sub !== "string" || !payload.sub ||
    typeof payload.exp !== "number" || payload.exp <= now ||
    typeof payload.iat !== "number" || payload.iat > now + 60 ||
    typeof payload.auth_time !== "number" || payload.auth_time > now + 60
  ) {
    throw Object.assign(new Error("지원자 로그인 정보가 유효하지 않습니다."), { status: 401 });
  }

  const studentId = String(payload.email || "").match(
    /^(\d{5})@apply\.25withcoding\.kr$/i
  )?.[1];
  if (!studentId) {
    throw Object.assign(new Error("신규 부원 신청 계정으로 로그인해 주세요."), { status: 403 });
  }
  return { studentId, uid: payload.sub };
}


// 동아리 계정으로 본인 인증 후 지원서만 삭제합니다. 동아리 계정은 유지합니다.
app.delete("/apply/application", async (req, res) => {
  try {
    const authorization = req.get("Authorization") || "";
    const match = authorization.match(/^Bearer\\s+(.+)$/i);
    if (!match) throw Object.assign(new Error("동아리 계정 로그인이 필요합니다."), { status: 401 });
    const identity = await verifyFirebaseToken(match[1]);
    const studentId = identity.studentId;
    const db = getAdminFirestore(getFirebaseAdmin());
    const applicationRef = db.collection("apply").doc(studentId);
    const applicationSnap = await applicationRef.get();
    if (!applicationSnap.exists) {
      return res.status(404).json({ error: "삭제할 지원서가 없습니다." });
    }
    await applicationRef.delete();
    await db.collection("smsNotifications").doc("apply_" + studentId + "_submitted")
      .delete().catch(() => {});
    return res.json({ success: true, deleted: true, studentId });
  } catch (error) {
    console.error("Applicant self-deletion failed", error);
    return res.status(error.status || 500).json({
      error: error.message || "지원서를 삭제하지 못했습니다."
    });
  }
});

// 관리자 지원자 목록
app.get("/admin/applications", async (req, res) => {
  try {
    await requireAdmin(req);
    const db = getAdminFirestore(getFirebaseAdmin());
    const snapshot = await db.collection("apply").get();
    const applications = snapshot.docs.map(item => {
      const data = item.data() || {};
      return {
        studentId: item.id,
        name: String(data.name || ""),
        phone: String(data.phone || ""),
        motivation: String(data.motivation || ""),
        status: String(data.status || "접수"),
        updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() || null,
        resultUpdatedAt: data.resultUpdatedAt?.toDate?.()?.toISOString?.() || null
      };
    }).sort((a, b) => a.studentId.localeCompare(b.studentId));
    return res.json({ success: true, applications });
  } catch (error) {
    console.error("Admin application list failed", error);
    return res.status(error.status || (/로그인|토큰|인증|관리자/.test(error.message) ? 401 : 500))
      .json({ error: error.message || "지원자 목록을 불러오지 못했습니다." });
  }
});

// 관리자 결과 등록
app.patch("/admin/applications/:studentId/result", async (req, res) => {
  try {
    const admin = await requireAdmin(req);
    const studentId = String(req.params.studentId || "");
    const status = String(req.body?.status || "");
    const allowedStatuses = new Set(["접수", "면접 대상", "최종 합격", "불합격", "예비"]);
    if (!/^\d{5}$/.test(studentId) || !allowedStatuses.has(status)) {
      return res.status(400).json({ error: "학번 또는 결과 상태가 올바르지 않습니다." });
    }

    const db = getAdminFirestore(getFirebaseAdmin());
    const applicationRef = db.collection("apply").doc(studentId);
    const applicationSnap = await applicationRef.get();
    if (!applicationSnap.exists) {
      return res.status(404).json({ error: "해당 지원서를 찾을 수 없습니다." });
    }

    await applicationRef.set({
      status,
      resultUpdatedAt: new Date(),
      resultUpdatedBy: admin.studentId,
      updatedAt: new Date()
    }, { merge: true });

    return res.json({ success: true, studentId, status });
  } catch (error) {
    console.error("Admin application result update failed", error);
    return res.status(error.status || (/로그인|토큰|인증|관리자/.test(error.message) ? 401 : 500))
      .json({ error: error.message || "결과를 등록하지 못했습니다." });
  }
});

app.post("/apply/notifications/application-submitted", async (req, res) => {
  try {
    const { studentId } = await requireApplyApplicant(req);

    // 알리고 계정/발신번호가 준비되기 전에는 어떤 외부 발송도 하지 않습니다.
    if (process.env.ALIGO_ENABLED !== "true") {
      return res.json({ enabled: false, skipped: true, reason: "disabled" });
    }

    const apiKey = process.env.ALIGO_API_KEY;
    const userId = process.env.ALIGO_USER_ID;
    const sender = String(process.env.ALIGO_SENDER || "").replace(/\D/g, "");
    if (!apiKey || !userId || !/^0\d{8,10}$/.test(sender)) {
      return res.status(503).json({ enabled: false, error: "알리고 서버 설정이 완료되지 않았습니다." });
    }

    const firebaseAdmin = getFirebaseAdmin();
    const db = getAdminFirestore(firebaseAdmin);
    const applicationRef = db.collection("apply").doc(studentId);
    const applicationSnap = await applicationRef.get();
    if (!applicationSnap.exists) {
      return res.status(404).json({ error: "저장된 지원서를 찾을 수 없습니다." });
    }

    const application = applicationSnap.data() || {};
    const receiver = String(application.phone || "").replace(/\D/g, "");
    const name = String(application.name || "").trim().slice(0, 20);
    if (!name || !/^01[016789]\d{7,8}$/.test(receiver)) {
      return res.status(400).json({ error: "지원서의 이름 또는 전화번호를 확인해 주세요." });
    }

    const liveSend = process.env.ALIGO_LIVE_SEND === "true";
    const notificationRef = db.collection("smsNotifications")
      .doc("apply_" + studentId + "_submitted");

    const claim = await db.runTransaction(async transaction => {
      const existing = await transaction.get(notificationRef);
      if (existing.exists) {
        return { send: false, status: existing.data()?.status || "processed" };
      }
      transaction.create(notificationRef, {
        studentId,
        event: "application_submitted",
        status: "sending",
        mode: liveSend ? "live" : "test",
        createdAt: new Date(),
        updatedAt: new Date()
      });
      return { send: true, status: "sending" };
    });

    if (!claim.send) {
      return res.json({ enabled: true, alreadyProcessed: true, status: claim.status });
    }

    const message = "[코딩과 함께라면] " + name + "님 코딩과 함께라면 가입 신청이 완료되었습니다. 감사합니다.";
    const formBody = encodeEucKrForm({
      key: apiKey,
      user_id: userId,
      sender,
      receiver,
      msg: message,
      testmode_yn: liveSend ? "N" : "Y"
    });

    let responseBytes;
    try {
      const upstream = await fetch("https://apis.aligo.in/send/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=EUC-KR" },
        body: Buffer.from(formBody, "ascii"),
        signal: AbortSignal.timeout(15000)
      });
      responseBytes = Buffer.from(await upstream.arrayBuffer());
      if (!upstream.ok) throw new Error("알리고 HTTP " + upstream.status);
    } catch (error) {
      await notificationRef.set({
        status: "unknown",
        error: String(error?.message || "알리고 연결 오류").slice(0, 180),
        updatedAt: new Date()
      }, { merge: true });
      return res.status(502).json({ enabled: true, error: "문자 발송 결과를 확인할 수 없습니다." });
    }

    let result;
    try {
      const utf8Text = responseBytes.toString("utf8");
      try { result = JSON.parse(utf8Text); }
      catch { result = JSON.parse(iconv.decode(responseBytes, "euc-kr")); }
    } catch {
      await notificationRef.set({
        status: "unknown",
        error: "알리고 응답을 해석할 수 없습니다.",
        updatedAt: new Date()
      }, { merge: true });
      return res.status(502).json({ enabled: true, error: "문자 발송 응답을 확인할 수 없습니다." });
    }

    const accepted = Number(result.result_code) > 0 && Number(result.success_cnt) > 0;
    await notificationRef.set({
      status: accepted ? "accepted" : "failed",
      providerMessageId: result.msg_id ? String(result.msg_id) : null,
      resultCode: String(result.result_code ?? ""),
      successCount: Number(result.success_cnt || 0),
      errorCount: Number(result.error_cnt || 0),
      providerMessage: String(result.message || "").slice(0, 180),
      updatedAt: new Date()
    }, { merge: true });

    if (!accepted) {
      return res.status(502).json({ enabled: true, accepted: false, error: "알리고가 발송 요청을 접수하지 않았습니다." });
    }

    return res.json({
      enabled: true,
      accepted: true,
      testMode: !liveSend,
      providerMessageId: result.msg_id ? String(result.msg_id) : null
    });
  } catch (error) {
    console.error("Application notification failed", error);
    return res.status(error.status || 500).json({
      error: error.message || "신청 완료 문자 처리에 실패했습니다."
    });
  }
});



// WC CHIP wallet: all balance changes use trusted Admin SDK transactions.
const WCP_ADMIN_ROLES = new Set(["admin", "president", "vice", "committee_chair"]);
async function requireWcpUser(req) {
  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Firebase 로그인이 필요합니다."), { status: 401 });
  const identity = await verifyFirebaseToken(match[1]);
  const db = getAdminFirestore(getFirebaseAdmin());
  const snap = await db.collection("users").doc(identity.studentId).get();
  if (!snap.exists) throw Object.assign(new Error("회원 정보를 찾을 수 없습니다."), { status: 404 });
  const profile = snap.data() || {};
  return { ...identity, profile, role: String(profile.role || "student"), db };
}
function requireWcpAdmin(user) {
  if (!WCP_ADMIN_ROLES.has(user.role)) throw Object.assign(new Error("WC칩 관리 권한이 없습니다."), { status: 403 });
}
function wcpText(value, max = 160) { return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max); }
function wcpAmount(value, allowNegative = false) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 100000 || (!allowNegative && amount < 0)) {
    throw Object.assign(new Error("WC칩 수량은 1~100,000 사이의 정수여야 합니다."), { status: 400 });
  }
  return amount;
}
function wcpNotifyRef(db) { return db.collection("wcp_notifications").doc(); }
function wcpHistoryRef(db) { return db.collection("wcp_history").doc(); }

app.get("/wcp/dashboard", async (req, res) => {
  try {
    const user = await requireWcpUser(req), db = user.db;
    const [historySnap, noticeSnap, productSnap] = await Promise.all([
      db.collection("wcp_history").where("studentId", "==", user.studentId).get(),
      db.collection("wcp_notifications").where("recipientStudentId", "==", user.studentId).get(),
      db.collection("wcp_products").where("active", "==", true).get()
    ]);
    const sortRecent = (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
    return res.json({
      success: true,
      me: { studentId: user.studentId, name: user.profile.name || "", role: user.role, wcp: Number(user.profile.wcp || 0) },
      isAdmin: WCP_ADMIN_ROLES.has(user.role),
      history: historySnap.docs.map(d => ({ id: d.id, ...d.data() })).sort(sortRecent).slice(0, 100),
      notifications: noticeSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort(sortRecent).slice(0, 60),
      products: productSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (a.name||"").localeCompare(b.name||"", "ko"))
    });
  } catch (error) {
    console.error("WCP dashboard failed", error);
    return res.status(error.status || 500).json({ error: error.message || "WC칩 정보를 불러오지 못했습니다." });
  }
});

app.patch("/wcp/notifications/:notificationId/read", async (req, res) => {
  try {
    const user = await requireWcpUser(req), id = String(req.params.notificationId || "");
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) return res.status(400).json({ error: "알림 ID가 올바르지 않습니다." });
    const ref = user.db.collection("wcp_notifications").doc(id), snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "알림을 찾을 수 없습니다." });
    if (snap.data().recipientStudentId !== user.studentId) return res.status(403).json({ error: "본인 알림만 변경할 수 있습니다." });
    await ref.update({ read: true, readAt: new Date(), readBy: user.studentId });
    return res.json({ success: true });
  } catch (error) {
    console.error("WCP notification read failed", error);
    return res.status(error.status || 500).json({ error: error.message || "알림 상태를 변경하지 못했습니다." });
  }
});

app.post("/wcp/purchase", async (req, res) => {
  try {
    const user = await requireWcpUser(req), db = user.db;
    const productId = String(req.body?.productId || ""), quantity = Number(req.body?.quantity || 1);
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(productId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) {
      return res.status(400).json({ error: "상품 또는 구매 수량을 확인해 주세요." });
    }
    const productRef = db.collection("wcp_products").doc(productId), userRef = db.collection("users").doc(user.studentId);
    const orderRef = db.collection("wcp_orders").doc(), historyRef = wcpHistoryRef(db);
    const adminSnap = await db.collection("users").where("role", "in", [...WCP_ADMIN_ROLES]).get();
    const adminNoticeRefs = adminSnap.docs.map(d => ({ studentId: d.id, ref: wcpNotifyRef(db) }));
    let orderData;
    await db.runTransaction(async tx => {
      const [productSnap, memberSnap] = await Promise.all([tx.get(productRef), tx.get(userRef)]);
      if (!productSnap.exists || productSnap.data()?.active !== true) throw Object.assign(new Error("현재 구매할 수 없는 상품입니다."), { status: 404 });
      if (!memberSnap.exists) throw Object.assign(new Error("회원 정보를 찾을 수 없습니다."), { status: 404 });
      const product = productSnap.data(), price = Number(product.price);
      if (!Number.isSafeInteger(price) || price < 1) throw Object.assign(new Error("상품 가격 설정이 올바르지 않습니다."), { status: 409 });
      const stock = product.stock === null || product.stock === undefined ? null : Number(product.stock);
      if (stock !== null && (!Number.isSafeInteger(stock) || stock < quantity)) throw Object.assign(new Error("상품 재고가 부족합니다."), { status: 409 });
      const total = price * quantity, balance = Number(memberSnap.data().wcp || 0);
      if (!Number.isSafeInteger(balance) || balance < total) throw Object.assign(new Error("WC칩 잔액이 부족합니다."), { status: 409 });
      const after = balance - total, now = new Date(), memberName = String(memberSnap.data().name || "");
      orderData = { studentId: user.studentId, studentName: memberName, productId, productName: String(product.name || ""), unitPrice: price, quantity, total, status: "pending", createdAt: now, updatedAt: now };
      tx.update(userRef, { wcp: after });
      if (stock !== null) tx.update(productRef, { stock: stock - quantity, updatedAt: now });
      tx.create(orderRef, orderData);
      tx.create(historyRef, { studentId: user.studentId, amount: total, type: "spend", reason: "상점 구매: " + String(product.name || "") + " × " + quantity, balanceAfter: after, orderId: orderRef.id, actorStudentId: user.studentId, createdAt: now });
      for (const item of adminNoticeRefs) tx.create(item.ref, {
        recipientStudentId: item.studentId, type: "purchase_request", title: "새 WC칩 구매 요청",
        message: user.studentId + " " + memberName + " 회원이 " + String(product.name || "") + " 상품 " + quantity + "개를 구매했습니다.",
        orderId: orderRef.id, read: false, createdAt: now
      });
    });
    return res.status(201).json({ success: true, orderId: orderRef.id, order: orderData });
  } catch (error) {
    console.error("WCP purchase failed", error);
    return res.status(error.status || 500).json({ error: error.message || "구매 요청을 처리하지 못했습니다." });
  }
});

app.get("/wcp/admin/overview", async (req, res) => {
  try {
    const user = await requireWcpUser(req); requireWcpAdmin(user);
    const db = user.db;
    const [usersSnap, ordersSnap, noticesSnap, productsSnap] = await Promise.all([
      db.collection("users").get(), db.collection("wcp_orders").get(),
      db.collection("wcp_notifications").where("recipientStudentId", "==", user.studentId).get(),
      db.collection("wcp_products").get()
    ]);
    const sortRecent = (a,b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
    return res.json({
      success: true,
      users: usersSnap.docs.map(d => ({ studentId:d.id, name:d.data().name||"", role:d.data().role||"student", wcp:Number(d.data().wcp||0) })).sort((a,b)=>a.studentId.localeCompare(b.studentId)),
      orders: ordersSnap.docs.map(d=>({id:d.id,...d.data()})).sort(sortRecent).slice(0,150),
      notifications: noticesSnap.docs.map(d=>({id:d.id,...d.data()})).sort(sortRecent).slice(0,100),
      products: productsSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.name||"").localeCompare(b.name||"","ko"))
    });
  } catch (error) {
    console.error("WCP admin overview failed", error);
    return res.status(error.status || 500).json({ error: error.message || "관리 데이터를 불러오지 못했습니다." });
  }
});

app.post("/wcp/admin/adjust", async (req, res) => {
  try {
    const admin = await requireWcpUser(req); requireWcpAdmin(admin);
    const studentId = String(req.body?.studentId || "").trim(), amount = wcpAmount(req.body?.amount, true), reason = wcpText(req.body?.reason, 180);
    if (!/^\d{5}$/.test(studentId) || !reason) return res.status(400).json({ error: "대상 학번과 지급·차감 사유를 입력해 주세요." });
    const db = admin.db, userRef = db.collection("users").doc(studentId), historyRef = wcpHistoryRef(db), noticeRef = wcpNotifyRef(db);
    let result;
    await db.runTransaction(async tx => {
      const snap = await tx.get(userRef);
      if (!snap.exists) throw Object.assign(new Error("대상 회원을 찾을 수 없습니다."), { status: 404 });
      const before = Number(snap.data().wcp || 0), after = before + amount;
      if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) || after < 0) throw Object.assign(new Error("잔액이 부족하거나 계산 범위를 벗어났습니다."), { status: 409 });
      const now = new Date(); tx.update(userRef, { wcp: after });
      tx.create(historyRef, { studentId, amount: Math.abs(amount), type: amount > 0 ? "earn" : "spend", reason, balanceAfter: after, actorStudentId: admin.studentId, createdAt: now });
      tx.create(noticeRef, {
        recipientStudentId: studentId, type: amount > 0 ? "wcp_issued" : "wcp_deducted",
        title: amount > 0 ? "WC칩이 지급되었습니다" : "WC칩이 차감되었습니다",
        message: Math.abs(amount).toLocaleString("ko-KR") + " WC칩 " + (amount > 0 ? "지급" : "차감") + " · " + reason,
        amount, balanceAfter: after, read: false, createdAt: now
      });
      result = { before, after };
    });
    return res.json({ success: true, studentId, ...result });
  } catch (error) {
    console.error("WCP admin adjustment failed", error);
    return res.status(error.status || 500).json({ error: error.message || "WC칩을 처리하지 못했습니다." });
  }
});

app.post("/wcp/admin/products", async (req, res) => {
  try {
    const admin = await requireWcpUser(req); requireWcpAdmin(admin);
    const name = wcpText(req.body?.name, 60), description = wcpText(req.body?.description, 240), price = Number(req.body?.price);
    const rawStock = req.body?.stock, stock = rawStock === "" || rawStock === null || rawStock === undefined ? null : Number(rawStock);
    if (!name || !Number.isSafeInteger(price) || price < 1 || price > 100000 || (stock !== null && (!Number.isSafeInteger(stock) || stock < 0 || stock > 100000))) {
      return res.status(400).json({ error: "상품명, 가격, 재고를 올바르게 입력해 주세요." });
    }
    const ref = admin.db.collection("wcp_products").doc();
    await ref.create({ name, description, price, stock, active: true, createdBy: admin.studentId, createdAt: new Date(), updatedAt: new Date() });
    return res.status(201).json({ success: true, product: { id: ref.id, name, description, price, stock, active: true } });
  } catch (error) {
    console.error("WCP product create failed", error);
    return res.status(error.status || 500).json({ error: error.message || "상품을 등록하지 못했습니다." });
  }
});

app.patch("/wcp/admin/products/:productId", async (req, res) => {
  try {
    const admin = await requireWcpUser(req); requireWcpAdmin(admin);
    const id = String(req.params.productId || "");
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) return res.status(400).json({ error: "상품 ID가 올바르지 않습니다." });
    const ref = admin.db.collection("wcp_products").doc(id), snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "상품을 찾을 수 없습니다." });
    const active = req.body?.active === true;
    await ref.update({ active, updatedAt: new Date() });
    return res.json({ success: true, active });
  } catch (error) {
    console.error("WCP product update failed", error);
    return res.status(error.status || 500).json({ error: error.message || "상품 상태를 변경하지 못했습니다." });
  }
});

app.patch("/wcp/admin/orders/:orderId", async (req, res) => {
  try {
    const admin = await requireWcpUser(req); requireWcpAdmin(admin);
    const id = String(req.params.orderId || ""), status = String(req.body?.status || "");
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(id) || !["processing", "completed", "rejected"].includes(status)) return res.status(400).json({ error: "주문 또는 처리 상태가 올바르지 않습니다." });
    const db = admin.db, orderRef = db.collection("wcp_orders").doc(id), orderSnap = await orderRef.get();
    if (!orderSnap.exists) return res.status(404).json({ error: "주문을 찾을 수 없습니다." });
    if (["completed", "rejected"].includes(orderSnap.data().status)) return res.status(409).json({ error: "이미 최종 처리된 주문입니다." });
    const order = orderSnap.data(), memberRef = db.collection("users").doc(order.studentId), productRef = db.collection("wcp_products").doc(order.productId), noticeRef = wcpNotifyRef(db), refundHistoryRef = wcpHistoryRef(db);
    await db.runTransaction(async tx => {
      const [freshOrder, memberSnap, productSnap] = await Promise.all([tx.get(orderRef), tx.get(memberRef), tx.get(productRef)]);
      if (!freshOrder.exists || !memberSnap.exists) throw Object.assign(new Error("주문 또는 회원 정보를 찾을 수 없습니다."), { status: 404 });
      const current = freshOrder.data();
      if (["completed", "rejected"].includes(current.status)) throw Object.assign(new Error("이미 최종 처리된 주문입니다."), { status: 409 });
      const now = new Date();
      if (status === "rejected") {
        const after = Number(memberSnap.data().wcp || 0) + Number(current.total || 0);
        tx.update(memberRef, { wcp: after });
        if (productSnap.exists && productSnap.data().stock !== null && productSnap.data().stock !== undefined) {
          tx.update(productRef, { stock: Number(productSnap.data().stock || 0) + Number(current.quantity || 0), updatedAt: now });
        }
        tx.create(refundHistoryRef, { studentId: current.studentId, amount: Number(current.total || 0), type: "earn", reason: "구매 취소 환불: " + String(current.productName || ""), balanceAfter: after, orderId: id, actorStudentId: admin.studentId, createdAt: now });
      }
      tx.update(orderRef, { status, updatedAt: now, processedBy: admin.studentId });
      tx.create(noticeRef, {
        recipientStudentId: current.studentId, type: "purchase_" + status,
        title: status === "completed" ? "구매가 완료되었습니다" : status === "rejected" ? "구매가 취소되었습니다" : "구매 요청이 처리 중입니다",
        message: status === "rejected"
          ? String(current.productName || "상품") + " 구매가 취소되어 " + Number(current.total || 0).toLocaleString("ko-KR") + " WC칩이 환불되었습니다."
          : String(current.productName || "상품") + " 구매 상태: " + (status === "completed" ? "완료" : "처리 중"),
        orderId: id, read: false, createdAt: now
      });
    });
    return res.json({ success: true, orderId: id, status });
  } catch (error) {
    console.error("WCP order update failed", error);
    return res.status(error.status || 500).json({ error: error.message || "주문 상태를 변경하지 못했습니다." });
  }
});


function getRepositoryPath(req) {
  const prefix = "/github/contents/";
  const rawUrlPath = req.originalUrl.split("?")[0];
  if (!rawUrlPath.startsWith(prefix)) return null;

  const encodedPath = rawUrlPath.slice(prefix.length);
  if (!encodedPath || encodedPath.length > 720) return null;

  try {
    return encodedPath.split("/").map(segment => decodeURIComponent(segment)).join("/");
  } catch {
    return null;
  }
}

function isAllowedPath(path, method) {
  if (ALLOWED_DIRECTORY.has(path)) return method === "GET";
  return ALLOWED_FILE.test(path);
}

app.all("/github/contents/*", async (req, res) => {
  if (!["GET", "PUT", "DELETE"].includes(req.method)) {
    return res.status(405).json({ error: "허용되지 않은 요청 방식입니다." });
  }

  const path = getRepositoryPath(req);
  if (!path) {
    return res.status(400).json({ error: "파일 경로가 올바르지 않습니다." });
  }
  if (!isAllowedPath(path, req.method)) {
    return res.status(400).json({ error: "허용되지 않은 파일 경로입니다." });
  }

  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: "Firebase 로그인이 필요합니다." });
  }

  const token = match[1];
  try {
    const identity = await verifyFirebaseToken(token);
    await verifyAdmin(token, identity.studentId);

    let body;
    if (req.method !== "GET") {
      body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          typeof body.message !== "string") {
        return res.status(400).json({ error: "GitHub 저장 데이터가 올바르지 않습니다." });
      }
      if (req.method === "PUT" && (typeof body.content !== "string" || !body.content)) {
        return res.status(400).json({ error: "저장할 파일 내용이 없습니다." });
      }
      if (req.method === "DELETE" && (typeof body.sha !== "string" || !body.sha)) {
        return res.status(400).json({ error: "삭제할 파일의 SHA가 없습니다." });
      }
    }

    const githubToken = process.env.GITHUB_TOKEN;
    if (!githubToken) {
      return res.status(500).json({ error: "Render 환경변수 GITHUB_TOKEN이 설정되어 있지 않습니다." });
    }

    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const upstream = await fetch(
      `${GITHUB_API}/repos/${REPOSITORY}/contents/${encodedPath}`,
      {
        method: req.method,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${githubToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body ? { "Content-Type": "application/json" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      }
    );

    const responseText = await upstream.text();
    res.status(upstream.status);
    res.setHeader("Content-Type", upstream.headers.get("Content-Type") || "application/json; charset=utf-8");
    return res.send(responseText);
  } catch (error) {
    const message = error?.message || "요청을 처리하지 못했습니다.";
    const status = /로그인|토큰|서명|인증/.test(message) ? 401 : 403;
    return res.status(status).json({ error: message });
  }
});

app.use((_req, res) => res.status(404).json({ error: "지원하지 않는 API 경로입니다." }));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`make-main API listening on port ${PORT}`);
});
