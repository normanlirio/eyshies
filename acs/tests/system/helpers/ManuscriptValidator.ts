import { Locator } from '@playwright/test';
import journalConfig from '../fixtures/data/journal-sections.json';
import { ManuscriptConfig } from '../fixtures/types/interfaces';
import { ManuscriptValidation, Section } from '../fixtures/types/types';
import { logger } from '../utils/logger.instance';
import { BaseManuscript } from '../pages/submission/manuscript-types/BaseManuscript';
import { ManuscriptTypeEnum } from '../fixtures/types/enums';

export class ManuscriptValidator {
  private readonly workflow: BaseManuscript;

  constructor(workflow: BaseManuscript) {
    this.workflow = workflow;
  }

  findManuscriptConfig(configType: string): ManuscriptConfig | undefined {
    logger.info(`configType is ${configType}`);
    return journalConfig.manuscript_types.find(
      (item) => item.type === configType,
    );
  }

  getSectionElement(section: string): Locator {
    return this.workflow.getPage()
      .locator('.form-fieldset')
      .locator('legend')
      .filter({ hasText: section });
  }

  prepareManuscriptValidation(displayName: ManuscriptTypeEnum): ManuscriptValidation {
    const manuscript = this.findManuscriptConfig(displayName);

    if (!manuscript) {
      throw new Error(
        `Manuscript type '${displayName}' not found in configuration`,
      );
    }

    logger.info(
      `Verifying required sections for manuscript type: ${displayName}`,
    );

    return {
      manuscript,
      getSections: (): Section[] => {
        return manuscript.required_sections.map((section): Section => {
          logger.info(`Checking visibility of section: ${section}`);
          return {
            name: section,
            element: this.getSectionElement(section),
          };
        });
      },
    };
  }
}
