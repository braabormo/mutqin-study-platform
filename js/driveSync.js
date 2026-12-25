// ============================================================================
// Google Drive Cloud Sync (Google Identity Services OAuth 2.0 + Drive API v3)
// Stores all curricula & study progress in hidden appDataFolder:
//   "mutqin-cloud-sync.json" — works from any browser/device once signed in!
// ============================================================================

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const SYNC_FILENAME = "mutqin-cloud-sync.json";

let accessToken = null;
let tokenClient = null;
let driveFileId = null;
let statusCallback = () => {};

export function setDriveStatusListener(fn) {
  statusCallback = fn;
}

export function isDriveConnected() {
  return Boolean(accessToken);
}

export function signInGoogleDrive(clientId) {
  return new Promise((resolve, reject) => {
    if (!clientId || !clientId.trim()) {
      reject(new Error("أدخل Google OAuth Client ID أولاً من صفحة الإعدادات."));
      return;
    }
    if (window.location.protocol === "file:") {
      reject(new Error("تسجيل دخول Google Drive لا يعمل من file:/// — شغّل start-local.bat أو ارفع الموقع على GitHub Pages (https://)."));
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
          statusCallback("disconnected", `فشل الدخول: ${resp.error}`);
          reject(new Error(resp.error));
          return;
        }
        accessToken = resp.access_token;
        statusCallback("connected", "متصل بـ Google Drive ✓");
        resolve(accessToken);
      }
    });

    tokenClient.requestAccessToken({ prompt: "consent" });
  });
}

export function signOutGoogleDrive() {
  if (accessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  }
  accessToken = null;
  driveFileId = null;
  statusCallback("disconnected", "تم تسجيل الخروج من Drive");
}

async function findSyncFile() {
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${SYNC_FILENAME}' and trashed=false&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error(`Drive search failed (${res.status})`);
  const data = await res.json();
  if (data.files && data.files.length > 0) {
    driveFileId = data.files[0].id;
    return driveFileId;
  }
  return null;
}

export async function pullFromGoogleDrive() {
  if (!accessToken) return null;
  statusCallback("syncing", "جاري جلب البيانات من Drive...");
  try {
    const fileId = driveFileId || (await findSyncFile());
    if (!fileId) {
      statusCallback("connected", "Drive متصل (لا توجد نسخة سابقة بعد)");
      return null;
    }
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) throw new Error(`Drive download failed (${res.status})`);
    const remoteState = await res.json();
    statusCallback("connected", "متزامن مع Google Drive ✓");
    return remoteState;
  } catch (err) {
    statusCallback("disconnected", `خطأ مزامنة: ${err.message}`);
    throw err;
  }
}

export async function pushToGoogleDrive(stateObj) {
  if (!accessToken) return false;
  statusCallback("syncing", "جاري الحفظ على Drive...");
  try {
    const fileId = driveFileId || (await findSyncFile());
    const content = JSON.stringify(stateObj);

    if (fileId) {
      // Update existing file content
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: content
      });
      if (!res.ok) throw new Error(`Drive update failed (${res.status})`);
    } else {
      // Create multipart metadata + content in appDataFolder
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
    }

    statusCallback("connected", `تم الحفظ على Drive (${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`);
    return true;
  } catch (err) {
    statusCallback("disconnected", `فشل الحفظ: ${err.message}`);
    throw err;
  }
}
