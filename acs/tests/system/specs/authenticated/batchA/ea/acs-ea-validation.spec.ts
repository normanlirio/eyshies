import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/types/interfaces';
import { ManuscriptValidator } from '@/system/helpers/ManuscriptValidator';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { ACS_EA_MANUSCRIPT_TYPES, ACS_EA_MANUSCRIPT_CONFIGS } from '@/system/fixtures/journal-config/ea-config';
import { logger } from '@/system/utils/logger.instance';
import {
  ACSTestContext,
  initializeTestContext,
  setupTest,
  teardownTest,
} from '@/system/helpers/journal-setups/ACSTestSetup';
import { JOURNAL_PATHS } from '@/system/fixtures/journal-config/journal-configs';
import { JOURNAL_CODE } from '@/system/fixtures/config/journal-titles';
import { API_EA_ID } from '@/system/fixtures/journal-config/api-endpoints';
import * as journalConfigs from '@/system/fixtures/data/journal-configs-api.json';
import * as journalForms from '@/system/fixtures/data/journal-forms-api.json';
import { FieldTypeAssertion } from '@/system/pages/submission/FieldTypeAssertion';

const SKIP_REASON = `Journal form data unavailable for ${API_EA_ID} — API may have failed to fetch`;

test.describe('ACS EA - Manuscript Validation Tests', () => {
  let context: ACSTestContext;
  const journalConfigData = journalConfigs[API_EA_ID];
  const journalData = journalForms[API_EA_ID];

  test.beforeAll(async () => {
    context = initializeTestContext();
  });

  test.beforeEach(async ({ pageManager }, testInfo) => {
    await setupTest(
      pageManager,
      testInfo,
      context,
      JOURNAL_PATHS.ACS_EA,
      'ACS EA',
    );
  });

  test.afterEach(async ({ page }, testInfo) => {
    await teardownTest(page, testInfo, context, JOURNAL_CODE.EA);
  });

  test('Verify correct number of manuscript types', async ({ pageManager }) => {
    logger.info('Starting manuscript type count validation');
    const workflow = pageManager.manuscriptManager.additionsCorrections;
    await pageManager.manuscriptManager.manuscriptType.waitForReady();

    const mscTypeLength =
      await workflow.manuscriptType.getManuscriptTypeLength();

    expect(mscTypeLength).toBe(ACS_EA_MANUSCRIPT_TYPES.length);

    logger.info(
      `Validated ${mscTypeLength} manuscript types match expected count`,
    );
  });

  test('Verify correct shown manuscript types', async ({ pageManager }) => {
    test.skip(!journalConfigData?.pages, SKIP_REASON);

    const workflow = pageManager.manuscriptManager.additionsCorrections;

    const options =
      journalConfigData?.pages?.[0]?.fieldsets?.[0]?.fields?.[0]?.data?.options;

    if (!options) {
      test.skip(true, 'Manuscript type options not found in journal config data');
      return;
    }

    const visibleTypeNames = options
      .filter((item: any) => !item.isHidden)
      .map((item: any) => item.label);

    const hiddenTypeNames = options
      .filter((item: any) => item.isHidden)
      .map((item: any) => item.label);

    await pageManager.manuscriptManager.manuscriptType.waitForReady();

    const mscTypeTexts = await workflow.manuscriptType.getManuscriptTypeTexts();

    expect(mscTypeTexts.sort()).toEqual(visibleTypeNames.sort());

    for (const name of hiddenTypeNames) {
      expect(mscTypeTexts).not.toContain(name);
    }
  });

  ACS_EA_MANUSCRIPT_TYPES.forEach((manuscriptType) => {
    test(`Verify sections of ${manuscriptType}`, async ({ pageManager }) => {
      test.skip(!journalData?.pages?.[0], SKIP_REASON);

      logger.info(`Starting section validation for ${manuscriptType}`);

      const manuscriptManager = pageManager.manuscriptManager;
      const manuscript = manuscriptManager.getManuscript(manuscriptType);

      await pageManager.manuscriptManager.manuscriptType.waitForReady();

      const validator = new ManuscriptValidator(manuscript);

      validator.prepareManuscriptValidation(manuscriptType);

      const manuscriptConfig = validator.findManuscriptConfig(manuscriptType);

      if (!manuscriptConfig) {
        const errorContext = context.testBase.createErrorContext(
          new Error(`Manuscript type '${manuscriptType}' not found`),
          { requestedType: manuscriptType },
        );

        logger.error('Manuscript configuration error', errorContext);

        throw new Error(
          `Manuscript type '${manuscriptType}' not found in configuration`,
        );
      }

      await manuscriptManager.manuscriptType.selectManuscriptType(
        manuscriptType,
      );

      const typeConfig = ACS_EA_MANUSCRIPT_CONFIGS.find(c => c.type === manuscriptType);

      const allApiSectionNames = journalData!.pages[0].fieldsets.map(
        (fieldset: any) => fieldset.name,
      );

      logger.info(`All API Section names: ${allApiSectionNames.join(', ')}`);

      const requiredSectionNames = manuscriptConfig.required_sections;

      logger.info(
        `Required sections for ${manuscriptType}: ${requiredSectionNames.join(', ')}`,
      );

      const sectionsToValidate = requiredSectionNames.filter((sectionName) =>
        allApiSectionNames.includes(sectionName),
      );

      logger.info(
        `Sections to validate (API ∩ Required): ${sectionsToValidate.join(', ')}`,
      );

      const sections = sectionsToValidate.map((sectionName) => ({
        name: sectionName,
        element: validator.getSectionElement(sectionName),
      }));

      for (const section of sections) {
        await context.testBase.ensureElementVisible(section.element, {
          timeout: TIMEOUTS.SECTION_VISIBILITY,
          waitForStable: true,
        });

        logger.debug(`Section '${section.name}' is visible`);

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
        `Successfully validated ${sections.length} sections for ${manuscriptType}`,
      );
    });
  });
});
