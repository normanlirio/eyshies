import { TestHelper } from './TestHelper';
import {
  Editor,
  EditorsData,
  JournalConfig,
} from '@/system/fixtures/types/editors';
import { logger } from '@/system/utils/logger.instance';
import * as testDataPeople from '@/system/fixtures/testdata-people';
import { editorsData } from '@/system/fixtures/config/editors-config';
import { PageManagerInterface } from '../fixtures/types/interfaces';

// Fallback to static data from testdata-people.ts
export const getFallbackEditors = (): EditorsData => {
  try {
    return {
      EDITORS: testDataPeople.EDITORS || [],
      AM_EDITORS: testDataPeople.AM_EDITORS || [],
      JA_EDITORS: testDataPeople.JA_EDITORS || [],
      JO_EDITORS: testDataPeople.JO_EDITORS || [],
      JF_EDITORS: testDataPeople.JF_EDITORS || [],
      OL_EDITORS: testDataPeople.OL_EDITORS || [],
      SE_EDITORS: testDataPeople.SE_EDITORS || [],
      EA_EDITORS: testDataPeople.EA_EDITORS || [],
    };
  } catch (error) {
    logger.warn('Could not load static fallback data', error);
    return editorsData; // Return empty arrays
  }
};

interface RawEditor {
  firstName: string;
  middleName?: string;
  lastName: string;
}

// Helper function to format editors
export const formatEditors = (apiEditors: RawEditor[]): Editor[] => {
  return apiEditors.map((editor) => {
    const middleName = editor.middleName ? ` ${editor.middleName}` : '';
    return {
      full: `${editor.firstName}${middleName} ${editor.lastName}`,
      display: `${editor.firstName} ${editor.lastName}`
        .replace(/\s+/g, ' ')
        .trim(),
    };
  });
};

// Helper function to fetch editors for a specific journal
export const fetchEditorsForJournal = async (
  pageManager: PageManagerInterface,
  config: JournalConfig,
): Promise<void> => {
  try {
    logger.info(`Fetching ${config.name} editors from API`);

    const testHelper = new TestHelper('fetchEditors', pageManager);
    const apiEditors = await testHelper.getEditors(config.apiEndpoint);
    const formattedEditors = testHelper.formatEditors(apiEditors);

    (editorsData as any)[config.key] = formattedEditors;

    logger.info(
      `Successfully fetched ${formattedEditors.length} ${config.name} editors`,
    );
  } catch (error) {
    logger.error(
      `Failed to fetch ${config.name} editors, using fallback`,
      error,
    );
    const fallback = getFallbackEditors();
    (editorsData as any)[config.key] = (fallback as any)[config.key];
  }
};
