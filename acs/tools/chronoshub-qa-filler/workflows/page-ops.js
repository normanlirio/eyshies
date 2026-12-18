/**
 * The single function the runner injects into Scholar1 pages.
 *
 * It is handed to chrome.scripting.executeScript({ func: s1PageOp }), which
 * serialises it and runs it in the page — so it must be SELF-CONTAINED: no
 * imports, no references to anything outside its own body.
 *
 * Contract: every op acts on the page AS IT IS RIGHT NOW and returns `null`
 * when it can't (element missing, or this frame simply isn't the one holding
 * it — Scholar1 nests frames and the runner injects into all of them, keeping
 * the first non-null answer). Waiting is the runner's job: it re-injects until
 * an op answers (see `until()` in runner.js). The one exception is
 * 'selectJournal', which is a single interaction spread over three elements.
 *
 * Selectors are lifted from tests/system/pages/scholar1/MSCDetails.ts and the
 * other scholar1/ page objects. Keep them in sync.
 */
globalThis.s1PageOp = async function s1PageOp(op, args) {
  const S = {
    loginField: 'input[name="USERID"]',
    journalPicker: 'span[title="Select a journal..."]',
    journalSearch: '.select2-search__field',
    journalOption: '.select2-results__option',
    homeLink: 'a[href*="ACS_WELCOME"]',
    // Scholar1's quick search is driven by its own quickSearch(), which reads
    // exactly these two elements BY ID — the search type and the search text.
    // (The MS_SEARCH_QUICK_MANUSCRIPT_ID input on the same page belongs to a
    // different widget and quickSearch() never looks at it.)
    quickSearchType: '#selected_option',
    quickSearchText: '#QUICK_SEARCH_HEADER_SEARCH_TEXT',
    resultsList: '.listcontents select',
    pageContentsLink: '.pagecontents a',
    unsubmitText: 'Click here to unsubmit the manuscript',
    emailSaveButton: '#emailPopupSaveButton',
    sendAndCommit: 'input[value*="Send and Commit"], #emailPopupSaveButton',
    manuscriptInfoLink: 'a[href*="Tdetails"]',
    manuscriptFilesLink: 'a[href*="Tfiles"]',
    commitDecisionBtn: 'a#CommitDecision',
    submitBtn: 'a[class^="finalDecCall_"]',
    assignToDropdown: 'select[name^="XIK_WORKFLOW_ASSIGN_TO_"]',
    assignGifBtn: 'img[src*="assign.gif"]',
    rescindButton: 'img[src*="rescind"]',
    transferToDropdown: 'select[name^="TRANSFER_TO_"]',
    // Same XPaths the page object uses: both controls are only reachable
    // through the text beside them.
    immediateRejectRadio:
      '//p[normalize-space()="Immediate Reject"]/ancestor::td[2]' +
      '/preceding-sibling::td[1]//input[@type="radio"]',
    otherReasonCheckbox:
      '//span[contains(@class,"pagecontents") and normalize-space()="Other"]' +
      '/preceding-sibling::input[@type="checkbox"]',
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const visible = (el) =>
    !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const all = (selector) => [...document.querySelectorAll(selector)];

  /** First VISIBLE match, or null — a hidden node is never something to click. */
  const find = (selector) => all(selector).find(visible) || null;

  /** First visible element matching `selector` whose text contains `text`. */
  const findByText = (selector, text) => {
    const wanted = norm(text).toLowerCase();
    return (
      all(selector).find(
        (el) => visible(el) && norm(el.textContent).toLowerCase().includes(wanted),
      ) || null
    );
  };

  /** Run an XPath and return the first node, or null. */
  function findByXPath(expression) {
    return (
      document.evaluate(
        expression, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null,
      ).singleNodeValue || null
    );
  }

  /** Poll for an element — only used inside 'selectJournal'. */
  async function waitFor(lookup, timeout = 8000) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const el = lookup();
      if (el) return el;
      if (Date.now() > deadline) return null;
      await sleep(250);
    }
  }

  function click(el) {
    el.scrollIntoView({ block: 'center' });
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    el.click();
  }

  /** Set a value the way the page's own change listeners expect. */
  function setValue(el, value) {
    const proto =
      el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('keyup', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Click `el` if it is there; that pattern is most of this file. */
  const clickIfPresent = (el) => {
    if (!el) return null;
    click(el);
    return true;
  };

  /** Every <tr> holding a radio button — Scholar1's decision tables. */
  const decisionRows = () =>
    all('tr').filter((row) => row.querySelector('input[type="radio"]'));

  /**
   * The "offer the author these journals" checkboxes. Each sits immediately
   * before the span holding its label (e.g. "ACS Omega - acs-ao"); the panel's
   * ids carry a per-manuscript token, so that span is the only stable anchor.
   */
  function transferOffers() {
    const panel = document.querySelector('tr[id^="RTACList_"]');
    const root = (panel && panel.closest('table')) || panel || document;
    return [...root.querySelectorAll('input[type="checkbox"]')]
      .map((checkbox) => {
        const span = checkbox.nextElementSibling;
        const isLabel = span && span.tagName === 'SPAN' && /pagecontents/.test(span.className);
        return { checkbox, label: isLabel ? norm(span.textContent) : '' };
      })
      .filter((offer) => offer.label);
  }

  switch (op) {
    // ── page state ───────────────────────────────────────────────────────────
    case 'silenceDialogs':
      // Scholar1 confirms almost every decision click. Playwright accepts those
      // through page.on('dialog'); an extension can't, so stub them out instead.
      window.confirm = () => true;
      window.alert = () => {};
      return true;

    // Scholar1 opens its notification/decision email in a window.open(). Our
    // clicks are synthetic, so they carry no user activation and Chrome's popup
    // blocker kills that window — silently, and only in a REAL browser (an
    // automation profile launched with --disable-popup-blocking never sees it).
    // Intercept the call, keep the URL, and let the runner open it as a tab.
    case 'armPopupCapture': {
      if (!window.__qaOpenPatched) {
        window.__qaOpenPatched = true;
        const realOpen = window.open.bind(window);
        window.open = function (url, name, features) {
          try {
            window.__qaCapturedPopup = url ? new URL(url, location.href).href : null;
          } catch (err) {
            window.__qaCapturedPopup = url || null;
          }
          let opened = null;
          try {
            opened = realOpen(url, name, features);
          } catch (err) {
            opened = null;
          }
          // Hand back a stand-in when the browser refused, so Scholar1's own
          // code doesn't throw on a null window handle.
          return opened || { closed: false, focus() {}, blur() {}, close() {} };
        };
      }
      window.__qaCapturedPopup = null;
      return true;
    }

    case 'takeCapturedPopup': {
      const captured = window.__qaCapturedPopup || null;
      window.__qaCapturedPopup = null;
      return captured;
    }

    case 'isLoginPage':
      return find(S.loginField) ? true : null;

    case 'dismissCookieBanner':
      return clickIfPresent(findByText('button', 'Reject All'));

    // ── navigation ───────────────────────────────────────────────────────────
    case 'goHome': {
      // Right after login we are already on the ACS_WELCOME page, which shows the
      // journal picker but NO Home link — so click Home only when it is there.
      const home = all(S.homeLink).find((a) => visible(a) && norm(a.textContent) === 'Home');
      if (home) {
        click(home);
        return 'clicked';
      }
      return find(S.journalPicker) ? 'already-home' : null;
    }

    case 'selectJournal': {
      // The welcome page renders two pickers (My Dashboards + Submit New
      // Manuscript); the first is the dashboards one we want.
      const picker = find(S.journalPicker);
      if (!picker) return null;
      click(picker);

      const search = await waitFor(() => find(S.journalSearch), 4000);
      if (!search) return null;
      search.focus();
      setValue(search, args.journalName);

      // Prefer an exact hit; fall back to a contains match, since select2 can
      // decorate the label. Placeholders like "Searching…" match neither.
      const option = await waitFor(() => {
        const wanted = norm(args.journalName).toLowerCase();
        const options = all(S.journalOption).filter(visible);
        return (
          options.find((o) => norm(o.textContent).toLowerCase() === wanted) ||
          options.find((o) => norm(o.textContent).toLowerCase().includes(wanted)) ||
          null
        );
      });
      return clickIfPresent(option);
    }

    case 'openJournalDashboard':
      // Picking the journal reveals its dashboard link, e.g. "ACS Sensors (ACS Admin)".
      return clickIfPresent(findByText('a', `${args.journalName} (ACS Admin)`));

    case 'searchManuscript': {
      const text = document.querySelector(S.quickSearchText);
      const type = document.querySelector(S.quickSearchType);
      if (!text || !type) return null;
      // '0' = Manuscript ID — the values come from the widget's own
      // selectItem(this, 'N') links (0 id, 1 external id, 2 title, 3 email…).
      type.value = '0';
      text.focus();
      setValue(text, args.mscId);
      // There is no native submit: the Search control is a
      // <button type="button" onclick="quickSearch();">. Call the page's own
      // function (we run in the MAIN world), or click the button it is on.
      if (typeof window.quickSearch === 'function') {
        window.quickSearch();
        return true;
      }
      const searchButton = [...document.querySelectorAll('button, input[type="button"]')].find(
        (candidate) => /quicksearch\s*\(/i.test(candidate.getAttribute('onclick') || ''),
      );
      return clickIfPresent(searchButton);
    }

    case 'hasSearchResults': {
      if (!document.querySelector(S.resultsList)) return null;
      // Insist the results are actually ABOUT the manuscript we asked for. An
      // unfiltered quick search returns thousands of rows and would otherwise
      // read as a perfectly good hit — and the very next step opens row one.
      const body = document.body ? document.body.innerText : '';
      return body.toLowerCase().includes(norm(args.mscId).toLowerCase()) ? true : null;
    }

    case 'viewDetails': {
      const list = document.querySelector(S.resultsList);
      if (!list) return null;
      list.value = 'Tdetails_1';
      list.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    case 'openManuscriptInformation':
      return clickIfPresent(find(S.manuscriptInfoLink));

    case 'openManuscriptFiles':
      return clickIfPresent(find(S.manuscriptFilesLink));

    // ── links on the manuscript page ─────────────────────────────────────────
    case 'hasLink':
      return findByText('a', args.name) ? true : null;

    case 'clickLink':
      return clickIfPresent(findByText('a', args.name));

    // ── unsubmit ─────────────────────────────────────────────────────────────
    case 'isUnsubmitLinkPresent':
      return findByText(S.pageContentsLink, S.unsubmitText) ? true : null;

    case 'clickUnsubmit':
      return clickIfPresent(findByText(S.pageContentsLink, S.unsubmitText));

    case 'clickEmailSave':
      return clickIfPresent(find(S.emailSaveButton));

    // ── recommendation / executive editor ────────────────────────────────────
    case 'assignExecutiveEditor': {
      const dropdown = find(S.assignToDropdown);
      if (!dropdown || dropdown.options.length < 2) return null;
      dropdown.selectedIndex = 1;
      dropdown.dispatchEvent(new Event('change', { bubbles: true }));
      return clickIfPresent(find(S.assignGifBtn));
    }

    case 'clickImmediateRejectRadio':
      return clickIfPresent(findByXPath(S.immediateRejectRadio));

    case 'clickSubmitRecommendation':
      return clickIfPresent(find(S.submitBtn));

    // ── decision table ───────────────────────────────────────────────────────
    case 'pickDecisionRow': {
      const wanted = norm(args.label).toLowerCase();
      // Scholar1 nests its tables, so several ancestor rows contain the label —
      // the LAST match is the innermost, real row.
      const row = decisionRows()
        .filter((r) => norm(r.textContent).toLowerCase().includes(wanted))
        .pop();
      return clickIfPresent(row && row.querySelector('input[type="radio"]'));
    }

    case 'listDecisionRows':
      return [
        ...new Set(
          decisionRows()
            .map((r) => norm(r.textContent))
            .filter((text) => text.length > 0 && text.length <= 120),
        ),
      ].slice(0, 40);

    case 'checkOtherReason': {
      const checkbox = findByXPath(S.otherReasonCheckbox);
      if (!checkbox) return null;
      if (!checkbox.checked) click(checkbox);
      return true;
    }

    // The extension deliberately does NOT click this — committing a decision is
    // irreversible, so it is left for a person. This just confirms we got there.
    case 'hasCommitDecisionButton':
      return find(S.commitDecisionBtn) ? true : null;

    // ── transfer ─────────────────────────────────────────────────────────────
    case 'transferOfferedJournals': {
      const offers = transferOffers()
        .filter((offer) => offer.checkbox.checked)
        .map((offer) => offer.label);
      return offers.length ? offers : null;
    }

    case 'setTransferJournals': {
      const offers = transferOffers();
      if (!offers.length) return null;
      const wanted = args.journals.map((j) => norm(j).toLowerCase());
      for (const { checkbox, label } of offers) {
        const shouldBeTicked = wanted.includes(label.toLowerCase());
        if (checkbox.checked !== shouldBeTicked) click(checkbox);
      }
      return true;
    }

    case 'selectTransferTarget': {
      const dropdown = find(S.transferToDropdown);
      if (!dropdown) return null;
      const wanted = norm(args.target).toLowerCase();
      const option = [...dropdown.options].find(
        (o) => norm(o.textContent).toLowerCase() === wanted,
      );
      if (!option) return null;
      dropdown.value = option.value;
      dropdown.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    // ── verification ─────────────────────────────────────────────────────────
    case 'hasRescind':
      // Only rendered once a decision is on record — proof the commit landed.
      return find(S.rescindButton) ? true : null;

    default:
      return null;
  }
};
