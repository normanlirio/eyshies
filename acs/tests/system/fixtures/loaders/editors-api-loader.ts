import fs from 'fs';
import path from 'path';
import { logger } from '@/system/utils/logger.instance';
import { EditorsData } from '@/system/fixtures/types/editors';
import * as staticEditors from '@/system/fixtures/testdata-people';

const EDITORS_FILE_PATH = path.join(__dirname, '../data/editors-api.json');

let cachedEditors: EditorsData | null = null;

export function loadEditors(): EditorsData {
  if (cachedEditors) {
    return cachedEditors;
  }

  try {
    if (fs.existsSync(EDITORS_FILE_PATH)) {
      const data = fs.readFileSync(EDITORS_FILE_PATH, 'utf-8');
      cachedEditors = JSON.parse(data);
      logger.info('Loaded editors from API cache');
      return cachedEditors!;
    }
  } catch (error) {
    logger.warn('Failed to load editors from cache, falling back to static data', error);
  }

  // Fallback to importing static data if API data not available
  logger.info('Using static editors data as fallback');
  
  return {
    EDITORS: staticEditors.EDITORS || [],
    AM_EDITORS: staticEditors.AM_EDITORS || [],
    JA_EDITORS: staticEditors.JA_EDITORS || [],
    JO_EDITORS: staticEditors.JO_EDITORS || [],
    JF_EDITORS: staticEditors.JF_EDITORS || [],
    OL_EDITORS: staticEditors.OL_EDITORS || [],
    SE_EDITORS: staticEditors.SE_EDITORS || [],
    EA_EDITORS: staticEditors.EA_EDITORS || [],
  };
}

// Export individual editor arrays for convenience
export const getEditors = () => loadEditors().EDITORS;
export const getAMEditors = () => loadEditors().AM_EDITORS;
export const getJAEditors = () => loadEditors().JA_EDITORS;
export const getJOEditors = () => loadEditors().JO_EDITORS;
export const getJFEditors = () => loadEditors().JF_EDITORS;
export const getOLEditors = () => loadEditors().OL_EDITORS;
export const getSEEditors = () => loadEditors().SE_EDITORS;
export const getEAEditors = () => loadEditors().EA_EDITORS;