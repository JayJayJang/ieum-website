# ieumvc.com

Source of the IEUM Value Creator website, in English and Korean.

All text and data sit in `content/`, apart from the layout. Each text has an `en` and a `ko` version. The build stops if one is missing.

| To change | Open |
| --- | --- |
| Email, booking link, menu | `content/site.json` |
| Home page | `content/home.json` |
| Services and their filters | `content/services.json` |
| The first 100 days | `content/approach.json` |
| Career, talks | `content/record.json` |
| Conferences | `content/conferences.json` for the list, `content/conferences-text.json` for the words around it |
| Monthly issues and daily brief | `content/insights.json` |
| Contact page | `content/contact.json` |

A portrait saved as `assets/portrait.jpg` replaces the logo on the Record page.

Saving a change on the `main` branch rebuilds the site and puts it online (`.github/workflows/pages.yml`).

To build on your own computer with Node.js 22: `npm ci`, then `npm run build`. The finished site is in `dist/`.
