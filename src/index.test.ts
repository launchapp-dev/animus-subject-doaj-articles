import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://doaj.org/api",
  query: "machine learning",
  limit: 10,
};

const article = {
  id: "000122f776cb4f27b0f575971a4bed38",
  created_date: "2025-01-17T18:52:28Z",
  last_updated: "2025-08-20T01:49:50Z",
  bibjson: {
    identifier: [
      { id: "10.46481/jnsps.2025.2273", type: "doi" },
      { id: "2714-2817", type: "pissn" },
      { id: "2714-4704", type: "eissn" },
    ],
    journal: {
      volume: "7",
      number: "1",
      country: "NG",
      issns: ["2714-2817", "2714-4704"],
      publisher: "Nigerian Society of Physical Sciences",
      language: ["EN"],
      title: "Journal of Nigerian Society of Physical Sciences",
    },
    month: "February",
    keywords: ["Algorithm", "Dataset", "Dimensionality reduction", "Feature selection"],
    year: "2025",
    subject: [{ code: "QC1-999", scheme: "LCC", term: "Physics" }],
    author: [
      { affiliation: "Department of Computer Science", name: "PHILEMON UTEN EMMOH" },
      { affiliation: "Department of Computer Science", name: "christopher ifeanyi Eke" },
      { affiliation: "Department of Computer Science", name: "Timothy Moses" },
    ],
    link: [{ content_type: "HTML", type: "fulltext", url: "https://journal.nsps.org.ng/index.php/jnsps/article/view/2273" }],
    abstract: "Selection of important features is very vital in machine learning tasks.",
    title: "A feature selection and scoring scheme for dimensionality reduction in a machine learning task",
  },
};

describe("DOAJ article helpers", () => {
  it("builds ids", () => {
    expect(articleSubjectId("000122f776cb4f27b0f575971a4bed38")).toBe("doaj.article:000122f776cb4f27b0f575971a4bed38");
    expect(parseArticleSubjectId("doaj.article:000122f776cb4f27b0f575971a4bed38")).toBe("000122f776cb4f27b0f575971a4bed38");
    expect(() => parseArticleSubjectId("doaj.article:not-valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, article, "2026-05-29T20:00:00Z");
    expect(subject.id).toBe("doaj.article:000122f776cb4f27b0f575971a4bed38");
    expect(subject.kind).toBe("doaj.article");
    expect(subject.title).toBe("A feature selection and scoring scheme for dimensionality reduction in a machine learning task");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("fulltext");
    expect(subject.assignee).toBe("Nigerian Society of Physical Sciences");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://doi.org/10.46481/jnsps.2025.2273");
    expect(subject.custom?.doaj_id).toBe("000122f776cb4f27b0f575971a4bed38");
  });

  it("extracts article fields", () => {
    expect(articleId(article)).toBe("000122f776cb4f27b0f575971a4bed38");
    expect(titleFromRecord(article)).toBe("A feature selection and scoring scheme for dimensionality reduction in a machine learning task");
    expect(identifierValue(article, "doi")).toBe("10.46481/jnsps.2025.2273");
    expect(fullTextUrlFromRecord(article)).toBe("https://journal.nsps.org.ng/index.php/jnsps/article/view/2273");
    expect(canonicalUrlFromRecord(article)).toBe("https://doi.org/10.46481/jnsps.2025.2273");
    expect(descriptionFromRecord(article)).toBe("Journal of Nigerian Society of Physical Sciences | 2025 | PHILEMON UTEN EMMOH, christopher ifeanyi Eke, Timothy Moses");
    expect(nativeStatus({ ...article, bibjson: { ...article.bibjson, link: [], identifier: [] } })).toBe("article");
    expect(statusFromRecord({})).toBe("ready");
    expect(priorityFromRecord({ ...article, bibjson: { ...article.bibjson, link: [] } })).toBe(3);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(article)).toEqual(["doaj", "open-access", "article", "fulltext", "journal:journal-of-nigerian-society-of-physical-sciences", "publisher:nigerian-society-of-physical-sciences", "country:ng", "doi", "subject:physics"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "feature selection" }, article)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, article)).toBe(false);
    expect(matchesFilters(config, article, { labels_all: ["doaj", "doi"] })).toBe(true);
  });

  it("normalizes search responses", () => {
    expect(recordsFromSearchResponse({ total: 2, results: [article, { ...article, id: "000134bd78f94c829350f855e4f681d0" }] }, 1)).toEqual([article]);
    expect(recordsFromSearchResponse({ total: 0 }, 10)).toEqual([]);
  });
});
