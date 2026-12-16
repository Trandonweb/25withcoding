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


// 지원자 본인의 신청용 계정과 지원서를 함께 삭제합니다.
app.delete("/apply/application", async (req, res) => {
  let applicationRef;
  let savedApplication;
  try {
    const { studentId, uid } = await requireApplyApplicant(req);
    const firebaseAdmin = getFirebaseAdmin();
    const auth = getAuth(firebaseAdmin);
    const db = getAdminFirestore(firebaseAdmin);
    const authUser = await auth.getUser(uid);
    if (String(authUser.email || "").toLowerCase() !== studentId + "@apply.25withcoding.kr") {
      return res.status(403).json({ error: "지원자 계정 정보가 일치하지 않습니다." });
    }

    applicationRef = db.collection("apply").doc(studentId);
    const applicationSnap = await applicationRef.get();
    if (!applicationSnap.exists) {
      return res.status(404).json({ error: "삭제할 지원서가 없습니다." });
    }
    savedApplication = applicationSnap.data();

    await applicationRef.delete();
    try {
      await auth.deleteUser(uid);
    } catch (deleteError) {
      // 계정 삭제가 실패하면 지원서를 복구해 신청 내역이 유실되지 않게 합니다.
      await applicationRef.set(savedApplication);
      throw deleteError;
    }

    await db.collection("smsNotifications").doc("apply_" + studentId + "_submitted")
      .delete().catch(() => {});
    return res.json({ success: true, deleted: true });
  } catch (error) {
    console.error("Applicant self-deletion failed", error);
    return res.status(error.status || 500).json({
      error: error.message || "지원 내역을 삭제하지 못했습니다."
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
