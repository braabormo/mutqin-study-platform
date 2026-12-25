// ============================================================================
// Google Drive Cloud Sync (Google Identity Services OAuth 2.0 + Drive API v3)
// Persists session token in localStorage across page refreshes (~1 hr TTL)
// and avoids forcing consent screen on reconnect (prompt: "").
// ============================================================================

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const SYNC_FILENAME = "mutqin-cloud-sync.json";
const SESSION_KEY = "mutqin_drive_session_v1";

let accessToken = null;
let expiresAt = 0;
let tokenClient = null;
let driveFileId = null;
let statusCallback = () => {};

function saveSession() {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ accessToken, expiresAt, driveFileId, connectedBefore: true })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearTokenOnly(keepConnectedFlag = true) {
  accessToken = null;
  expiresAt = 0;
  try {
    if (keepConnectedFlag) {
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ accessToken: null, expiresAt: 0, driveFileId, connectedBefore: true })
      );
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore
  }
}

export function setDriveStatusListener(fn) {
  statusCallback = fn;
}

export function isDriveConnected() {
  return Boolean(accessToken && Date.now() < expiresAt - 30_000);
}

/**
 * Restores a still-valid Drive token on page load without requiring re-login.
 * Returns true if an active session was restored.
 */
export function restoreDriveSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    driveFileId = saved.driveFileId || null;

    if (saved.accessToken && saved.expiresAt && Date.now() < saved.expiresAt - 60_000) {
      accessToken = saved.accessToken;
      expiresAt = saved.expiresAt;
      statusCallback("connected", "متصل بـ Google Drive");
      return true;
    }

    if (saved.connectedBefore) {
      statusCallback("disconnected", "انتهت الجلسة — اضغط للتجديد");
    }
  } catch {
    // Ignore malformed session
  }
  return false;
}

export function signInGoogleDrive(clientId, { forceConsent = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!clientId || !clientId.trim()) {
      reject(new Error("أدخل Google OAuth Client ID أولاً من صفحة الإعدادات."));
      return;
    }
    if (window.location.protocol === "file:") {
      reject(new Error("تسجيل دخول Google Drive لا يعمل من file:/// — استخدم الرابط المنشور أو الخادم المحلي."));
      return;
    }
    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      reject(new Error("مكتبة Google Identity لم تُحمّل بعد (تأكد من الاتصال بالإنترنت)."));
      return;
    }

    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error) {
          statusCallback("error", `فشل الدخول: ${resp.error}`);
          reject(new Error(resp.error));
          return;
        }
        accessToken = resp.access_token;
        const ttlSec = Number(resp.expires_in) || 3500;
        expiresAt = Date.now() + ttlSec * 1000;
        saveSession();
        statusCallback("connected", "متصل بـ Google Drive");
        resolve(accessToken);
      }
    });

    // Empty prompt avoids re-showing the consent/warning screen once user already approved
    tokenClient.requestAccessToken({ prompt: forceConsent ? "consent" : "" });
  });
}

export function signOutGoogleDrive() {
  if (accessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  }
  driveFileId = null;
  clearTokenOnly(false);
  statusCallback("disconnected", "حفظ محلي");
}

async function findSyncFile() {
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${SYNC_FILENAME}' and trashed=false&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (res.status === 401) {
    clearTokenOnly(true);
    statusCallback("disconnected", "انتهت الجلسة — اضغط للتجديد");
    throw new Error("انتهت صلاحية جلسة Drive — اضغط ربط Drive لتجديدها.");
  }
  if (!res.ok) throw new Error(`Drive search failed (${res.status})`);
  const data = await res.json();
  if (data.files && data.files.length > 0) {
    driveFileId = data.files[0].id;
    saveSession();
    return driveFileId;
  }
  return null;
}

export async function pullFromGoogleDrive() {
  if (!isDriveConnected()) return null;
  statusCallback("syncing", "جاري جلب البيانات...");
  try {
    const fileId = driveFileId || (await findSyncFile());
    if (!fileId) {
      statusCallback("connected", "متصل بـ Drive");
      return null;
    }
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (res.status === 401) {
      clearTokenOnly(true);
      statusCallback("disconnected", "انتهت الجلسة — اضغط للتجديد");
      return null;
    }
    if (!res.ok) throw new Error(`Drive download failed (${res.status})`);
    const remoteState = await res.json();
    statusCallback("connected", "متزامن مع Drive");
    return remoteState;
  } catch (err) {
    statusCallback("error", `خطأ مزامنة: ${err.message}`);
    throw err;
  }
}

export async function pushToGoogleDrive(stateObj) {
  if (!isDriveConnected()) return false;
  statusCallback("syncing", "جاري الحفظ على Drive...");
  try {
    const fileId = driveFileId || (await findSyncFile());
    const content = JSON.stringify(stateObj);

    if (fileId) {
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: content
      });
      if (res.status === 401) {
        clearTokenOnly(true);
        statusCallback("disconnected", "انتهت الجلسة — اضغط للتجديد");
        return false;
      }
      if (!res.ok) throw new Error(`Drive update failed (${res.status})`);
    } else {
      const metadata = { name: SYNC_FILENAME, parents: ["appDataFolder"] };
      const boundary = "mutqin_sync_boundary_2026";
      const body =
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: application/json\r\n\r\n` +
        `${content}\r\n` +
        `--${boundary}--`;

      const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`
        },
        body
      });
      if (!res.ok) throw new Error(`Drive create failed (${res.status})`);
      const created = await res.json();
      driveFileId = created.id;
      saveSession();
    }

    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    statusCallback("connected", `تم الحفظ (${timeStr})`);
    return true;
  } catch (err) {
    statusCallback("error", `فشل الحفظ: ${err.message}`);
    throw err;
  }
}
