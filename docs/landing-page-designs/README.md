# Careers landing page: design directions

Mockups of four directions for the careers home page, plus the recommended combination on desktop and phone. They use the site's own fonts (Figtree, IBM Plex Sans), dark theme colours, logo and the roles from the seed data. The quote in the bento grid is a placeholder.

These are pictures, not code: nothing in the app has changed.

## Why the current side panel falls flat

- It shows **"0 Remote-friendly roles"**, which tells applicants what you don't offer.
- It repeats "5 open roles" from the pill above the headline.
- "Live" is a slogan in a number's place.
- It is the largest thing on the page, yet nothing in it can be clicked.

The page has better material: real roles (team, location, urgent, spots left), team and location filters, and the one thing most careers sites can't offer: **applicants see their status live, and interviews happen in the browser.**

## 1. Search-first hero

![Search-first](1-search-first.png)

The side panel becomes a live "Hiring now" list of real roles, and the hero gets a search box with team chips. Applicants come to find a job, so the first screen lets them start. Works with 3 roles or 30.

## 2. Status tracker as the hero

![Status tracker hero](2-status-tracker-hero.png)

The side panel shows the status page an applicant actually gets: the stage stepper, today's interview with a Join button, and past steps. It proves "you always know where you stand" instead of claiming it. The "Reply within 5 days" promise is a placeholder; keep it only if the team commits to it.

## 3. Bento grid

![Bento grid](3-bento-grid.png)

Uneven tiles, each doing a job: the urgent role (large), interviews in the browser, the status stepper, a team quote, and the other open roles. Modern and visual, but every tile needs real content or it repeats today's problem.

## 4. The job board is the page

![Job board first](4-job-board-first.png)

A one-line headline, then filters and the full role list. Best when there are dozens of openings; with 5 it looks sparse, so not yet.

## Recommended: 1 + 2

![Recommended, desktop](5-recommended-search-plus-tracker.png)

- **Hero:** search, team chips and the live "Hiring now" list.
- **Second section** (replacing "Three simple steps"): the status tracker, showing the steps instead of describing them.
- **Then:** role cards.
- Counts appear only where they are real and useful (inside the team chips), and a zero is never shown.

On a phone the list and tracker stack under the search:

<img src="6-recommended-phone.png" alt="Recommended, phone" width="390">

## Demo: the style of "landing page sample.mp4"

[`demo/index.html`](demo/index.html) is a working demo of the careers page. Open it in a browser (double-click it): it runs offline. The two `landing-page-demo-*.png` files show the whole page on desktop and on a phone.

The first screen holds the whole hero on any common screen, from a 360 × 640 phone to a 1920 × 1080 monitor: headline, buttons, the hiring pipeline and the teams that are hiring.

It keeps the video's dark look and the moving hiring pipeline, and leaves out the common signs of AI-generated design:

- One font family, no italic serif, no tight letter spacing, no full stops in headings.
- No eyebrow labels, tag pills, numbered steps, fake browser bars or symbol icons.
- No gradients, glows, borders or dividers. Sections are separated by space, and surfaces by a slightly lighter background.
- A small palette: one background, two surfaces, two text colours, one accent, green for hired and amber for urgent.
- Short copy, and one simple status preview instead of several detailed mock screens.

### How it moves

- Buttons shrink to 97% when pressed. Hover effects only apply with a mouse, not on touch screens.
- Things that appear or disappear use a custom ease-out curve. Pipeline cards moving between stages use ease-in-out.
- Most interface transitions take 120–260 ms. Headings appear word by word, staggered 45 ms apart, and sections fade in as you scroll.
- Pipeline cards move along a small arc and get slightly larger, with a deeper shadow, while they move. They leave along an arc: hires rise, rejected applicants drop. Each stage holds one applicant at a time, so cards never overlap.
- Nothing grows from zero size: new cards fade in from the left of the track.
- Hovering a role row moves its arrow, and hovering a button moves the button's arrow.
- Role filters and search update the list instantly while you type. Only the role count animates, rolling to the new number.
- The phone menu opens from the menu button, and the menu and close icons swap in place with a short blur.
- Links and filters have touch targets of at least 40–44 px.
- Pipeline movement is GPU-accelerated (`translate3d`), so it doesn't shake.
- Everything stops for people who choose reduced motion in their system settings.

### When it goes into the app

- **Data:** the roles, team counts and role count come from live data instead of the demo's fixed copy.
- **Light theme:** the site also has a light theme, so the page needs a light version.
- **Testimonials:** replace the sample quotes with real ones, or drop the section until there are some.
