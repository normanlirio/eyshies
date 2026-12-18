/**
 * Affiliation → generated-XML round trip.
 *
 * Affiliations are the one part of an author that extraction never fills in —
 * the submitter picks each organization by hand and the directory auto-fills its
 * country, city, state and zip. This suite proves those values survive all the
 * way into the XML ingestion will emit:
 *
 *   1. submit a manuscript as an author, giving the corresponding author a
 *      RANDOM set of organizations and recording what the directory filled in;
 *   2. read the new publication's id off the submit response;
 *   3. open the admin Submission Tools page as the admin account and look that
 *      id up ("View Generated XML");
 *   4. assert every recorded affiliation appears in the XML with the same
 *      country, city, state and zip.
 *
 * The organizations are randomized per run (see `affiliation-pool.ts`), so a
 * green run means the round trip holds for arbitrary directory records rather
 * than for one memorised example. The run always logs which ones it picked —
 * read that line first when this fails.
 */
import { expect } from '@playwright/test';
import { test } from '@fixtures/types/interfaces';
import { JOURNAL_PATHS } from '@fixtures/journal-config/journal-configs';
import { API_AUTHOR_TYPES_URL, API_ES_ID } from '@fixtures/journal-config/api-endpoints';
import { ACS_ES_MANUSCRIPT_CONFIGS } from '@fixtures/journal-config/es-config';
import { MSC_AUTHORS } from '@fixtures/specfile-testdata/acs-es';
import { pickRandomOrganizations } from '@fixtures/config/affiliation-pool';
import { ManuscriptTypeEnum } from '@fixtures/types/enums';
import {
  initializeTestContext,
  setupTest,
  teardownTest,
} from '@helpers/journal-setups/ACSTestSetup';
import {
  capturePublicationId,
  extractPublicationId,
} from '@helpers/publication-id';
import { openSubmissionToolsAsAdmin } from '@pages/admin/SubmissionTools';
import { CapturedAffiliation } from '@pages/Affiliations';
import { parseAffiliations, JatsAffiliation } from '@utils/jats';
import { logger } from '@utils/logger.instance';

const JOURNAL = { code: 'es', label: 'ACS ES', path: JOURNAL_PATHS.ACS_ES };

// "Additions and Corrections" is the lightest complete submission on this
// journal — no abstract, no reviewers, no editor preferences — so the run
// spends its time on the affiliations rather than on fields this suite does not
// assert on.
const MANUSCRIPT_CONFIG = ACS_ES_MANUSCRIPT_CONFIGS.find(
  (config) => config.type === ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
)!;

/** How many organizations one run gives the corresponding author. */
const AFFILIATION_COUNT = 3;

test.describe('Submission Tools - affiliations in the generated XML', () => {
  test('affiliations entered on a submission appear in its generated XML', async ({
    pageManager,
    page,
    browser,
    baseURL,
  }, testInfo) => {
    // A full submission plus an admin login and lookup — well past the 150s default.
    test.setTimeout(10 * 60 * 1000);

    const context = initializeTestContext({ journal: API_ES_ID });
    await setupTest(pageManager, testInfo, context, JOURNAL.path, JOURNAL.label);

    let publicationId = '';

    try {
      const manuscript =
        pageManager.manuscriptManager[MANUSCRIPT_CONFIG.manuscriptKey];
      const authorInfo = manuscript.authorInfo;

      await pageManager.manuscriptManager.manuscriptType.waitForReady();
      await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
        MANUSCRIPT_CONFIG.type,
      );
      await manuscript.waitForApiResponse(API_AUTHOR_TYPES_URL);

      await context.helper.setupMinimalManuscript({
        manuscriptInfo: manuscript.manuscriptInfo,
        fileUpload: manuscript.fileUpload,
        modal: pageManager.modal,
        journalType: JOURNAL.code,
        manuscriptType: MANUSCRIPT_CONFIG.type,
        hasAbstract: MANUSCRIPT_CONFIG.hasAbstract,
        hasSectionSelection: MANUSCRIPT_CONFIG.hasSectionSelection,
        hasSpecialIssueSelection: MANUSCRIPT_CONFIG.hasSpecialIssueSelection,
        sectionSelection: context.sectionSelection!,
        specialIssueSelection: context.specialIssueSelection!,
      });

      await context.helper.fillManuscriptInfoRadioForm({
        manuscriptInfo: manuscript.manuscriptInfo,
        coverArtSubmission: MANUSCRIPT_CONFIG.hasCoverArt,
      });

      // ── The part under test: add the affiliations by hand and keep what the
      // directory filled in for each one.
      const organizations = pickRandomOrganizations(AFFILIATION_COUNT);
      const organizationNames = organizations.map((org) => org.name);
      logger.info(
        `Organizations picked for this run: ${organizationNames.join(', ')}`,
      );

      const correspondingAuthor = MSC_AUTHORS.find(
        (author) => author.isCorresponding,
      )!;
      const entered = await authorInfo.addCorrespondingAuthorWithAffiliations(
        correspondingAuthor,
        organizationNames,
      );

      await testInfo.attach('affiliations-entered', {
        body: JSON.stringify(entered, null, 2),
        contentType: 'application/json',
      });
      expect(entered).toHaveLength(AFFILIATION_COUNT);

      await context.helper.fillDetailsComments(
        manuscript.detailsComments,
        MANUSCRIPT_CONFIG.detailsCommentsSet,
        MANUSCRIPT_CONFIG.fieldsToFill,
      );
      await context.helper.waitForUploadComplete();
      // waitForUploadComplete() only proves the "uploading" notice went away —
      // it goes away on failure too. Check the uploads actually landed.
      await manuscript.fileUpload.assertUploadsSucceeded();

      await manuscript.clickReviewSubmission();

      // Wait for the review screen to actually render before acting on it. This
      // is a gate, not decoration: `submitManuscript()` starts by ticking the
      // Terms checkboxes with a 10s wait, so without this the run dies on the
      // terms locator while the page is still on the form — three steps away
      // from whatever really went wrong.
      await expect(
        pageManager.reviewSubmission.getAuthorByName(
          correspondingAuthor.fullName,
        ),
      ).toContainText(correspondingAuthor.fullName);

      // Arm the capture BEFORE submitting — the publication id only ever comes
      // back on the submit response.
      const submitBody = capturePublicationId(page);
      await context.helper.submitManuscript(
        manuscript,
        manuscript.termsAndConditions,
      );

      const body = await submitBody;
      await testInfo.attach('submit-response', {
        body,
        contentType: 'application/json',
      });
      publicationId = extractPublicationId(body);
      logger.info(`Submitted publication id: ${publicationId}`);

      // ── Admin side: look the publication up and read its generated XML.
      const admin = await openSubmissionToolsAsAdmin(browser, baseURL!);
      try {
        const xml = await admin.submissionTools.viewGeneratedXml(publicationId);
        await testInfo.attach('generated-xml', {
          body: xml,
          contentType: 'application/xml',
        });

        const inXml = parseAffiliations(xml);
        logger.info(`Generated XML carries ${inXml.length} affiliations`);

        for (const affiliation of entered) {
          expect(
            affiliationsOf(inXml, affiliation.organization),
            `Organization "${affiliation.organization}" is missing from the generated XML for publication ${publicationId}. ` +
              `XML has: ${inXml.map((a) => a.institution).join(', ')}`,
          ).toHaveLength(1);

          expect(
            toComparable(affiliationsOf(inXml, affiliation.organization)[0]),
            `Affiliation "${affiliation.organization}" does not match what was entered`,
          ).toEqual(toComparable(affiliation));
        }
      } finally {
        await admin.context.close();
      }
    } finally {
      await teardownTest(page, testInfo, context, JOURNAL.code);
    }
  });
});

/** Every affiliation in the XML for one organization — expected to be exactly one. */
function affiliationsOf(
  affiliations: JatsAffiliation[],
  organization: string,
): JatsAffiliation[] {
  return affiliations.filter((a) => a.institution === organization);
}

/**
 * The four values the round trip is about, normalized for comparison.
 *
 * Whitespace is collapsed because postal-code formats vary in spacing
 * ("232 53", "L8P 2C1"), and the form and the XML need not agree on it.
 */
function toComparable(
  affiliation: CapturedAffiliation | JatsAffiliation,
): Record<string, string> {
  const organization =
    'organization' in affiliation
      ? affiliation.organization
      : affiliation.institution;

  return {
    organization: normalize(organization),
    country: normalize(affiliation.country),
    city: normalize(affiliation.city),
    state: normalize(affiliation.state),
    zipCode: normalize(affiliation.zipCode),
  };
}

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ');
