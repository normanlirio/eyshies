/**
 * Popup UI.
 *
 * Project -> (ACS only) Submissions or Workflows:
 *   Submissions  -> the ACS / ASM form fillers (acs/filler.js, asm/filler.js),
 *                   driven by a message to the content script on the open tab.
 *   Workflows    -> the Scholar1 editor decisions, driven by workflows/runner.js.
 */

// Step keys must match the STEPS objects in each filler, in run order.
const STEPS = {
  acs: [
    ['manuscriptType', 'Manuscript type'],
    ['manuscriptInfo', 'Title + abstract'],
    ['radios', 'Radio questions'],
    ['uploads', 'File uploads'],
    ['funders', 'Funding info'],
    ['details', 'Details & comments'],
  ],
  asm: [
    ['manuscriptType', 'Manuscript type'],
    ['uploads', 'File uploads'],
    ['fields', 'Title / abstract / text fields'],
    ['keywords', 'Keywords'],
    ['researchAreas', 'Research areas'],
    ['journalSection', 'Journal section'],
    ['otherDetails', 'Conflict / preprint / bioRxiv'],
    ['funding', 'Funding (funder + grantee)'],
    ['reviewers', 'Reviewers (name, email, org)'],
  ],
};

const PROFILES = {
  acs: globalThis.__ACS_FILLER.PROFILES,
  asm: globalThis.__ASM_FILLER.PROFILES,
};

const OPEN_PAGE_HINT = {
  acs: 'Open an ACS /app/submission page, then reopen this popup.',
  asm: 'Open an ASM /app/submission page, then reopen this popup.',
};

// The two configurable files. `bundled` is the fixed default shipped in files/;
// a custom pick is remembered in chrome.storage.local until reset.
const FILE_SLOTS = [
  { key: 'manuscript', bundled: 'manuscript.docx' },
  { key: 'coverLetter', bundled: 'coverletter.docx' },
];

const { BATCH0_JOURNALS, WORKFLOWS } = globalThis.QA_WORKFLOWS;

const el = (id) => document.getElementById(id);

// Show the running version — the quickest way to tell whether a reload of the
// unpacked extension actually took effect (loading unpacked does not hot-reload).
el('version').textContent = `v${chrome.runtime.getManifest().version}`;
const ui = {
  project: el('project'),
  modeRow: el('modeRow'),
  mode: el('mode'),
  submissionPanel: el('submissionPanel'),
  journal: el('journal'),
  steps: el('steps'),
  fill: el('fill'),
  workflowPanel: el('workflowPanel'),
  workflowKind: el('workflowKind'),
  manuscriptRow: el('manuscriptRow'),
  workflowJournal: el('workflowJournal'),
  mscId: el('mscId'),
  inviteRow: el('inviteRow'),
  inviteEmail: el('inviteEmail'),
  run: el('run'),
  status: el('status'),
  log: el('log'),
};

function setStatus(message, isError = false) {
  ui.status.textContent = message;
  ui.status.style.color = isError ? '#dc2626' : '#475569';
}

function fillSelect(select, options) {
  select.innerHTML = '';
  for (const { value, label } of options) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  }
}

// ── remembered choices ──────────────────────────────────────────────────────

const CHOICE_KEY = 'popupChoices';
const choiceFields = ['project', 'mode', 'workflowKind', 'workflowJournal', 'mscId'];

async function saveChoices() {
  const choices = {};
  for (const field of choiceFields) choices[field] = ui[field].value;
  await chrome.storage.local.set({ [CHOICE_KEY]: choices });
}

async function restoreChoices() {
  const saved = (await chrome.storage.local.get(CHOICE_KEY))[CHOICE_KEY];
  if (!saved) return;
  for (const field of choiceFields) {
    if (saved[field] !== undefined) ui[field].value = saved[field];
  }
}

// ── rendering ───────────────────────────────────────────────────────────────

/** Rebuild the journal-profile dropdown + step checkboxes for the chosen project. */
function renderSubmissionPanel(project) {
  const profiles = PROFILES[project];
  fillSelect(
    ui.journal,
    Object.entries(profiles).map(([key, profile]) => ({
      value: key,
      label: `${profile.label} — ${profile.manuscriptType}`,
    })),
  );

  ui.steps.innerHTML = '';
  for (const [key, label] of STEPS[project]) {
    const wrap = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = key;
    checkbox.checked = true;
    wrap.append(checkbox, document.createTextNode(label));
    ui.steps.appendChild(wrap);
  }
}

/** Invited has no runner yet, and a run in flight blocks a second one. */
function setRunEnabled(supported, running = false) {
  ui.run.dataset.supported = String(supported);
  ui.run.disabled = !supported || running;
}

function render() {
  const project = ui.project.value;
  const isWorkflows = project === 'acs' && ui.mode.value === 'workflows';
  const workflow = WORKFLOWS.find((w) => w.key === ui.workflowKind.value);

  ui.modeRow.hidden = project !== 'acs';
  ui.submissionPanel.hidden = isWorkflows;
  ui.workflowPanel.hidden = !isWorkflows;
  ui.manuscriptRow.hidden = !workflow || !workflow.needsManuscript;
  ui.inviteRow.hidden = !workflow || workflow.needsManuscript;
  setRunEnabled(Boolean(workflow && workflow.needsManuscript)); // Invited: not implemented yet

  if (!isWorkflows) renderSubmissionPanel(project);
  setStatus('');
}

// ── file pickers (shared by both submission fillers) ────────────────────────

const storageKey = (key) => `file_${key}`;

/** Read a File input into a serialisable { name, mime, dataUrl }. */
function readPickedFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, mime: file.type, dataUrl: reader.result });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Show whether the slot is using a saved custom file or the bundled default. */
async function refreshFileLabel(slot) {
  const saved = (await chrome.storage.local.get(storageKey(slot.key)))[storageKey(slot.key)];
  const nameEl = el(`${slot.key}Name`);
  const resetBtn = el(`${slot.key}Reset`);
  if (saved) {
    nameEl.innerHTML = `${saved.name} <span class="tag">(custom)</span>`;
    resetBtn.disabled = false;
  } else {
    nameEl.innerHTML = `${slot.bundled} <span class="tag">(default)</span>`;
    resetBtn.disabled = true;
  }
}

for (const slot of FILE_SLOTS) {
  refreshFileLabel(slot);

  el(`${slot.key}File`).addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      await chrome.storage.local.set({ [storageKey(slot.key)]: await readPickedFile(file) });
      event.target.value = ''; // clear the input; the saved copy is the source of truth
      await refreshFileLabel(slot);
      setStatus(`Saved ${file.name} as the ${slot.key} file.`);
    } catch (error) {
      setStatus(`Could not read file: ${error.message}`, true);
    }
  });

  el(`${slot.key}Reset`).addEventListener('click', async () => {
    await chrome.storage.local.remove(storageKey(slot.key));
    await refreshFileLabel(slot);
    setStatus(`Reset ${slot.key} to bundled default.`);
  });
}

// ── actions ─────────────────────────────────────────────────────────────────

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

ui.fill.addEventListener('click', async () => {
  const project = ui.project.value;
  ui.fill.disabled = true;
  setStatus('Filling… watch the panel on the page.');
  try {
    // Slots with no saved pick fall back to the bundled file in the content script.
    const stored = await chrome.storage.local.get(FILE_SLOTS.map((s) => storageKey(s.key)));
    const files = {};
    for (const slot of FILE_SLOTS) {
      if (stored[storageKey(slot.key)]) files[slot.key] = stored[storageKey(slot.key)];
    }

    const steps = [...ui.steps.querySelectorAll('input:checked')].map((c) => c.value);
    const tab = await activeTab();
    await chrome.tabs.sendMessage(tab.id, {
      action: 'fill',
      journal: ui.journal.value,
      steps,
      files,
    });
    setStatus('Done — check the on-page log.');
  } catch {
    setStatus(OPEN_PAGE_HINT[project], true);
  } finally {
    ui.fill.disabled = false;
  }
});

ui.run.addEventListener('click', async () => {
  const mscId = ui.mscId.value.trim();
  if (!mscId) {
    setStatus('Enter a manuscript ID first.', true);
    return;
  }
  const journal = BATCH0_JOURNALS.find((j) => j.code === ui.workflowJournal.value);
  const tab = await activeTab();
  chrome.runtime
    .sendMessage({
      action: 'runWorkflow',
      tabId: tab.id,
      workflow: ui.workflowKind.value,
      journal,
      mscId,
    })
    .catch(() => {});
  setStatus('Running — you can close this popup, it keeps going.');
});

// ── workflow progress ───────────────────────────────────────────────────────

/** Mirror the runner's log into the popup; it keeps running when this closes. */
async function refreshWorkflowLog() {
  const run = (await chrome.storage.session.get('workflowRun')).workflowRun;
  if (!run || ui.workflowPanel.hidden) {
    ui.log.innerHTML = '';
    return;
  }
  ui.log.innerHTML = '';
  for (const line of run.lines) {
    const div = document.createElement('div');
    div.className = line.kind;
    div.textContent = line.message;
    ui.log.appendChild(div);
  }
  ui.log.scrollTop = ui.log.scrollHeight;
  setRunEnabled(ui.run.dataset.supported === 'true', run.running);
}

// ── wire up ─────────────────────────────────────────────────────────────────

fillSelect(ui.workflowKind, WORKFLOWS.map((w) => ({ value: w.key, label: w.label })));
fillSelect(
  ui.workflowJournal,
  BATCH0_JOURNALS.map((j) => ({ value: j.code, label: `${j.code} — ${j.name}` })),
);

for (const field of ['project', 'mode', 'workflowKind', 'workflowJournal']) {
  ui[field].addEventListener('change', () => {
    render();
    saveChoices();
  });
}
ui.mscId.addEventListener('change', saveChoices);

restoreChoices().then(() => {
  render();
  refreshWorkflowLog();
  setInterval(refreshWorkflowLog, 700);
});
