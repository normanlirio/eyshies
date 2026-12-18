/**
 * ASM Submission Filler — DOM automation engine (content script).
 *
 * Drives the ASM dynamic-form submission page. File uploads reuse the same
 * MAIN-world hook technique as the ACS filler (see page-hook.js): the app opens
 * a native dialog by clicking a detached <input type=file>, which the hook
 * intercepts to inject a queued file. Text/dropdown fields are located by their
 * visible label inside `.field-block--*field` wrappers.
 */
(() => {
  const S = globalThis.__ASM_FILLER.SELECTORS;
  const FILES = globalThis.__ASM_FILLER.FILES;
  const PROFILES = globalThis.__ASM_FILLER.PROFILES;

  // User-picked files sent from the popup, keyed like FILES. Empty = bundled.
  let fileOverrides = {};

  // ---------- utils ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(predicate, { timeout = 15000, interval = 250 } = {}) {
    const start = Date.now();
    for (;;) {
      const v = predicate();
      if (v) return v;
      if (Date.now() - start > timeout) return null;
      await sleep(interval);
    }
  }

  const visible = (el) =>
    !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  function byText(selector, text, root = document) {
    const t = norm(text).toLowerCase();
    return [...root.querySelectorAll(selector)].find((el) =>
      norm(el.textContent).toLowerCase().includes(t),
    );
  }

  /** Locate a dynamic-form field wrapper by its label (prefix match). */
  function fieldByLabel(label, kind) {
    const sel = kind ? S.fieldBlock(kind) : '[class*=field-block--]';
    const t = norm(label).toLowerCase();
    return [...document.querySelectorAll(sel)].find((f) => {
      const l = f.querySelector(S.fieldLabel);
      return l && norm(l.textContent).toLowerCase().startsWith(t);
    });
  }

  function setNativeValue(el, value) {
    const proto =
      el.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function clickEl(el) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    el.click();
  }

  // ---------- on-page log panel ----------
  let panel;
  function ensurePanel() {
    if (panel && document.body.contains(panel)) return panel;
    panel = document.createElement('div');
    panel.style.cssText = [
      'position:fixed', 'bottom:16px', 'right:16px', 'z-index:2147483647',
      'width:320px', 'max-height:50vh', 'overflow:auto', 'background:#0f172a',
      'color:#e2e8f0', 'font:12px/1.5 ui-monospace,monospace', 'padding:10px 12px',
      'border-radius:10px', 'box-shadow:0 8px 30px rgba(0,0,0,.4)',
    ].join(';');
    const title = document.createElement('div');
    title.textContent = 'ASM Submission Filler';
    title.style.cssText = 'font-weight:700;margin-bottom:6px;color:#38bdf8';
    panel.appendChild(title);
    document.body.appendChild(panel);
    return panel;
  }
  function log(msg, kind = 'info') {
    const color = { info: '#e2e8f0', ok: '#4ade80', warn: '#fbbf24', err: '#f87171', skip: '#94a3b8' }[kind];
    const symbol = { ok: '✓', err: '✗', warn: '!', skip: '○' }[kind] || '·';
    const line = document.createElement('div');
    line.style.color = color;
    line.textContent = `${symbol} ${msg}`;
    ensurePanel().appendChild(line);
    panel.scrollTop = panel.scrollHeight;
    console.log(`[ASM Filler] ${msg}`);
  }

  /** A field/section this manuscript type doesn't have — expected, not an error. */
  function skip(what) {
    log(`${what} — not present for this manuscript type, skipping`, 'skip');
  }

  async function step(label, fn) {
    try {
      log(`${label}…`);
      await fn();
      log(label, 'ok');
    } catch (e) {
      log(`${label} — ${e.message}`, 'err');
    }
  }

  // ---------- form primitives ----------
  async function dismissFeedbackPopup() {
    const popup = document.querySelector(S.userFeedback);
    if (!visible(popup)) return;
    const closeBtn = popup.querySelector('button');
    if (closeBtn) clickEl(closeBtn);
    await sleep(500);
  }

  async function waitUploadIdle() {
    await waitFor(() => !visible(document.querySelector(S.loaderAnimation)), { timeout: 60000 });
  }

  async function selectManuscriptType(typeText) {
    const field = fieldByLabel('Manuscript Type', 'dropdownfield');
    if (!field) throw new Error('Manuscript Type field not found');
    const wrapper = field.querySelector(S.multiselectWrapper);
    if (!wrapper) throw new Error('type dropdown not found');
    clickEl(wrapper);
    const opt = await waitFor(() => byText(S.multiselectOption, typeText), { timeout: 8000 });
    if (!opt) throw new Error(`type "${typeText}" not found`);
    clickEl(opt);
    await sleep(3000); // schema re-render after type change
  }

  /**
   * Open a `.multiselect` dropdown (scoped to `container`, e.g. a field-block
   * or a funding row) and click the matching option. Scoping matters — option
   * text (e.g. "Research Article") can repeat across different dropdowns.
   */
  async function selectMultiselectOption(container, optionText, errLabel) {
    const wrapper = container.querySelector(S.multiselectWrapper);
    if (!wrapper) throw new Error(`"${errLabel}" dropdown not found`);
    clickEl(wrapper);
    const ms = container.querySelector('.multiselect');
    const opt = await waitFor(() => byText(S.multiselectOption, optionText, ms), { timeout: 8000 });
    if (!opt) throw new Error(`"${errLabel}" option "${optionText}" not found`);
    clickEl(opt);
    await sleep(500);
  }

  async function selectDropdownOption(label, optionText) {
    const field = fieldByLabel(label, 'dropdownfield');
    if (!field) return skip(`"${label}" field`);
    await selectMultiselectOption(field, optionText, label);
  }

  /**
   * Type a value into a typeahead input (scoped to `container`) and confirm
   * the matching suggestion — first via keyboard (clicking the floating
   * suggestion via clickEl()'s synthetic mousedown/mouseup blurs the input
   * before the click registers), then falls back to a direct, plain click if
   * the keyboard pick didn't actually register (the suggestion list is still
   * open/present — confirmed selections close it). Dispatches only 'input',
   * not 'change' — 'change' resets the search state before the nav can act.
   */
  async function selectFromTypeahead(input, container, value, errLabel) {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(700);
    const suggestion = await waitFor(() => byText(S.typeaheadItem, value, container), { timeout: 4000 });
    if (!suggestion) throw new Error(`"${errLabel}" suggestion "${value}" not found`);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
    await sleep(150);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    await sleep(300);
    const stillOpen = byText(S.typeaheadItem, value, container);
    if (stillOpen) {
      stillOpen.click();
      await sleep(400);
    }
  }

  /**
   * Add one value to a `keywordsfield` wrapper. Research Areas renders a
   * typeahead (`.form-field-body.typeahead`) that must be checked first — it
   * also carries a `.keywords__add-btn` like Keywords does, but that button
   * doesn't commit anything for a typeahead field, it only free-adds raw text.
   */
  async function addKeywordValue(label, value) {
    const field = fieldByLabel(label, 'keywordsfield');
    if (!field) return skip(`"${label}" field`);
    const input = field.querySelector('input[type=text]');
    if (!input) throw new Error(`"${label}" input not found`);
    if (field.querySelector('.typeahead')) {
      await selectFromTypeahead(input, field, value, label);
      return;
    }
    input.focus();
    const addBtn = field.querySelector(S.keywordsAddBtn);
    if (!addBtn) throw new Error(`"${label}" has neither a typeahead nor an add button`);
    setNativeValue(input, value);
    clickEl(addBtn);
  }

  // ---------- file upload via MAIN-world hook ----------
  async function resolveFileDescriptor(fileKey) {
    const override = fileOverrides[fileKey];
    if (override) return override; // { name, mime, dataUrl }
    const meta = FILES[fileKey];
    const blob = await (await fetch(chrome.runtime.getURL(meta.path))).blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    return { name: meta.name, mime: meta.mime, dataUrl };
  }

  function queueFileInPage(descriptor) {
    return new Promise((resolve, reject) => {
      const onAck = (e) => {
        if (e.source !== window) return;
        const d = e.data;
        if (!d || d.__acsFiller !== true || d.type !== 'queueAck') return;
        window.removeEventListener('message', onAck);
        d.ok ? resolve() : reject(new Error(d.error || 'queue failed'));
      };
      window.addEventListener('message', onAck);
      window.postMessage({ __acsFiller: true, type: 'queueFile', file: descriptor }, '*');
      setTimeout(() => {
        window.removeEventListener('message', onAck);
        reject(new Error('no response from page hook — is page-hook.js loaded?'));
      }, 4000);
    });
  }

  async function uploadToButton(buttonText, fileKey) {
    await dismissFeedbackPopup();
    // Match by the .form-file__result button text (stable across re-renders).
    const clickable = byText(S.formFileResult, buttonText);
    if (!clickable) throw new Error(`upload control "${buttonText}" not found`);
    const descriptor = await resolveFileDescriptor(fileKey);
    await queueFileInPage(descriptor);
    clickEl(clickable);
    await waitUploadIdle();
  }

  async function handleMetadataModalIfPresent(overrideWithFile = false) {
    const modal = await waitFor(() => document.querySelector(S.modalContent), { timeout: 4000 });
    if (!modal) return;
    // The radio's real click target is its <label> (browser-native label-for-input
    // activation) — clicking the outer .radio wrapper div doesn't check the input.
    const optionText = overrideWithFile ? 'Override manuscript data with file' : 'Upload file only';
    const option = byText('.radio', optionText, modal);
    const label = option && option.querySelector('label');
    if (label) clickEl(label);
    // Continue stays disabled until Vue's reactivity picks up the radio change.
    const continueBtn = await waitFor(
      () =>
        [...modal.querySelectorAll('button')].find(
          (b) => norm(b.textContent).toLowerCase() === 'continue' && !b.disabled,
        ),
      { timeout: 3000 },
    );
    if (continueBtn) clickEl(continueBtn);
    await sleep(500);
  }

  // First/last names + email are randomly generated per reviewer, mirroring
  // the ACS filler's createIngestionTestData() convention.
  const REVIEWER_FIRST_NAMES = [
    'James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda',
    'William', 'Elizabeth', 'David', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica',
  ];
  const REVIEWER_LAST_NAMES = [
    'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis',
    'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Wilson', 'Anderson', 'Thomas', 'Taylor',
  ];
  const randomFrom = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function randomReviewer(organization) {
    const firstName = randomFrom(REVIEWER_FIRST_NAMES);
    const lastName = randomFrom(REVIEWER_LAST_NAMES);
    // chronoshubqaautomation.com, not mailinator.com — ASM's reviewer-email
    // lookup (triggered on Save) 400s on mailinator.com, most likely rejected
    // server-side as a disposable-email domain. Matches ACS's own
    // generateRandomEmail() convention.
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${Math.floor(Math.random() * 100000)}@chronoshubqaautomation.com`;
    return { firstName, lastName, email, organization };
  }

  /**
   * Find a reviewer entry's field wrapper by its visible label (prefix match).
   * The label there is a <label>/<span class="label">, not always a <label>
   * tag, so it isn't reachable via fieldByLabel()/S.fieldLabel.
   */
  function findEntityField(entity, labelPrefix) {
    const t = norm(labelPrefix).toLowerCase();
    const label = [...entity.querySelectorAll('label, .label')].find((l) =>
      norm(l.textContent).toLowerCase().startsWith(t),
    );
    if (!label) return null;
    return label.closest('.form__field') || label.parentElement;
  }

  async function fillReviewerEntity(entity, reviewer) {
    const email = findEntityField(entity, 'email');
    if (email) setNativeValue(email.querySelector('input'), reviewer.email);
    const first = findEntityField(entity, 'first');
    if (first) setNativeValue(first.querySelector('input'), reviewer.firstName);
    const last = findEntityField(entity, 'last');
    if (last) setNativeValue(last.querySelector('input'), reviewer.lastName);
    const org = findEntityField(entity, 'organization');
    if (org) {
      const input = org.querySelector('input[type=text]');
      if (input) await selectFromTypeahead(input, org, reviewer.organization, 'Reviewer Organization');
    }
    // Let Vue's reactivity settle for every field before saving — clicking
    // Save too soon silently commits a blank entry ("New Reviewer") even
    // though the inputs show the typed values.
    await sleep(800);
    const clickSave = () => {
      const btn = [...entity.querySelectorAll('button')].find(
        (b) => norm(b.textContent).toLowerCase() === 'save',
      );
      if (!btn) return false;
      clickEl(btn);
      return true;
    };
    if (!clickSave()) throw new Error('reviewer "Save" button not found');
    await sleep(800);
    const nameEl = entity.querySelector('.form-entity__header__details__name');
    const savedOk = nameEl && !nameEl.classList.contains('form-entity__header__details__name--new');
    if (savedOk) return;
    // Retry once: reopen for editing (icon-only button, matched by aria-label) and save again.
    const editBtn = [...entity.querySelectorAll('button')].find((b) =>
      (b.getAttribute('aria-label') || '').toLowerCase().startsWith('edit'),
    );
    if (editBtn) clickEl(editBtn);
    await sleep(500);
    if (!clickSave()) throw new Error('reviewer "Save" button not found on retry');
    await sleep(800);
  }

  /**
   * Fill and save `count` reviewer entries in the "Suggested Reviewers" field —
   * the first pre-existing entry, then "Add Reviewer" for each additional one.
   */
  async function fillReviewers({ count = 1, organization } = {}) {
    const field = document.querySelector(S.fieldBlock('reviewerselectionfield'));
    if (!field) return skip('Reviewers field');
    for (let i = 0; i < count; i++) {
      let entity = [...field.querySelectorAll('.form-entity')][i];
      if (!entity) {
        const addBtn = [...field.querySelectorAll('button')].find(
          (b) => norm(b.textContent).toLowerCase() === 'add reviewer',
        );
        if (!addBtn) throw new Error('"Add Reviewer" button not found');
        clickEl(addBtn);
        await sleep(500);
        entity = [...field.querySelectorAll('.form-entity')][i];
        if (!entity) throw new Error(`reviewer entity ${i + 1} did not appear`);
      }
      await fillReviewerEntity(entity, randomReviewer(organization));
    }
  }

  /**
   * Find a top-level field-block by kind + label prefix. Some labels here
   * are a <span class="label">, not a <label> tag (same quirk as the
   * reviewer/funder sub-fields), so this checks both — fieldByLabel()/
   * S.fieldLabel only checks the <label> tag.
   */
  function findFieldBlockByLabel(kind, labelPrefix) {
    const t = norm(labelPrefix).toLowerCase();
    return [...document.querySelectorAll(S.fieldBlock(kind))].find((b) => {
      const l = b.querySelector('.form-field-header__label, .label, label');
      return l && norm(l.textContent).toLowerCase().startsWith(t);
    });
  }

  async function selectRadioOption(labelPrefix, optionText) {
    const field = findFieldBlockByLabel('radiofield', labelPrefix);
    if (!field) return skip(`"${labelPrefix}" field`);
    const radio = byText('.radio', optionText, field);
    if (!radio) throw new Error(`"${labelPrefix}" option "${optionText}" not found`);
    // Same as the upload metadata modal — the real click target is the
    // <label>, not the wrapper div (which doesn't check the input).
    const label = radio.querySelector('label');
    if (label) clickEl(label);
    await sleep(300);
  }

  /**
   * Fill the first funding row: Funder (typeahead), Grant ID (plain text —
   * looks like a typeahead wrapper but never renders suggestions), and
   * Grantee (a `.multiselect` dropdown listing the manuscript's authors).
   */
  async function fillFunding({ funder, grantId } = {}) {
    if (!funder) return;
    const field = document.querySelector(S.fieldBlock('fundingfield'));
    if (!field) return skip('Funding field');
    const row = field.querySelector('.funding-wrapper');
    if (!row) return skip('Funding row');
    const funderWrapper = row.querySelector('.funding-field--funder');
    const funderInput = funderWrapper && funderWrapper.querySelector('input[type=text]');
    if (!funderInput) throw new Error('Funder input not found');
    await selectFromTypeahead(funderInput, funderWrapper, funder, 'Funder');
    if (grantId) {
      const grantWrapper = row.querySelector('.funding-field--grant');
      const grantInput = grantWrapper && grantWrapper.querySelector('input[type=text]');
      if (grantInput) setNativeValue(grantInput, grantId);
    }
    const granteeWrapper = row.querySelector('.funding-field--grantee');
    if (granteeWrapper) {
      const authorField = document.querySelector(S.fieldBlock('authorselectionfield'));
      const firstAuthorName = authorField && authorField.querySelector('.form-entity__header__details__name');
      if (firstAuthorName) {
        await selectMultiselectOption(granteeWrapper, norm(firstAuthorName.textContent), 'Grantee');
      } else {
        log('no author found to set as Grantee', 'warn');
      }
    }
  }

  // ---------- steps ----------
  const STEPS = {
    async manuscriptType(p) {
      if (!p.manuscriptType) return;
      await selectManuscriptType(p.manuscriptType);
    },

    async fields(p) {
      for (const f of p.fields || []) {
        const field = fieldByLabel(f.label, f.kind);
        if (!field) { skip(`"${f.label}" field`); continue; }
        const input = field.querySelector('textarea, input');
        if (!input) { log(`no input for "${f.label}"`, 'warn'); continue; }
        // uploads runs first now — skip fields the manuscript-file extraction
        // ("Override manuscript data with file") already populated.
        if (input.value.trim()) { log(`"${f.label}" already populated from file, skipping`, 'skip'); continue; }
        setNativeValue(input, f.value);
        await sleep(200);
      }
    },

    async keywords(p) {
      for (const kw of p.keywords || []) {
        await addKeywordValue('Keywords', kw);
        await sleep(200);
      }
    },

    async researchAreas(p) {
      for (const ra of p.researchAreas || []) {
        await addKeywordValue('Research Areas', ra);
        await sleep(200);
      }
    },

    async journalSection(p) {
      if (!p.journalSection) return;
      await selectDropdownOption('Journal Section', p.journalSection);
    },

    async otherDetails(p) {
      for (const rf of p.radioFields || []) {
        await selectRadioOption(rf.label, rf.option);
      }
    },

    async funding(p) {
      if (!p.funding) return;
      await fillFunding(p.funding);
    },

    async reviewers(p) {
      if (!p.reviewers) return;
      await fillReviewers(p.reviewers);
    },

    async uploads(p) {
      for (const u of p.uploads || []) {
        await uploadToButton(u.button, u.file);
        if (u.hasMetadataModal) await handleMetadataModalIfPresent(u.overrideWithFile);
        await waitUploadIdle();
        await sleep(1000);
      }
    },
  };

  // uploads runs right after manuscriptType — uploading the manuscript file
  // first (with "Override manuscript data with file") lets ASM extract
  // Title/Abstract/Author Information from the file, instead of us having to
  // fill Author Information by hand.
  const DEFAULT_ORDER = [
    'manuscriptType',
    'uploads',
    'fields',
    'keywords',
    'researchAreas',
    'journalSection',
    'otherDetails',
    'funding',
    'reviewers',
  ];

  async function run({ journal, steps, files }) {
    const profile = PROFILES[journal];
    if (!profile) {
      log(`No profile for "${journal}"`, 'err');
      return;
    }
    fileOverrides = files || {};
    ensurePanel();
    log(`Filling ${profile.label} (${profile.manuscriptType})`, 'info');
    for (const key of Object.keys(fileOverrides)) {
      log(`Using picked file for ${key}: ${fileOverrides[key].name}`, 'info');
    }
    const order = (steps && steps.length ? steps : DEFAULT_ORDER).filter((s) => STEPS[s]);
    for (const name of order) {
      await step(name, () => STEPS[name](profile));
    }
    log('Done — review the form before submitting.', 'ok');
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.action === 'ping') {
      sendResponse({ ok: true, journals: Object.keys(PROFILES) });
      return;
    }
    if (msg && msg.action === 'fill') {
      run(msg).then(() => sendResponse({ ok: true }));
      return true;
    }
  });
})();
