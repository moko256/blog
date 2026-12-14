## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Playwright

Playwright is available. `e2e/screenshot.spec.mjs` takes a screenshot of the home page. Run it with:

```
pnpm run test:e2e
```

That command sets `BLOG_DEV_PREVIEW=1` and passes it into `pnpm build` before `astro preview`, so the screenshot includes `blog/dev`.

## Dev folder preview

`blog/dev` is included during `astro dev`. To include those posts in a production build, set `BLOG_DEV_PREVIEW=1`:

```
BLOG_DEV_PREVIEW=1 pnpm build
```

`pnpm run test:e2e` passes the same variable into its build.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
