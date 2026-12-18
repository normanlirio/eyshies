import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import { ManuscriptValidator } from '@/system/helpers/ManuscriptValidator';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { ACS_JF_MANUSCRIPT_TYPES, ACS_JF_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/jf-config';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { JOURNAL_CODE } from '@/system/fixtures/config/journal-titles';
import { logger } from '@/system/utils/logger.instance';
import * as journalForms from '@/system/fixtures/data/journal-forms-api.json';
import { FieldTypeAssertion } from '@/system/pages/submission/FieldTypeAssertion';
import {
  ACSTestContext,
  initializeTestContext,
  setupTest,
  teardownTest,
} from '@/system/helpers/journal-setups/ACSTestSetup';
import { API_JF_ID } from '@/system/fixtures/journal-config/api-endpoints';

const SKIP_REASON = `Journal form data unavailable for ${API_JF_ID} — API may have failed to fetch`;

test.describe('ACS JF - Manuscript Validation Tests', () => {
  let context: ACSTestContext;
  const journalData = journalForms[API_JF_ID];

  test.beforeAll(async () => {
    context = initializeTestContext({
      specialIssuePattern: 'XXXII International Conference',
      sectionPattern: 'Chemistry and Biology',
    });
  });

  test.beforeEach(async ({ pageManager }, testInfo) => {
    await setupTest(
      pageManager,
      testInfo,
      context,
      JOURNAL_PATHS.ACS_JF,
      'ACS JF',
    );
  });

  test.afterEach(async ({ page }, testInfo) => {
    await teardownTest(page, testInfo, context, JOURNAL_CODE.JF);
  });

  test('Verify correct number of manuscript types', async ({ pageManager }) => {
    logger.info('Starting manuscript type count validation for ACS JF');
    await pageManager.manuscriptManager.manuscriptType.waitForReady();

    const mscTypeLength =
      await pageManager.manuscriptManager.additionsCorrections.manuscriptType.getManuscriptTypeLength();

    expect(mscTypeLength).toBe(ACS_JF_MANUSCRIPT_TYPES.length);

    logger.info(
      `Validated ${mscTypeLength} manuscript types match expected count for ACS JF`,
    );
  });

  test('Verify correct shown manuscript types', async ({ pageManager }) => {
    test.skip(!journalData?.pages, SKIP_REASON);

    const workflow = pageManager.manuscriptManager.additionsCorrections;

    const options =
      journalData?.pages?.[0]?.fieldsets?.[0]?.fields?.[0]?.data?.options;

    if (!options) {
      test.skip(true, 'Manuscript type options not found in journal form data');
      return;
    }

    const visibleTypeNames = options
      .filter((item: any) => !item.isHidden)
      .map((item: any) => item.label);

    const hiddenTypeNames = options
      .filter((item: any) => item.isHidden)
      .map((item: any) => item.label); // <-- was iterating objects before, now strings

    await pageManager.manuscriptManager.manuscriptType.waitForReady();

    const mscTypeTexts = await workflow.manuscriptType.getManuscriptTypeTexts();

    expect(mscTypeTexts.sort()).toEqual(visibleTypeNames.sort());

    for (const name of hiddenTypeNames) {
      expect(mscTypeTexts).not.toContain(name);
    }
  });

  ACS_JF_MANUSCRIPT_TYPES.forEach((manuscriptType) => {
    test(`Verify sections of ${manuscriptType}`, async ({ pageManager }) => {
      test.skip(!journalData?.pages?.[0], SKIP_REASON);

      logger.info(
        `Starting section validation for ${manuscriptType} in ACS JF`,
      );

      const manuscriptManager = pageManager.manuscriptManager;
      const manuscript = manuscriptManager.getManuscript(manuscriptType);

      await pageManager.manuscriptManager.manuscriptType.waitForReady();

      const validator = new ManuscriptValidator(manuscript);

      validator.prepareManuscriptValidation(manuscriptType);

      const manuscriptConfig = validator.findManuscriptConfig(manuscriptType);

      if (!manuscriptConfig) {
        throw new Error(
          `Manuscript configuration not found for ${manuscriptType}`,
        );
      }

      await manuscriptManager.manuscriptType.selectManuscriptType(
        manuscriptType,
      );

      const typeConfig = ACS_JF_MANUSCRIPT_CONFIGS.find(c => c.type === manuscriptType);

      // Get all available section names from the API response
      const allApiSectionNames = journalData!.pages[0].fieldsets.map(
        (fieldset: any) => fieldset.name,
      );

      logger.info(`All API Section names: ${allApiSectionNames.join(', ')}`);

      // Get the sections that should be visible for this specific manuscript type
      const requiredSectionNames = manuscriptConfig.required_sections;

      logger.info(
        `Required sections for ${manuscriptType}: ${requiredSectionNames.join(', ')}`,
      );

      // Filter API sections to only those required for this manuscript type
      const sectionsToValidate = requiredSectionNames.filter((sectionName) =>
        allApiSectionNames.includes(sectionName),
      );

      logger.info(
        `Sections to validate (API ∩ Required): ${sectionsToValidate.join(', ')}`,
      );

      // Use filtered section names to check if sections are visible in the UI
      const sections = sectionsToValidate.map((sectionName) => ({
        name: sectionName,
        element: validator.getSectionElement(sectionName),
      }));

      // Make sure all required API sections are visible in the UI
      for (const section of sections) {
        await context.testBase.ensureElementVisible(section.element, {
          timeout: TIMEOUTS.SECTION_VISIBILITY,
          waitForStable: true,
        });

        logger.debug(
          `Section '${section.name}' from API is visible in UI for ${manuscriptType}`,
        );

        const fieldset = FieldTypeAssertion.findFieldsetByName(
          journalData!,
          section.name,
        );
        if (fieldset) {
          await test.step(`Verify field type DOM rendering in "${section.name}"`, async () => {
            const assertion = new FieldTypeAssertion(pageManager.getPage());
            const visibleFields = typeConfig
              ? FieldTypeAssertion.filterFieldsByConfig(fieldset.fields, typeConfig)
              : fieldset.fields;
            await assertion.assertFieldTypesInSection(
              section.name,
              visibleFields,
            );
          });
        }
      }

      logger.info(
        `Successfully validated ${sections.length} sections from API are visible in UI for ${manuscriptType}`,
      );
    });
  });
});
