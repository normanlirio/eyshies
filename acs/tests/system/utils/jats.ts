/**
 * Minimal reader for the JATS XML the admin Submission Tools page renders
 * (Submission Tools → "View Generated XML").
 *
 * Only the affiliation block is modelled, because that is all the affiliation
 * round-trip suite asserts on. A real XML parser would be overkill: the
 * generator emits one flat `<aff>` element per affiliation, with no nesting and
 * no namespaces inside it. Shape confirmed live 2026-10-21:
 *
 *   <aff id="C15B347C-C2DC-4103-B458-81E111413A0E">
 *     <institution>Glas Trosch Holding AG</institution>
 *     <institution-id institution-id-type="Ringgold">618415</institution-id>
 *     <addr-line content-type="city">Bützberg</addr-line>
 *     <addr-line content-type="zipcode">4922</addr-line>
 *     <addr-line content-type="state">Bern</addr-line>
 *     <country specific-use="CH">Switzerland</country>
 *   </aff>
 *
 * Elements the organization has no value for are OMITTED, not emitted empty —
 * an organization with no postal code simply has no `zipcode` addr-line — so
 * every field here falls back to '' rather than being optional.
 */

/** One `<aff>` element from the generated XML. */
export interface JatsAffiliation {
  /** The `id` attribute, referenced by each author's `<xref ref-type="aff">`. */
  id: string;
  institution: string;
  city: string;
  state: string;
  /** Zip / postal code. '' when the organization has none in the directory. */
  zipCode: string;
  /** Country name as rendered, e.g. "Switzerland" or "Philippines (the)". */
  country: string;
  /** The `specific-use` attribute on `<country>` — an ISO 3166 alpha-2 code. */
  countryCode: string;
}

/** Turns the five XML entities back into the characters they stand for. */
function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, '\'')
    // &amp; last, so "&amp;lt;" decodes to "&lt;" rather than "<".
    .replace(/&amp;/g, '&');
}

/** Reads the text of the first `<tag>` in `block`, or '' when it is absent. */
function tagText(block: string, tag: string): string {
  // The `>` after the tag name keeps `<institution>` from also matching
  // `<institution-id ...>`, which sits right next to it in every aff block.
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return match ? decodeEntities(match[1]).trim() : '';
}

/** Reads the `<addr-line content-type="...">` of one kind, or '' when absent. */
function addrLine(block: string, contentType: string): string {
  const match = new RegExp(
    `<addr-line content-type="${contentType}">([\\s\\S]*?)</addr-line>`,
  ).exec(block);
  return match ? decodeEntities(match[1]).trim() : '';
}

/**
 * Every `<aff>` element in the generated XML, in document order.
 *
 * @param xml - the XML exactly as the Submission Tools viewer renders it
 */
export function parseAffiliations(xml: string): JatsAffiliation[] {
  const affiliations: JatsAffiliation[] = [];

  for (const match of xml.matchAll(/<aff\b([^>]*)>([\s\S]*?)<\/aff>/g)) {
    const [, attributes, block] = match;
    const country = /<country(?:\s+specific-use="([^"]*)")?>([\s\S]*?)<\/country>/.exec(
      block,
    );

    affiliations.push({
      id: /id="([^"]*)"/.exec(attributes)?.[1] ?? '',
      institution: tagText(block, 'institution'),
      city: addrLine(block, 'city'),
      state: addrLine(block, 'state'),
      zipCode: addrLine(block, 'zipcode'),
      country: country ? decodeEntities(country[2]).trim() : '',
      countryCode: country?.[1] ?? '',
    });
  }

  return affiliations;
}
