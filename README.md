# animus-subject-doaj-articles

Directory of Open Access Journals article subject backend plugin for Animus.

This plugin uses the public DOAJ article search and article record endpoints to expose open access article metadata as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-doaj-articles
```

Optional environment:

- `DOAJ_ARTICLES_QUERY`: article search query, default `machine learning`
- `DOAJ_ARTICLES_API_URL`: API base URL, default `https://doaj.org/api`
- `DOAJ_ARTICLES_LOCAL_QUERY`: local post-fetch text filter
- `DOAJ_ARTICLES_LIMIT`: max articles from 1 to 50, default `10`

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
