import fs from 'fs';
import path from 'path';

async function globalSetup() {
  const allureResultsDir = path.resolve(process.cwd(), 'allure-results');

  // Clean allure-results directory before test run
  if (fs.existsSync(allureResultsDir)) {
    console.log('\n🧹 Cleaning previous Allure results...');
    fs.rmSync(allureResultsDir, { recursive: true, force: true });
  }
}

export default globalSetup;