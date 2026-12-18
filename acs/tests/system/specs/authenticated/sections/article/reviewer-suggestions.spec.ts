import { test } from '../../../../fixtures/types/interfaces';
import { ManuscriptTypeEnum } from '@/system/fixtures/types/enums';
import { expect } from '@playwright/test';
import {
  generateRandomEmail,
  generateRandomFirstName,
  generateRandomLastName,
} from '@/system/utils/helper';
import { AuthorFieldMapping } from '@/system/fixtures/types/types';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { ReviewerSuggestions } from '@/system/pages/submission/sections/ReviewerSuggestions';
import { trace } from '@utils/traceability';
import {
  ingestion_account,
  qaEmailFor,
} from '@/system/fixtures/config/test-config';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import {
  AUTHORS,
  CORRESPONDING_AUTHOR,
  SUBMITTING_AGENT,
} from '@/system/fixtures/config/authors';

test.describe.serial('Sections - Reviewer Suggestions', () => {
  test.beforeEach(async ({ pageManager }) => {
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ARTICLE,
    );
  });

  test(
    'should verify adding multiple preferred reviewers',
    trace('TC_126', { suite: 'sections', kind: 'positive', priority: 'high' }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.article;
      const reviewerSuggestions = workflow.reviewerSuggestions;

      const reviewers = Array.from({ length: 3 }, () => {
        const firstName = generateRandomFirstName();
        const lastName = generateRandomLastName();
        return {
          email: generateRandomEmail(),
          firstName,
          lastName,
          fullName: `${firstName} ${lastName}`,
        };
      });

      await test.step('Fill Reviewer Forms and verify last added reviewer', async () => {
        for (const reviewer of reviewers) {
          const fieldMappings: AuthorFieldMapping = {
            Email: reviewer.email,
            'First or Given Name': reviewer.firstName,
            'Last or Family Name': reviewer.lastName,
          };

          await reviewerSuggestions.addReviewer(true, fieldMappings);
          await expect(reviewerSuggestions.getLastAddedReviewer()).toHaveText(
            reviewer.fullName,
          );
        }
      });

      await test.step('Verify all reviewers are present', async () => {
        const reviewerList = await reviewerSuggestions.getReviewerList(true);
        reviewers.forEach((reviewer, index) => {
          expect(reviewerList[index]).toContain(reviewer.fullName);
        });
      });
    },
  );

  test(
    'should verify adding multiple non-preferred reviewers',
    trace('TC_127', { suite: 'sections', kind: 'positive', priority: 'high' }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.article;
      const reviewerSuggestions = workflow.reviewerSuggestions;

      const reviewers = Array.from({ length: 3 }, () => {
        const firstName = generateRandomFirstName();
        const lastName = generateRandomLastName();
        return {
          email: generateRandomEmail(),
          firstName,
          lastName,
          fullName: `${firstName} ${lastName}`,
        };
      });

      await test.step('Fill Reviewer Forms and verify last added reviewer', async () => {
        for (const reviewer of reviewers) {
          const fieldMappings: AuthorFieldMapping = {
            Email: reviewer.email,
            'First or Given Name': reviewer.firstName,
            'Last or Family Name': reviewer.lastName,
          };

          await reviewerSuggestions.addReviewer(false, fieldMappings);
          await expect(reviewerSuggestions.getLastAddedReviewer()).toHaveText(
            reviewer.fullName,
          );
        }
      });

      await test.step('Verify all reviewers are present', async () => {
        const reviewerList = await reviewerSuggestions.getReviewerList(false);
        reviewers.forEach((reviewer, index) => {
          expect(reviewerList[index]).toContain(reviewer.fullName);
        });
      });
    },
  );

  test(
    'should verify preferred and non-preferred reviewers are saved to their correct sections',
    trace('TC_128', { suite: 'sections', kind: 'positive', priority: 'high' }),
    async ({ pageManager }) => {
      const workflow = pageManager.manuscriptManager.article;
      const reviewerSuggestions = workflow.reviewerSuggestions;

      const preferredReviewers = Array.from({ length: 2 }, () => {
        const firstName = generateRandomFirstName();
        const lastName = generateRandomLastName();
        return {
          email: generateRandomEmail(),
          firstName,
          lastName,
          fullName: `${firstName} ${lastName}`,
        };
      });

      const nonPreferredReviewers = Array.from({ length: 2 }, () => {
        const firstName = generateRandomFirstName();
        const lastName = generateRandomLastName();
        return {
          email: generateRandomEmail(),
          firstName,
          lastName,
          fullName: `${firstName} ${lastName}`,
        };
      });

      await test.step('Add preferred reviewers', async () => {
        for (const reviewer of preferredReviewers) {
          const fieldMappings: AuthorFieldMapping = {
            Email: reviewer.email,
            'First or Given Name': reviewer.firstName,
            'Last or Family Name': reviewer.lastName,
          };
          await reviewerSuggestions.addReviewer(true, fieldMappings);
        }
      });

      await test.step('Add non-preferred reviewers', async () => {
        for (const reviewer of nonPreferredReviewers) {
          const fieldMappings: AuthorFieldMapping = {
            Email: reviewer.email,
            'First or Given Name': reviewer.firstName,
            'Last or Family Name': reviewer.lastName,
          };
          await reviewerSuggestions.addReviewer(false, fieldMappings);
        }
      });

      await test.step('Verify preferred reviewers appear in preferred section only', async () => {
        const preferredList = await reviewerSuggestions.getReviewerList(true);
        preferredReviewers.forEach((reviewer, index) => {
          expect(preferredList[index]).toContain(reviewer.fullName);
        });
        expect(preferredList).toHaveLength(preferredReviewers.length);
      });

      await test.step('Verify non-preferred reviewers appear in non-preferred section only', async () => {
        const nonPreferredList =
          await reviewerSuggestions.getReviewerList(false);
        nonPreferredReviewers.forEach((reviewer, index) => {
          expect(nonPreferredList[index]).toContain(reviewer.fullName);
        });
        expect(nonPreferredList).toHaveLength(nonPreferredReviewers.length);
      });
    },
  );
});

/**
 * Behaviours of a single reviewer form — validation, the email lookup, editing
 * and deleting. Mapped live on ACS ES / Article (2026-11-25); every message
 * asserted here was read off the real form.
 *
 * Separate describe, and deliberately NOT serial: each test navigates to a
 * fresh draft, so one failing case must not skip the eleven behind it.
 */
test.describe('Sections - Reviewer Suggestions - form behaviour', () => {
  /** Blur on the Email field asks this endpoint who owns the address. */
  const EMAIL_LOOKUP_ENDPOINT = 'users/search/email';

  const PREFERRED = true;
  const NON_PREFERRED = false;

  const { EMAIL, FIRST_NAME, LAST_NAME, REASON } = ReviewerSuggestions.FIELDS;

  /** A reviewer nobody else in the suite will have added. */
  const newReviewer = () => {
    const firstName = generateRandomFirstName();
    const lastName = generateRandomLastName();
    return {
      [EMAIL]: generateRandomEmail(),
      [FIRST_NAME]: firstName,
      [LAST_NAME]: lastName,
      fullName: `${firstName} ${lastName}`,
    };
  };

  test.beforeEach(async ({ pageManager }) => {
    // Account 1's draft saves have been 403ing on and off; the toast that
    // raises is an aria-modal overlay that swallows the next click anywhere on
    // the page. Dismiss it as it appears rather than burning a 150s timeout.
    await pageManager.home.dismissDraftSaveErrorWhenShown();
    await pageManager.home.navigateTo(JOURNAL_PATHS.ACS_ES);
    await pageManager.manuscriptManager.manuscriptType.waitForReady();
    await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
      ManuscriptTypeEnum.ARTICLE,
    );
  });

  test(
    'should require an email and both names before a reviewer can be saved',
    trace('TC_129', { suite: 'sections', kind: 'negative', priority: 'high' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;

      await reviewerSuggestions.clickAddReviewer(PREFERRED);
      await reviewerSuggestions.clickSaveReviewerButton(PREFERRED);

      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          EMAIL,
          'Enter a valid email',
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          FIRST_NAME,
          'Enter First or Given Name',
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          LAST_NAME,
          'Enter Last or Family Name',
        ),
      ).toBeVisible();

      await test.step('The form stays open, so no reviewer was added', async () => {
        await expect(reviewerSuggestions.getOpenForm(PREFERRED)).toBeVisible();
        await expect(
          reviewerSuggestions.getSavedReviewers(PREFERRED),
        ).toHaveCount(0);
      });
    },
  );

  test(
    'should reject an email that is not a valid address',
    trace('TC_130', {
      suite: 'sections',
      kind: 'negative',
      priority: 'medium',
    }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();

      await reviewerSuggestions.clickAddReviewer(PREFERRED);
      await reviewerSuggestions.saveOpenForm(PREFERRED, {
        [EMAIL]: 'not-an-email',
        [FIRST_NAME]: reviewer[FIRST_NAME],
        [LAST_NAME]: reviewer[LAST_NAME],
      });

      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          EMAIL,
          'Enter a valid email',
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(PREFERRED),
      ).toHaveCount(0);
    },
  );

  test(
    'should reject a name that contains special characters',
    trace('TC_131', {
      suite: 'sections',
      kind: 'negative',
      priority: 'medium',
    }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const specialCharacters =
        /^Name cannot include special characters\. If this reviewer only has one name/;

      await reviewerSuggestions.clickAddReviewer(PREFERRED);
      await reviewerSuggestions.saveOpenForm(PREFERRED, {
        [EMAIL]: generateRandomEmail(),
        [FIRST_NAME]: 'John3!',
        // A hyphen is legal, so only the first name is at fault — which is what
        // proves the rule is about the characters and not about the field simply
        // being filled. (An apostrophe is legal too, but a literal one here would
        // force double quotes and the lint rule bans them.)
        [LAST_NAME]: 'Brien-Smith',
      });

      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          FIRST_NAME,
          specialCharacters,
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          LAST_NAME,
          specialCharacters,
        ),
      ).toBeHidden();
    },
  );

  test(
    'should auto-fill the reviewer name from a known email',
    trace('TC_132', {
      suite: 'sections',
      kind: 'positive',
      priority: 'medium',
    }),
    async ({ pageManager }) => {
      const page = pageManager.getPage();
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;

      // No single address can be trusted to stay resolvable:
      //   - a hardcoded stranger's profile stopped resolving within a day, and
      //     the lookup answering 200 `null` reads on the form as "nothing
      //     happened", which the test then blamed on the app;
      //   - deriving it from a pool account does NOT fix that — measured
      //     2026-12-09, no `<acsId>@chronoshub-qa.invalid` address resolves at
      //     all, the suite's own accounts included, so they are not in the
      //     directory this lookup searches;
      //   - the signed-in user's OWN address is filled from state the page
      //     already holds, with no request at all, so it exercises a different
      //     path from the one this case is about.
      // So try the suite's author fixtures in turn and use the first that still
      // resolves. One address rotting then costs a retry, not a red suite.
      const candidates = [
        SUBMITTING_AGENT.info.email,
        CORRESPONDING_AUTHOR.info.email,
        AUTHORS[0].info.email,
        qaEmailFor(ingestion_account.acsID),
      ];

      await reviewerSuggestions.clickAddReviewer(PREFERRED);

      await test.step('Type a name the lookup is expected to replace', async () => {
        await reviewerSuggestions.fillOpenFormField(
          PREFERRED,
          FIRST_NAME,
          'Typed',
        );
        await reviewerSuggestions.fillOpenFormField(
          PREFERRED,
          LAST_NAME,
          'ByHand',
        );
      });

      let profile: { firstName: string; lastName: string } | null = null;
      const tried: string[] = [];

      for (const email of candidates) {
        // Arm the wait BEFORE the blur that triggers it. The response is both
        // the gate and the source of the expected values — asserting a name
        // this test hardcoded would be asserting who that address belongs to,
        // which is not what the form promises.
        const lookup = page.waitForResponse(
          (response) =>
            response.url().includes(EMAIL_LOOKUP_ENDPOINT) &&
            response.url().includes(encodeURIComponent(email)),
          { timeout: TIMEOUTS.API_RESPONSE },
        );

        await reviewerSuggestions.fillOpenFormField(PREFERRED, EMAIL, email);
        // The lookup fires on blur, so the email field has to lose focus first.
        await page.keyboard.press('Tab');

        profile = await (await lookup).json();
        tried.push(email);
        if (profile) break;
      }

      expect(
        profile,
        'None of these addresses resolves to a profile any more, so there is ' +
          `nothing for the form to fill: ${tried.join(', ')}. That is a ` +
          'fixture-provisioning problem, not an app defect — point one of the ' +
          'author fixtures at an address the directory still knows.',
      ).not.toBeNull();
      const found = profile!;

      await expect(
        reviewerSuggestions.getOpenFormInput(PREFERRED, FIRST_NAME),
      ).toHaveValue(found.firstName);
      await expect(
        reviewerSuggestions.getOpenFormInput(PREFERRED, LAST_NAME),
      ).toHaveValue(found.lastName);
    },
  );

  test(
    'should reject an email already used in the same reviewer list',
    trace('TC_133', { suite: 'sections', kind: 'negative', priority: 'high' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();

      await reviewerSuggestions.addReviewer(PREFERRED, {
        Email: reviewer[EMAIL],
        'First or Given Name': reviewer[FIRST_NAME],
        'Last or Family Name': reviewer[LAST_NAME],
      });

      await reviewerSuggestions.clickAddReviewer(PREFERRED);
      await reviewerSuggestions.saveOpenForm(PREFERRED, {
        [EMAIL]: reviewer[EMAIL],
        [FIRST_NAME]: generateRandomFirstName(),
        [LAST_NAME]: generateRandomLastName(),
      });

      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          EMAIL,
          'Email already in use',
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(PREFERRED),
      ).toHaveCount(1);
    },
  );

  test(
    'should reject an email already used in the other reviewer list',
    trace('TC_134', { suite: 'sections', kind: 'negative', priority: 'high' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();

      await reviewerSuggestions.addReviewer(PREFERRED, {
        Email: reviewer[EMAIL],
        'First or Given Name': reviewer[FIRST_NAME],
        'Last or Family Name': reviewer[LAST_NAME],
      });

      await reviewerSuggestions.clickAddReviewer(NON_PREFERRED);
      await reviewerSuggestions.saveOpenForm(NON_PREFERRED, {
        [EMAIL]: reviewer[EMAIL],
        [FIRST_NAME]: generateRandomFirstName(),
        [LAST_NAME]: generateRandomLastName(),
      });

      // A different message from the same-list case, and it names the list the
      // email is already in.
      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          NON_PREFERRED,
          EMAIL,
          'That email is already used in Preferred Reviewers',
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(NON_PREFERRED),
      ).toHaveCount(0);
    },
  );

  test(
    'should reject an email already used by another reviewer when editing',
    trace('TC_135', { suite: 'sections', kind: 'negative', priority: 'high' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const [first, second] = [newReviewer(), newReviewer()];

      for (const reviewer of [first, second]) {
        await reviewerSuggestions.addReviewer(PREFERRED, {
          Email: reviewer[EMAIL],
          'First or Given Name': reviewer[FIRST_NAME],
          'Last or Family Name': reviewer[LAST_NAME],
        });
      }

      // Uniqueness has to hold on the way IN and on the way back through an edit
      // — adding is the obvious path and editing is the one that gets forgotten.
      await reviewerSuggestions.clickEditSavedReviewer(
        PREFERRED,
        second.fullName,
      );
      await reviewerSuggestions.fillOpenFormField(
        PREFERRED,
        EMAIL,
        first[EMAIL],
      );
      await reviewerSuggestions.clickSaveReviewerButton(PREFERRED);

      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          PREFERRED,
          EMAIL,
          'Email already in use',
        ),
      ).toBeVisible();
      // The form stays open holding the rejected address, and the reviewer that
      // owns it is untouched. Counting SAVED reviewers here would read 1, not 2 —
      // the one being edited is expanded, so it is not a collapsed card.
      await expect(reviewerSuggestions.getOpenForm(PREFERRED)).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewer(PREFERRED, first.fullName),
      ).toBeVisible();
    },
  );

  /**
   * KNOWN DEFECT (found 2026-11-25, reported to dev) — the duplicate-email
   * check is case-SENSITIVE, so `a@b.com` and `A@B.com` are accepted as two
   * reviewers. Email domains are case-insensitive by definition and no mail
   * provider treats the local part as case-sensitive either, so these are one
   * address and the app ends up inviting the same person twice.
   *
   * The check does trim whitespace (a trailing space is caught), so the values
   * ARE normalised before comparison — just not lower-cased.
   *
   * `test.fail()` and not `test.fixme()` on purpose: this keeps the assertion
   * running, so the day ACS fixes it the test reports "Expected to fail, but
   * passed" and someone deletes the modifier. A skip would just go quiet.
   * The short expect timeout matters — a 150s wait here would blow the test
   * budget and `test.fail` does NOT absorb a timeout, only a throw.
   */
  for (const { tc, sameList, where } of [
    { tc: 'TC_136', sameList: true, where: 'the same list' },
    { tc: 'TC_137', sameList: false, where: 'the other list' },
  ]) {
    test(
      `should reject a duplicate email that differs only in capitalisation, in ${where}`,
      trace(tc, { suite: 'sections', kind: 'negative', priority: 'high' }),
      async ({ pageManager }) => {
        // INSIDE the test body on purpose: called at describe level, test.fail()
        // applies to every test in the group, which turns the eleven passing
        // cases above into "Expected to fail, but passed".
        test.fail();

        const reviewerSuggestions =
          pageManager.manuscriptManager.article.reviewerSuggestions;
        const reviewer = newReviewer();
        const shouting = reviewer[EMAIL].toUpperCase();
        const secondList = sameList ? PREFERRED : NON_PREFERRED;

        await reviewerSuggestions.addReviewer(PREFERRED, {
          Email: reviewer[EMAIL],
          'First or Given Name': reviewer[FIRST_NAME],
          'Last or Family Name': reviewer[LAST_NAME],
        });

        await reviewerSuggestions.clickAddReviewer(secondList);
        await reviewerSuggestions.saveOpenForm(secondList, {
          [EMAIL]: shouting,
          [FIRST_NAME]: generateRandomFirstName(),
          [LAST_NAME]: generateRandomLastName(),
        });

        await expect(
          reviewerSuggestions
            .getOpenForm(secondList)
            .locator('.validation__entry'),
        ).toBeVisible({ timeout: 10000 });
      },
    );
  }

  test(
    'should discard a new reviewer when Cancel is clicked',
    trace('TC_138', {
      suite: 'sections',
      kind: 'positive',
      priority: 'medium',
    }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();

      await reviewerSuggestions.clickAddReviewer(PREFERRED);
      await reviewerSuggestions.fillOpenFormField(
        PREFERRED,
        EMAIL,
        reviewer[EMAIL],
      );
      await reviewerSuggestions.fillOpenFormField(
        PREFERRED,
        FIRST_NAME,
        reviewer[FIRST_NAME],
      );
      await reviewerSuggestions.fillOpenFormField(
        PREFERRED,
        LAST_NAME,
        reviewer[LAST_NAME],
      );

      await reviewerSuggestions.clickCancelOpenForm(PREFERRED);

      await expect(reviewerSuggestions.getOpenForm(PREFERRED)).toBeHidden();
      await expect(
        reviewerSuggestions.getSavedReviewers(PREFERRED),
      ).toHaveCount(0);
    },
  );

  test(
    'should update a saved reviewer from the edit form',
    trace('TC_139', { suite: 'sections', kind: 'positive', priority: 'high' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();
      const newLastName = generateRandomLastName();

      await reviewerSuggestions.addReviewer(PREFERRED, {
        Email: reviewer[EMAIL],
        'First or Given Name': reviewer[FIRST_NAME],
        'Last or Family Name': reviewer[LAST_NAME],
      });

      await reviewerSuggestions.clickEditSavedReviewer(
        PREFERRED,
        reviewer.fullName,
      );

      await test.step('The edit form opens on the saved values', async () => {
        await expect(
          reviewerSuggestions.getOpenFormInput(PREFERRED, EMAIL),
        ).toHaveValue(reviewer[EMAIL]);
      });

      // Saving an edit must not trip the duplicate-email check against the
      // reviewer's own record.
      await reviewerSuggestions.fillOpenFormField(
        PREFERRED,
        LAST_NAME,
        newLastName,
      );
      await reviewerSuggestions.clickSaveReviewerButton(PREFERRED);

      await expect(
        reviewerSuggestions.getSavedReviewer(
          PREFERRED,
          `${reviewer[FIRST_NAME]} ${newLastName}`,
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(PREFERRED),
      ).toHaveCount(1);
    },
  );

  test(
    'should remove a saved reviewer when Delete is clicked',
    trace('TC_140', { suite: 'sections', kind: 'positive', priority: 'high' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const [keep, remove] = [newReviewer(), newReviewer()];

      for (const reviewer of [keep, remove]) {
        await reviewerSuggestions.addReviewer(PREFERRED, {
          Email: reviewer[EMAIL],
          'First or Given Name': reviewer[FIRST_NAME],
          'Last or Family Name': reviewer[LAST_NAME],
        });
      }

      // No confirmation modal — the card goes straight away.
      await reviewerSuggestions.clickDeleteSavedReviewer(
        PREFERRED,
        remove.fullName,
      );

      await expect(
        reviewerSuggestions.getSavedReviewer(PREFERRED, remove.fullName),
      ).toBeHidden();
      await expect(
        reviewerSuggestions.getSavedReviewer(PREFERRED, keep.fullName),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(PREFERRED),
      ).toHaveCount(1);
    },
  );

  test(
    'should reject a non-preferred Reason longer than 100 characters',
    trace('TC_141', {
      suite: 'sections',
      kind: 'negative',
      priority: 'medium',
    }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();

      await reviewerSuggestions.clickAddReviewer(NON_PREFERRED);
      await reviewerSuggestions.saveOpenForm(NON_PREFERRED, {
        [EMAIL]: reviewer[EMAIL],
        [FIRST_NAME]: reviewer[FIRST_NAME],
        [LAST_NAME]: reviewer[LAST_NAME],
        [REASON]: 'A'.repeat(101),
      });

      await expect(
        reviewerSuggestions.getOpenFormValidationError(
          NON_PREFERRED,
          REASON,
          'Reason cannot exceed 100 characters',
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(NON_PREFERRED),
      ).toHaveCount(0);
    },
  );

  test(
    'should accept a preferred Reason longer than 100 characters',
    trace('TC_142', { suite: 'sections', kind: 'positive', priority: 'low' }),
    async ({ pageManager }) => {
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const reviewer = newReviewer();

      // The 100-character cap is configured on the non-preferred list only
      // (`maxAllowedReasonCharacterCount` in the journal form API), so the same
      // Reason that is refused above must be accepted here.
      await reviewerSuggestions.clickAddReviewer(PREFERRED);
      await reviewerSuggestions.saveOpenForm(PREFERRED, {
        [EMAIL]: reviewer[EMAIL],
        [FIRST_NAME]: reviewer[FIRST_NAME],
        [LAST_NAME]: reviewer[LAST_NAME],
        [REASON]: 'A'.repeat(101),
      });

      await expect(
        reviewerSuggestions.getSavedReviewer(PREFERRED, reviewer.fullName),
      ).toBeVisible();
      await expect(reviewerSuggestions.getOpenForm(PREFERRED)).toBeHidden();
    },
  );

  test(
    'should keep saved reviewers after the draft is reloaded',
    trace('TC_143', { suite: 'sections', kind: 'positive', priority: 'high' }),
    async ({ pageManager }) => {
      const page = pageManager.getPage();
      const reviewerSuggestions =
        pageManager.manuscriptManager.article.reviewerSuggestions;
      const preferred = newReviewer();
      const nonPreferred = newReviewer();

      await reviewerSuggestions.addReviewer(PREFERRED, {
        Email: preferred[EMAIL],
        'First or Given Name': preferred[FIRST_NAME],
        'Last or Family Name': preferred[LAST_NAME],
      });
      await reviewerSuggestions.addReviewer(NON_PREFERRED, {
        Email: nonPreferred[EMAIL],
        'First or Given Name': nonPreferred[FIRST_NAME],
        'Last or Family Name': nonPreferred[LAST_NAME],
      });

      // The app only puts the draft id in the URL once the draft has been saved,
      // and a plain reload before that lands on an EMPTY new submission form —
      // which reads as "the reviewers were lost" rather than "there was nothing
      // to reload". Wait for the id, then reopen that draft by its own URL.
      await expect(page).toHaveURL(/draft=\d+/);
      await page.goto(page.url(), { waitUntil: 'domcontentloaded' });

      await expect(
        reviewerSuggestions.getSavedReviewer(PREFERRED, preferred.fullName),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewer(
          NON_PREFERRED,
          nonPreferred.fullName,
        ),
      ).toBeVisible();
      await expect(
        reviewerSuggestions.getSavedReviewers(PREFERRED),
      ).toHaveCount(1);
      await expect(
        reviewerSuggestions.getSavedReviewers(NON_PREFERRED),
      ).toHaveCount(1);
    },
  );
});
