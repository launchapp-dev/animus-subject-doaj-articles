import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-doaj-articles";
const VERSION = "0.1.0";
const SUBJECT_KIND = "doaj.article";
const DEFAULT_API_URL = "https://doaj.org/api";
const DEFAULT_QUERY = "machine learning";

interface Config {
  apiUrl: string;
  query: string;
  localQuery?: string;
  limit: number;
}

interface DoajSearchResponse<T> {
  total?: number;
  page?: number;
  pageSize?: number;
  timestamp?: string;
  results?: T[];
}

interface DoajIdentifier {
  id?: string;
  type?: string;
}

interface DoajAuthor {
  affiliation?: string;
  name?: string;
  orcid_id?: string;
}

interface DoajLink {
  content_type?: string;
  type?: string;
  url?: string;
}

interface DoajSubjectTerm {
  code?: string;
  scheme?: string;
  term?: string;
}

interface DoajArticle {
  id?: string;
  created_date?: string;
  last_updated?: string;
  bibjson?: {
    abstract?: string;
    author?: DoajAuthor[];
    identifier?: DoajIdentifier[];
    journal?: {
      country?: string;
      issns?: string[];
      language?: string[];
      number?: string;
      publisher?: string;
      title?: string;
      volume?: string;
    };
    keywords?: string[];
    link?: DoajLink[];
    month?: string;
    subject?: DoajSubjectTerm[];
    title?: string;
    year?: string;
  };
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("DOAJ_ARTICLES_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("DOAJ_ARTICLES_QUERY") ?? DEFAULT_QUERY,
    localQuery: optionalEnv("DOAJ_ARTICLES_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("DOAJ_ARTICLES_LIMIT"), 10, 50),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function articleId(record: DoajArticle): string {
  return record.id ?? "";
}

function articleSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseArticleSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!/^[a-f0-9]{32}$/i.test(value)) throw new Error(`expected id '${SUBJECT_KIND}:<doaj-article-id>', got '${id}'`);
  return value;
}

function titleFromRecord(record: DoajArticle): string {
  return record.bibjson?.title || articleId(record);
}

function identifierValue(record: DoajArticle, type: string): string | undefined {
  return record.bibjson?.identifier?.find((identifier) => identifier.type?.toLowerCase() === type.toLowerCase())?.id;
}

function fullTextUrlFromRecord(record: DoajArticle): string | undefined {
  return record.bibjson?.link?.find((link) => link.type?.toLowerCase() === "fulltext" && link.url)?.url ?? record.bibjson?.link?.find((link) => link.url)?.url;
}

function canonicalUrlFromRecord(record: DoajArticle): string | undefined {
  const doi = identifierValue(record, "doi");
  if (doi) return `https://doi.org/${doi}`;
  return fullTextUrlFromRecord(record);
}

function nativeStatus(record: DoajArticle): string {
  if (fullTextUrlFromRecord(record)) return "fulltext";
  if (identifierValue(record, "doi")) return "doi";
  return "article";
}

function statusFromRecord(record: DoajArticle): SubjectStatus {
  return articleId(record) && titleFromRecord(record) ? "done" : "ready";
}

function priorityFromRecord(record: DoajArticle): number {
  if (identifierValue(record, "doi") && fullTextUrlFromRecord(record)) return 2;
  if (identifierValue(record, "doi")) return 3;
  return 4;
}

function labelsFromRecord(record: DoajArticle): string[] {
  const labels = new Set<string>(["doaj", "open-access", "article", nativeStatus(record)]);
  const bibjson = record.bibjson;
  const journal = bibjson?.journal;
  if (journal?.title) labels.add(`journal:${normalizeLabelValue(journal.title)}`);
  if (journal?.publisher) labels.add(`publisher:${normalizeLabelValue(journal.publisher)}`);
  if (journal?.country) labels.add(`country:${journal.country.toLowerCase()}`);
  if (identifierValue(record, "doi")) labels.add("doi");
  if (fullTextUrlFromRecord(record)) labels.add("fulltext");
  for (const subject of bibjson?.subject ?? []) {
    if (subject.term) labels.add(`subject:${normalizeLabelValue(subject.term)}`);
  }
  return [...labels];
}

function descriptionFromRecord(record: DoajArticle): string {
  const bibjson = record.bibjson;
  return [bibjson?.journal?.title, bibjson?.year, bibjson?.author?.map((author) => author.name).filter(Boolean).slice(0, 3).join(", ")].filter(Boolean).join(" | ");
}

function subjectFromRecord(_config: Config, record: DoajArticle, fetchedAt = new Date().toISOString()): Subject {
  const bibjson = record.bibjson;
  return {
    id: articleSubjectId(articleId(record)),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: record.created_date || fetchedAt,
    updated_at: record.last_updated || record.created_date || fetchedAt,
    labels: labelsFromRecord(record),
    assignee: bibjson?.journal?.publisher,
    url: canonicalUrlFromRecord(record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      doaj_id: record.id,
      doi: identifierValue(record, "doi"),
      pissn: identifierValue(record, "pissn"),
      eissn: identifierValue(record, "eissn"),
      journal_title: bibjson?.journal?.title,
      journal_publisher: bibjson?.journal?.publisher,
      journal_country: bibjson?.journal?.country,
      journal_issns: bibjson?.journal?.issns,
      year: bibjson?.year,
      month: bibjson?.month,
      authors: bibjson?.author?.map((author) => author.name).filter(Boolean),
      keywords: bibjson?.keywords,
      subjects: bibjson?.subject?.map((subject) => subject.term).filter(Boolean),
      fulltext_url: fullTextUrlFromRecord(record),
      abstract: bibjson?.abstract,
      raw: record,
    },
  };
}

function recordsFromSearchResponse(response: DoajSearchResponse<DoajArticle>, limit: number): DoajArticle[] {
  return (response.results ?? []).slice(0, limit);
}

function matchesConfiguredFilters(config: Config, record: DoajArticle): boolean {
  if (!config.localQuery) return true;
  const bibjson = record.bibjson;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    articleId(record),
    titleFromRecord(record),
    bibjson?.abstract,
    bibjson?.journal?.title,
    bibjson?.journal?.publisher,
    bibjson?.journal?.country,
    bibjson?.keywords?.join(" "),
    bibjson?.subject?.map((subject) => subject.term).join(" "),
    bibjson?.author?.map((author) => [author.name, author.affiliation, author.orcid_id].filter(Boolean).join(" ")).join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: DoajArticle, params: SubjectListParams): boolean {
  if (!articleId(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class DoajArticlesClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, configure?: (url: URL) => void): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    configure?.(url);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`DOAJ API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async search(): Promise<DoajArticle[]> {
    const response = await this.requestJson<DoajSearchResponse<DoajArticle>>(`/search/articles/${encodePart(this.config.query)}`, (url) => {
      url.searchParams.set("page", "1");
      url.searchParams.set("pageSize", String(this.config.limit));
    });
    return recordsFromSearchResponse(response, this.config.limit);
  }

  async get(id: string): Promise<DoajArticle> {
    return this.requestJson<DoajArticle>(`/articles/${encodePart(id)}`);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: DoajArticlesClient; config: Config } | null = null;
  const runtime = (): { client: DoajArticlesClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new DoajArticlesClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.search();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseArticleSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["article", "doi", "fulltext"],
        status_dispatch_hints: [{ native_status: "fulltext", status: "done" }],
        custom_fields: ["doaj_id", "doi", "pissn", "eissn", "journal_title", "journal_publisher", "journal_country", "journal_issns", "year", "month", "authors", "keywords", "subjects", "fulltext_url", "abstract", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.search();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  DoajArticlesClient,
  articleId,
  articleSubjectId,
  canonicalUrlFromRecord,
  descriptionFromRecord,
  fullTextUrlFromRecord,
  identifierValue,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseArticleSubjectId,
  priorityFromRecord,
  recordsFromSearchResponse,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Directory of Open Access Journals article subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "DOAJ_ARTICLES_QUERY", description: `Optional DOAJ article search query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "DOAJ_ARTICLES_API_URL", description: `Optional DOAJ API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "DOAJ_ARTICLES_LOCAL_QUERY", description: "Optional local text query applied to articles after fetch.", required: false },
    { name: "DOAJ_ARTICLES_LIMIT", description: "Optional maximum article count from 1 to 50. Defaults to 10.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
