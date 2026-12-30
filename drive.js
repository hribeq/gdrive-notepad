/**
 * Minimal client-side Google Drive REST API v3 wrapper
 * using Google Identity Services (GIS) OAuth 2.0 token model.
 * No backend server required.
 */
const DriveAPI = (() => {
  const STORAGE_KEY_CLIENT_ID = 'drivenote.googleClientId';
  const STORAGE_KEY_TOKEN = 'drivenote.googleToken';
  const DEFAULT_CLIENT_ID = '806876787354-9q2pmlvdbiq1ak0go35dg5reuinjriin.apps.googleusercontent.com';
  // Use 'drive' to browse/edit all existing text files in Drive.
  // Use 'drive.install' so Google Drive adds DriveNote to your "Open with" menu.
  // For stricter access (only files created/opened by this app), replace
  // 'https://www.googleapis.com/auth/drive' with 'https://www.googleapis.com/auth/drive.file'.
  const SCOPE = 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/drive.install';
  const API_BASE = 'https://www.googleapis.com/drive/v3';
  const UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;

  // Restore cached token across tabs/reloads if still valid
  function loadStoredToken() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_TOKEN);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.accessToken && Number(parsed.expiresAt) > Date.now() + 10_000) {
        accessToken = parsed.accessToken;
        tokenExpiresAt = Number(parsed.expiresAt);
      } else {
        localStorage.removeItem(STORAGE_KEY_TOKEN);
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY_TOKEN);
    }
  }

  function saveStoredToken(token, expiresAt) {
    accessToken = token;
    tokenExpiresAt = expiresAt;
    try {
      localStorage.setItem(STORAGE_KEY_TOKEN, JSON.stringify({ accessToken: token, expiresAt }));
    } catch (_) {}
  }

  function clearStoredToken() {
    accessToken = null;
    tokenExpiresAt = 0;
    try {
      localStorage.removeItem(STORAGE_KEY_TOKEN);
    } catch (_) {}
  }

  loadStoredToken();

  function getClientId() {
    return (localStorage.getItem(STORAGE_KEY_CLIENT_ID) || DEFAULT_CLIENT_ID).trim();
  }

  function setClientId(clientId) {
    const clean = (clientId || '').trim();
    if (clean) {
      localStorage.setItem(STORAGE_KEY_CLIENT_ID, clean);
    } else {
      localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
    }
    tokenClient = null;
  }

  function isSignedIn() {
    return Boolean(accessToken && Date.now() < tokenExpiresAt - 10_000);
  }

  function waitForGIS(timeoutMs = 10000) {
    if (window.google?.accounts?.oauth2) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (window.google?.accounts?.oauth2) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start >= timeoutMs) {
          clearInterval(timer);
          reject(new Error('Google Identity Services script failed to load. Check your internet connection or ad blocker.'));
        }
      }, 100);
    });
  }

  function ensureTokenClient(clientId) {
    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      throw new Error('Google Identity Services script has not loaded yet. Check your internet connection.');
    }
    if (!tokenClient) {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: () => {},
      });
    }
    return tokenClient;
  }

  async function signIn(prompt = '') {
    const clientId = getClientId();
    if (!clientId) {
      throw new Error('MISSING_CLIENT_ID');
    }
    await waitForGIS();
    return new Promise((resolve, reject) => {
      try {
        const client = ensureTokenClient(clientId);
        client.callback = (resp) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error));
            return;
          }
          const expiresAt = Date.now() + Number(resp.expires_in || 3600) * 1000;
          saveStoredToken(resp.access_token, expiresAt);
          resolve(accessToken);
        };
        client.error_callback = (err) => {
          reject(new Error(err?.message || 'Google sign-in popup was closed or failed.'));
        };
        client.requestAccessToken({ prompt });
      } catch (err) {
        reject(err);
      }
    });
  }

  function signOut() {
    if (accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(accessToken, () => {});
    }
    clearStoredToken();
  }

  async function apiFetch(url, options = {}) {
    if (!isSignedIn()) {
      await signIn();
    }
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${accessToken}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      clearStoredToken();
      throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) {
      let message = `Drive API error (${res.status})`;
      try {
        const errBody = await res.json();
        if (errBody?.error?.message) message = errBody.error.message;
      } catch (_) {}
      throw new Error(message);
    }
    return res;
  }

  /**
   * Lists plain-text-friendly files from Google Drive.
   */
  async function listTextFiles(searchQuery = '') {
    const clauses = [
      'trashed = false',
      "mimeType != 'application/vnd.google-apps.folder'",
      "(mimeType contains 'text/' or mimeType = 'application/json' or mimeType = 'application/xml' or mimeType = 'application/javascript' or name contains '.txt' or name contains '.md' or name contains '.csv' or name contains '.json' or name contains '.log' or name contains '.yaml' or name contains '.yml' or name contains '.ini' or name contains '.xml')"
    ];

    const trimmed = searchQuery.trim();
    if (trimmed) {
      const escaped = trimmed.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      clauses.push(`name contains '${escaped}'`);
    }

    const params = new URLSearchParams({
      q: clauses.join(' and '),
      pageSize: '50',
      orderBy: 'modifiedTime desc',
      fields: 'files(id, name, mimeType, modifiedTime, size)',
    });

    const res = await apiFetch(`${API_BASE}/files?${params.toString()}`);
    const data = await res.json();
    return data.files || [];
  }

  async function getFileMetadata(fileId) {
    const params = new URLSearchParams({
      fields: 'id, name, mimeType, modifiedTime, size',
    });
    const res = await apiFetch(`${API_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`);
    return res.json();
  }

  async function readFileContent(fileId) {
    const res = await apiFetch(`${API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`);
    return res.text();
  }

  function guessMimeType(fileName) {
    const lower = (fileName || '').toLowerCase();
    if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.json')) return 'application/json';
    if (lower.endsWith('.xml')) return 'application/xml';
    if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
    if (lower.endsWith('.css')) return 'text/css';
    if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript';
    return 'text/plain';
  }

  async function createFile(name, content, mimeType) {
    const resolvedMime = mimeType || guessMimeType(name);
    const metadata = { name, mimeType: resolvedMime };
    const boundary = '-------DriveNoteBoundary' + Math.random().toString(36).slice(2);
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const body =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${resolvedMime}; charset=UTF-8\r\n\r\n` +
      content +
      closeDelimiter;

    const res = await apiFetch(`${UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size`, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    });
    return res.json();
  }

  async function updateFile(fileId, name, content, mimeType) {
    const resolvedMime = mimeType || guessMimeType(name);
    const metadata = { name, mimeType: resolvedMime };
    const boundary = '-------DriveNoteBoundary' + Math.random().toString(36).slice(2);
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const body =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${resolvedMime}; charset=UTF-8\r\n\r\n` +
      content +
      closeDelimiter;

    const res = await apiFetch(
      `${UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );
    return res.json();
  }

  /**
   * Parses Google Drive "Open with" ?state={"ids":["..."],"action":"open"} URL parameter.
   */
  function getDriveOpenState() {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('state');
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  return {
    getClientId,
    setClientId,
    isSignedIn,
    waitForGIS,
    signIn,
    signOut,
    listTextFiles,
    getFileMetadata,
    readFileContent,
    createFile,
    updateFile,
    getDriveOpenState,
  };
})();
