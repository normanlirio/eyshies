import { envConfig } from '../config/environment.config'

const profileId = envConfig.getConfig().api.profileId

export const API_ENDPOINTS = {
  articleSearch: '/core/articles/search',
  // Invoice List (/app/invoice-list). The full path also carries a customer + profile
  // segment (e.g. `/karger/CHRONOS-LAL`), so callers match on this substring + POST
  // rather than the exact tail, which varies per environment/customer.
  invoiceManagement: '/core/inflow/invoicemanagement',
  agreements: `handlers/api/platform/institutionalAgreements/find/${profileId}`,
  agreementDetails: (pkid: number) => `handlers/api/platform/institutionalAgreement/find/${profileId}/${pkid}`,
  agreementCreate: `handlers/api/platform/institutionalAgreement/create/${profileId}`,
  // Journal Manager (/app/journals). The profile segment is the lower-case customer id
  // (e.g. `demopub`, `karger`), not API_PROFILE_ID, so these match on path shape only.
  journalManagement: /\/Core\/JournalManagement\//i,
  journalOverview: /\/Core\/JournalManagement\/JournalOverview\/(?!Collection\/)[^/?]+\/?(\?|$)/i,
  journalDetail: /\/Core\/JournalManagement\/Journal\/[^/]+\/([^/?]+)/i,
  collectionOverview: /\/Core\/JournalManagement\/CollectionOverview\/[^/?]+/i,
  collectionJournals: /\/Core\/JournalManagement\/JournalOverview\/Collection\/(\d+)/i,
}

/** Builds a full API URL using the active environment's API base URL. */
export const buildUrl = (endpoint: string): string => {
  return `${envConfig.getConfig().api.baseUrl}${endpoint}`
}

/** Returns the profileId and userId for the active environment. */
export const getApiParams = () => {
  const { api } = envConfig.getConfig()
  return {
    articleSearch: {
      profileId: api.profileId,
      userId: api.userId,
    }
  }
}