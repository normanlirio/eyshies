/**
 * ACS Submission Filler — DOM automation engine (content script).
 *
 * Runs in the page (isolated world). The popup sends a message with the chosen
 * journal + steps; this script drives the live submission form using the same
 * selectors the Playwright suite uses. Every step is best-effort and logged to
 * an on-page panel so a selector drift degrades gracefully instead of aborting.
 */
(() => {
  const S = globalThis.__ACS_FILLER.SELECTORS;
  const FILES = globalThis.__ACS_FILLER.FILES;
  const PROFILES = globalThis.__ACS_FILLER.PROFILES;

  // User-picked files sent from the popup, keyed like FILES (manuscript / coverLetter).
  // Each value: { name, mime, dataUrl }. Empty = use bundled samples.
  let fileOverrides = {};

  // ---------- tiny utils ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Poll until predicate() returns a truthy value or we time out. */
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

  /** Set an input/textarea value the way Vue's v-model expects (native setter + events). */
  function setNativeValue(el, value) {
    const proto =
      el.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Type character-by-character so typeahead/debounced listeners fire (like pressSequentially). */
  async function typeSequential(el, value, delay = 120) {
    el.focus();
    setNativeValue(el, '');
    let acc = '';
    for (const ch of value) {
      acc += ch;
      setNativeValue(el, acc);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
      await sleep(delay);
    }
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
    title.textContent = 'ACS Submission Filler';
    title.style.cssText = 'font-weight:700;margin-bottom:6px;color:#38bdf8';
    panel.appendChild(title);
    document.body.appendChild(panel);
    return panel;
  }
  function log(msg, kind = 'info') {
    const color = { info: '#e2e8f0', ok: '#4ade80', warn: '#fbbf24', err: '#f87171' }[kind];
    const line = document.createElement('div');
    line.style.color = color;
    line.textContent = `${kind === 'ok' ? '✓' : kind === 'err' ? '✗' : kind === 'warn' ? '!' : '·'} ${msg}`;
    ensurePanel().appendChild(line);
    panel.scrollTop = panel.scrollHeight;
    console.log(`[ACS Filler] ${msg}`);
  }

  /** Run a labelled step; never let one failure stop the run. */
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
    else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(500);
  }

  async function waitUploadIdle() {
    await waitFor(() => !visible(document.querySelector(S.loaderAnimation)), { timeout: 60000 });
  }

  async function selectMultiselect(wrapperFilterText, optionText) {
    const wrapper =
      byText(S.multiselectWrapper, wrapperFilterText) ||
      document.querySelector(S.multiselectWrapper);
    if (!wrapper) throw new Error('dropdown not found');
    clickEl(wrapper);
    const opt = await waitFor(() => byText(S.multiselectOption, optionText), { timeout: 8000 });
    if (!opt) throw new Error(`option "${optionText}" not found`);
    clickEl(opt);
  }

  async function clickRadio(fieldsetText, optionText) {
    const fieldset = byText(S.fieldSet, fieldsetText);
    if (!fieldset) throw new Error(`fieldset "${fieldsetText}" not found`);
    const radio = byText(S.radio, optionText, fieldset);
    if (!radio) throw new Error(`option "${optionText}" not found`);
    clickEl(radio);
  }

  /**
   * Resolve the file to upload for a given key, as a serializable descriptor
   * { name, mime, dataUrl }. Prefers a user-picked file passed from the popup;
   * falls back to the bundled sample in files/.
   */
  async function resolveFileDescriptor(fileKey) {
    const override = fileOverrides[fileKey];
    if (override) return override; // already { name, mime, dataUrl }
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

  /** Hand the file to the MAIN-world hook and wait for it to be ready. */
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
      // Fallback in case the MAIN-world hook isn't present (never acks).
      setTimeout(() => {
        window.removeEventListener('message', onAck);
        reject(new Error('no response from page hook — is page-hook.js loaded?'));
      }, 4000);
    });
  }

  async function uploadToButton(buttonText, fileKey) {
    await dismissFeedbackPopup();
    // Match the .form-file control by its label BEFORE queueing (its text changes
    // once a file is attached).
    const control = byText(S.formFile, buttonText);
    if (!control) throw new Error(`upload control "${buttonText}" not found`);

    const descriptor = await resolveFileDescriptor(fileKey);
    await queueFileInPage(descriptor);

    // Clicking this fires the app's hidden file-input .click(), which the
    // MAIN-world hook intercepts to inject the queued file (no OS dialog).
    const clickable = control.querySelector('.form-file__result') || control;
    clickEl(clickable);
    await waitUploadIdle();
  }

  async function handleMetadataModalIfPresent() {
    const modal = await waitFor(() => document.querySelector(S.modalContent), { timeout: 4000 });
    if (!modal) return; // no modal shown for this upload
    const uploadOnly = byText(S.radio, 'Upload file only', modal);
    if (uploadOnly) clickEl(uploadOnly);
    await sleep(300);
    const continueBtn = [...modal.querySelectorAll('button')].find(
      (b) => norm(b.textContent).toLowerCase() === 'continue',
    );
    if (continueBtn) clickEl(continueBtn);
    await sleep(500);
  }

  // ---------- steps ----------
  const STEPS = {
    async manuscriptType(p) {
      if (!p.manuscriptType) return;
      await selectMultiselect('Manuscript type', p.manuscriptType);
      await sleep(1500); // author-types API + form re-render
    },

    async manuscriptInfo(p) {
      const title = await waitFor(() => document.querySelector(S.manuscriptTitle), { timeout: 8000 });
      if (title && p.title) setNativeValue(title, p.title);
      const abstract = document.querySelector(S.abstract);
      if (abstract && p.abstract) setNativeValue(abstract, p.abstract);
    },

    async radios(p) {
      for (const [fieldset, option] of p.radios || []) {
        await clickRadio(fieldset, option);
        await sleep(300);
      }
    },

    async uploads(p) {
      for (const u of p.uploads || []) {
        await uploadToButton(u.button, u.file);
        if (u.hasMetadataModal) await handleMetadataModalIfPresent();
        await waitUploadIdle();
      }
    },

    async funders(p) {
      const list = p.funders || [];
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const row = document.querySelectorAll(S.fundingRow)[i];
        const scope = row || document;
        const funderInput = scope.querySelector(`${S.funderInput} input`);
        if (!funderInput) throw new Error(`funder input #${i} not found`);
        await typeSequential(funderInput, f.funder);
        const opt = await waitFor(() => byText(S.typeaheadItem, f.typeAhead), { timeout: 6000 });
        if (opt) clickEl(opt);
        const grant = scope.querySelector(S.grantIdInput);
        if (grant) setNativeValue(grant, f.grantId);
        if (i < list.length - 1) {
          const addBtn = [...document.querySelectorAll('button')].find((b) =>
            norm(b.textContent).includes('Add Funder and Grant ID'),
          );
          if (addBtn) clickEl(addBtn);
          await sleep(800);
        }
      }
    },

    async details(p) {
      for (const d of p.details || []) {
        const ta = document.querySelector(S.detailsTextarea(d.label));
        if (ta) setNativeValue(ta, d.value);
        await sleep(200);
      }
    },
  };

  const DEFAULT_ORDER = [
    'manuscriptType', 'manuscriptInfo', 'radios', 'uploads', 'funders', 'details',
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
      return; // sync response
    }
    if (msg && msg.action === 'fill') {
      run(msg).then(() => sendResponse({ ok: true }));
      return true; // async response
    }
  });
})();
