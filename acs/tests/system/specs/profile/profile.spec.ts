import { expect } from '@playwright/test';
import { test } from '../../fixtures/types/interfaces';
import Profile from '@/system/pages/Profile';

/**
 * Profile → Personal: change first + last name and save.
 *
 * The account is shared with the rest of the suite (the submission forms and the
 * "Add Me as Author" regression all read this name), so the test restores the
 * original values afterwards — even when the assertions fail.
 */
test.describe('Profile - Personal', () => {
  const NEW_FIRST_NAME = 'Automation Updated';
  const NEW_LAST_NAME = 'QA Updated';

  let originalFirstName: string;
  let originalLastName: string;

  test.beforeEach(async ({ pageManager }) => {
    await pageManager.profile.navigate();
    originalFirstName = await pageManager.profile
      .getPersonalValue(Profile.TEXTS.firstName)
      .innerText();
    originalLastName = await pageManager.profile
      .getPersonalValue(Profile.TEXTS.lastName)
      .innerText();
  });

  test.afterEach(async ({ pageManager }) => {
    await pageManager.profile.navigate();
    await pageManager.profile.changeName(originalFirstName, originalLastName);
    await expect(
      pageManager.profile.getPersonalValue(Profile.TEXTS.firstName),
    ).toHaveText(originalFirstName);
  });

  test('should be able to change the first and last name', async ({
    pageManager,
  }) => {
    await test.step('Change the name in the Personal section', async () => {
      await pageManager.profile.changeName(NEW_FIRST_NAME, NEW_LAST_NAME);
    });

    await test.step('Verify the saved name is shown on the profile', async () => {
      await expect(
        pageManager.profile.getPersonalValue(Profile.TEXTS.firstName),
      ).toHaveText(NEW_FIRST_NAME);
      await expect(
        pageManager.profile.getPersonalValue(Profile.TEXTS.lastName),
      ).toHaveText(NEW_LAST_NAME);
    });

    await test.step('Verify the new name survives a reload', async () => {
      await pageManager.profile.navigate();
      await expect(
        pageManager.profile.getPersonalValue(Profile.TEXTS.firstName),
      ).toHaveText(NEW_FIRST_NAME);
      await expect(
        pageManager.profile.getPersonalValue(Profile.TEXTS.lastName),
      ).toHaveText(NEW_LAST_NAME);
    });
  });
});
