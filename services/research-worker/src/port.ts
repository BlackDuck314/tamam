/**
 * The Research worker's only window on the world: a web search port and a page fetch port. Implementations: the
 * in-memory fake (`./testing`) and the real adapters in `./adapters` (Firecrawl, Perplexity, plain HTTP fetch). Real
 * adapters are exercised only against local fake servers; live use is PENDING-REAL.
 */
export interface SearchHit {
  url: string;
  title: string;
  publisher?: string;
  /** Publication date as given by the source (free text, e.g. "2026-10-12"). */
  published?: string;
  snippet: string;
}

export interface FetchedPage {
  url: string;
  /** Raw page content: HTML, Markdown or plain text. Untrusted. */
  content: string;
  contentType: "html" | "markdown" | "text";
  title?: string;
  publisher?: string;
  published?: string;
}

export interface SearchPort { search(query: string, opts: { limit: number }): Promise<SearchHit[]> }
export interface FetchPort { fetch(url: string): Promise<FetchedPage | null> }

export class WebPortError extends Error {
  constructor(readonly code: "bad_status" | "bad_response" | "timeout" | "refused_url" | "too_large", message: string) {
    super(message);
    this.name = "WebPortError";
  }
}
