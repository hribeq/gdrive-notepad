(() => {
  const PREFS_KEY = 'drivenote.prefs';

  // State
  const state = {
    driveFileId: null,
    driveMimeType: null,
    pendingDriveFileId: null,
    fileName: 'untitled.txt',
    isDirty: false,
    fontSize: 14,
    wrap: true,
    mono: true,
    theme: 'light',
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const editor = $('editor');
  const fileNameInput = $('fileNameInput');
  const dirtyBadge = $('dirtyBadge');
  const sourceBadge = $('sourceBadge');
  const statusMessage = $('statusMessage');
  const statusCursor = $('statusCursor');
  const statusWords = $('statusWords');
  const statusChars = $('statusChars');
  const statusFont = $('statusFont');
  const btnAuth = $('btnAuth');
  const btnWrap = $('btnWrap');
  const btnFont = $('btnFont');
  const btnTheme = $('btnTheme');
  const localFileInput = $('localFileInput');
  const findBar = $('findBar');
  const findInput = $('findInput');
  const replaceInput = $('replaceInput');
  const findCase = $('findCase');
  const findCount = $('findCount');
  const toastEl = $('toast');

  let toastTimer = null;

  function showToast(msg, duration = 2600) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), duration);
  }

  function setStatus(msg) {
    statusMessage.textContent = msg;
  }

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      if (saved.fontSize) state.fontSize = Math.min(32, Math.max(10, Number(saved.fontSize)));
      if (typeof saved.wrap === 'boolean') state.wrap = saved.wrap;
      if (typeof saved.mono === 'boolean') state.mono = saved.mono;
      if (saved.theme === 'dark' || saved.theme === 'light') state.theme = saved.theme;
    } catch (_) {}
    applyPrefs();
  }

  function savePrefs() {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        fontSize: state.fontSize,
        wrap: state.wrap,
        mono: state.mono,
        theme: state.theme,
      })
    );
  }

  function applyPrefs() {
    document.documentElement.setAttribute('data-theme', state.theme);
    btnTheme.textContent = state.theme === 'dark' ? '☀️' : '🌙';
    editor.style.fontSize = `${state.fontSize}px`;
    statusFont.textContent = `${state.fontSize}px`;

    editor.classList.toggle('nowrap', !state.wrap);
    btnWrap.classList.toggle('active', state.wrap);

    editor.classList.toggle('mono', state.mono);
    editor.classList.toggle('sans', !state.mono);
    btnFont.textContent = state.mono ? 'Mono' : 'Sans';
  }

  function updateTitleAndBadges() {
    fileNameInput.value = state.fileName;
    dirtyBadge.classList.toggle('hidden', !state.isDirty);
    if (state.driveFileId) {
      sourceBadge.textContent = 'Google Drive';
      sourceBadge.classList.add('drive');
    } else {
      sourceBadge.textContent = 'Local';
      sourceBadge.classList.remove('drive');
    }
    const prefix = state.isDirty ? '* ' : '';
    document.title = `${prefix}${state.fileName} — DriveNote`;
  }

  function updateAuthButton() {
    if (DriveAPI.isSignedIn()) {
      btnAuth.textContent = 'Sign out';
      btnAuth.title = 'Signed in to Google Drive — click to sign out';
    } else {
      btnAuth.textContent = 'Sign in';
      btnAuth.title = 'Sign in with Google Drive';
    }
  }

  function updateStats() {
    const text = editor.value;
    const chars = text.length;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    statusWords.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
    statusChars.textContent = `${chars} ${chars === 1 ? 'char' : 'chars'}`;

    const before = text.slice(0, editor.selectionStart || 0);
    const lines = before.split('\n');
    const line = lines.length;
    const col = lines[lines.length - 1].length + 1;
    statusCursor.textContent = `Ln ${line}, Col ${col}`;
  }

  function markDirty(dirty = true) {
    state.isDirty = dirty;
    updateTitleAndBadges();
  }

  function confirmDiscardIfDirty() {
    if (!state.isDirty) return true;
    return window.confirm(`"${state.fileName}" has unsaved changes. Discard them?`);
  }

  function openModal(id) {
    $(id).classList.remove('hidden');
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
  }

  // Document actions
  function newDocument() {
    if (!confirmDiscardIfDirty()) return;
    state.driveFileId = null;
    state.driveMimeType = null;
    state.fileName = 'untitled.txt';
    editor.value = '';
    markDirty(false);
    updateStats();
    setStatus('New document');
    editor.focus();
  }

  function downloadLocal(name, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name || 'untitled.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function saveDocument() {
    const name = fileNameInput.value.trim() || 'untitled.txt';
    state.fileName = name;

    if (state.driveFileId) {
      try {
        setStatus('Saving to Google Drive...');
        const updated = await DriveAPI.updateFile(state.driveFileId, name, editor.value, state.driveMimeType);
        state.driveMimeType = updated.mimeType || state.driveMimeType;
        markDirty(false);
        setStatus(`Saved to Drive at ${new Date().toLocaleTimeString()}`);
        showToast('Saved to Google Drive');
      } catch (err) {
        if (err.message === 'MISSING_CLIENT_ID') {
          openSettingsModal();
          return;
        }
        setStatus('Save failed');
        showToast(`Save error: ${err.message}`, 4000);
      }
      return;
    }

    // Not linked to a Drive file yet — offer Save As modal if signed in or configured, otherwise download
    if (DriveAPI.getClientId()) {
      $('saveAsNameInput').value = state.fileName;
      openModal('saveAsModal');
    } else {
      downloadLocal(name, editor.value);
      markDirty(false);
      setStatus(`Downloaded ${name}`);
      showToast(`Downloaded ${name}`);
    }
  }

  async function saveAsNewDriveFile(name) {
    const cleanName = (name || '').trim() || 'untitled.txt';
    try {
      setStatus('Uploading to Google Drive...');
      const created = await DriveAPI.createFile(cleanName, editor.value);
      state.driveFileId = created.id;
      state.driveMimeType = created.mimeType;
      state.fileName = created.name || cleanName;
      markDirty(false);
      updateAuthButton();
      closeModal('saveAsModal');
      setStatus(`Saved "${state.fileName}" to Drive`);
      showToast('Saved new file to Google Drive');
    } catch (err) {
      if (err.message === 'MISSING_CLIENT_ID') {
        closeModal('saveAsModal');
        openSettingsModal();
        return;
      }
      setStatus('Drive upload failed');
      showToast(`Error: ${err.message}`, 4000);
    }
  }

  function loadLocalFile(file) {
    if (!file) return;
    if (!confirmDiscardIfDirty()) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.driveFileId = null;
      state.driveMimeType = null;
      state.fileName = file.name;
      editor.value = String(reader.result ?? '');
      markDirty(false);
      updateStats();
      setStatus(`Opened local file: ${file.name}`);
      editor.focus();
    };
    reader.onerror = () => showToast('Failed to read local file.');
    reader.readAsText(file);
  }

  // Google Drive Browser
  function formatDate(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString();
    } catch (_) {
      return iso;
    }
  }

  function formatSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    const n = Number(bytes);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function refreshDriveFiles(query = '') {
    const listEl = $('driveFileList');
    const statusEl = $('driveListStatus');
    listEl.innerHTML = '<div class="empty-state">Loading files from Google Drive...</div>';
    statusEl.textContent = '';

    try {
      const files = await DriveAPI.listTextFiles(query);
      updateAuthButton();
      if (!files.length) {
        listEl.innerHTML = '<div class="empty-state">No matching text files found in your Google Drive.</div>';
        statusEl.textContent = '0 files';
        return;
      }
      listEl.innerHTML = '';
      files.forEach((file) => {
        const row = document.createElement('div');
        row.className = 'file-row';
        row.innerHTML = `
          <div class="file-row-main">
            <span class="file-row-name"></span>
            <span class="file-row-meta"></span>
          </div>
          <span class="file-row-type"></span>
        `;
        row.querySelector('.file-row-name').textContent = file.name;
        const sizeText = formatSize(file.size);
        const modText = formatDate(file.modifiedTime);
        row.querySelector('.file-row-meta').textContent = [sizeText, modText].filter(Boolean).join(' • ');
        row.querySelector('.file-row-type').textContent = (file.mimeType || 'text').replace('text/', '').replace('application/', '');
        row.addEventListener('click', () => openDriveFile(file.id, file.name, file.mimeType));
        listEl.appendChild(row);
      });
      statusEl.textContent = `${files.length} file${files.length === 1 ? '' : 's'}`;
    } catch (err) {
      if (err.message === 'MISSING_CLIENT_ID') {
        closeModal('driveModal');
        openSettingsModal();
        showToast('Please enter your Google OAuth Client ID first.');
        return;
      }
      listEl.innerHTML = `<div class="empty-state">Could not load files: ${err.message}</div>`;
      statusEl.textContent = 'Error';
    }
  }

  async function openDriveFile(fileId, fileName, mimeType) {
    if (!confirmDiscardIfDirty()) return;
    try {
      setStatus(`Opening "${fileName || 'file'}" from Drive...`);
      closeModal('driveModal');
      const [meta, content] = await Promise.all([
        fileName ? Promise.resolve({ id: fileId, name: fileName, mimeType }) : DriveAPI.getFileMetadata(fileId),
        DriveAPI.readFileContent(fileId),
      ]);
      state.driveFileId = meta.id;
      state.driveMimeType = meta.mimeType || null;
      state.fileName = meta.name || 'untitled.txt';
      editor.value = content;
      markDirty(false);
      updateStats();
      updateAuthButton();
      setStatus(`Opened "${state.fileName}" from Google Drive`);
      editor.focus();
    } catch (err) {
      setStatus('Failed to open file');
      showToast(`Open error: ${err.message}`, 4000);
    }
  }

  function openSettingsModal() {
    $('clientIdInput').value = DriveAPI.getClientId();
    $('currentOrigin').textContent = window.location.origin;
    openModal('settingsModal');
  }

  // Find & Replace
  function getMatches() {
    const query = findInput.value;
    if (!query) return [];
    const haystack = findCase.checked ? editor.value : editor.value.toLowerCase();
    const needle = findCase.checked ? query : query.toLowerCase();
    const matches = [];
    let idx = 0;
    while ((idx = haystack.indexOf(needle, idx)) !== -1) {
      matches.push(idx);
      idx += Math.max(1, needle.length);
    }
    return matches;
  }

  function updateFindCount() {
    if (!findInput.value) {
      findCount.textContent = '';
      return;
    }
    const matches = getMatches();
    findCount.textContent = matches.length ? `${matches.length} found` : 'No matches';
  }

  function findStep(direction = 1) {
    const query = findInput.value;
    if (!query) return;
    const matches = getMatches();
    updateFindCount();
    if (!matches.length) return;

    const currentStart = editor.selectionStart || 0;
    const currentEnd = editor.selectionEnd || 0;
    let target = -1;

    if (direction > 0) {
      target = matches.find((m) => m >= currentEnd);
      if (target === undefined) target = matches[0];
    } else {
      for (let i = matches.length - 1; i >= 0; i--) {
        if (matches[i] < currentStart) {
          target = matches[i];
          break;
        }
      }
      if (target === -1) target = matches[matches.length - 1];
    }

    editor.focus();
    editor.setSelectionRange(target, target + query.length);
    updateStats();
  }

  function replaceOne() {
    const query = findInput.value;
    if (!query) return;
    const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    const same = findCase.checked ? sel === query : sel.toLowerCase() === query.toLowerCase();
    if (same) {
      const start = editor.selectionStart;
      const replacement = replaceInput.value;
      editor.setRangeText(replacement, start, editor.selectionEnd, 'select');
      markDirty(true);
      updateStats();
    }
    findStep(1);
  }

  function replaceAll() {
    const query = findInput.value;
    if (!query) return;
    const replacement = replaceInput.value;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, findCase.checked ? 'g' : 'gi');
    const count = (editor.value.match(regex) || []).length;
    if (!count) {
      showToast('No matches to replace');
      return;
    }
    editor.value = editor.value.replace(regex, replacement);
    markDirty(true);
    updateStats();
    updateFindCount();
    showToast(`Replaced ${count} occurrence${count === 1 ? '' : 's'}`);
  }

  // Wire up events
  $('btnNew').addEventListener('click', newDocument);
  $('btnOpenLocal').addEventListener('click', () => localFileInput.click());
  localFileInput.addEventListener('change', (e) => {
    loadLocalFile(e.target.files?.[0]);
    e.target.value = '';
  });

  $('btnOpenDrive').addEventListener('click', () => {
    if (!DriveAPI.getClientId()) {
      openSettingsModal();
      showToast('Enter your Google OAuth Client ID to connect Drive.');
      return;
    }
    openModal('driveModal');
    refreshDriveFiles($('driveSearchInput').value);
  });

  $('btnSave').addEventListener('click', saveDocument);
  $('btnSaveAs').addEventListener('click', () => {
    $('saveAsNameInput').value = fileNameInput.value.trim() || state.fileName;
    openModal('saveAsModal');
  });

  $('btnSaveAsDrive').addEventListener('click', () => saveAsNewDriveFile($('saveAsNameInput').value));
  $('btnDownloadLocal').addEventListener('click', () => {
    const name = $('saveAsNameInput').value.trim() || state.fileName || 'untitled.txt';
    state.fileName = name;
    downloadLocal(name, editor.value);
    markDirty(false);
    closeModal('saveAsModal');
    setStatus(`Downloaded ${name}`);
    showToast(`Downloaded ${name}`);
  });

  $('btnDriveSearch').addEventListener('click', () => refreshDriveFiles($('driveSearchInput').value));
  $('btnDriveRefresh').addEventListener('click', () => refreshDriveFiles($('driveSearchInput').value));
  $('driveSearchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') refreshDriveFiles($('driveSearchInput').value);
  });

  $('btnSettings').addEventListener('click', openSettingsModal);
  $('btnSaveSettings').addEventListener('click', () => {
    const id = $('clientIdInput').value.trim();
    DriveAPI.setClientId(id);
    closeModal('settingsModal');
    showToast(id ? 'Google Client ID saved.' : 'Google Client ID cleared.');
  });
  $('btnClearClientId').addEventListener('click', () => {
    $('clientIdInput').value = '';
    DriveAPI.setClientId('');
    DriveAPI.signOut();
    updateAuthButton();
    showToast('Cleared Client ID and signed out.');
  });

  btnAuth.addEventListener('click', async () => {
    if (DriveAPI.isSignedIn()) {
      DriveAPI.signOut();
      updateAuthButton();
      showToast('Signed out of Google Drive');
      setStatus('Signed out');
      return;
    }
    try {
      await DriveAPI.signIn('select_account');
      updateAuthButton();
      if (state.pendingDriveFileId) {
        const pendingId = state.pendingDriveFileId;
        state.pendingDriveFileId = null;
        btnAuth.classList.remove('btn-primary');
        await openDriveFile(pendingId);
      } else {
        showToast('Signed in to Google Drive');
        setStatus('Connected to Google Drive');
      }
    } catch (err) {
      if (err.message === 'MISSING_CLIENT_ID') {
        openSettingsModal();
        showToast('Enter your Google OAuth Client ID first.');
        return;
      }
      showToast(`Sign-in error: ${err.message}`, 4000);
    }
  });

  // View controls
  btnWrap.addEventListener('click', () => {
    state.wrap = !state.wrap;
    applyPrefs();
    savePrefs();
  });
  btnFont.addEventListener('click', () => {
    state.mono = !state.mono;
    applyPrefs();
    savePrefs();
  });
  $('btnFontUp').addEventListener('click', () => {
    state.fontSize = Math.min(32, state.fontSize + 1);
    applyPrefs();
    savePrefs();
  });
  $('btnFontDown').addEventListener('click', () => {
    state.fontSize = Math.max(10, state.fontSize - 1);
    applyPrefs();
    savePrefs();
  });
  btnTheme.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyPrefs();
    savePrefs();
  });

  // Find bar toggle
  $('btnFind').addEventListener('click', () => {
    findBar.classList.remove('hidden');
    findInput.focus();
    findInput.select();
    updateFindCount();
  });
  $('btnFindClose').addEventListener('click', () => {
    findBar.classList.add('hidden');
    editor.focus();
  });
  findInput.addEventListener('input', updateFindCount);
  findCase.addEventListener('change', updateFindCount);
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') findStep(e.shiftKey ? -1 : 1);
    if (e.key === 'Escape') {
      findBar.classList.add('hidden');
      editor.focus();
    }
  });
  $('btnFindNext').addEventListener('click', () => findStep(1));
  $('btnFindPrev').addEventListener('click', () => findStep(-1));
  $('btnReplaceOne').addEventListener('click', replaceOne);
  $('btnReplaceAll').addEventListener('click', replaceAll);

  // Modal close handlers
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.getAttribute('data-close')));
  });

  // Editor events
  editor.addEventListener('input', () => {
    markDirty(true);
    updateStats();
  });
  editor.addEventListener('click', updateStats);
  editor.addEventListener('keyup', updateStats);
  fileNameInput.addEventListener('change', () => {
    const clean = fileNameInput.value.trim() || 'untitled.txt';
    if (clean !== state.fileName) {
      state.fileName = clean;
      markDirty(true);
    }
  });

  // Tab inserts two spaces instead of moving focus
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.setRangeText('  ', start, end, 'end');
      markDirty(true);
      updateStats();
    }
  });

  // Global keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveDocument();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      findBar.classList.remove('hidden');
      findInput.focus();
      findInput.select();
      updateFindCount();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      localFileInput.click();
    } else if (e.key === 'Escape') {
      ['driveModal', 'saveAsModal', 'settingsModal'].forEach(closeModal);
      if (!findBar.classList.contains('hidden')) findBar.classList.add('hidden');
    }
  });

  // Drag & drop local files
  const dropZone = $('dropZone');
  const dropOverlay = $('dropOverlay');
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropOverlay.classList.remove('hidden');
  });
  dropZone.addEventListener('dragleave', (e) => {
    if (e.target === dropZone || e.target === dropOverlay) {
      dropOverlay.classList.add('hidden');
    }
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropOverlay.classList.add('hidden');
    const file = e.dataTransfer?.files?.[0];
    if (file) loadLocalFile(file);
  });

  // Warn before closing tab with unsaved changes
  window.addEventListener('beforeunload', (e) => {
    if (state.isDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Init
  loadPrefs();
  updateTitleAndBadges();
  updateStats();
  updateAuthButton();

  // Check if launched via Google Drive "Open with" (?state={"ids":[...]})
  const driveState = DriveAPI.getDriveOpenState();
  if (driveState?.ids?.length && DriveAPI.getClientId()) {
    const fileId = driveState.ids[0];
    state.pendingDriveFileId = fileId;
    setStatus('Ready to open file from Google Drive — click "Sign in" to continue.');
    showToast('Click "Sign in" to open your Google Drive file', 5000);
    btnAuth.classList.add('btn-primary');
    // Try opening automatically once GIS finishes loading (works if popup isn't blocked)
    DriveAPI.waitForGIS().then(() => {
      if (state.pendingDriveFileId === fileId && DriveAPI.isSignedIn()) {
        state.pendingDriveFileId = null;
        btnAuth.classList.remove('btn-primary');
        openDriveFile(fileId);
      }
    }).catch(() => {});
  }
})();
