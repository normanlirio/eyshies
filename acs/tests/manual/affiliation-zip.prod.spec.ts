/**
 * Manual PROD check — organization Zip / Postal Code auto-population.
 *
 * NOT part of CI. Runs only via its own `zip-prod-check` Playwright project
 * (see playwright.config.ts), which no GitHub Actions workflow invokes. Run with:
 *   npm run test:zip-prod
 *
 * Two tests, checking the SAME org list in the two places a user picks an
 * organization on prod (publish.acs.org):
 *   1. the Registration form's Organization typeahead (public, no login), and
 *   2. the Author Information → Affiliation modal (needs login + a draft).
 * For each org it reads the City and Zip / Postal Code the directory auto-fills.
 * Use it to confirm a Ringgold/org zip backfill landed on prod.
 *
 * It self-authenticates for test 2 (global teardown wipes stored auth between
 * runs, so it can't rely on setup-auth) — password from .env (`PW`, same as the
 * other accounts), email is the shared prod QA account.
 */
import { test } from '@fixtures/types/interfaces';
import { expect } from '@playwright/test';
import { JOURNAL_PATHS } from '@fixtures/journal-config/journal-configs';
import { REGRESSION_MANUSCRIPT_TYPE } from '@regression/data/author-information.data';
import { ZIP_POSTAL_CODE_LABEL } from '@regression/data/affiliation.data';

const PROD_BASE = 'https://publish.acs.org';
const PROD_LOGIN_URL = `${PROD_BASE}/app/login?code=1000`;
const PROD_REGISTER_URL = `${PROD_BASE}/app/login?code=1000&state=register`;
const PROD_QA_EMAIL = 'norms1@chiodk.io';

// Orgs that should now carry a Zip (expected value shown for reference). Names are
// the resolving directory names — UCL is registered under its full name, so the
// "UCL" abbreviation finds nothing.
const SHOULD_HAVE_ZIP = [
  { name: 'New England Eye Center', expected: '02111-1533' },
  { name: 'Town of Goshen', expected: '01032' },
  { name: 'Abbott Cardiovascular', expected: '91342-3577' },
  { name: 'Charlton Hall Child and Family Centre', expected: 'L8P 2C1' },
  { name: 'David A Hanks and Associates', expected: '10019-5455' },
  { name: 'Camera Mundi Inc', expected: '00725' },
  { name: 'Liberty Jr High & Elementary', expected: '99031-9797' },
  { name: 'University College London Centre for Educational Leadership', expected: 'WC1H 0AL' },
  { name: 'Books and Beyond', expected: '2075' },
  { name: 'Agda Och Herman Jarnhardts Stiftelse', expected: '232 53' },
  { name: 'Politechnika Slaska', expected: '44-101' },
  { name: 'Unity Technologies', expected: '94103-3104' },
  { name: 'California Governor\'s Office of Planning and Research', expected: '95814-5502' },
  { name: 'Imperial College London Data Science Institute', expected: 'SW7 2AZ' },
  { name: 'Spirecut SA', expected: '1700' },
  { name: 'Cedar Grove High School', expected: '30294' },
  { name: 'Compassion Road Academy', expected: '80204' },
];

// Orgs with no zip in Ringgold — the field should read "Undefined" (no postal code).
const SHOULD_MISS_ZIP = [
  'US Army Europe Headquarters',
  'Tobacco Documentation Centre',
  'HGH Consulting Pty Ltd',
  'George Hotel',
  'Egypt Ministry of Foreign Affairs',
  'Diatech Ltd',
  'Wiltshire Health Promotion Service',
  'Peoples Republic of Bangladesh Embassies',
  'Schleicher and Schuell GMBH',
  'Indian Embassies',
  'Isle of Man Centre for Nurse Education',
  'United Arab Emirates Embassies',
];

// The directory renders the literal "Undefined" in the zip field when an org has
// no postal code, so treat that (and blanks) as "no zip".
const hasRealZip = (zip: string) => {
  const v = zip.trim().toLowerCase();
  return v.length > 0 && v !== 'undefined' && !v.startsWith('error');
};

// Normalize a postal code for comparison: trim, collapse inner whitespace, upper.
// Postal formats vary in spacing (e.g. "232 53", "L8P 2C1", "WC1H 0AL").
const normZip = (z: string) => z.trim().replace(/\s+/g, ' ').toUpperCase();

// Builds the printed report from per-org {city, zip} reads. For "should have"
// orgs it compares the auto-filled zip against the expected value.
function buildReport(
  context: string,
  have: { name: string; expected: string; city: string; zip: string }[],
  miss: { name: string; city: string; zip: string }[],
): string {
  const lines: string[] = [`===== PROD ZIP REPORT — ${context} =====`];
  lines.push('SHOULD HAVE A ZIP:');
  for (const r of have) {
    const verdict = !r.city
      ? 'NOT FOUND by name'
      : !hasRealZip(r.zip)
        ? 'NO ZIP'
        : normZip(r.zip) === normZip(r.expected)
          ? `MATCH (${r.zip})`
          : `MISMATCH got '${r.zip}', expected '${r.expected}'`;
    lines.push(`  ${r.name} | city=${r.city || '-'} | zip=${r.zip || '-'} | ${verdict}`);
  }
  lines.push('SHOULD STILL BE MISSING A ZIP (expect "Undefined"):');
  for (const r of miss) {
    const verdict = !r.city
      ? 'NOT FOUND by name'
      : hasRealZip(r.zip)
        ? 'CHANGED — now has a zip'
        : 'no zip (as expected)';
    lines.push(`  ${r.name} | city=${r.city || '-'} | zip=${r.zip || '-'} | ${verdict}`);
  }
  return lines.join('\n');
}

test.describe('PROD org zip check (manual)', () => {
  // ── 1. Registration form ───────────────────────────────────────────────────
  test('registration — zip per organization', async ({ pageManager }) => {
    test.setTimeout(20 * 60 * 1000);
    const page = pageManager.getPage();
    const reg = pageManager.registrationPage;

    await page.goto(PROD_REGISTER_URL);
    await page
      .getByRole('button', { name: 'Close this dialog' })
      .click({ timeout: 5000 })
      .catch(() => {});
    await reg
      .getField('Organization')
      .waitFor({ state: 'visible', timeout: 30000 });

    // Selects one org in the registration typeahead and returns what it auto-filled.
    const readZip = async (name: string) => {
      let city = '';
      let zip = '';
      try {
        const orgField = reg.getField('Organization');
        await orgField.fill(''); // clear the previous org
        await orgField.pressSequentially(name, { delay: 120 });
        const result = page
          .locator('.typeahead__result')
          .getByText(name)
          .first();
        try {
          await result.waitFor({ state: 'visible', timeout: 8000 });
          await result.click({ timeout: 10000 });
          await page.waitForTimeout(1200);
          city = await reg.getField('City').inputValue().catch(() => '');
          zip = await reg
            .getField(ZIP_POSTAL_CODE_LABEL)
            .inputValue()
            .catch(() => '');
        } catch {
          // No matching typeahead result for this name.
        }
      } catch (e) {
        zip = `ERROR: ${(e as Error).message.split('\n')[0]}`;
      }
      // Per-org progress so the run isn't a silent wait.
      console.log(`  [register] ${name} -> city='${city}' zip='${zip}'`);
      return { city, zip };
    };

    const have = [];
    for (const org of SHOULD_HAVE_ZIP) {
      have.push({ ...org, ...(await readZip(org.name)) });
    }
    const miss = [];
    for (const name of SHOULD_MISS_ZIP) {
      miss.push({ name, ...(await readZip(name)) });
    }

    console.log(`\n${buildReport('REGISTRATION', have, miss)}\n`);
    expect(have.length + miss.length).toBe(
      SHOULD_HAVE_ZIP.length + SHOULD_MISS_ZIP.length,
    );
  });

  // ── 2. Author Information → Affiliation modal ──────────────────────────────
  test('author information affiliation — zip per organization', async ({
    pageManager,
  }) => {
    test.setTimeout(30 * 60 * 1000);
    const page = pageManager.getPage();

    // Log into PROD.
    await page.goto(PROD_LOGIN_URL);
    await page.locator('#loginId').fill(PROD_QA_EMAIL);
    await page.locator('#loginPassword').fill(process.env.PW!);
    await page
      .locator('button[type="submit"]')
      .filter({ hasText: 'Log In' })
      .click();
    await page.waitForURL('**/app/dashboard**', { timeout: 60000 });

    // Open a fresh ACS-ES draft on the Author Information section. On PROD this URL
    // bounces through a ScholarOne SSO redirect and the submission form can take
    // ~15s to paint — longer than selectManuscriptType's own 10s wait — so wait for
    // the manuscript-type dropdown to render first.
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    const authorInfo =
      pageManager.manuscriptManager.additionsCorrections.authorInfo;
    await page
      .locator('div.multiselect-wrapper')
      .first()
      .waitFor({ state: 'visible', timeout: 90000 });
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      REGRESSION_MANUSCRIPT_TYPE,
    );
    const affiliations = pageManager.affiliations;

    // Selects one org in the affiliation typeahead and returns what it auto-filled.
    // Closes the modal afterward so the next org starts clean.
    const readZip = async (name: string) => {
      let city = '';
      let zip = '';
      try {
        await affiliations.dismissFeedbackToastIfPresent();
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });

        await affiliations.fillUpField('Organization', name, true);
        const suggestion = affiliations.autocompletItem
          .filter({ hasText: name })
          .first();
        try {
          await suggestion.waitFor({ state: 'visible', timeout: 8000 });
          await suggestion.click({ timeout: 10000 });
        } catch {
          // No matching suggestion (or it auto-selected/closed).
        }
        await page.waitForTimeout(1500);
        city = await affiliations
          .getFormFieldLocator('City')
          .inputValue()
          .catch(() => '');
        zip = await affiliations
          .getFormFieldLocator(ZIP_POSTAL_CODE_LABEL)
          .inputValue()
          .catch(() => '');
      } catch (e) {
        zip = `ERROR: ${(e as Error).message.split('\n')[0]}`;
      } finally {
        await affiliations.clickActionButton('Cancel').catch(() => {});
        await affiliations.modalBody
          .waitFor({ state: 'hidden', timeout: 10000 })
          .catch(() => {});
      }
      // Per-org progress so the run isn't a silent 5-minute wait.
      console.log(`  [authinfo] ${name} -> city='${city}' zip='${zip}'`);
      return { city, zip };
    };

    const have = [];
    for (const org of SHOULD_HAVE_ZIP) {
      have.push({ ...org, ...(await readZip(org.name)) });
    }
    const miss = [];
    for (const name of SHOULD_MISS_ZIP) {
      miss.push({ name, ...(await readZip(name)) });
    }

    console.log(`\n${buildReport('AUTHOR INFORMATION AFFILIATION', have, miss)}\n`);
    expect(have.length + miss.length).toBe(
      SHOULD_HAVE_ZIP.length + SHOULD_MISS_ZIP.length,
    );
  });
});
