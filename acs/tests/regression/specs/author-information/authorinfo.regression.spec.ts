import { test } from '@regression/fixtures/regression.fixture';
import { expect } from '@playwright/test';
import {
  AuthorInfoRowsActions,
  ManuscriptTableHeaders,
  ModalActions,
} from '@fixtures/types/enums';
import {
  APP_PATHS,
  JOURNAL_PATHS,
} from '@fixtures/journal-config/journal-configs';
import {
  FILEUPLOAD_BUTTONS,
  MANUSCRIPT_KEYWORDS,
} from '@fixtures/specfile-testdata/acs-es';
import {
  AFFILIATES,
  AUTHOR_ERRORS,
  AUTHOR_FIELDS,
  AUTHOR_ROLES,
  EMAIL_SEARCH_ENDPOINT,
  EXISTING_AUTHOR,
  INVALID_EMAIL_INPUT,
  INVALID_NAME_INPUT,
  OFAC_ALLOWED_EMAILS,
  OFAC_BLOCKED_EMAILS,
  OFAC_KP_EMAIL,
  OFAC_KP_MANUSCRIPT,
  OFAC_MESSAGE_FRAGMENT,
  REGRESSION_MANUSCRIPT_TYPE,
} from '@regression/data/author-information.data';
import {
  AFFILIATION_ERRORS,
  UNKNOWN_ORGANIZATION,
  UNKNOWN_ORG_MESSAGE,
  DEPARTMENT_300_CHARS,
  DEPARTMENT_OVERLONG,
  ORGS_WITH_ZIP_CODE,
  ORGS_WITHOUT_ZIP_CODE,
  ZIP_POSTAL_CODE_LABEL,
} from '@regression/data/affiliation.data';
import {
  generateRandomEmail,
  generateRandomFirstName,
  generateRandomLastName,
} from '@utils/helper';
import { PageManager } from '@utils/PageManager';
import { trace } from '@utils/traceability';
import { logger } from '@/system/utils/logger.instance';

async function addAuthorWithAffiliation(
  pageManager: PageManager,
  opts: {
    email?: string;
    firstName?: string;
    lastName?: string;
    affiliateIndex?: number;
  } = {},
) {
  const {
    email = generateRandomEmail(),
    firstName = generateRandomFirstName(),
    lastName = generateRandomLastName(),
    affiliateIndex = 0,
  } = opts;
  const authorInfo =
    pageManager.manuscriptManager.additionsCorrections.authorInfo;
  const affiliations = pageManager.affiliations;
  await authorInfo.clickAddAuthorBtn();
  await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, email);
  await authorInfo.fillFormField(AUTHOR_FIELDS.FIRST_NAME, firstName);
  await authorInfo.fillFormField(AUTHOR_FIELDS.LAST_NAME, lastName);
  // A field blur can trigger a background draft-save that 403s (automation-only,
  // see memory `project_draft_save_403_wrong_token_scope`), popping a toast that
  // overlays the Add Affiliation button; clear it before clicking.
  await affiliations.dismissFeedbackToastIfPresent();
  await authorInfo.clickAddAffiliationBtn();
  await affiliations.fillAffiliationWithOrganization(
    AFFILIATES[affiliateIndex],
  );
  await affiliations.clickAffiliationFormActionBtn();
  return { email, firstName, lastName };
}

// Adds one affiliation to the current author form. Waits for the MODAL-SCOPED
// "Verified" badge: the global wait would be satisfied early by a previously
// added affiliation's badge, so the second affiliation never gets added.
async function addAffiliation(pageManager: PageManager, organization: string) {
  const authorInfo =
    pageManager.manuscriptManager.additionsCorrections.authorInfo;
  const affiliations = pageManager.affiliations;
  // A previous add's draft-save 403 toast can overlay the Add Affiliation button;
  // clear it before reopening.
  await affiliations.dismissFeedbackToastIfPresent();
  await authorInfo.clickAddAffiliationBtn();
  await affiliations.modalBody.waitFor({ state: 'visible' });
  await affiliations.fillAffiliationWithOrganization(organization);
  await affiliations.waitForOrganizationVerified();
  await affiliations.submitAffiliationForm();
  await affiliations.modalBody.waitFor({ state: 'hidden' });
}

// Opens a fresh ACS-ES draft on the Author Information section: navigate to the
// journal, wait for the manuscript-type list, and pick the regression type. Shared
// by the Author Information and Affiliation regression suites.
async function openRegressionAuthorInfoDraft(pageManager: PageManager) {
  await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
  await pageManager.manuscriptManager.manuscriptType.waitForReady();
  await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
    REGRESSION_MANUSCRIPT_TYPE,
  );
}

// Best-effort cleanup: delete any draft the test left behind. It must NEVER fail
// the test — the dashboard can be slow/fail to load, and a persisted draft isn't
// guaranteed (the draft-save can 403 in automation). So we bound the whole thing
// and only log on failure.
async function cleanupRegressionDraft(pageManager: PageManager) {
  const draftUrl = pageManager.getPage().url();
  const cleanup = async () => {
    await pageManager.authorDashboard.navigateTo(APP_PATHS.DASHBOARD);
    // Skip when there's nothing to delete (bounded check, won't hang on an
    // empty/unloaded dashboard).
    if (
      !(await pageManager.authorDashboard.hasDraftInColumn(
        ManuscriptTableHeaders.AWAITING_SUBMISSION,
      ))
    ) {
      logger.warn(`No draft to clean up for ${draftUrl}`);
      return;
    }
    await pageManager.authorDashboard.cleanUpColumn(
      ManuscriptTableHeaders.AWAITING_SUBMISSION,
    );
    await pageManager.modal.clickActionButton(ModalActions.CONFIRM);
    await pageManager.modal.modalContent.waitFor({ state: 'hidden' });
    logger.warn(`Deleted draft: ${draftUrl}`);
  };
  try {
    // Hard cap so a hung dashboard load can't blow the afterEach timeout.
    await Promise.race([
      cleanup(),
      new Promise<never>((_, reject) =>
        globalThis.setTimeout(
          () => reject(new Error('cleanup timed out')),
          45000,
        ),
      ),
    ]);
  } catch (error) {
    logger.warn(
      `Draft cleanup failed (soft, ignored) for ${draftUrl}: ${error}`,
    );
  }
}

// Every test carries three tags: its Test Case ID from
// ACS_Test_Cases_Documentation.csv (@TC_075 …), the suite it belongs to
// (@regression), and whether it exercises the happy path (@positive) or a
// rejection/validation path (@negative). The id is the traceability link back
// to the CSV — keep the two in step when adding or renaming a test. The
// per-organization tests below take their id from the fixture data in
// tests/regression/data/affiliation.data.ts, one per generated test.
// Run one case, or one slice, with:
//   npx playwright test --project=regression --grep '@TC_075'
//   npx playwright test --project=regression --grep '@negative'

test.describe('Regression - Author Information', () => {
  test.beforeEach(async ({ pageManager }) => {
    await openRegressionAuthorInfoDraft(pageManager);
  });

  test.afterEach(async ({ pageManager }) => {
    await cleanupRegressionDraft(pageManager);
  });

  // Author-form required-field validation. One empty save flags every required
  // field at once, so this also covers "no affiliation on save". Do NOT chain a
  // second save on the same form — it commits and navigates to the dashboard.

  test(
    'should display required field error messages when saving an empty author form',
    trace('TC_075', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;

      await test.step('Attempt to save empty author form', async () => {
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify required field validation errors', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
        ).toHaveText(AUTHOR_ERRORS.EMAIL_REQUIRED);
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.FIRST_NAME),
        ).toHaveText(AUTHOR_ERRORS.FIRST_NAME_REQUIRED);
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.LAST_NAME),
        ).toHaveText(AUTHOR_ERRORS.LAST_NAME_REQUIRED);
        await expect(authorInfo.affiliationValidationError).toHaveText(
          AUTHOR_ERRORS.AFFILIATION_REQUIRED,
        );
      });
    },
  );

  test(
    'should display an error when a duplicate email is used for a second author',
    trace('TC_076', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;
      const sharedEmail = generateRandomEmail();

      await test.step('Add first author with a unique email', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        const { firstName, lastName } = await addAuthorWithAffiliation(
          pageManager,
          {
            email: sharedEmail,
            affiliateIndex: 0,
          },
        );
        await authorInfo.clickActionButton('Save');
        await authorInfo
          .getAuthorCard(`${firstName} ${lastName}`)
          .waitFor({ state: 'visible' });
      });

      await test.step('Add second author with the same email', async () => {
        await authorInfo.clickAddAuthorBtn();
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.FIRST_NAME,
          generateRandomFirstName(),
        );
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.LAST_NAME,
          generateRandomLastName(),
        );
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[1]);
        await affiliations.clickAffiliationFormActionBtn();
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, sharedEmail);
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify duplicate email validation error', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
        ).toHaveText(AUTHOR_ERRORS.EMAIL_DUPLICATE);
      });
    },
  );

  // ---------------------------------------------------------------------------
  // Affiliation modal validation, in one run against a single author:
  //   1. Submitting the form empty flags the required fields — Organization,
  //      Country, and City. (Zip/Postal Code and State carry `field--required`
  //      but do NOT block an empty submit; they auto-populate from the chosen
  //      organization — verified live 2026-07-27.)
  //   2. Adding a valid affiliation, then the SAME organization again, surfaces
  //      the duplicate error — an affiliation may exist only once per author.
  // ---------------------------------------------------------------------------

  test(
    'should validate the affiliation modal for required fields and duplicates',
    trace('TC_077', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;

      await test.step('Submit the affiliation form empty and verify the required-field errors', async () => {
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });
        await affiliations.submitAffiliationForm();
        await expect(
          affiliations.getValidationError(
            AFFILIATION_ERRORS.ORGANIZATION_REQUIRED,
          ),
        ).toBeVisible();
        await expect(
          affiliations.getValidationError(AFFILIATION_ERRORS.COUNTRY_REQUIRED),
        ).toBeVisible();
        await expect(
          affiliations.getValidationError(AFFILIATION_ERRORS.CITY_REQUIRED),
        ).toBeVisible();
      });

      await test.step('Add a valid affiliation to the same author', async () => {
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[0]);
        await affiliations.clickAffiliationFormActionBtn();
        // Wait for the modal to fully close before reopening — otherwise the
        // fading modal / country dropdown intercepts the next Add Affiliation click.
        await affiliations.modalBody.waitFor({ state: 'hidden' });
      });

      await test.step('Add the same affiliation again and verify the duplicate error', async () => {
        // The first affiliation's draft-save 403 toast can overlay the Add
        // Affiliation button; clear it (single reopen, so one dismissal suffices).
        await affiliations.dismissFeedbackToastIfPresent();
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[0]);
        // Wait for the modal-scoped verify badge before submitting — the global
        // wait in clickAffiliationFormActionBtn fires early on the first badge.
        await affiliations.waitForOrganizationVerified();
        await affiliations.submitAffiliationForm();
        await expect(affiliations.validationErrors.first()).toBeVisible();
      });
    },
  );

  // Unknown organization: an unrecognised org shows a fallback notice and is
  // accepted as free text rather than blocked.

  test(
    'should show the fallback notice for an unknown organization',
    trace('TC_078', { suite: 'regression', kind: 'negative' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;

      await test.step('Enter an unrecognized organization and ignore the typeahead', async () => {
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });
        await affiliations.fillUpField(
          'Organization',
          UNKNOWN_ORGANIZATION,
          true,
        );
        await affiliations.useUnrecognizedOrganization(UNKNOWN_ORGANIZATION);
      });

      await test.step('Verify the fallback notice is shown', async () => {
        await expect(affiliations.modalBody).toContainText(UNKNOWN_ORG_MESSAGE);
      });
    },
  );

  // ---------------------------------------------------------------------------
  // Affiliation Department field. It is capped at 300 characters, and a valid
  // 300-character name must not push the field or modal outside the viewport.
  // ---------------------------------------------------------------------------

  test(
    'should reject a Department longer than 300 characters',
    trace('TC_079', { suite: 'regression', kind: 'negative' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;

      await test.step('Enter a valid organization, then an over-long department, and submit', async () => {
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });
        // A valid org auto-fills Country/City, so only the department is invalid.
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[0]);
        await affiliations.fillUpField('Department', DEPARTMENT_OVERLONG);
        await affiliations.waitForOrganizationVerified();
        await affiliations.submitAffiliationForm();
      });

      await test.step('Verify the over-long department is blocked with a validation error', async () => {
        await expect(
          affiliations.getFieldValidationError('Department'),
        ).toBeVisible();
      });
    },
  );

  test(
    'should keep a saved affiliation Department within the viewport for a 300-character name',
    trace('TC_080', { suite: 'regression', kind: 'positive', priority: 'low' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;
      const page = pageManager.getPage();

      await test.step('Add and save an affiliation with a valid 300-character department', async () => {
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });
        // A valid org auto-fills Country/City so the affiliation can be saved.
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[0]);
        await affiliations.fillUpField('Department', DEPARTMENT_300_CHARS);
        await affiliations.clickAffiliationFormActionBtn();
        await affiliations.modalBody.waitFor({ state: 'hidden' });
      });

      await test.step('Verify the saved affiliation department does not overflow the viewport', async () => {
        const card = affiliations.getSavedAffiliation(AFFILIATES[0]);
        await expect(card).toBeVisible();
        // A realistic (spaced) 300-char department wraps within its card; assert
        // the card has no horizontal overflow and stays inside the viewport.
        const overflowsHorizontally = await card.evaluate(
          (el) => el.scrollWidth > el.clientWidth,
        );
        expect(overflowsHorizontally).toBe(false);
        const viewport = page.viewportSize()!;
        const box = (await card.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      });
    },
  );

  // Affiliation management: a known organization auto-fills and locks its
  // location fields, and affiliations can be saved, deleted and re-ordered.

  test(
    'should prepopulate and disable location fields after selecting an organization',
    trace('TC_081', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;

      await test.step('Select a known organization', async () => {
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[0]);
      });

      await test.step('Verify City and Zip are prepopulated and disabled', async () => {
        const city = affiliations.getFormFieldLocator('City');
        await expect(city).not.toHaveValue('');
        await expect(city).toBeDisabled();

        const zip = affiliations.getFormFieldLocator(ZIP_POSTAL_CODE_LABEL);
        await expect(zip).not.toHaveValue('');
        await expect(zip).toBeDisabled();
      });
    },
  );

  // Each affiliation save fires the draft-save 403 toast (automation-only auth
  // issue — see memory `project_draft_save_403_wrong_token_scope`); the helpers
  // dismiss that toast (via its close "X") before each add and before the
  // Set-Primary click so it can't overlay the next control.
  test(
    'should set a new primary affiliation via the Set Primary link',
    trace('TC_082', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const affiliations = pageManager.affiliations;

      await test.step('Add two affiliations to the author', async () => {
        await addAffiliation(pageManager, AFFILIATES[0]);
        await addAffiliation(pageManager, AFFILIATES[1]);
      });

      await test.step('Set the second affiliation as primary via the link', async () => {
        await affiliations.setPrimaryViaLink(AFFILIATES[1]);
      });

      await test.step('Verify the second affiliation moved to the top and is now primary', async () => {
        await expect(affiliations.getPrimaryBadge(AFFILIATES[1])).toBeVisible();
        await expect(affiliations.savedAffiliations.first()).toContainText(
          AFFILIATES[1],
        );
      });
    },
  );

  // Same draft-save 403 toast as the Set-Primary-link test; the helpers dismiss it
  // before each add and before the drag so it can't overlay the cards.
  test(
    'should set a new primary affiliation by dragging it to the top of the list',
    trace('TC_083', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const affiliations = pageManager.affiliations;

      await test.step('Add two affiliations to the author', async () => {
        await addAffiliation(pageManager, AFFILIATES[0]);
        await addAffiliation(pageManager, AFFILIATES[1]);
      });

      await test.step('Drag the second affiliation to the top of the list', async () => {
        await affiliations.dragAffiliationToTop(AFFILIATES[1], AFFILIATES[0]);
      });

      await test.step('Verify the dragged affiliation moved to the top and is now primary', async () => {
        await expect(affiliations.getPrimaryBadge(AFFILIATES[1])).toBeVisible();
        await expect(affiliations.savedAffiliations.first()).toContainText(
          AFFILIATES[1],
        );
      });
    },
  );

  // The draft-save 403 toast is dismissed before the delete click; the delete
  // icon is hover-revealed, so the helper hovers the card first.
  test(
    'should delete an affiliation',
    trace('TC_084', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const affiliations = pageManager.affiliations;

      await test.step('Add an affiliation', async () => {
        await addAffiliation(pageManager, AFFILIATES[0]);
        await expect(
          affiliations.getSavedAffiliation(AFFILIATES[0]),
        ).toBeVisible();
      });

      await test.step('Delete the affiliation and verify it is removed', async () => {
        await affiliations.deleteAffiliation(AFFILIATES[0]);
        await expect(
          affiliations.getSavedAffiliation(AFFILIATES[0]),
        ).not.toBeVisible();
      });
    },
  );

  test(
    'should list organizations matching the typed query in the typeahead',
    trace('TC_085', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;
      const query = 'GL';

      await test.step('Type a partial organization name', async () => {
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.modalBody.waitFor({ state: 'visible' });
        await affiliations.fillUpField('Organization', query, true);
      });

      await test.step('Verify the typeahead lists a matching organization', async () => {
        await expect(
          affiliations.autocompletItem.filter({ hasText: AFFILIATES[1] }),
        ).toBeVisible();
      });
    },
  );

  test(
    'should be able to edit and delete an author',
    trace('TC_086', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;
      let fullName = '';
      const editedEmail = generateRandomEmail();

      await test.step('Add and save an author', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        const { firstName, lastName } =
          await addAuthorWithAffiliation(pageManager);
        fullName = `${firstName} ${lastName}`;
        await authorInfo.clickActionButton('Save');
        await authorInfo.getAuthorCard(fullName).waitFor({ state: 'visible' });
      });

      await test.step("Edit the author's email and save changes", async () => {
        await authorInfo.authorRowAction(fullName, AuthorInfoRowsActions.EDIT);
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, editedEmail, {
          authorName: fullName,
        });
        // The previous Save fired the draft-save 403 toast (automation-only,
        // see memory `project_draft_save_403_wrong_token_scope`); dismiss it so
        // it can't intercept this Save click.
        await affiliations.dismissFeedbackToastIfPresent();
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify the edited author is still on the list', async () => {
        await expect(authorInfo.getAuthorCard(fullName)).toBeVisible();
      });

      await test.step('Delete the author', async () => {
        await authorInfo.authorRowAction(
          fullName,
          AuthorInfoRowsActions.DELETE,
        );
      });

      await test.step('Verify author card is no longer visible', async () => {
        await expect(authorInfo.getAuthorCard(fullName)).not.toBeVisible();
      });
    },
  );

  test(
    'should be able to edit an author that was pre-populated by the extractor',
    trace('TC_087', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const { fileUpload, authorInfo } =
        pageManager.manuscriptManager.additionsCorrections;
      const manuscriptFile = FILEUPLOAD_BUTTONS.find(
        (f) => f.type === 'manuscriptFile',
      )!;
      const newEmail = generateRandomEmail();

      test.slow();

      await test.step('Upload manuscript to trigger extractor', async () => {
        await fileUpload.uploadManuscript(
          manuscriptFile.document,
          manuscriptFile.button,
        );
        await authorInfo
          .getAuthorCard(MANUSCRIPT_KEYWORDS.author)
          .waitFor({ state: 'visible' });
      });

      await test.step('Edit the pre-populated author email', async () => {
        await authorInfo.authorRowAction(
          MANUSCRIPT_KEYWORDS.author,
          AuthorInfoRowsActions.EDIT,
        );
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, newEmail, {
          authorName: MANUSCRIPT_KEYWORDS.author,
        });
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify author card reflects the edit', async () => {
        await expect(
          authorInfo.getAuthorCard(MANUSCRIPT_KEYWORDS.author),
        ).toBeVisible();
      });
    },
  );

  test(
    'should verify user can add multiple authors',
    trace('TC_088', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const addedAuthors: string[] = [];

      await test.step('Clear the default author', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
      });

      await test.step('Add the first author', async () => {
        const { firstName, lastName } = await addAuthorWithAffiliation(
          pageManager,
          {
            affiliateIndex: 0,
          },
        );
        await authorInfo.clickActionButton('Save');
        const fullName = `${firstName} ${lastName}`;
        await authorInfo.getAuthorCard(fullName).waitFor({ state: 'visible' });
        addedAuthors.push(fullName);
      });

      await test.step('Add the second author', async () => {
        const { firstName, lastName } = await addAuthorWithAffiliation(
          pageManager,
          {
            affiliateIndex: 1,
          },
        );
        await authorInfo.clickActionButton('Save');
        const fullName = `${firstName} ${lastName}`;
        await authorInfo.getAuthorCard(fullName).waitFor({ state: 'visible' });
        addedAuthors.push(fullName);
      });

      await test.step('Verify both authors are listed', async () => {
        expect(addedAuthors).toHaveLength(2);
        for (const fullName of addedAuthors) {
          await expect(authorInfo.getAuthorCard(fullName)).toBeVisible();
        }
      });
    },
  );

  test(
    'should add the logged-in user as an author via "Add Me as Author"',
    trace('TC_089', {
      suite: 'regression',
      kind: 'positive',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      let authorName = '';

      await test.step('Clear the default author and click "Add Me as Author"', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        await authorInfo.clickAddMeAsAuthorBtn();
      });

      // "Add Me as Author" pre-fills the form from the logged-in user's profile,
      // including an already-verified affiliation — there is nothing left to add
      // before saving.
      await test.step("Verify the form pre-fills from the logged-in user's profile", async () => {
        // "Add Me as Author" heads the form with the user's own name (e.g.
        // "Automation QA"), not "New Author", so read the sole open form by
        // position rather than scoping to the "New Author" heading.
        const firstNameField = authorInfo.getOpenAuthorInputField(
          AUTHOR_FIELDS.FIRST_NAME,
        );
        await firstNameField.waitFor({ state: 'visible' });
        const firstName = await firstNameField.inputValue();
        const lastName = await authorInfo
          .getOpenAuthorInputField(AUTHOR_FIELDS.LAST_NAME)
          .inputValue();
        const email = await authorInfo
          .getOpenAuthorInputField(AUTHOR_FIELDS.EMAIL)
          .inputValue();
        expect(firstName).not.toBe('');
        expect(lastName).not.toBe('');
        expect(email).not.toBe('');
        authorName = `${firstName} ${lastName}`.trim();
      });

      await test.step('Save the self-added author', async () => {
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify the self-added author card is on the list', async () => {
        await expect(authorInfo.getAuthorCard(authorName)).toContainText(
          authorName,
        );
      });
    },
  );

  // Email search-to-add combobox. On blur it queries user-search: a known email
  // returns 200 plus auto-filled names. An unknown one used to return 400 "User
  // not found" (confirmed live 2026-07-15) and now returns 200 with a body of
  // literal `null` (confirmed live 2026-11-03, on prep AND prod, for brand-new
  // random addresses). The only 400 left is an empty q, "No Email provided".
  //
  // test.fail: the assertion below is kept as the tripwire for that contract.
  // It throws (it does not time out), so test.fail inverts it correctly — and
  // if ACS ever restores the 400 the test passes, which test.fail then reports
  // as a failure. That is the signal to delete this modifier. See the 2026-11-02
  // gotcha in acs/CLAUDE.md; the durable fix is to assert the observable
  // behaviour (First/Last stay empty, no validation error) instead of a status.
  test.fail(
    'should return HTTP 400 from the user-search endpoint when a new email is entered',
    trace('TC_090', { suite: 'regression', kind: 'negative' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();
      const email = generateRandomEmail();

      // Arm the wait before typing so the response can't be missed.
      const lookup = page.waitForResponse(
        (response) => response.url().includes(EMAIL_SEARCH_ENDPOINT),
        { timeout: 20000 },
      );

      await test.step('Enter a new email and blur to trigger the lookup', async () => {
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, email);
        await page.keyboard.press('Tab');
      });

      await test.step('Verify the user-search endpoint responds 400 (user not found)', async () => {
        const response = await lookup;
        expect(response.status()).toBe(400);
      });
    },
  );

  test.skip(
    'should auto-fill First and Last name when an existing author email is entered',
    trace('TC_091', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();

      await test.step('Enter a known author email and blur', async () => {
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.EMAIL,
          EXISTING_AUTHOR.email,
        );
        await page.keyboard.press('Tab');
      });

      await test.step('Verify First and Last name are auto-filled from the match', async () => {
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FIELDS.FIRST_NAME),
        ).toHaveValue(EXISTING_AUTHOR.firstName);
        await expect(
          authorInfo.getFormFieldLocator(AUTHOR_FIELDS.LAST_NAME),
        ).toHaveValue(EXISTING_AUTHOR.lastName);
      });
    },
  );

  test(
    'should display an error message when entering an invalid email format',
    trace('TC_092', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;

      await test.step('Enter an email with a missing domain and save', async () => {
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.EMAIL,
          INVALID_EMAIL_INPUT,
        );
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify the invalid-email-format error is shown', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
        ).toHaveText(AUTHOR_ERRORS.EMAIL_INVALID_FORMAT);
      });
    },
  );

  // Corresponding Author role: only one per manuscript, so once one exists the
  // checkbox is disabled on every other author form.

  test(
    'should disable the Corresponding Author checkbox when a corresponding author already exists',
    trace('TC_093', { suite: 'regression', kind: 'negative' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;
      const firstName = generateRandomFirstName();
      const lastName = generateRandomLastName();

      test.slow();

      await test.step('Add an author, mark them Corresponding Author, and fill the required fields', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        await authorInfo.clickAddAuthorBtn();
        await authorInfo.clickAuthorRole({ role: AUTHOR_ROLES.CORRESPONDING });
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.EMAIL,
          generateRandomEmail(),
        );
        await authorInfo.fillFormField(AUTHOR_FIELDS.FIRST_NAME, firstName);
        await authorInfo.fillFormField(AUTHOR_FIELDS.LAST_NAME, lastName);
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[0]);
        await affiliations.clickAffiliationFormActionBtn();
        await authorInfo.clickActionButton('Save');
        await authorInfo
          .getAuthorCard(`${firstName} ${lastName}`)
          .waitFor({ state: 'visible' });
      });

      await test.step('Add a new author and verify the Corresponding Author checkbox is disabled', async () => {
        await authorInfo.clickAddAuthorBtn();
        await expect(
          authorInfo.getCorrespondingAuthorCheckbox(),
        ).toBeDisabled();
      });
    },
  );

  test(
    'should hide the "at least one Corresponding Author" message once one is added',
    trace('TC_094', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const affiliations = pageManager.affiliations;

      test.slow();

      await test.step('Save an author list with no Corresponding Author', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        await addAuthorWithAffiliation(pageManager);
        await authorInfo.clickActionButton('Save');
        await expect(authorInfo.correspondingAuthorRequiredError).toHaveText(
          AUTHOR_ERRORS.CORRESPONDING_AUTHOR_REQUIRED,
        );
      });

      await test.step('Add a Corresponding Author and verify the message disappears', async () => {
        await authorInfo.clickAddAuthorBtn();
        await authorInfo.clickAuthorRole({ role: AUTHOR_ROLES.CORRESPONDING });
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.EMAIL,
          generateRandomEmail(),
        );
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.FIRST_NAME,
          generateRandomFirstName(),
        );
        await authorInfo.fillFormField(
          AUTHOR_FIELDS.LAST_NAME,
          generateRandomLastName(),
        );
        // The previous Save fired the draft-save 403 toast (automation-only,
        // see memory `project_draft_save_403_wrong_token_scope`); dismiss it so
        // it can't intercept the Add Affiliation click.
        await affiliations.dismissFeedbackToastIfPresent();
        await authorInfo.clickAddAffiliationBtn();
        await affiliations.fillAffiliationWithOrganization(AFFILIATES[1]);
        await affiliations.clickAffiliationFormActionBtn();
        await authorInfo.clickActionButton('Save');
        await expect(
          authorInfo.correspondingAuthorRequiredError,
        ).not.toBeVisible();
      });
    },
  );

  // Invalid names, both fields in one test: the special-characters copy embeds
  // BOTH name labels, so label-based helpers go strict-mode ambiguous once the
  // error shows — fill and assert by input id instead.

  test(
    'should display an error on First and Last name when entering invalid characters',
    trace('TC_095', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;

      // Fill by input id, not by label: once the First name error renders it
      // names both fields, so the label-based fillFormField(LAST_NAME) would be
      // strict-mode ambiguous.
      await test.step('Enter invalid characters in both First and Last name, then save', async () => {
        await authorInfo.fillFormFieldByInput('firstname', INVALID_NAME_INPUT);
        await authorInfo.fillFormFieldByInput('lastname', INVALID_NAME_INPUT);
        await authorInfo.clickActionButton('Save');
      });

      // Both name errors are shown at once, and the special-characters copy names
      // BOTH fields — so scope each assertion by the input id, not the label.
      await test.step('Verify the special-characters error is shown on both name fields', async () => {
        await expect(
          authorInfo.getFieldValidationErrorByInput('firstname'),
        ).toHaveText(AUTHOR_ERRORS.NAME_SPECIAL_CHARS);
        await expect(
          authorInfo.getFieldValidationErrorByInput('lastname'),
        ).toHaveText(AUTHOR_ERRORS.NAME_SPECIAL_CHARS);
      });
    },
  );

  // ---------------------------------------------------------------------------
  // OFAC / North Korea (.kp) sanctions screening at Author Information.
  // The block is a client-side validation that fires on blur of the Email field
  // (verified on prep 2026-07-07). Matching is TLD-precise: only a genuine .kp
  // top-level domain is blocked; look-alike domains containing "kp" are allowed.
  // ---------------------------------------------------------------------------

  test(
    'should display the exact OFAC sanctions message for a .kp author email',
    trace('TC_096', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();

      await test.step('Enter a North Korea (.kp) email and blur the field', async () => {
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, OFAC_KP_EMAIL);
        await page.keyboard.press('Tab');
      });

      await test.step('Verify the Legal-approved OFAC message is shown verbatim', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
        ).toHaveText(AUTHOR_ERRORS.EMAIL_OFAC_BLOCKED);
      });
    },
  );

  test(
    'should block every North Korea (.kp) email domain variant',
    trace('TC_097', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();

      for (const email of OFAC_BLOCKED_EMAILS) {
        await test.step(`Blocks: ${JSON.stringify(email)}`, async () => {
          await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, email);
          await page.keyboard.press('Tab');
          await expect(
            authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
          ).toContainText(OFAC_MESSAGE_FRAGMENT);
        });
      }
    },
  );

  test(
    'should not block look-alike domains that merely contain "kp"',
    trace('TC_098', { suite: 'regression', kind: 'positive' }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();

      for (const email of OFAC_ALLOWED_EMAILS) {
        await test.step(`Allows: ${email}`, async () => {
          // Set up the lookup wait BEFORE typing so the assertion only runs once
          // the server has responded — otherwise "no error yet" could be a race,
          // not a genuine pass. The endpoint returns 400 "User not found" for any
          // unknown email regardless of sanctions, so its status is not asserted.
          const lookup = page
            .waitForResponse((r) => r.url().includes('users/search/email'), {
              timeout: 20000,
            })
            .catch(() => null);
          await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, email);
          await page.keyboard.press('Tab');
          await lookup;
          await expect(
            authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
          ).toHaveCount(0);
        });
      }
    },
  );

  test(
    'should prevent saving an author whose email is a .kp domain',
    trace('TC_099', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const firstName = 'Kim';
      const lastName = 'Sanctioned';

      test.slow();

      await test.step('Add an otherwise-valid author with a .kp email', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        await addAuthorWithAffiliation(pageManager, {
          email: OFAC_KP_EMAIL,
          firstName,
          lastName,
          affiliateIndex: 0,
        });
        await authorInfo.clickActionButton('Save');
      });

      await test.step('Verify the author is not saved and the OFAC error persists', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
        ).toContainText(OFAC_MESSAGE_FRAGMENT);
        await expect(
          authorInfo.getAuthorCard(`${firstName} ${lastName}`),
        ).not.toBeVisible();
      });
    },
  );

  test(
    'should block a .kp email when the author is a Corresponding Author',
    trace('TC_100', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();

      await test.step('Select the Corresponding Author role', async () => {
        await authorInfo.clickAuthorRole({ role: AUTHOR_ROLES.CORRESPONDING });
      });

      await test.step('Enter a North Korea (.kp) email and blur the field', async () => {
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, OFAC_KP_EMAIL);
        await page.keyboard.press('Tab');
      });

      await test.step('Verify the OFAC block fires for the corresponding author', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL),
        ).toContainText(OFAC_MESSAGE_FRAGMENT);
      });
    },
  );

  test.skip(
    'should block a .kp email on a self-added author (submitter profile)',
    trace('TC_101', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const authorInfo =
        pageManager.manuscriptManager.additionsCorrections.authorInfo;
      const page = pageManager.getPage();

      await test.step('Add the logged-in user as an author via "Add Me as Author"', async () => {
        await authorInfo.clickAuthorInfoDeleteBtn();
        await authorInfo.clickAddMeAsAuthorBtn();
      });

      // "Add Me as Author" pre-fills the form from the logged-in user's profile.
      // The regression fixture cycles through several accounts by worker, so the
      // display name (and thus the author-card identifier) varies per run — read
      // it dynamically rather than hardcoding it.
      const firstNameField = authorInfo.getFormFieldLocator(
        AUTHOR_FIELDS.FIRST_NAME,
      );
      await firstNameField.waitFor({ state: 'visible' });
      const firstName = await firstNameField.inputValue();
      const lastName = await authorInfo
        .getFormFieldLocator(AUTHOR_FIELDS.LAST_NAME)
        .inputValue();
      const authorName = `${firstName} ${lastName}`.trim();

      await test.step("Change the self-added author's email to a .kp domain", async () => {
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, OFAC_KP_EMAIL, {
          authorName,
        });
        await page.keyboard.press('Tab');
      });

      await test.step('Verify the OFAC block fires for the submitter profile', async () => {
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL, {
            authorName,
          }),
        ).toContainText(OFAC_MESSAGE_FRAGMENT);
      });
    },
  );

  test(
    'should block a .kp email pre-populated by the AI extractor',
    trace('TC_102', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const { fileUpload, authorInfo } =
        pageManager.manuscriptManager.additionsCorrections;
      const manuscriptButton = FILEUPLOAD_BUTTONS.find(
        (f) => f.type === 'manuscriptFile',
      )!.button;
      const correspondingAuthor = MANUSCRIPT_KEYWORDS.correspondingAuthor;

      test.slow();

      await test.step('Upload a manuscript whose corresponding author has a .kp email', async () => {
        await fileUpload.uploadManuscript(OFAC_KP_MANUSCRIPT, manuscriptButton);
        await authorInfo
          .getAuthorCard(correspondingAuthor)
          .waitFor({ state: 'visible', timeout: 90000 });
      });

      await test.step('Open the extracted author and verify the OFAC block fires on the .kp email', async () => {
        await authorInfo.authorRowAction(
          correspondingAuthor,
          AuthorInfoRowsActions.EDIT,
        );
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL, {
            authorName: correspondingAuthor,
          }),
        ).toHaveText(AUTHOR_ERRORS.EMAIL_OFAC_BLOCKED);
      });
    },
  );

  test(
    'should re-fire the OFAC block when an existing author email is edited to a .kp domain',
    trace('TC_103', {
      suite: 'regression',
      kind: 'negative',
      priority: 'high',
    }),
    async ({ pageManager }) => {
      const { fileUpload, authorInfo } =
        pageManager.manuscriptManager.additionsCorrections;
      const manuscriptFile = FILEUPLOAD_BUTTONS.find(
        (f) => f.type === 'manuscriptFile',
      )!;
      const author = MANUSCRIPT_KEYWORDS.author;
      const page = pageManager.getPage();

      test.slow();

      // Use the extractor to get an author already in the list (with a valid email),
      // then edit that author's email to a .kp domain.
      await test.step('Upload a manuscript so the extractor pre-populates an author', async () => {
        await fileUpload.uploadManuscript(
          manuscriptFile.document,
          manuscriptFile.button,
        );
        await authorInfo
          .getAuthorCard(author)
          .waitFor({ state: 'visible', timeout: 90000 });
      });

      await test.step('Edit the author email to a .kp domain and verify the block re-fires', async () => {
        await authorInfo.authorRowAction(author, AuthorInfoRowsActions.EDIT);
        await authorInfo.fillFormField(AUTHOR_FIELDS.EMAIL, OFAC_KP_EMAIL, {
          authorName: author,
        });
        await page.keyboard.press('Tab');
        await expect(
          authorInfo.getFieldValidationError(AUTHOR_FIELDS.EMAIL, {
            authorName: author,
          }),
        ).toHaveText(AUTHOR_ERRORS.EMAIL_OFAC_BLOCKED);
      });
    },
  );
});

test.describe('Regression - Affiliation', () => {
  test.beforeEach(async ({ pageManager }) => {
    await openRegressionAuthorInfoDraft(pageManager);
  });

  test.afterEach(async ({ pageManager }) => {
    await cleanupRegressionDraft(pageManager);
  });

  // Organizations that carry a Zip/Postal Code must auto-populate AND lock it.
  // One test per organization so a missing zip names the exact org.

  for (const { tc, name: organization } of ORGS_WITH_ZIP_CODE) {
    test(
      `should prepopulate a disabled Zip/Postal Code for "${organization}"`,
      trace(tc, { suite: 'regression', kind: 'positive' }),
      async ({ pageManager }) => {
        const authorInfo =
          pageManager.manuscriptManager.additionsCorrections.authorInfo;
        const affiliations = pageManager.affiliations;

        await test.step('Select the organization', async () => {
          await authorInfo.clickAddAffiliationBtn();
          await affiliations.modalBody.waitFor({ state: 'visible' });
          await affiliations.fillAffiliationWithOrganization(organization);
        });

        await test.step('Verify Zip/Postal Code is prepopulated and disabled', async () => {
          const zip = affiliations.getFormFieldLocator(ZIP_POSTAL_CODE_LABEL);
          await expect(zip).not.toHaveValue('');
          await expect(zip).toBeDisabled();
        });
      },
    );
  }

  // Mirror case: orgs with no Zip/Postal Code still fill and lock City, but the
  // zip field must stay empty AND editable so the author can type it.

  for (const { tc, name: organization } of ORGS_WITHOUT_ZIP_CODE) {
    test(
      `should leave the Zip/Postal Code empty and editable for "${organization}"`,
      trace(tc, { suite: 'regression', kind: 'positive' }),
      async ({ pageManager }) => {
        const authorInfo =
          pageManager.manuscriptManager.additionsCorrections.authorInfo;
        const affiliations = pageManager.affiliations;

        await test.step('Select the organization', async () => {
          await authorInfo.clickAddAffiliationBtn();
          await affiliations.modalBody.waitFor({ state: 'visible' });
          await affiliations.fillAffiliationWithOrganization(organization);
        });

        await test.step('Verify Zip/Postal Code is empty and editable', async () => {
          const zip = affiliations.getFormFieldLocator(ZIP_POSTAL_CODE_LABEL);
          // The field starts out disabled and empty, so assert it has unlocked
          // FIRST — that unlock is what tells us the organization resolved.
          await expect(zip).toBeEnabled();
          await expect(zip).toHaveValue('');

          // City still auto-populates and locks, proving the org itself was found
          // (and that the empty zip is a directory gap, not a failed selection).
          const city = affiliations.getFormFieldLocator('City');
          await expect(city).not.toHaveValue('');
          await expect(city).toBeDisabled();
        });
      },
    );
  }
});
