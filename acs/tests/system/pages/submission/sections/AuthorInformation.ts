import { BaseSection } from './BaseSection';
import { AuthorInfoRowsActions } from '@/system/fixtures/types/enums';
import { FormFieldInteraction } from '../../interfaces/FormFieldInteraction';
import { AffiliationManageable } from '../../interfaces/AffiliationManageable';
import { MscAuthor } from '@/system/fixtures/types/types';
import { MSC_AUTHORS } from '@/system/fixtures/specfile-testdata/acs-es';
import Affiliations, { CapturedAffiliation } from '../../Affiliations';
import { ORG_WARSAW } from '@/system/fixtures/config/organization';
import { setTimeout } from 'timers';
import { Locator, Page } from '@playwright/test';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

export default class AuthorInformation
  extends BaseSection
  implements FormFieldInteraction, AffiliationManageable
{
  private static readonly AUTHOR_INFO_SELECTORS = {
    authorInfoActions: '.form__actions',
    authorForm: '.form-entity[role="author"]',
    addAuthorOptions: '.author-form__actions',
    addAffiliation: '.affiliation-form__list',
    authorFormContainer: '.author-form',
    authorCardDetails: '.form-entity__header__details',
    formField: '.form__field',
    // Scoped to the author row's own header actions — an expanded row (e.g.
    // right after an edit) also renders an affiliation card with its own
    // Trash/NotePencil-styled delete/edit buttons, which an unscoped selector
    // would also match.
    authorRowTrashIcon:
      '.form-entity__header__actions button:has(.icon-container[style*="Trash.svg"])',
    authorRowEditIcon:
      '.form-entity__header__actions button:has(.icon-container[style*="NotePencil.svg"])',
    affiliationItem: '.affiliation',
    // The role checkboxes are Reka UI buttons, not inputs (2026-12-04) — the
    // old `.checkbox[label-by=...] input` matched nothing. The aria-label is
    // the only handle that names which role the box is for.
    correspondingAuthorCheckbox:
      'button[role="checkbox"][aria-label="Corresponding Author"]',
  } as const;

  private static readonly VALIDATION_SELECTORS = {
    fieldError: 'ul.validation--error li.validation__entry',
    affiliationError: 'ul.validation--user-affs li.validation__entry',
    sectionError: 'ul.validation--section li.validation__entry',
  } as const;

  private static readonly TEXT = {
    newAuthor: 'New Author',
    deleteBtn: 'Delete',
    saveBtn: 'Save',
    addBtn: 'Add',
    authorInfoHeader: 'Author information',
    addMeAsAuthorBtn: ' Add Me as Author ',
    addAuthor: ' Add Author ',
    addAffiliation: ' Add Affiliation ',
    correspondingAuthor: 'Corresponding Author',
  } as const;

  private readonly affiliations: Affiliations;

  constructor(page: Page) {
    super(page);
    this.affiliations = new Affiliations(page);
  }

  private get authorInfoSection(): Locator {
    return this.page
      .locator(BaseSection.COMMON_SELECTORS.sectionContainer)
      .filter({ hasText: AuthorInformation.TEXT.authorInfoHeader });
  }

  get actionsSection(): Locator {
    return this.authorInfoSection.locator(
      AuthorInformation.AUTHOR_INFO_SELECTORS.authorInfoActions,
    );
  }

  get authorInfoDeleteBtn(): Locator {
    return this.actionsSection.getByRole('button', {
      name: AuthorInformation.TEXT.deleteBtn,
    });
  }

  get authorInfoSaveBtn(): Locator {
    return this.actionsSection.getByRole('button', {
      name: AuthorInformation.TEXT.saveBtn,
    });
  }

  get addMeAsAuthorBtn(): Locator {
    return this.getAddAuthorOptions().getByText(
      AuthorInformation.TEXT.addMeAsAuthorBtn,
    );
  }

  get addAuthorBtn(): Locator {
    return this.getAddAuthorOptions().getByText(
      AuthorInformation.TEXT.addAuthor,
    );
  }

  get affiliationItem(): Locator {
    return this.page.locator(
      AuthorInformation.AUTHOR_INFO_SELECTORS.affiliationItem,
    );
  }

  /**
   * returns each row of elements from author information section
   */
  get formField(): Locator {
    return this.page.locator(AuthorInformation.AUTHOR_INFO_SELECTORS.formField);
  }

  getAuthorInputFields(field: string, options?: { authorName?: string }) {
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    return this.getAuthorForm({ authorName: authorName })
      .locator(this.formField)
      .filter({ hasText: field })
      .locator(BaseSection.HTML_TAGS.input);
  }

  // A field read from the sole open author form, with no name filter: a
  // pre-filled form is headed by the user's own name, not "New Author", so it
  // can't be scoped by heading. Only valid with exactly one form on the page.
  getOpenAuthorInputField(field: string): Locator {
    return this.page
      .locator(AuthorInformation.AUTHOR_INFO_SELECTORS.authorForm)
      .first()
      .locator(this.formField)
      .filter({ hasText: field })
      .locator(BaseSection.HTML_TAGS.input);
  }

  getAddAuthorOptions(): Locator {
    return this.authorInfoSection.locator(
      AuthorInformation.AUTHOR_INFO_SELECTORS.addAuthorOptions,
    );
  }

  // Clears current author state so callers can build their own list. Extraction
  // now runs on every upload, so the page may hold populated author cards rather
  // than one blank "New Author" row — fall back to deleting each card.
  async clickAuthorInfoDeleteBtn() {
    this.logger.action('Clicking author info delete button');

    const defaultRowPresent = await this.authorInfoDeleteBtn
      .waitFor({ state: 'visible', timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .then(() => true)
      .catch(() => false);

    if (defaultRowPresent) {
      await this.authorInfoDeleteBtn.click();
      return;
    }

    this.logger.action('No default author row found — clearing extracted author cards instead');
    const authorForms = this.page.locator(AuthorInformation.AUTHOR_INFO_SELECTORS.authorForm);
    const maxAuthors = 10;
    // Delete cards one at a time, but STOP as soon as an attempt doesn't reduce
    // the count. The platform won't remove the sole/corresponding author, so a
    // naive "loop until count is 0" spins on that last card and each
    // waitFor('detached') burns its full timeout — that hung the whole test to
    // 150s. Bounding the click + detach waits and breaking on no-progress keeps
    // this fast and hang-proof; a remaining valid author is fine for callers
    // that add their own on top.
    for (let i = 0; i < maxAuthors; i++) {
      const before = await authorForms.count();
      if (before === 0) break;
      const firstAuthor = authorForms.first();
      await firstAuthor.hover().catch(() => {});
      await firstAuthor
        .locator(AuthorInformation.AUTHOR_INFO_SELECTORS.authorRowTrashIcon)
        .click({ timeout: TIMEOUTS.ELEMENT_VISIBLE })
        .catch(() => {});
      await firstAuthor
        .waitFor({ state: 'detached', timeout: TIMEOUTS.ELEMENT_VISIBLE })
        .catch(() => {});
      if ((await authorForms.count()) >= before) break; // couldn't delete further
    }
  }

  async clickAddAuthorBtn() {
    this.logger.action('Clicking Add Author button');
    await this.addAuthorBtn.click();
  }

  async clickAddMeAsAuthorBtn() {
    this.logger.action('Clicking add me as author button');
    await this.addMeAsAuthorBtn.click();
  }

  async clickAuthorRole(options?: { authorName?: string; role?: string }) {
    const { authorName = AuthorInformation.TEXT.newAuthor, role = 'Author' } =
      options ?? {};
    this.logger.action(
      `Clicking author role for author: ${authorName}, role is : ${role}`,
    );
    const authorForm = this.getAuthorForm({ authorName: authorName });
    await authorForm.getByText(role, { exact: true }).click();
    this.logger.action(
      `Successfully clicked role: ${role} for author: ${authorName}`,
    );
  }

  async clickAddAffiliationBtn() {
    await this.formField
      .filter({
        hasText: AuthorInformation.TEXT.addAffiliation,
      })
      .getByRole('button', { name: AuthorInformation.TEXT.addAffiliation })
      .click();
  }

  async clickActionButton(action: string = 'Save') {
    this.logger.action('Clicking save author info button');
    const btnAction =
      action === AuthorInformation.TEXT.saveBtn
        ? this.authorInfoSaveBtn
        : this.authorInfoDeleteBtn;
    await btnAction.click();
  }

  async ensureAuthors(authorToDelete: string, fallbackAuthors: MscAuthor[]): Promise<void> {
    const authorRow = this.getAuthorForm({ authorName: authorToDelete });
    const exists = await authorRow
      .waitFor({ state: 'visible', timeout: 30000 })
      .then(() => true)
      .catch(() => false);

    if (exists) {
      await authorRow.hover();
      const deleteBtn = authorRow.locator(AuthorInformation.AUTHOR_INFO_SELECTORS.authorRowTrashIcon);
      await deleteBtn.waitFor({ state: 'visible', timeout: 5000 });
      await deleteBtn.click();
    } else {
      this.logger.action(`Author "${authorToDelete}" not found — adding authors manually`);
      await this.addAuthors(fallbackAuthors);
    }
  }

  /**
   * Minimal-submission author setup: exactly one corresponding author.
   *
   * The role must be set explicitly — the first author added defaults to plain
   * "Author".
   */
  async ensureCorrespondingAuthorOnly(
    authors: MscAuthor[] = MSC_AUTHORS,
  ): Promise<void> {
    const corresponding = authors.find((author) => author.isCorresponding);
    if (!corresponding) {
      throw new Error(
        'ensureCorrespondingAuthorOnly: no corresponding author found in the provided list',
      );
    }

    this.logger.action(
      `Setting up minimal author set — corresponding author only: ${corresponding.fullName}`,
    );

    await this.clickAuthorInfoDeleteBtn();
    await this.clickAddAuthorBtn();
    await this.clickAuthorRole({
      role: AuthorInformation.TEXT.correspondingAuthor,
    });
    await this.fillFormField('First or Given Name', corresponding.firstName);
    await this.fillFormField('Last or Family Name', corresponding.lastName);
    await this.fillFormField('Email', corresponding.email);
    await this.clickAddAffiliationBtn();
    await this.affiliations.fillAffiliationWithOrganization(
      ORG_WARSAW[0].affiliate[0],
    );
    await this.affiliations.clickAffiliationFormActionBtn();
    await this.clickActionButton();
    await this.getAuthorCard(
      `${corresponding.firstName} ${corresponding.lastName}`,
    ).waitFor({ state: 'visible', timeout: 15000 });
  }

  /**
   * Builds a single corresponding author carrying SEVERAL affiliations, and
   * returns what the organization directory auto-filled for each of them.
   *
   * Affiliations are not extracted from the manuscript file, so they are the one
   * part of an author the submitter always types in by hand — which is exactly
   * what the affiliation → XML round-trip suite needs to compare against the
   * generated XML. Everything else mirrors
   * {@link ensureCorrespondingAuthorOnly}.
   *
   * @param author - the author to create
   * @param organizations - organization names to add, in order
   */
  async addCorrespondingAuthorWithAffiliations(
    author: MscAuthor,
    organizations: string[],
  ): Promise<CapturedAffiliation[]> {
    this.logger.action(
      `Adding corresponding author ${author.fullName} with affiliations: ${organizations.join(', ')}`,
    );

    // Every step here is a click, and each draft save in between can raise the
    // automation-only 403 "Something went wrong while trying to save your data"
    // toast, which is an `aria-modal` overlay that swallows the next click
    // (seen live as `user-feedback--danger … intercepts pointer events`). Clear
    // it before each one rather than letting a click burn its whole timeout.
    await this.affiliations.dismissFeedbackToastIfPresent();
    await this.clickAuthorInfoDeleteBtn();
    await this.clickAddAuthorBtn();
    await this.clickAuthorRole({
      role: AuthorInformation.TEXT.correspondingAuthor,
    });
    await this.fillFormField('First or Given Name', author.firstName);
    await this.fillFormField('Last or Family Name', author.lastName);
    await this.fillFormField('Email', author.email);

    const captured: CapturedAffiliation[] = [];
    for (const organization of organizations) {
      await this.affiliations.dismissFeedbackToastIfPresent();
      await this.clickAddAffiliationBtn();
      captured.push(
        await this.affiliations.addAffiliationAndCapture(organization),
      );
    }

    await this.affiliations.dismissFeedbackToastIfPresent();
    await this.clickActionButton();
    await this.getAuthorCard(`${author.firstName} ${author.lastName}`).waitFor({
      state: 'visible',
      timeout: 15000,
    });

    return captured;
  }

  async authorRowAction(authorName: string, action: AuthorInfoRowsActions) {
    const isDelete =
      action === AuthorInfoRowsActions.DELETE
        ? AuthorInformation.AUTHOR_INFO_SELECTORS.authorRowTrashIcon
        : AuthorInformation.AUTHOR_INFO_SELECTORS.authorRowEditIcon;
    this.logger.action(`Doing an action to author: ${authorName} ${action}`);
    const authorRow = this.getAuthorForm({ authorName: authorName });
    const exists = await authorRow
      .waitFor({ state: 'visible', timeout: 30000 })
      .then(() => true)
      .catch(() => false);
    if (!exists) {
      this.logger.action(`Author row for "${authorName}" not found — skipping`);
      return;
    }
    await authorRow.hover();
    const deleteBtn = authorRow.locator(isDelete);
    await deleteBtn.waitFor({ state: 'visible', timeout: 5000 });
    await deleteBtn.click();
  }

  async fillFormField(
    field: string,
    value: string,
    options?: { authorName?: string },
  ): Promise<void> {
    this.logger.action(`Typing to ${field} field`);
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    const fieldLocator = this.getFormFieldLocator(field, { authorName });
    await this.waitForVisibility(fieldLocator, true);
    await fieldLocator.fill(value);
    await fieldLocator.waitFor({
      state: 'attached',
      timeout: 5000,
    });
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  getFormFieldLocator(
    field: string,
    options?: { authorName?: string },
  ): Locator {
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    return this.getAuthorInputFields(field, { authorName });
  }

  /**
   * Fill a field by input id suffix rather than label.
   *
   * Needed while a validation error is visible whose text names other fields —
   * the "Name cannot include special characters" copy names BOTH name fields, so
   * the label-based fillFormField goes strict-mode ambiguous.
   */
  async fillFormFieldByInput(
    inputIdSuffix: string,
    value: string,
    options?: { authorName?: string },
  ): Promise<void> {
    this.logger.action(`Typing to input *-${inputIdSuffix}`);
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    const input = this.getAuthorForm({ authorName }).locator(
      `input[id$="-${inputIdSuffix}"]`,
    );
    await this.waitForVisibility(input, true);
    await input.fill(value);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  // Getters
  getAuthorForm(options?: { authorName?: string }): Locator {
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    this.logger.action(`Getting author form locator ${authorName}`);
    return this.page
      .locator(AuthorInformation.AUTHOR_INFO_SELECTORS.authorForm)
      .filter({ hasText: authorName });
  }

  getAuthorCard(authorName: string) {
    this.logger.action(
      `Getting author card under author information for ${authorName}`,
    );
    return this.getAuthorForm({ authorName: authorName }).locator(
      AuthorInformation.AUTHOR_INFO_SELECTORS.authorCardDetails,
    );
  }

  /**
   * The Corresponding Author checkbox. The platform disables it on every other
   * form once one author holds the role.
   */
  getCorrespondingAuthorCheckbox(options?: { authorName?: string }): Locator {
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    return this.getAuthorForm({ authorName }).locator(
      AuthorInformation.AUTHOR_INFO_SELECTORS.correspondingAuthorCheckbox,
    );
  }

  getFieldValidationError(
    fieldLabel: string,
    options?: { authorName?: string },
  ): Locator {
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    return this.getAuthorForm({ authorName })
      .locator(AuthorInformation.AUTHOR_INFO_SELECTORS.formField)
      .filter({ hasText: fieldLabel })
      .locator(AuthorInformation.VALIDATION_SELECTORS.fieldError);
  }

  /**
   * Validation errors scoped by input id suffix rather than label — same
   * strict-mode reason as fillFormFieldByInput above.
   */
  getFieldValidationErrorByInput(
    inputIdSuffix: string,
    options?: { authorName?: string },
  ): Locator {
    const { authorName = AuthorInformation.TEXT.newAuthor } = options ?? {};
    return this.getAuthorForm({ authorName })
      .locator(AuthorInformation.AUTHOR_INFO_SELECTORS.formField, {
        has: this.page.locator(`input[id$="-${inputIdSuffix}"]`),
      })
      .locator(AuthorInformation.VALIDATION_SELECTORS.fieldError);
  }

  get affiliationValidationError(): Locator {
    return this.getAuthorForm().locator(
      AuthorInformation.VALIDATION_SELECTORS.affiliationError,
    );
  }

  /**
   * The section-level "at least one Corresponding Author" validation. Scoped to
   * the whole section — that's where the platform renders it.
   */
  get correspondingAuthorRequiredError(): Locator {
    return this.authorInfoSection.locator(
      AuthorInformation.VALIDATION_SELECTORS.sectionError,
    );
  }

  async addAuthors(mscInfo: MscAuthor[] = MSC_AUTHORS) {
    await this.clickAuthorInfoDeleteBtn();
    let idx = 0;
    for (const author of mscInfo) {
      await this.clickAddAuthorBtn();
      if (idx != 0) {
        await this.clickAuthorRole({
          role: author.isCorresponding
            ? AuthorInformation.TEXT.correspondingAuthor
            : 'Author',
        });
      }
      await this.fillFormField('First or Given Name', author.firstName);
      await this.fillFormField('Last or Family Name', author.lastName);
      await this.fillFormField('Email', author.email);
      await this.clickAddAffiliationBtn();
      await this.affiliations.fillAffiliationWithOrganization(
        ORG_WARSAW[0].affiliate[idx],
      );
      await this.affiliations.clickAffiliationFormActionBtn();
      await this.clickActionButton();
      await this.getAuthorCard(`${author.firstName} ${author.lastName}`).waitFor({
        state: 'visible',
        timeout: 15000,
      });
      idx++;
    }
  }

  async addSAasCorrespondingAuthor() {
    await this.clickAuthorInfoDeleteBtn();
    await this.clickAddMeAsAuthorBtn();
    await this.clickAuthorRole({
      authorName: 'Automation QA',
      role: AuthorInformation.TEXT.correspondingAuthor,
    });
    await this.clickActionButton();
  }
}
