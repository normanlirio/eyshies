/**
 * The pool of organizations the affiliation → XML round-trip suite picks from.
 *
 * Affiliations are NOT extracted from the manuscript file — the author has to
 * add them by hand — so the suite adds its own and then checks that what the
 * directory auto-filled (country / city / state / zip) is what the generated
 * JATS XML carries. Which organizations a run uses is randomized, so a green
 * run means the round-trip holds for arbitrary directory records rather than
 * for one memorised example.
 *
 * Every entry here is an organization that ALREADY resolves in the affiliation
 * typeahead on a green test — they are the ones `fileupload`/`authorinfo`
 * regression and the auth specs use — so randomizing between them cannot turn
 * the suite red on a name the directory has never heard of. Add a new one only
 * after confirming it resolves; an unresolvable name fails as a typeahead
 * timeout, which reads like a broken selector.
 *
 * `hasZip` is documentation, not an assertion: the suite reads whatever the
 * directory fills in rather than expecting a value, because organization
 * records change (see the "Organizations have zip codes" work in
 * TEST_BACKLOG.md). It is here so the pool keeps covering BOTH shapes — an
 * organization with a postal code and one without — since the XML omits the
 * `zipcode` addr-line entirely for the latter.
 */
export interface AffiliationOrganization {
  /** Exact name to type into the affiliation typeahead. */
  name: string;
  /** Whether the directory record carried a postal code when last checked. */
  hasZip: boolean;
}

export const AFFILIATION_ORG_POOL: readonly AffiliationOrganization[] = [
  // Verified live 2026-09-01 for the Zip / Postal Code regression (TC_104-107).
  { name: 'Dr Ernst Kole', hasZip: true },
  { name: 'Glas Trosch Holding AG', hasZip: true },
  { name: 'Doctor A A Mirza', hasZip: true },
  { name: 'ESS Ecology', hasZip: true },
  // The no-postal-code mirror case (TC_108) — the XML has no zipcode line.
  { name: 'University of New South Wales', hasZip: false },
  // Used by the registration / logout specs' affiliation step (ORG_WARSAW).
  { name: 'Ernst Gohner Stiftung', hasZip: true },
  { name: 'GL PharmTech', hasZip: true },
] as const;

/**
 * Picks `count` distinct organizations at random.
 *
 * Always includes at least one organization with a postal code and one
 * without, so a run cannot accidentally skip either XML shape. Callers must log
 * what came back — a failure is only diagnosable if the report says which
 * organizations that run used.
 *
 * @param count - how many organizations to pick (at least 2, at most the pool)
 */
export function pickRandomOrganizations(count: number): AffiliationOrganization[] {
  const withZip = AFFILIATION_ORG_POOL.filter((org) => org.hasZip);
  const withoutZip = AFFILIATION_ORG_POOL.filter((org) => !org.hasZip);

  if (count < 2 || count > AFFILIATION_ORG_POOL.length) {
    throw new Error(
      `pickRandomOrganizations: count must be between 2 and ${AFFILIATION_ORG_POOL.length}, got ${count}`,
    );
  }

  const picked = [pickOne(withZip), pickOne(withoutZip)];
  const remaining = AFFILIATION_ORG_POOL.filter((org) => !picked.includes(org));

  return shuffle([...picked, ...shuffle(remaining).slice(0, count - 2)]);
}

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
