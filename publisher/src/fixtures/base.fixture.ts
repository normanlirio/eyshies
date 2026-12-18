import { test as base } from '@playwright/test';
import { LoginPage } from '@pages/LoginPage';
import { DashboardPage } from '@pages/admin/DashboardPage';
import { ApiHelper } from '@helpers/ApiHelper';
import { AgreementManagerPage } from '@pages/admin/AgreementManagerPage';
import { JournalManagerPage } from '@pages/admin/JournalManagerPage';
import { PublicationPage } from '@pages/admin/PublicationPage';
import { GrantsPage } from '@pages/admin/GrantsPage';
import { JournalsPage } from '@pages/admin/JournalsPage';
import { ArticleReportPage } from '@pages/admin/ArticleReportPage';
import { ApprovalDashboardPage } from '@pages/admin/ApprovalDashboardPage';
import { InvoiceManagementPage } from '@pages/admin/InvoiceManagementPage';
import { InvoiceFormPage } from '@pages/admin/InvoiceFormPage';
import { InvoiceListPage } from '@pages/admin/InvoiceListPage';
import { AccountsPage } from '@pages/admin/AccountsPage';
import { EmailLogPage } from '@pages/admin/EmailLogPage';
import { AgreementReportPage } from '@pages/admin/AgreementReportPage';
import { OrganisationsPage } from '@pages/admin/OrganisationsPage';
import { PeoplePage } from '@pages/admin/PeoplePage';
import { UserPage } from '@pages/admin/UserPage';
import { PublishingOptionsPage } from '@pages/admin/PublishingOptionsPage';
import { CheckoutPage } from '@pages/admin/CheckoutPage';
import { PaymentConfirmationPage } from '@pages/admin/PaymentConfirmationPage';
import { CreditNoteToolPage } from '@pages/admin/CreditNoteToolPage';
import { LicenseManagementPage } from '@pages/admin/LicenseManagementPage';
import { OldPublicationPage } from '@pages/admin/OldPublicationPage';

export interface ValidatablePage {
  validatePage(): Promise<void>;
} 

type PageFactoryKey = 'journalsPage' | 'publicationPage' | 'articleReportPage' | 'grantsPage' |
'approvalDashboardPage' | 'invoiceManagementPage' | 'accountsPage' | 'emailLogPage' |
'agreementManagerPage' | 'agreementReportPage' | 'organisationsPage' | 'peoplePage' |
'journalManagerPage' | 'licenseManagementPage' | 'dashboardPage' | 'oldPublicationPage'

type PageFactory = {
  getPage: (key: PageFactoryKey) => ValidatablePage;
};

type PageFixtures = {
  loginPage: LoginPage
  dashboardPage: DashboardPage
  apiHelper: ApiHelper
  agreementManagerPage: AgreementManagerPage
  agreementReportPage: AgreementReportPage
  journalManagerPage: JournalManagerPage
  publicationPage: PublicationPage
  grantsPage: GrantsPage
  journalsPage: JournalsPage
  oldPublicationPage: OldPublicationPage
  pageFactory: PageFactory
  articleReportPage: ArticleReportPage
  invoiceManagementPage: InvoiceManagementPage
  invoiceFormPage: InvoiceFormPage
  invoiceListPage: InvoiceListPage
  licenseManagementPage: LicenseManagementPage
  peoplePage: PeoplePage
  userPage: UserPage
  publishingOptionsPage: PublishingOptionsPage
  checkoutPage: CheckoutPage
  paymentConfirmationPage: PaymentConfirmationPage
  creditNoteToolPage: CreditNoteToolPage
};

export const test = base.extend<PageFixtures>({
  loginPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await use(loginPage);
  },

  dashboardPage: async ({ page }, use) => {
    const dashboardPage = new DashboardPage(page);
    await use(dashboardPage);
  },

  oldPublicationPage: async ({ page }, use) => {
    const oldPublicationPage = new OldPublicationPage(page);
    await use(oldPublicationPage);
  },

  apiHelper: async ({}, use) => {
    const apiHelper = new ApiHelper();
    await apiHelper.init();
    await use(apiHelper);
    await apiHelper.dispose();
  },

  agreementManagerPage: async ({ page }, use) => {
    const agreementManagerPage = new AgreementManagerPage(page);
    await use(agreementManagerPage);
  },

  agreementReportPage: async ({ page }, use) => {
    const agreementReportPage = new AgreementReportPage(page);
    await use(agreementReportPage);
  },

  journalManagerPage: async ({ page }, use) => {
    const journalManagerPage = new JournalManagerPage(page);
    await use(journalManagerPage);
  },

  journalsPage: async ({ page }, use) => {
    const journalsPage = new JournalsPage(page);
    await use(journalsPage);
  },

  publicationPage: async ({ page }, use) => {
    const publicationPage = new PublicationPage(page);
    await use(publicationPage);
  },

  grantsPage: async ({ page }, use) => {
    const grantsPage = new GrantsPage(page);
    await use(grantsPage);
  },

  articleReportPage: async ({ page }, use) => {
    const articleReportPage = new ArticleReportPage(page);
    await use(articleReportPage);
  },

  invoiceManagementPage: async ({ page }, use) => {
    const invoiceManagementPage = new InvoiceManagementPage(page);
    await use(invoiceManagementPage);
  },

  invoiceFormPage: async ({ page }, use) => {
    const invoiceFormPage = new InvoiceFormPage(page);
    await use(invoiceFormPage);
  },

  invoiceListPage: async ({ page }, use) => {
    const invoiceListPage = new InvoiceListPage(page);
    await use(invoiceListPage);
  },

  licenseManagementPage: async ({ page }, use) => {
    const licenseManagementPage = new LicenseManagementPage(page);
    await use(licenseManagementPage);
  },

  peoplePage: async ({ page }, use) => {
    const peoplePage = new PeoplePage(page);
    await use(peoplePage);
  },

  userPage: async ({ page }, use) => {
    const userPage = new UserPage(page);
    await use(userPage);
  },

  publishingOptionsPage: async ({ page }, use) => {
    const publishingOptionsPage = new PublishingOptionsPage(page);
    await use(publishingOptionsPage);
  },

  checkoutPage: async ({ page }, use) => {
    const checkoutPage = new CheckoutPage(page);
    await use(checkoutPage);
  },

  paymentConfirmationPage: async ({ page }, use) => {
    const paymentConfirmationPage = new PaymentConfirmationPage(page);
    await use(paymentConfirmationPage);
  },

  creditNoteToolPage: async ({ page }, use) => {
    const creditNoteToolPage = new CreditNoteToolPage(page);
    await use(creditNoteToolPage);
  },

  pageFactory: async ({ page }, use) => {
    const pages: Record<PageFactoryKey, ValidatablePage> = {
      journalsPage: new JournalsPage(page),
      publicationPage: new PublicationPage(page),
      articleReportPage: new ArticleReportPage(page),
      approvalDashboardPage: new ApprovalDashboardPage(page),
      invoiceManagementPage: new InvoiceManagementPage(page),
      accountsPage: new AccountsPage(page),
      emailLogPage: new EmailLogPage(page),
      agreementManagerPage: new AgreementManagerPage(page),
      agreementReportPage: new AgreementReportPage(page),
      organisationsPage: new OrganisationsPage(page),
      peoplePage: new PeoplePage(page),
      journalManagerPage: new JournalManagerPage(page),
      licenseManagementPage: new LicenseManagementPage(page),
      dashboardPage: new DashboardPage(page),
      oldPublicationPage: new OldPublicationPage(page),
      grantsPage: new GrantsPage(page),
    };

    await use({
      getPage: (key: PageFactoryKey) => pages[key]
    });
  },
});

export { expect } from '@playwright/test';
export type { PageFactoryKey };
