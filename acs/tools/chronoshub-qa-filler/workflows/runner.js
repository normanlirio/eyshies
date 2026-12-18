/**
 * Scholar1 workflow runner (service worker).
 *
 * The popup sends { action: 'runWorkflow', workflow, journal, mscId, tabId } and
 * this file drives the Scholar1 tab through the same steps the Playwright suite
 * uses — see tests/system/setup/workflow.{unsubmit,reject,revision,transfer}.ts.
 *
 * Why the orchestration lives here and not in a content script: Scholar1 is a
 * server-rendered app, so almost every click is a full page navigation, which
 * would tear a content script down mid-flow. The service worker survives, and
 * injects one small DOM operation at a time (see page-ops.js).
 *
 * Progress is written to chrome.storage.session so the popup can show it — and
 * so closing the popup doesn't stop the run.
 */
importScripts('journals.js', 'page-ops.js');

const { TRANSFER, SCHOLAR1_HOST } = globalThis.QA_WORKFLOWS;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── progress log ────────────────────────────────────────────────────────────

let progress = { running: false, lines: [] };

async function publish() {
  await chrome.storage.session.set({ workflowRun: progress });
}

async function log(message, kind = 'info') {
  progress.lines.push({ message, kind });
  console.log(`[QA Filler] ${message}`);
  await publish();
}

// ── talking to the page ─────────────────────────────────────────────────────

/**
 * Run one page operation in every frame of `tabId` and return the first real
 * answer. page-ops.js returns null from a frame that can't do the op, so this
 * transparently handles Scholar1's nested frames.
 */
async function op(tabId, name, args = {}) {
  const frames = await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      world: 'MAIN',
      func: globalThis.s1PageOp,
      args: [name, args],
    })
    .catch(() => []);
  for (const frame of frames) {
    if (frame.result !== null && frame.result !== undefined) return frame.result;
  }
  return null;
}

/**
 * Keep re-running an op until it answers. Page operations never wait on their
 * own (see page-ops.js) — this is the only place waiting happens, so a step
 * that is slow to render just takes a few more attempts.
 */
async function until(tabId, name, args = {}, timeout = 20000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const result = await op(tabId, name, args);
    if (result) return result;
    if (Date.now() > deadline) return null;
    await sleep(500);
  }
}

/** The mirror image: poll until an op STOPS answering. */
async function untilGone(tabId, name, args = {}, timeout = 20000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    if (!(await op(tabId, name, args))) return true;
    if (Date.now() > deadline) return false;
    await sleep(500);
  }
}

/**
 * A yes/no question about the page. Same retrying as until(), so a "no" is only
 * reported after the page has had a fair chance to render it — a one-shot probe
 * on a half-drawn page sends the run down the wrong branch.
 */
async function probe(tabId, name, args = {}, timeout = 5000) {
  return Boolean(await until(tabId, name, args, timeout));
}

/** Same as until(), but fails the run with a readable message. */
async function must(tabId, name, args, problem, timeout) {
  const result = await until(tabId, name, args, timeout);
  if (!result) throw new Error(problem);
  return result;
}

/**
 * Wait for the page to be ready to act on again.
 *
 * Two phases, and the first one matters more than it looks: for a moment after
 * a click the tab is still reporting the PREVIOUS page as "complete", so
 * waiting only for "complete" settles on the old DOM and every probe after it
 * reads stale markup. Give the navigation a beat to start first; if it never
 * starts, the click simply didn't navigate, which is fine.
 */
async function settle(tabId, timeout = 45000) {
  const startBy = Date.now() + 3000;
  while (Date.now() < startBy) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return;
    if (tab.status === 'loading') break;
    await sleep(200);
  }

  const deadline = Date.now() + timeout;
  let stable = 0;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return;
    stable = tab.status === 'complete' ? stable + 1 : 0;
    if (stable >= 3) break;
    await sleep(300);
  }

  // Scholar1 confirms most decisions with window.confirm, and the stub is per
  // page load — so re-apply it every time we settle on a new page.
  await op(tabId, 'silenceDialogs');
}

/** Every Scholar1 tab open right now, newest last. */
async function scholar1Tabs() {
  return chrome.tabs.query({ url: `*://${SCHOLAR1_HOST}/*` }).catch(() => []);
}

/**
 * Find Scholar1's email window after a click that should have opened it.
 *
 * Deliberately does NOT rely on chrome.tabs.onCreated. Scholar1 opens this
 * window with a FIXED name (email_popup_stay_commit_<token>), and a browser
 * reuses a window of that name instead of creating one — so on the second
 * attempt no tab is ever "created" and an onCreated listener waits forever.
 * Polling for a Scholar1 tab that isn't the one we're driving finds it either
 * way, whether it was just opened or reused.
 */
async function findEmailWindow(tabId, knownIds, timeout = 20000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const tabs = await scholar1Tabs();
    const found = tabs.find(
      (tab) => tab.id !== tabId && (!knownIds.has(tab.id) || /e-?mail/i.test(tab.title || '')),
    );
    if (found) return found;
    if (Date.now() > deadline) return null;
    await sleep(500);
  }
}

/**
 * Click something that opens Scholar1's email window and return that window's
 * tab, or null if nothing opened.
 *
 * armPopupCapture stays as a safety net: if a browser ever DOES block the
 * window (a synthetic click carries no user activation, so it can), we still
 * hold the URL and can open it as an ordinary tab.
 */
async function openEmailWindow(tabId, clickOp) {
  const before = new Set((await scholar1Tabs()).map((tab) => tab.id));
  await op(tabId, 'armPopupCapture');
  await until(tabId, clickOp, {}, 15000);

  const popup = await findEmailWindow(tabId, before);
  if (popup) return popup;

  const url = await op(tabId, 'takeCapturedPopup');
  if (!url) return null; // Nothing opened — some commits happen inline.
  await log('email window was blocked by the browser — opening it directly', 'warn');
  return chrome.tabs.create({ url, active: false }).catch(() => null);
}

/**
 * Press the save button in Scholar1's email window (used by unsubmit, which
 * sends a notification rather than committing a decision).
 */
async function sendEmailWindow(tabId, clickOp, saveOp) {
  const popup = await openEmailWindow(tabId, clickOp);
  if (!popup) {
    await log('no email window appeared after the click', 'warn');
    return false;
  }
  await settle(popup.id);
  const sent = await until(popup.id, saveOp, {}, 15000);
  await log(sent ? 'notification email sent' : 'could not find the save button in the email window',
    sent ? 'info' : 'err');
  await sleep(3000);
  // Close it: Scholar1 reuses a window of the same name, so a leftover one
  // would look like an already-open email window on the next run.
  await chrome.tabs.remove(popup.id).catch(() => {});
  return Boolean(sent);
}

// ── shared Scholar1 steps ───────────────────────────────────────────────────

/** Journal picker -> journal dashboard -> quick search -> manuscript details. */
async function openManuscript(tabId, journal, mscId) {
  await settle(tabId);
  await log(`Selecting ${journal.name}`);
  await until(tabId, 'goHome', {}, 10000);
  await settle(tabId);

  await must(tabId, 'selectJournal', { journalName: journal.name },
    `the journal picker never offered "${journal.name}"`);
  await must(tabId, 'openJournalDashboard', { journalName: journal.name },
    `"${journal.name} (ACS Admin)" dashboard link not found`);
  await settle(tabId);

  await log(`Searching ${mscId}`);
  await must(tabId, 'searchManuscript', { mscId },
    'the quick-search box is not on this page');
  await settle(tabId);

  await must(tabId, 'hasSearchResults', { mscId },
    `Scholar1 returned no results for "${mscId}" — check the id belongs to ${journal.code}`);
  await must(tabId, 'viewDetails', {}, 'could not open the manuscript details');
  await settle(tabId);
}

/**
 * Stop with the decision selected and the form ready, and hand back to the
 * person running it.
 *
 * Committing is deliberately NOT automated. It is irreversible, it is the one
 * step a reviewer should actually look at, and it depends on Scholar1's email
 * window — the least reliable part of the whole flow. Everything tedious in
 * front of it is done; the last click is yours.
 */
async function readyForCommit(tabId, label) {
  await op(tabId, 'checkOtherReason');
  const arrived = await until(tabId, 'hasCommitDecisionButton', {}, 10000);
  if (!arrived) {
    throw new Error(`${label} was selected but the "Commit Decision" button never appeared`);
  }
  await log(`${label} is selected and the form is ready.`, 'ok');
  await log('Review it, then click "Commit Decision" yourself.', 'ok');
}

/** True when a decision is already on record (the Rescind button is showing). */
async function alreadyDecided(tabId) {
  return probe(tabId, 'hasRescind');
}

/** Submit an "Immediate Reject" recommendation — am/ol/se need it first. */
async function submitRecommendation(tabId) {
  if (!(await probe(tabId, 'hasLink', { name: 'Make Recommendation' }))) {
    if (!(await probe(tabId, 'hasLink', { name: 'Assign Executive Editor' }))) {
      throw new Error(
        'neither "Make Recommendation" nor "Assign Executive Editor" is available — ' +
          'the manuscript may not be in the Scholar1 editorial queue yet',
      );
    }
    await must(tabId, 'clickLink', { name: 'Assign Executive Editor' },
      'could not open "Assign Executive Editor"');
    await settle(tabId);
    await must(tabId, 'assignExecutiveEditor', {}, 'the "Assign To" dropdown had no editor to pick');
    await settle(tabId);
  }

  await must(tabId, 'clickLink', { name: 'Make Recommendation' },
    '"Make Recommendation" could not be opened');
  await settle(tabId);

  // Not every journal shows the radio at this point; when it is there, submit it.
  if (await until(tabId, 'clickImmediateRejectRadio', {}, 6000)) {
    await op(tabId, 'checkOtherReason');
    await must(tabId, 'clickSubmitRecommendation', {}, 'the recommendation Submit button never appeared');
    await settle(tabId);
  }

  await must(tabId, 'openManuscriptInformation', {}, 'could not open Manuscript Information');
  await settle(tabId);
}

/** se: tolerate a manuscript whose recommendation is already in. */
async function submitRecommendationSE(tabId) {
  const canRecommend = await probe(tabId, 'hasLink', { name: 'Make Recommendation' });
  const canAssign = await probe(tabId, 'hasLink', { name: 'Assign Executive Editor' });
  if (!canRecommend && !canAssign) {
    await must(tabId, 'openManuscriptInformation', {}, 'could not open Manuscript Information');
    await settle(tabId);
    return;
  }
  await submitRecommendation(tabId);
}

/** jf: assign an Executive Editor, reject once, then open the decision table. */
async function prepareJF(tabId) {
  if (!(await probe(tabId, 'hasLink', { name: 'Complete Checklist' }))) {
    await must(tabId, 'clickLink', { name: 'Assign Executive Editor' },
      'could not open "Assign Executive Editor"');
    await settle(tabId);
    await must(tabId, 'assignExecutiveEditor', {}, 'the "Assign To" dropdown had no editor to pick');
    await settle(tabId);
    await must(tabId, 'openManuscriptInformation', {}, 'could not open Manuscript Information');
    await settle(tabId);
    if (await until(tabId, 'clickImmediateRejectRadio', {}, 6000)) {
      await must(tabId, 'clickSubmitRecommendation', {}, 'the recommendation Submit button never appeared');
      await settle(tabId);
    }
  }
  await must(tabId, 'openManuscriptInformation', {}, 'could not open Manuscript Information');
  await settle(tabId);
}

/** am/ol: a recommendation unlocks the decision table, unless it is already in. */
async function prepareWithRecommendation(tabId, { skipIfChecklist }) {
  if (skipIfChecklist && (await probe(tabId, 'hasLink', { name: 'Complete Checklist' }))) {
    await must(tabId, 'openManuscriptInformation', {}, 'could not open Manuscript Information');
    await settle(tabId);
    return;
  }
  await submitRecommendation(tabId);
}

/** ja: its decisions live in the EIC Immediate Decision panel, not the table. */
async function prepareEIC(tabId) {
  await must(tabId, 'clickLink', { name: 'EIC Immediate Decision' },
    '"EIC Immediate Decision" is not available on this manuscript');
  await settle(tabId);
}

// How each journal reaches its decision table. Mirrors the per-journal step
// tables in workflow.reject.ts / workflow.revision.ts / workflow.transfer.ts.
const PREPARE = {
  am: (tabId) => prepareWithRecommendation(tabId, { skipIfChecklist: true }),
  es: async () => {},
  ja: prepareEIC,
  jf: prepareJF,
  jo: async () => {},
  ol: (tabId) => prepareWithRecommendation(tabId, { skipIfChecklist: false }),
  se: submitRecommendationSE,
};

// ja picks its decision from the EIC panel, which Scholar1 wants re-opened for a
// clean form before the row is chosen. Every other journal uses the table.
const USES_EIC_PANEL = new Set(['ja']);

async function pickDecision(tabId, journalCode, label) {
  if (USES_EIC_PANEL.has(journalCode)) {
    await must(tabId, 'clickLink', { name: 'EIC Immediate Decision' },
      '"EIC Immediate Decision" is not available on this manuscript');
    await settle(tabId);
  }

  if (!(await until(tabId, 'pickDecisionRow', { label }, 15000))) {
    const rows = (await op(tabId, 'listDecisionRows')) || [];
    throw new Error(
      `"${label}" is not in the decision table. Rows offered: ${rows.join(' | ') || '(none)'}`,
    );
  }
  await settle(tabId);
}

// ── the four workflows ──────────────────────────────────────────────────────

async function runUnsubmission(tabId) {
  await must(tabId, 'openManuscriptFiles', {}, 'could not open Manuscript Files');
  await settle(tabId);

  if (!(await probe(tabId, 'isUnsubmitLinkPresent', {}, 8000))) {
    await log('No unsubmit link on this manuscript — it is already unsubmitted.', 'warn');
    return;
  }

  // The click opens Scholar1's notification email window, and saving that
  // window is what completes the unsubmit. Its confirm dialog is already
  // stubbed out by silenceDialogs.
  await sendEmailWindow(tabId, 'clickUnsubmit', 'clickEmailSave');

  await settle(tabId);
  await until(tabId, 'openManuscriptFiles', {}, 10000);
  await settle(tabId);
  if (!(await untilGone(tabId, 'isUnsubmitLinkPresent'))) {
    throw new Error('the unsubmit link is still there — the unsubmit did not take');
  }
  await log('Unsubmitted', 'ok');
}

async function runDecision(tabId, journal, label) {
  if (await alreadyDecided(tabId)) {
    await log('This manuscript already carries a committed decision — nothing to do.', 'warn');
    return;
  }
  await PREPARE[journal.code](tabId);
  await pickDecision(tabId, journal.code, label);
  await readyForCommit(tabId, label);
}

async function runTransfer(tabId, journal) {
  if (await alreadyDecided(tabId)) {
    await log('This manuscript already carries a committed decision — nothing to do.', 'warn');
    return;
  }
  await PREPARE[journal.code](tabId);
  await pickDecision(tabId, journal.code, 'Immediate Transfer after Editorial Review');

  // What Scholar1 shows once the transfer row is picked differs per journal.
  const plan = TRANSFER[journal.code];
  if (plan.kind === 'dropdown') {
    await must(tabId, 'selectTransferTarget', { target: plan.target },
      `"Transfer to:" has no option "${plan.target}"`);
    await log(`Transfer target set to ${plan.target}`);
  } else if (plan.kind === 'checkbox') {
    await must(tabId, 'setTransferJournals', { journals: plan.journals },
      'the transfer offer panel never rendered');
    await log(`Offering ${plan.journals.join(', ')}`);
  } else {
    const offered = (await op(tabId, 'transferOfferedJournals')) || [];
    await log(`Leaving Scholar1's pre-ticked offer: ${offered.join(', ') || '(none)'}`);
  }

  await readyForCommit(tabId, 'Immediate Transfer after Editorial Review');
}

const WORKFLOW_RUNNERS = {
  unsubmission: (tabId) => runUnsubmission(tabId),
  resubmission: (tabId, journal) => runDecision(tabId, journal, 'Immediate Reject & Resubmit'),
  revision: (tabId, journal) => runDecision(tabId, journal, 'Immediate Major Revision'),
  transfer: (tabId, journal) => runTransfer(tabId, journal),
};

// ── entry point ─────────────────────────────────────────────────────────────

async function runWorkflow({ tabId, workflow, journal, mscId }) {
  progress = { running: true, lines: [] };
  await publish();
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || !tab.url.includes(SCHOLAR1_HOST)) {
      throw new Error(`open a ${SCHOLAR1_HOST} tab first (you must already be signed in)`);
    }

    await log(`${workflow} — ${journal.code} ${mscId}`);
    await op(tabId, 'dismissCookieBanner');
    if (await op(tabId, 'isLoginPage')) {
      throw new Error('that tab is the Scholar1 login page — sign in first, then run again');
    }

    await openManuscript(tabId, journal, mscId);
    await WORKFLOW_RUNNERS[workflow](tabId, journal);
    await log('Done.', 'ok');
  } catch (error) {
    await log(error.message, 'err');
  } finally {
    progress.running = false;
    await publish();
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.action === 'runWorkflow') {
    // Deliberately not awaited: the run outlives the popup that started it.
    runWorkflow(message);
    // Answer straight away so the popup's sendMessage promise doesn't reject.
    sendResponse({ started: true });
  }
});
