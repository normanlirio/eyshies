import { test as setup } from '@/system/fixtures/types/interfaces';
import { logger } from '@/system/utils/logger.instance';
import {
  editorsData,
  JOURNAL_CONFIGS,
} from '@/system/fixtures/config/editors-config';
import {
  fetchEditorsForJournal,
  getFallbackEditors,
} from '@/system/helpers/EditorsHelper';
import { TestHelper } from '@/system/helpers/TestHelper';
import fs from 'fs';
import path from 'path';
// Imported rather than taken from the global scope: the suite's ESLint config
// declares no Node timer globals, so a bare setTimeout trips no-undef.
import { setTimeout, clearTimeout } from 'node:timers';
import { ManuscriptTypeEnum } from '../fixtures/types/enums';
import {
  API_ARTICLE,
  API_COMMUNICATION,
} from '../fixtures/journal-config/api-endpoints';

const EDITORS_FILE_PATH = path.join(
  __dirname,
  '../fixtures/data/editors-api.json',
);

const TESTDATA_PEOPLE_FILE_PATH = path.join(
  __dirname,
  '../fixtures/testdata-people.ts',
);

const EDITOR_KEYS: (keyof typeof editorsData)[] = [
  'EDITORS',
  'AM_EDITORS',
  'JA_EDITORS',
  'JO_EDITORS',
  'JF_EDITORS',
  'OL_EDITORS',
  'SE_EDITORS',
  'EA_EDITORS',
];

const generateEditorExport = (
  name: string,
  editors: { full: string; display: string }[],
): string => {
  if (!editors || editors.length === 0) {
    return `export const ${name} = [];`;
  }
  const entries = editors
    .map(
      (e) =>
        `  { full: '${e.full.replace(/'/g, '\\\'')}', display: '${e.display.replace(/'/g, '\\\'')}' }`,
    )
    .join(',\n');
  return `export const ${name} = [\n${entries},\n];`;
};

/**
 * Each journal gets its own budget, kept well under the 150s test timeout.
 *
 * Every wait in the body below (navigation, manuscript type, waitForResponse,
 * editors) inherits the 150s actionTimeout, so one unresponsive journal API
 * eats the whole test budget. A timed-out test is reported FAILED even though
 * the catch swallows the error — and describe.serial then skips every journal
 * after it (ES doing exactly that on 2026-10-28 took the other 7 down with
 * it). Failing this journal early keeps the catch meaningful and the rest of
 * the block running on static fallback data.
 */
const JOURNAL_BUDGET_MS = 90_000;

const withBudget = async <T>(label: string, work: Promise<T>): Promise<T> => {
  // The budget can win the race; swallow a late rejection from the loser so it
  // does not surface as an unhandled rejection once the page is closed.
  work.catch(() => {});

  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} did not finish within ${JOURNAL_BUDGET_MS}ms`)),
      JOURNAL_BUDGET_MS,
    );
  });

  try {
    return await Promise.race([work, budget]);
  } finally {
    clearTimeout(timer);
  }
};

const JOURNAL_CONFIGS_FILE_PATH = path.join(
  __dirname,
  '../fixtures/data/journal-configs-api.json',
);

const JOURNAL_FORMS_FILE_PATH = path.join(
  __dirname,
  '../fixtures/data/journal-forms-api.json',
);

setup.describe.serial('Setup Editors', () => {
  let testHelper: TestHelper;
  const journalConfigsData: Record<string, any> = {};
  const journalFormsData: Record<string, any> = {};

  setup.beforeEach(async ({ pageManager }) => {
    testHelper = new TestHelper('setupEditors', pageManager);
  });

  // Generate a setup test for each journal
  JOURNAL_CONFIGS.forEach((config) => {
    setup(
      `Fetch and save ${config.name} API response`,
      async ({ pageManager }) => {
        const fetchJournalData = async () => {
          await pageManager.home.navigateTo(config.path);
          const response = await testHelper.getJournalInfo(config.ID);

          await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
            config.name === 'OL'
              ? ManuscriptTypeEnum.COMMUNICATION
              : ManuscriptTypeEnum.ARTICLE,
          );

          const journalForms = await testHelper.getJournalForms(
            config.ID,
            config.name === 'OL' ? API_COMMUNICATION : API_ARTICLE,
          );

          await fetchEditorsForJournal(pageManager, config);

          journalConfigsData[config.ID] = response;
          journalFormsData[config.ID] = journalForms;
          logger.info(`Fetched journal config for ${config.name} (${config.ID})`);
        };

        try {
          await withBudget(config.name, fetchJournalData());
        } catch (error) {
          logger.warn(
            `Failed to fetch data for ${config.name} — afterAll will use fallback`,
            error,
          );
          // Do not rethrow: afterAll detects missing data and applies static fallback,
          // keeping the setup job green so downstream jobs can proceed.
        }
      },
    );
  });

  setup.afterAll(async () => {
    try {
      // If no editors were fetched from API, use fallback data
      const hasAnyData = Object.values(editorsData).some(
        (arr) => arr.length > 0,
      );

      if (!hasAnyData) {
        logger.warn('No editors data fetched from API, using fallback data');
        const fallback = getFallbackEditors();
        Object.assign(editorsData, fallback);
      } else {
        try {
          const content = fs.readFileSync(TESTDATA_PEOPLE_FILE_PATH, 'utf-8');
          const editorsStart = content.indexOf('\nexport const EDITORS = [');
          if (editorsStart !== -1) {
            const header = content.substring(0, editorsStart + 1);
            const editorExports = EDITOR_KEYS.map((key) =>
              generateEditorExport(key, editorsData[key]),
            ).join('\n\n');
            fs.writeFileSync(
              TESTDATA_PEOPLE_FILE_PATH,
              header + editorExports + '\n',
            );
            logger.info('Updated fallback editors in testdata-people.ts');
          }
        } catch (updateError) {
          logger.warn(
            'Failed to update testdata-people.ts fallback',
            updateError,
          );
        }
      }

      const dirPath = path.dirname(EDITORS_FILE_PATH);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }

      fs.writeFileSync(EDITORS_FILE_PATH, JSON.stringify(editorsData, null, 2));
      logger.info(`Saved editors data to ${EDITORS_FILE_PATH}`);

      const journalConfigsDirPath = path.dirname(JOURNAL_CONFIGS_FILE_PATH);
      if (!fs.existsSync(journalConfigsDirPath)) {
        fs.mkdirSync(journalConfigsDirPath, { recursive: true });
      }

      let existingJournalConfigs: Record<string, any> = {};
      try {
        if (fs.existsSync(JOURNAL_CONFIGS_FILE_PATH)) {
          existingJournalConfigs = JSON.parse(
            fs.readFileSync(JOURNAL_CONFIGS_FILE_PATH, 'utf-8'),
          );
        }
      } catch {
        logger.warn('Could not read existing journal-configs-api.json, will overwrite');
      }

      fs.writeFileSync(
        JOURNAL_CONFIGS_FILE_PATH,
        JSON.stringify({ ...existingJournalConfigs, ...journalConfigsData }, null, 2),
      );
      logger.info(`Saved journal configs data to ${JOURNAL_CONFIGS_FILE_PATH}`);

      const journalFormsDirPath = path.dirname(JOURNAL_FORMS_FILE_PATH);
      if (!fs.existsSync(journalFormsDirPath)) {
        fs.mkdirSync(journalFormsDirPath, { recursive: true });
      }

      let existingJournalForms: Record<string, any> = {};
      try {
        if (fs.existsSync(JOURNAL_FORMS_FILE_PATH)) {
          existingJournalForms = JSON.parse(
            fs.readFileSync(JOURNAL_FORMS_FILE_PATH, 'utf-8'),
          );
        }
      } catch {
        logger.warn('Could not read existing journal-forms-api.json, will overwrite');
      }

      fs.writeFileSync(
        JOURNAL_FORMS_FILE_PATH,
        JSON.stringify({ ...existingJournalForms, ...journalFormsData }, null, 2),
      );
      logger.info(`Saved journal forms data to ${JOURNAL_FORMS_FILE_PATH}`);
    } catch (error) {
      logger.error(
        'Failed to save editors data, tests will use fallback',
        error,
      );
    }
  });
});
