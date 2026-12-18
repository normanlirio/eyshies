import { Page, Locator } from '@playwright/test';
import BaseSection from './BaseSection';
import { Editors } from '@/system/fixtures/types/types';

export class EditorPreferences extends BaseSection {
  private static readonly EDITOR_PREF_SELECTORS = {
    editorDropdown: '.vue-select',
    dropdownContainer: '.form-fieldset__item',
    editorOption: '.vue-dropdown-item[role="option"]',
    editor: '[role="editor"]',
    formActions: '.form__actions',
    // Save button rendered next to a specific editor row.
    saveEditorButton: (editor: string) =>
      `[aria-label="Save editor ${editor}"]`,
  } as const;

  private static readonly TEXT = {
    editorPreferencesHeader: 'Editor Preferences',
    preferredEditor: /^Preferred Editors/,
    nonPreferredEditor: /^Non-Preferred Editors/,
    saveBtn: 'Save',
  } as const;

  constructor(page: Page) {
    super(page);
  }

  get editor(): Locator {
    return this.editorPreferencesSection.locator(
      EditorPreferences.EDITOR_PREF_SELECTORS.editor,
    );
  }

  get allAddedEditors() {
    return this.editorPreferencesSection
      .locator(EditorPreferences.EDITOR_PREF_SELECTORS.editor)
      .allInnerTexts();
  }

  // Private base locators
  private get editorPreferencesSection(): Locator {
    return this.page
      .locator(BaseSection.COMMON_SELECTORS.sectionContainer)
      .filter({ hasText: EditorPreferences.TEXT.editorPreferencesHeader });
  }

  // Public locator getters
  getEditorDropdown(isPreferred: boolean): Locator {
    const labelText = isPreferred
      ? EditorPreferences.TEXT.preferredEditor
      : EditorPreferences.TEXT.nonPreferredEditor;

    return this.editorPreferencesSection
      .locator(EditorPreferences.EDITOR_PREF_SELECTORS.dropdownContainer)
      .filter({ hasText: labelText })
      .locator(EditorPreferences.EDITOR_PREF_SELECTORS.editorDropdown);
  }
  async clickEditorDropdown(isPreferred: boolean): Promise<void> {
    this.logger.action(
      `Clicking editor dropdown: ${isPreferred ? 'Preferred' : 'Non-Preferred'}`,
    );
    await this.getEditorDropdown(isPreferred).click();
  }

  /**
   * Matches a dropdown option by the editor it names.
   *
   * An option's accessible name is "<editor> <affiliation>" (e.g. "Ping Xu
   * Harbin Institute of Technology"), so the editor can only ever be matched as
   * a PREFIX — but `getByRole(name:)` given a plain string is a case-insensitive
   * SUBSTRING match, which also matches an editor whose name merely contains the
   * one we asked for. "Ping Xu" therefore resolved to both "Ping Xu Harbin
   * Institute of" and "Hua(ping Xu) Tsinghua University" and failed strict mode.
   * Anchoring to the start fixes it; `\b` stops "Ping Xu" matching a "Ping Xuan".
   *
   * Only one such pair exists in the 244-editor pool today (Ping Xu / Huaping
   * Xu), but the anchor costs nothing and the pool is refreshed from an API.
   *
   * Every run of whitespace becomes `\s+` because an accessible name is
   * whitespace-NORMALIZED and the API's name is not: `AM_EDITORS` carries
   * "Sing Yian  Chew" with two spaces, which the option renders as a single
   * space, so a regex holding the raw spacing can never match it (2026-12-10 —
   * one editor in 53, and only a problem on the runs whose API ordering puts
   * them in the selected slice).
   */
  private static editorOptionName(editorName: string): RegExp {
    const escaped = editorName
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    return new RegExp(`^${escaped}\\b`, 'i');
  }

  async clickEditor(editorName: string): Promise<void> {
    this.logger.action(`Selecting editor: ${editorName}`);
    await this.page
      .getByRole('option', {
        name: EditorPreferences.editorOptionName(editorName),
      })
      .click();
  }

  async saveEditor(editor: string): Promise<void> {
    this.logger.action(`Saving editor: ${editor}`);
    await this.editor
      .last()
      .locator(EditorPreferences.EDITOR_PREF_SELECTORS.saveEditorButton(editor))
      .click();
  }

  async selectEditors(
    editorName: Editors[],
    isPreferred: boolean,
  ): Promise<void> {
    for (const name of editorName) {
      await this.clickEditorDropdown(isPreferred);
      await this.clickEditor(name.full);
      await this.saveEditor(name.full);
    }
  }
}
