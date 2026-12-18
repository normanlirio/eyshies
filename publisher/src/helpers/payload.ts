import { FilterPayload } from '../helpers/types/article.types'

export const defaultFilter: FilterPayload = {
  journalIds: [],
  submissionDateStart: null,
  submissionDateEnd: null,
  acceptanceDateStart: null,
  acceptanceDateEnd: null,
  publishedDateStart: null,
  publishedDateEnd: null,
  institutionalAgreementIds: [],
  affiliatedOrganizationIds: [],
  status: null
}

export const defaultArticleSearchPayload = {
  offset: 0,
  rows: 1,
  searchQuery: '',
  sortField: 'Date',
  sortOrder: 'Descending',
  filter: { ...defaultFilter },
}

export const submittedArticleSearchPayload = {
  offset: 0,
  rows: 1,
  searchQuery: '',
  sortField: 'Date',
  sortOrder: 'Descending',
  filter: { ...defaultFilter, status: "Submitted" },
}

export const acceptedArticleSearchPayload = {
  offset: 0,
  rows: 1,
  searchQuery: '',
  sortField: 'Date',
  sortOrder: 'Descending',
  filter: { ...defaultFilter, status: "Accepted" },
}

export const publishedArticleSearchPayload = {
  offset: 0,
  rows: 1,
  searchQuery: '',
  sortField: 'Date',
  sortOrder: 'Descending',
  filter: { ...defaultFilter, status: "Published" },
}