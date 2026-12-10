# Design

The target picture for the app's UI and how to get there. Written in German (December 2026).

- [`wireframe.md`](wireframe.md) – the unified wireframe and patterns: app shell, page templates,
  the main flow Data → Network → Training → Results with one primary action per view, component
  rules, tokens (Mantine theme), the EN/DE glossary and the migration plan in PR-sized steps.
- [`wireframe.html`](wireframe.html) – the same wireframes to look at (desktop and phone side by
  side, light and dark). Open the file in a browser.
- [`ux-audit-2026-12.md`](ux-audit-2026-12.md) – the audit the wireframe answers: findings per
  area with severity, fix and effort.
- [`design-concept.md`](design-concept.md) – the design concept „Atelier“, the visual and motion
  layer on top of the wireframe: tokens, components, page templates, canvas, motion, dark mode,
  accessibility, fonts and CSP, landing pages; where it departs from the wireframe (section 13)
  and the decisions (section 15). [`design-concept.html`](design-concept.html) shows it in a
  browser, with the pictures in [`images/`](images/) (listed in its appendix A).
- [`implementation-plan.md`](implementation-plan.md) – the concept in PR-sized steps, with files,
  acceptance criteria and screenshots for each.

The app's fonts (Inter, Fraunces, JetBrains Mono; SIL Open Font License) are checked in under
`frontend/src/fonts/`; `frontend/scripts/fontbuild.py` makes them again from the fontsource
packages (its docstring has the commands).

Decisions taken since: German uses „Training/Trainings“ instead of „Lauf/Läufe“. The decisions
of the concept's section 15 are taken as proposed: the serif face only for page titles, dialog
and empty-state titles and the lead word of a note (result figures are Inter 600 with the name
of their metric under them, decision 8 of section 15); the landing page's hero lead
in two sentences; steps 0–12 of the plan before the launch; fields with a 3:1 border; landing
screenshots in light only; the phone header shows guests only "Sign up"; "Pricing" moves to the
account menu (signed in) and the help menu (guests) once the header link goes.
