import { Locator, Page } from '@playwright/test';
import RoleSelection from './auth/RoleSelection';
import { logger } from '../utils/logger.instance';
import { MY_AUTHOR } from '../fixtures/config/authors';
import { TIMEOUTS } from '../constants/test-timeouts';

/**
 * /app/profile — the signed-in user's profile.
 *
 * Each section is a `form-fieldset` that starts read-only: inputs are present
 * but hidden and values render as `.field-read-only__value`. The icon-only Edit
 * button (`aria-label="Edit"`) swaps it into edit mode.
 *
 * Inputs carry auto-generated numeric ids that change every load, so target
 * fields by label — never by id.
 */
export default class Profile {
  static readonly PATH = '/app/profile';

  private static readonly SELECTORS = {
    fieldSet: 'fieldset.form-fieldset',
    readOnlyItem: '.form-fieldset__item--read-only',
    readOnlyValue: '.field-read-only__value',
  } as const;

  /**
   * The user-management push a profile save fires on its way out — see
   * waitForPropagation. Matched on the path only: the host differs per
   * environment (api-platform-preprod.chronoshub.io on staging).
   */
  private static readonly PROPAGATION_URL =
    /\/core\/usermanagement\/user\/uploaduserdetails/;

  static readonly TEXTS = {
    personal: 'Personal',
    email: 'Email Addresses',
    orcid: 'ORCID iD',
    affiliations: 'Affiliations',
    // Labels without the required asterisk: the edit input reads "First Name*"
    // and the read-only line reads "First Name", so a substring match fits both.
    firstName: 'First Name',
    lastName: 'Last Name',
  } as const;

  private static readonly BUTTONS = {
    edit: 'Edit',
    save: 'Save',
    cancel: 'Cancel',
    // An account whose profile has never been completed renders the whole page
    // as ONE form with a single page-level commit, instead of a Save per
    // fieldset — the same "Update Profile" control the first-sign-in
    // affiliation prompt uses (2026-11-21).
    updateProfile: 'Update Profile',
  } as const;

  private readonly logger = logger;

  private readonly roleSelection: RoleSelection;

  constructor(private page: Page) {
    this.roleSelection = new RoleSelection(page);
  }

  /**
   * Opens /app/profile, clearing the "Select Your Role" screen if a multi-role
   * account is sent there instead — see RoleSelection.gotoAsAuthor.
   */
  async navigate(): Promise<void> {
    await this.roleSelection.gotoAsAuthor(Profile.PATH);
  }

  getFieldSet(section: string): Locator {
    return this.page
      .locator(Profile.SELECTORS.fieldSet)
      .filter({ hasText: section });
  }

  /** The editable input for a field in the Personal section (edit mode only). */
  getPersonalInput(field: string): Locator {
    return this.getFieldSet(Profile.TEXTS.personal).getByLabel(field);
  }

  /** The saved value shown for a field in the Personal section (read-only mode). */
  getPersonalValue(field: string): Locator {
    return this.getFieldSet(Profile.TEXTS.personal)
      .locator(Profile.SELECTORS.readOnlyItem)
      .filter({ hasText: field })
      .locator(Profile.SELECTORS.readOnlyValue);
  }

  async clickEditButtonOf(section: string): Promise<void> {
    this.logger.action(`Opening the ${section} section for editing`);
    await this.getFieldSet(section)
      .getByRole('button', { name: Profile.BUTTONS.edit })
      .click();
  }

  async setFirstName(name: string = MY_AUTHOR.firstName): Promise<void> {
    this.logger.action(`Setting first name to "${name}"`);
    await this.getPersonalInput(Profile.TEXTS.firstName).fill(name);
  }

  async setLastName(name: string = MY_AUTHOR.lastName): Promise<void> {
    this.logger.action(`Setting last name to "${name}"`);
    await this.getPersonalInput(Profile.TEXTS.lastName).fill(name);
  }

  /** Save is scoped to its own section — each open fieldset renders its own. */
  async clickSaveButton(
    section: string = Profile.TEXTS.personal,
  ): Promise<void> {
    this.logger.action(`Saving the ${section} section`);
    await this.getFieldSet(section)
      .getByRole('button', { name: Profile.BUTTONS.save })
      .click();
  }

  /**
   * True when the Personal section is showing its edit form rather than saved
   * values.
   *
   * An account that has never had a name set opens STRAIGHT into edit mode —
   * there is nothing to render read-only, so neither the Edit button nor
   * `.field-read-only__value` exists. Measured on wf_261203_500653
   * (2026-12-08), where the sweep timed out reading a read-only value on a
   * profile page that was plainly on screen.
   *
   * Bounded `waitFor` rather than `isVisible()`: the latter does not wait, and
   * every use of it in a conditional in this suite has turned out to be a bug
   * (2026-10-28, 2026-11-11, 2026-11-11).
   */
  async isPersonalInEditMode(): Promise<boolean> {
    const input = this.getPersonalInput(Profile.TEXTS.firstName);
    const readOnly = this.getPersonalValue(Profile.TEXTS.firstName);

    // Wait for EITHER state before deciding, rather than probing one of them
    // for a fixed window. A short probe answers "not edit mode" for a section
    // that simply has not rendered yet, and the caller then reads a read-only
    // value that is equally absent — which is how wf_261203_500653 timed out
    // twice on a profile page that was on screen (2026-12-08).
    //
    // Raced as two independent waits, NOT `input.or(readOnly).first()`:
    // `.first()` is first in DOM ORDER, not first to appear, and this section
    // keeps its inputs in the DOM *hidden* while read-only — so the `.or()`
    // form resolves to the hidden input and waits for a visibility that never
    // comes, with the read-only value plainly on screen.
    return Profile.raceVisible(input, readOnly);
  }

  /**
   * Resolves true when `ifVisible` becomes visible first, false when
   * `elseVisible` does. Losers are swallowed: once the race is settled the
   * other branch is irrelevant, and an unawaited Playwright wait rejects when
   * the test ends.
   */
  private static async raceVisible(
    ifVisible: Locator,
    elseVisible: Locator,
    timeout: number = TIMEOUTS.SECTION_VISIBILITY,
  ): Promise<boolean> {
    const first = ifVisible
      .waitFor({ state: 'visible', timeout })
      .then(() => true);
    const second = elseVisible
      .waitFor({ state: 'visible', timeout })
      .then(() => false);

    try {
      return await Promise.race([first, second]);
    } finally {
      void first.catch(() => {});
      void second.catch(() => {});
    }
  }

  /** The name currently in the Personal section, in whichever mode it is in. */
  async readPersonalName(): Promise<{ firstName: string; lastName: string }> {
    if (await this.isPersonalInEditMode()) {
      return {
        firstName: (
          await this.getPersonalInput(Profile.TEXTS.firstName).inputValue()
        ).trim(),
        lastName: (
          await this.getPersonalInput(Profile.TEXTS.lastName).inputValue()
        ).trim(),
      };
    }

    return {
      firstName: (
        await this.getPersonalValue(Profile.TEXTS.firstName).innerText()
      ).trim(),
      lastName: (
        await this.getPersonalValue(Profile.TEXTS.lastName).innerText()
      ).trim(),
    };
  }

  /**
   * Changes first + last name in the Personal section and saves.
   *
   * Opens the section for editing only if it is not already open — see
   * isPersonalInEditMode — and does not return until the save has actually
   * landed, i.e. the section has gone back to read-only. Clicking Save and
   * returning is not the same as the save succeeding: on 2026-12-08 the sweep
   * reported a rename for in_261203_890847, and the verification then read the
   * OLD name back 288 times over 150s. Closing on the artefact the action
   * produces rather than on the click is the 2026-10-19 manuscript-checker
   * lesson.
   */
  async changeName(firstName: string, lastName: string): Promise<void> {
    if (!(await this.isPersonalInEditMode())) {
      await this.clickEditButtonOf(Profile.TEXTS.personal);
    }

    await this.setFirstName(firstName);
    await this.setLastName(lastName);

    // Armed BEFORE the click, not after: the propagation call can land while
    // a listener registered afterwards is still being set up.
    const propagated = this.waitForPropagation();

    const usedSectionSave = await this.submitPersonal();

    // Only the per-section Save returns the fieldset to read-only, so only
    // that path can be confirmed this way. On the whole-page form the sweep's
    // own re-read is the check, and it gives a better message than anything
    // this method could say.
    if (usedSectionSave) {
      const saved = await this.getPersonalValue(Profile.TEXTS.firstName)
        .waitFor({ state: 'visible', timeout: TIMEOUTS.SECTION_VISIBILITY })
        .then(() => true)
        .catch(() => false);

      if (!saved) {
        throw new Error(
          'The Personal section did not return to read-only after saving ' +
            `"${firstName} ${lastName}" — the save did not land. The page is ` +
            'still showing the edit form.',
        );
      }
    }

    // Last, and on BOTH form shapes: returning here is what tells the caller
    // the session can be torn down.
    await propagated;
  }

  /**
   * Waits for the user-management push that a profile save fires on its way
   * out, so the caller does not tear the session down mid-flight.
   *
   * A name change is TWO calls, and only the first is what returns the
   * fieldset to read-only:
   *
   *   POST /handlers/api/platform/acs/users/<id>/update  -> 200, the app's record
   *   PUT  /core/usermanagement/user/uploaduserdetails   -> 204, the identity store
   *
   * The PUT is issued ~2s AFTER the POST and takes ~2.3s more, so the page
   * reads "saved" while the propagation is still in flight. Measured against
   * in_261202_193900 on 2026-12-10: the profile-names sweep saves, clears
   * cookies and signs in again within ~16s, and reads the OLD name back —
   * while the same edit made by hand and left alone for ten seconds survived
   * two fresh sign-ins. Same shape as the 2026-10-19 manuscript-checker
   * lesson, one layer further out: the artefact the UI produces is not the
   * artefact the next session reads.
   *
   * Non-fatal on timeout. This is a settle, not an assertion — a caller that
   * depends on the rename verifies it by signing in again, which says far
   * more than a missing network call would.
   */
  private async waitForPropagation(): Promise<void> {
    await this.page
      .waitForResponse(
        (response) => Profile.PROPAGATION_URL.test(response.url()),
        { timeout: TIMEOUTS.API_RESPONSE },
      )
      .then((response) => {
        this.logger.action(
          `Profile propagated to user management (${response.status()})`,
        );
      })
      .catch(() => {
        this.logger.warn(
          'The profile save did not fire its user-management push within ' +
            `${TIMEOUTS.API_RESPONSE / 1000}s — the edit may not survive the ` +
            'next sign-in.',
        );
      });
  }

  /**
   * Commits the Personal section, whichever form shape the account renders.
   *
   * Returns true when the per-section Save was used, false for the page-level
   * "Update Profile" — the caller needs to know, because only the former
   * flips the fieldset back to read-only.
   */
  private async submitPersonal(): Promise<boolean> {
    const sectionSave = this.getFieldSet(Profile.TEXTS.personal).getByRole(
      'button',
      { name: Profile.BUTTONS.save },
    );
    const pageSave = this.page.getByRole('button', {
      name: Profile.BUTTONS.updateProfile,
    });

    // Raced, not `.or().first()` — same DOM-order trap as isPersonalInEditMode.
    const hasSectionSave = await Profile.raceVisible(sectionSave, pageSave);

    this.logger.action(
      hasSectionSave
        ? 'Saving the Personal section'
        : 'Committing the whole profile form (Update Profile)',
    );
    await (hasSectionSave ? sectionSave : pageSave).click();

    return hasSectionSave;
  }
}
