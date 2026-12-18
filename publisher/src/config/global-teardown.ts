import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

async function globalTeardown() {
  const allureResultsDir = path.resolve(process.cwd(), 'allure-results');
  const allureReportDir = path.resolve(process.cwd(), 'allure-report');

  // Check if allure-results directory exists and has files
  // if (!fs.existsSync(allureResultsDir) || fs.readdirSync(allureResultsDir).length === 0) {
  //   console.log('\n⚠️ No Allure results found, skipping report generation.');
  //   return;
  // }

  // console.log('\n📊 Generating Allure Report...');
  // try {
  //   execSync('npx allure generate allure-results -o allure-report --clean', { stdio: 'inherit' });

  //   console.log('🚀 Opening Allure Report...');
  //   // Open the HTML report directly in default browser (no CMD popup)
  //   const indexPath = path.join(allureReportDir, 'index.html');
  //   execSync(`start "" "${indexPath}"`, { stdio: 'ignore' });
  // } catch (error) {
  //   console.error('Failed to generate Allure report:', error);
  // }
}

export default globalTeardown;
