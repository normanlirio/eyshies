// types/article.types.ts

export interface ArticleDetailPageFields {
  [key: string]:  string
  title:          string
  status:         string
  date:           string
  author:         string
  organization:   string
  manuscriptId:   string
  doi:            string
  license:        string
  journal:        string
  // agreementApplied — not on detail page
  // journalStatus    — rendered as a visual badge, not plain text
}

export interface ArticleCardDetails {
  title: string
  status: string
  date: string
  author: string
  organization: string
  manuscriptId: string
  doi: string
  license: string
  agreementApplied: string
  journal: string
  journalStatus: string
}

export interface ArticleAPIItem {
  pkid: number
  articleId: string
  title: string
  articleStatus: string
  authorId: string
  authorName: string
  authorOrcidId: string
  doi: string | null
  manuscriptId: string
  publisherId: string
  journalId: string
  journalName: string
  license: string | null
  oaStatus: string
  institutionName: string
  institutionalAgreementId: string
  institutionalAgreementName: string
  institutionalAgreementType: string
  dateCreated: string
  dateSubmitted: string
  dateAccepted: string
  publishingDate: string
  datePublished: string
  dateCancelled: string
}

export interface ArticleAPIResponse {
  articlesTotalCount: number
  articles: ArticleAPIItem[]
  articlesCountByStatus: any[]
  articlesMatchedCountByStatus: any[]
  articlesMatchedCount: number
  articlesMatchedStatus: string
}

export interface FilterPayload {
  journalIds?: string[]
  journalNames?: string[]
  submissionDateStart?: string | null
  submissionDateEnd?: string | null
  acceptanceDateStart?: string | null
  acceptanceDateEnd?: string | null
  publishedDateStart?: string | null
  publishedDateEnd?: string | null
  institutionalAgreementIds?: string[]
  agreementNames?: string[]
  affiliatedOrganizationIds?: string[]
  affiliatedOrganizationNames?: string[]
  status?: string | null
}

export interface FilterCombination {
  label: string
  payload: FilterPayload
}