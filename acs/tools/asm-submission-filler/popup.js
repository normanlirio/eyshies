// Order here also drives execution order when run from the popup (checked
// boxes are read in this order) — uploads runs right after manuscriptType so
// "Override manuscript data with file" can prepopulate Title/Abstract/Author
// Information before the rest of the fields run.
const ALL_STEPS = [
  ['manuscriptType', 'Manuscript type'],
  ['uploads', 'File uploads'],
  ['fields', 'Title / abstract / text fields'],
  ['keywords', 'Keywords'],
  ['researchAreas', 'Research areas'],
  ['journalSection', 'Journal section'],
  ['otherDetails', 'Conflict / preprint / bioRxiv'],
  ['funding', 'Funding (funder + grantee)'],
  ['reviewers', 'Reviewers (name, email, org)'],
];

// The two configurable files. `bundled` is the fixed default shipped in files/;
// a custom pick is remembered in chrome.storage.local until reset.
const FILE_SLOTS = [
  { key: 'manuscript', bundled: 'manuscript.docx' },
  { key: 'coverLetter', bundled: 'coverletter.docx' },
];

const statusEl = document.getElementById('status');
const journalEl = document.getElementById('journal');
const stepsEl = document.getElementById('steps');
const fillBtn = document.getElementById('fill');

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.style.color = isError ? '#dc2626' : '#475569';
}

const storageKey = (key) => `file_${key}`;

// Render step checkboxes (all checked by default).
for (const [key, label] of ALL_STEPS) {
  const wrap = document.createElement('label');
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.value = key;
  cb.checked = true;
  wrap.append(cb, document.createTextNode(label));
  stepsEl.appendChild(wrap);
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** Read a File input into a serializable { name, mime, dataUrl }. */
function readPickedFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ name: file.name, mime: file.type, dataUrl: reader.result });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Show whether the slot is using a saved custom file or the bundled default. */
async function refreshFileLabel(slot) {
  const saved = (await chrome.storage.local.get(storageKey(slot.key)))[storageKey(slot.key)];
  const nameEl = document.getElementById(`${slot.key}Name`);
  const resetBtn = document.getElementById(`${slot.key}Reset`);
  if (saved) {
    nameEl.innerHTML = `${saved.name} <span class="tag">(custom)</span>`;
    resetBtn.disabled = false;
  } else {
    nameEl.innerHTML = `${slot.bundled} <span class="tag">(default)</span>`;
    resetBtn.disabled = true;
  }
}

// Wire up file pickers + reset buttons, and show current state.
for (const slot of FILE_SLOTS) {
  refreshFileLabel(slot);

  document.getElementById(`${slot.key}File`).addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const payload = await readPickedFile(file);
      await chrome.storage.local.set({ [storageKey(slot.key)]: payload });
      e.target.value = ''; // clear the input; the saved copy is the source of truth
      await refreshFileLabel(slot);
      setStatus(`Saved ${file.name} as the ${slot.key} file.`);
    } catch (err) {
      setStatus(`Could not read file: ${err.message}`, true);
    }
  });

  document.getElementById(`${slot.key}Reset`).addEventListener('click', async () => {
    await chrome.storage.local.remove(storageKey(slot.key));
    await refreshFileLabel(slot);
    setStatus(`Reset ${slot.key} to bundled default.`);
  });
}

// Ask the content script which journal profiles exist.
(async () => {
  try {
    const tab = await activeTab();
    const res = await chrome.tabs.sendMessage(tab.id, { action: 'ping' });
    for (const j of res.journals) {
      const opt = document.createElement('option');
      opt.value = j;
      opt.textContent = j;
      journalEl.appendChild(opt);
    }
    setStatus('Ready.');
  } catch {
    fillBtn.disabled = true;
    setStatus('Open an ACS /app/submission page, then reopen this popup.', true);
  }
})();

fillBtn.addEventListener('click', async () => {
  fillBtn.disabled = true;
  setStatus('Filling… watch the panel on the page.');
  const steps = [...stepsEl.querySelectorAll('input:checked')].map((c) => c.value);
  try {
    // Pull any saved custom files; slots with none fall back to bundled in the content script.
    const stored = await chrome.storage.local.get(FILE_SLOTS.map((s) => storageKey(s.key)));
    const files = {};
    for (const slot of FILE_SLOTS) {
      const saved = stored[storageKey(slot.key)];
      if (saved) files[slot.key] = saved;
    }

    const tab = await activeTab();
    await chrome.tabs.sendMessage(tab.id, {
      action: 'fill',
      journal: journalEl.value,
      steps,
      files,
    });
    setStatus('Done — check the on-page log.');
  } catch (e) {
    setStatus(`Failed: ${e.message}`, true);
  } finally {
    fillBtn.disabled = false;
  }
});
