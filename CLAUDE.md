# Notes for Claude

## Commits, pull requests and GitHub posts

- Both of us are named on every commit: Alexander Kühling <alexander.kuehling@gmx.net> as the
  author, and Claude as co-author with a `Co-Authored-By: Claude … <noreply@anthropic.com>`
  trailer.
- No other Claude attribution: no "Generated with Claude Code" line and no `Claude-Session: …`
  links or other links to Claude sessions — in commit messages, PR titles and descriptions,
  comments, code or docs.
- Write commit messages and PR descriptions as plain project history: what changed and why.

## UI and design

- Every change to the app's UI follows [`docs/design/wireframe.md`](docs/design/wireframe.md):
  its app shell, page templates, one primary action per view, component rules, tokens and the
  EN/DE glossary (German says „Training/Trainings“, not „Lauf/Läufe“). If a change has to depart
  from it, say so in the PR and update the wireframe in the same PR.
- Its look and motion follow the design concept „Atelier“,
  [`docs/design/design-concept.md`](docs/design/design-concept.md): colour roles, fonts, radius,
  depth, components, canvas, motion, dark mode. Where the concept departs from the wireframe (its
  section 13), the PR that implements the departure updates the wireframe. The decisions of the
  concept's section 15 are taken as proposed.
- New UI work comes from the wireframe's migration plan (section 7) and the concept's
  [`docs/design/implementation-plan.md`](docs/design/implementation-plan.md) where it can; mark
  steps that are done there.
- UI changes get before/after screenshots (phone 390 px and desktop 1280 px, EN and DE where text
  matters) that Alexander sees before the PR is merged.

