import { test as base } from '@playwright/test';
import PageManager from '../../utils/PageManager';
import { logAccountInUse } from '../../helpers/account-context';
import { LogLevel, ManuscriptTypeEnum } from './enums';
import { Page } from '@playwright/test';

export interface Affiliation {
  primary?: string;
  other?: string[];
}

export interface Affiliations {
  affiliations: Affiliation[];
}

export interface ManuscriptConfig {
  type: string;
  required_sections: string[];
}

export interface Editor {
  firstName: string;
  middleName?: string;
  lastName: string;
}

export interface FormattedEditor {
  full: string;
  display: string;
}

export interface PageManagerInterface {
  getPage(): Page;
  manuscriptManager: {
    article: any;
    manuscriptType: {
      selectManuscriptType(type: ManuscriptTypeEnum): Promise<void>;
    };
  };
}

export interface AuthConfig {
  username: string;
  password: string;
  authFilePath: string;
  accountName: string;
  // How many times to re-attempt a login that didn't reach a dashboard.
  // Defaults to 3 for the real setup logins. The self-heal pre-check passes 0:
  // when it's only probing whether a pool ACS ID works, a rejected ID should
  // cost one attempt (~45s), not four (~4min) — see AccountSelfHeal.
  loginRetries?: number;
  /**
   * Skip the "can this session open a guarded route" proof.
   *
   * MAINTENANCE SWEEPS ONLY. That proof is what stops a useless storage state
   * being saved, and self-heal turns its throw into a rotation — so normal
   * callers must leave it on. But it also rejects a multi-role account whose
   * role choice does not persist (every navigation returns to
   * /app/role-selection, measured 2026-12-06), and the profile-names sweep
   * exists precisely to REACH such an account and fix it. A sweep that cannot
   * sign into the accounts that need fixing is no sweep at all.
   *
   * Safe there because the sweep writes a throwaway storage state nothing else
   * reads, and answers the role screen itself after each navigation.
   */
  skipSessionProof?: boolean;
}

export type ManuscriptKeys =
  | 'article'
  | 'proposal'
  | 'additionsCorrections'
  | 'communication'
  | 'note'
  | 'comment'
  | 'letter'
  | 'perspective'
  | 'review'
  | 'correspondenceRebuttal'
  | 'editorial'
  | 'feature'
  | 'letterToEditor'
  | 'policyAnalysis'
  | 'specialIssuePreface'
  | 'spotlight'
  | 'viewpoint';

export interface ManuscriptTestConfig {
  type: ManuscriptTypeEnum;
  manuscriptKey: ManuscriptKeys;
  runTest: boolean;
  hasAbstract: boolean;
  hasSectionSelection: boolean;
  hasSpecialIssueSelection: boolean;
  hasCoverArt: boolean;
  /** JA journals only — whether to fill CIF Data Collection radio form */
  hasCIF?: boolean;
  /** JO/OL journals only — whether to fill the manuscript info radio forms */
  hasManuscriptInfoRadioForms?: boolean;
  /**
   * ACS Omega only — tick the required "Article Publishing Charges"
   * acknowledgement. It sits between Manuscript Type and File Upload, so it is
   * filled early in the flow rather than at review time.
   */
  hasArticlePublishingCharges?: boolean;
  hasReviewerSuggestions: boolean;
  hasEditorPreferences: boolean;
  detailsCommentsSet: any;
  funders: boolean;
  fieldsToFill: {
    openAccessMandates?: boolean;
    openAccessChargePayment?: boolean;
    previousSubmission?: boolean;
    previousSubmissionDetails?: boolean;
    conflictOfInterest?: boolean;
    natureOfCompetingInterest?: boolean;
  };
}

// Kept as aliases so existing imports continue to work
export type ManuscriptTestConfigJO = ManuscriptTestConfig;
export type ManuscriptTestConfigJA = ManuscriptTestConfig;

export interface ManuscriptTestData {
  title: string;
  originalTitle: string;
  timestamp: string;
  abstract?: string;
  keywords?: string[];
  specialIssue?: string;
  sectionSelection?: string;
  authors?: any[];
  reviewers?: any[];
  preferredEditors?: any[];
  funders?: any[];
}

export interface FeatureFlag {
  name: string;
  value: boolean;
  domain?: string;
  path?: string;
}

export interface PerformanceMetrics {
  stepName: string;
  duration: number;
  timestamp: Date;
  testName: string;
  journal: string;
  status: 'success' | 'failed' | 'warning';
}

export interface PerformanceReport {
  journal: string;
  averageSubmissionTime: number;
  p95SubmissionTime: number;
  averageUploadTime: number;
  averageSetupTime: number;
  slaCompliance: number;
  criticalIssues: string[];
  performanceWarnings: string[];
}

export interface LoggerConfig {
  level?: LogLevel;
  outputDir?: string;
  consoleOutput?: boolean;
  fileOutput?: boolean;
  includeTimestamp?: boolean;
  includeTestName?: boolean;
}

export interface FieldVisibilityConfig {
  hasAbstract: boolean;
  hasSectionSelection: boolean;
  hasSpecialIssueSelection: boolean;
  hasCIF?: boolean;
  hasManuscriptInfoRadioForms?: boolean;
  fieldsToFill?: {
    conflictOfInterest?: boolean;
  };
}

type PageManagerFixture = {
  pageManager: PageManager;
};

export const test = base.extend<PageManagerFixture>({
  pageManager: async ({ page, context }, use, testInfo) => {
    // Say which ACS account this project is running as — once per worker.
    logAccountInUse(testInfo);

    // Block Osano cookie consent banner
    await context.addInitScript(() => {
      // Hide Osano cookie consent banner
      const style = document.createElement('style');
      style.textContent =
        '.osano-cm-window, .osano-cm-dialog { display: none !important; }';
      document.head.appendChild(style);

      // Prevent Osano from loading
      Object.defineProperty(window, 'Osano', {
        get: () => undefined,
        set: () => {},
        configurable: false,
      });
    });

    // Block Osano scripts from loading
    await context.route('**/osano.com/**', (route) => route.abort());

    // Block analytics, tracking, and error-reporting — none affect test assertions
    const blockedDomains = [
      '**/google-analytics.com/**',
      '**/googletagmanager.com/**',
      '**/analytics.google.com/**',
      '**/doubleclick.net/**',
      '**/hotjar.com/**',
      '**/static.hotjar.com/**',
      '**/script.hotjar.com/**',
      '**/connect.facebook.net/**',
      '**/sentry.io/**',
      '**/ingest.sentry.io/**',
      '**/browser.sentry-cdn.com/**',
    ];
    for (const pattern of blockedDomains) {
      await context.route(pattern, (route) => route.abort());
    }

    const pageManager = new PageManager(page);
    await use(pageManager);
    pageManager.manuscriptManager.reset();
    pageManager.reset();
  },
});
