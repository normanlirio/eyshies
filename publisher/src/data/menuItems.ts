import type { PageFactoryKey } from '../fixtures/base.fixture';

export interface MenuItem {
  name: string;
  pageFixture: PageFactoryKey;
}

export const menuItems: MenuItem[] = [
  {
    name: 'Dashboard',
    pageFixture: 'dashboardPage'
  },
  {
    name: 'Article List',
    pageFixture: 'publicationPage'
  },
  {
    name: 'Article Report',
    pageFixture: 'articleReportPage'
  },
  {
    name: 'Approval Dashboard',
    pageFixture: 'approvalDashboardPage'
  },
  {
    name: 'Invoice Management',
    pageFixture: 'invoiceManagementPage'
  },
  {
    name: 'Accounts',
    pageFixture: 'accountsPage'
  },
  {
    name: 'Email Log',
    pageFixture: 'emailLogPage'
  },
  {
    name: 'Agreement Manager',
    pageFixture: 'agreementManagerPage'
  },
  {
    name: 'Agreement Report',
    pageFixture: 'agreementReportPage'
  },
  {
    name: 'Organisations',
    pageFixture: 'organisationsPage'
  },
  {
    name: 'People',
    pageFixture: 'peoplePage'
  },
  {
    name: 'Journal Manager',
    pageFixture: 'journalManagerPage'
  },
  {
    name: 'License Management',
    pageFixture: 'licenseManagementPage'
  }
];
