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
| Planetarium in the bottom right corner | `content/sky.json` for its words, `content/sky-tour.json` for the tour, `content/sky-names.json` for the names of stars and places |
| Show or hide the planetarium | `show` in `content/sky.json` |
| Date that the sitemap gives to search engines | `updated` in `content/site.json` |
| Open or close the site to the public | `open` in `content/site.json` |

A portrait saved as `assets/portrait.jpg` replaces the logo on the Record page.

The picture on the first screen of Home and Contact is in `assets/joint`. The `-wide-` files show the same timbers drawn longer; windows wider than 8:5 use them.

The icon in the bottom right corner opens the planetarium. It also has pages of its own, `/sky/` and `/ko/sky/`. The visitor's browser works out the sky from the tables in `assets/sky/data`; no other service is involved. It asks for a location only when the visitor presses the button for it, and the answer stays in that browser. The code is in `src/sky` and `lib/sky.mjs`, the icon in `src/sky-icon.js`, `src/sky-icon.css` and `src/sky/planet.css`. The sources of all pictures and tables are named in the planetarium itself, under Sky > Where the data comes from. While the site is closed, the pages of the planetarium ask for the password too, but its scripts, tables and pictures are not encrypted.

Saving a change on the `main` branch rebuilds the site and puts it online (`.github/workflows/pages.yml`).

While `open` is `false`, every page asks for a password, and its content is in the file only encrypted. The password is the repository secret `SITE_PASSWORD` (Settings > Secrets and variables > Actions). After a change of the password, run the workflow again: Actions > Build and publish > Run workflow. A visitor's browser remembers the key for one week (`src/gate.js`) and then asks for the password again. Without a password nobody can open the site. While `open` is `true`, the site is public and the password is not used.

`sitemap.xml` and `robots.txt` are written by the build and are online whether the site is open or closed. While it is closed, every page tells search engines not to list it (`noindex`), so the sitemap has no effect yet. Opening the site removes that note from every page. When you open it or change its content, set `updated` in `content/site.json` to that day.

The redirect from http to https is not in this repository. It is the switch Settings > Pages > Enforce HTTPS. After each publish the workflow checks it and shows the result on the page of the run.

To build on your own computer with Node.js 22: `npm ci`, then `npm run build`. The finished site is in `dist/`.
