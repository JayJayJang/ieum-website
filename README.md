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
| Open or close the site to the public | `open` in `content/site.json` |

A portrait saved as `assets/portrait.jpg` replaces the logo on the Record page.

The picture on the first screen of Home and Contact is in `assets/joint`. The `-wide-` files show the same timbers drawn longer; windows wider than 8:5 use them.

Saving a change on the `main` branch rebuilds the site and puts it online (`.github/workflows/pages.yml`).

While `open` is `false`, every page asks for a password, and its content is in the file only encrypted. The password is the repository secret `SITE_PASSWORD` (Settings > Secrets and variables > Actions). After a change of the password, run the workflow again: Actions > Build and publish > Run workflow. A visitor's browser remembers the key for one week (`src/gate.js`) and then asks for the password again. Without a password nobody can open the site. While `open` is `true`, the site is public and the password is not used.

To build on your own computer with Node.js 22: `npm ci`, then `npm run build`. The finished site is in `dist/`.
