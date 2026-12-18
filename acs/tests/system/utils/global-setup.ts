import { generateManuscriptTitle } from './helper';
import { FullConfig } from '@playwright/test';
import { ManuscriptStorage } from '../helpers/ManuscriptStorage';
import { existsSync, readFileSync, writeFileSync } from 'fs';

export default async function globalSetup(_: FullConfig) {
  await createManuScriptTitle();
  await clearManuscriptData();
  await injectFeatureFlagIntoAuthFiles();
}

async function createManuScriptTitle() {
  const title = generateManuscriptTitle('automation_');
  process.env.MANUSCRIPT_TITLE = title;
  console.log(
    'Generated manuscript process ENV:',
    process.env.MANUSCRIPT_TITLE,
  );
}

async function clearManuscriptData() {
  // In CI, only clear storage during auth-setup job
  // to preserve data between jobs in the pipeline
  if (process.env.CI === 'true') {
    const jobName = process.env.GITHUB_JOB || '';
    
    // Only clear during auth-setup job
    if (jobName !== 'auth-setup') {
      console.log(
        `Skipping manuscript storage clear in CI for job: ${jobName}`,
      );
      return;
    }
    
    console.log('Clearing manuscript storage for auth-setup job');
  }

  const manuscriptStorage = new ManuscriptStorage();

  // Clear all ACS journals
  const clearedJournals = await manuscriptStorage.clearAllAutomationJournals();

  if (clearedJournals.length > 0) {
    console.log(
      `Cleared manuscript storage data for journals: ${clearedJournals.join(', ')}`,
    );
  } else {
    console.log('No ACS journals found to clear');
  }
}

async function injectFeatureFlagIntoAuthFiles() {
  console.log('=============================================');

  const isFeatureFlagEnabled = process.env.FEATURE_FLAGS === 'true';

  if (!isFeatureFlagEnabled) {
    console.log('Feature flag newAuthorDashboard: DISABLED');
    console.log('To enable, run: FEATURE_FLAGS=true npm test');
    console.log('=============================================');
    return;
  }

  console.log('Feature flag newAuthorDashboard: ENABLED');

  // Auth file paths
  const authFiles = [
    'tests/system/fixtures/auth/auth.json',
    'tests/system/fixtures/auth/auth-account2.json',
    'tests/system/fixtures/auth/auth-account3.json',
  ];

  for (const filePath of authFiles) {
    if (!existsSync(filePath)) {
      console.log(`Auth file not found yet: ${filePath}`);
      console.log('Feature flag will be added during auth setup');
      continue;
    }

    try {
      // Read existing auth state
      const authState = JSON.parse(readFileSync(filePath, 'utf-8'));

      const featureFlagExists = authState.cookies?.some(
        (cookie: any) => cookie.name === 'featureFlags',
      );

      if (!featureFlagExists && authState.cookies) {
        const domain = authState.origins?.[0]?.origin.includes('acs.org')
          ? '.acs.org'
          : 'publishprep.acs.org';

        authState.cookies.push({
          name: 'featureFlags',
          value: process.env.FEATURE_FLAGS_VALUE || 'newAuthorDashboard=true',
          domain: domain,
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60,
          httpOnly: false,
          secure: true,
          sameSite: 'Lax',
        });

        const backupPath = filePath.replace('.json', '-backup.json');
        if (!existsSync(backupPath)) {
          writeFileSync(backupPath, readFileSync(filePath, 'utf-8'));
        }

        // Write updated auth state
        writeFileSync(filePath, JSON.stringify(authState, null, 2));
        console.log(`✓ Feature flag injected into: ${filePath}`);
      } else if (featureFlagExists) {
        console.log(`✓ Feature flag already exists in: ${filePath}`);
      }
    } catch {
      console.log(
        `Feature flag will be added to ${filePath} during auth setup`,
      );
    }
  }

  console.log('=============================================');
}
