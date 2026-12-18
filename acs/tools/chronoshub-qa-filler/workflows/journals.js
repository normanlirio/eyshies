/**
 * Scholar1 workflow config — journals, workflow list, transfer targets.
 *
 * Loaded BOTH by the popup (plain <script>) and by the service worker
 * (importScripts), so it must stay dependency-free and just set a global.
 *
 * Values mirror the Playwright suite:
 *   journals        -> workflowJournals            (tests/system/helpers/workflow.data.ts)
 *   transfer labels -> TRANSFER_DESTINATIONS       (tests/system/setup/workflow.transfer.ts)
 * Keep them in sync — Scholar1 matches these strings verbatim.
 */
globalThis.QA_WORKFLOWS = (() => {
  // Batch 0 = tests/system/specs/authenticated/batch0/*. ea and cz are batch A;
  // add them here if you ever need them (the steps below already cover ea's shape).
  const BATCH0_JOURNALS = [
    { code: 'am', name: 'ACS Applied Materials & Interfaces' },
    { code: 'es', name: 'Environmental Science & Technology' },
    { code: 'ja', name: 'Journal of the American Chemical Society' },
    { code: 'jf', name: 'Journal of Agricultural and Food Chemistry' },
    { code: 'jo', name: 'The Journal of Organic Chemistry' },
    { code: 'ol', name: 'Organic Letters' },
    { code: 'se', name: 'ACS Sensors' },
  ];

  // The popup's workflow dropdown. `needsManuscript` drives which inputs show.
  const WORKFLOWS = [
    { key: 'unsubmission', label: 'Unsubmission', needsManuscript: true },
    { key: 'resubmission', label: 'Resubmission', needsManuscript: true },
    { key: 'revision', label: 'Revision', needsManuscript: true },
    { key: 'transfer', label: 'Transfer', needsManuscript: true },
    { key: 'invited', label: 'Invited (Not yet implemented)', needsManuscript: false },
  ];

  // Scholar1 writes a transfer destination two ways: the checkbox panel as
  // "<name> - <code>", the "Transfer to:" dropdown as "<code> - <name>". Name each
  // destination once and derive both spellings, exactly like workflow.transfer.ts.
  const DESTINATIONS = {
    ao: { code: 'acs-ao', name: 'ACS Omega' },
    jo: { code: 'acs-jo', name: 'The Journal of Organic Chemistry' },
    am: { code: 'acs-am', name: 'ACS Applied Materials & Interfaces' },
  };
  const checkboxLabel = (d) => `${d.name} - ${d.code}`;
  const dropdownLabel = (d) => `${d.code} - ${d.name}`;

  // What each journal shows once the transfer row is picked:
  //   'leave'    — a checkbox panel; leave Scholar1's pre-ticked offer alone
  //                (the author picks the real target on their dashboard).
  //   'checkbox' — the same panel, but tick exactly `journals` and untick the rest.
  //   'dropdown' — a single "Transfer to:" <select>; set it to `target`.
  const TRANSFER = {
    ol: { kind: 'leave' },
    es: { kind: 'checkbox', journals: [checkboxLabel(DESTINATIONS.jo)] },
    ja: { kind: 'checkbox', journals: [checkboxLabel(DESTINATIONS.jo)] },
    am: { kind: 'dropdown', target: dropdownLabel(DESTINATIONS.jo) },
    se: { kind: 'dropdown', target: dropdownLabel(DESTINATIONS.am) },
    jo: { kind: 'dropdown', target: dropdownLabel(DESTINATIONS.ao) },
    jf: { kind: 'dropdown', target: dropdownLabel(DESTINATIONS.ao) },
  };

  return { BATCH0_JOURNALS, WORKFLOWS, TRANSFER, SCHOLAR1_HOST: 'acs-impl.manuscriptcentral.com' };
})();
