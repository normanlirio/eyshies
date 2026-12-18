import { FullConfig } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { logger } from './logger.instance';

export default async function globalTeardown(_: FullConfig) {
  if (process.env.CI) {
    console.log('Skipping global teardown in CI environment');
    return;
  }
  
  console.log('Running global teardown...');

  const authDir = path.join(__dirname, '..', 'fixtures', 'auth');

  try {
    const files = fs.readdirSync(authDir);
    const authFiles = files.filter(
      (file) => file.startsWith('auth') && file.endsWith('.json') && !file.endsWith('-acsid.json'),
    );

    console.log(`Found ${authFiles.length} auth file(s) to clean up`);

    authFiles.forEach((fileName) => {
      const authFilePath = path.join(authDir, fileName);

      try {
        fs.writeFileSync(authFilePath, '{}');

        console.log(`✅ Auth state cleared - ${fileName} reset to {}`);
      } catch (error) {
        console.error(`❌ Failed to clear ${fileName}:`, error);
      }
    });
  } catch (error) {
    console.error('❌ Failed to read auth directory:', error);
  }
  if (process.env.MANUSCRIPT_TITLE) {
    delete process.env.MANUSCRIPT_TITLE;
    console.log('✅ MANUSCRIPT_TITLE environment variable cleared');
  }

  logger.warn('Global teardown completed');
}
