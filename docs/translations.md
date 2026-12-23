# Languages: English and German

Brick DNN can be used in English and German. This page says how the language is chosen and
stored, what is translated, how it works in the frontend and the backend, and how to add or
change a translation.

## How the language is chosen

1. **First visit:** the browser's preferred language (`navigator.languages`, the first entry).
   German for `de`, `de-DE`, `de-AT` …, English for everything else.
2. **The switch** `EN | DE` in the header (on phones in the page menu) and on the login and
   sign-up pages changes the language at once, without reloading.
3. **Saved:** the choice is kept in the browser (`localStorage`, key `brickdnn:language`) and,
   while logged in, on the account (`UserProfile.language`). After logging in on another
   device the app takes the account's language; an account without one (older accounts)
   gets the language the app has at that moment. Signing up stores the app's language on the
   new account.
4. `<html lang>` follows the language (screen readers, hyphenation, the browser's own number
   fields).

The language of the account also decides the language of the **e-mails** the server sends
(confirming the address, password reset, security notices, the warning before an inactive
account is deleted): the account's language, else the language of the request that triggered
the e-mail, else English.

## What is translated and what is not

Translated: the texts of the app (pages, menus, forms, buttons, messages, notifications),
the descriptions of layers, parameters, preparation steps, examples and training options
from the server, validation and error messages of the account and sign-up (with Django's and
Django REST framework's own German messages), the e-mails, and on bilingual legal pages the
section of the chosen language.

Not translated, on purpose:

- generated PyTorch and scikit-learn code and the names in it;
- layer type names (`Linear`, `Conv2d`, `HistGradientBoostingClassifier` …), parameter names
  (`in_features`) and other identifiers;
- the MCP server and its tool descriptions: AI assistants read them, and they stay English
  whatever language the client asks for;
- the REST API without an `Accept-Language` header (scripts, curl): English;
- user content (network names, column names, comments) and the legal texts themselves.

German uses the Sie-form and the terms of German ML courses: *Verlustfunktion*, *Lernrate*,
*Batchgröße*, *Epochen*, *Gewichte*, *Merkmale*, *Zielspalte*, *Stichprobe*; established
English terms stay where German courses use them too (*Dropout*, *Early Stopping*,
*Weight Decay*, *One-hot*, *Embedding*).

## Numbers and dates

Numbers and dates are written with `Intl` in the language of the app: `1,234.5` and
*Nov 15, 2026* in English, `1.234,5` and *15.11.2026* in German (`frontend/src/i18n/format.ts`,
`currentLocale()`). Number fields (`NumberInput`) show a decimal comma in German; they
return numbers, so values sent to the API, saved in networks or written into generated code
always use a point. Parameter values on the canvas (`p = 0.2`) are written as the code has
them.

## Frontend

[i18next](https://www.i18next.com) with [react-i18next](https://react.i18next.com):

- `frontend/src/i18n/index.ts`: set-up, detection, `setLanguage`, `useLanguage`,
  `currentLocale`;
- `frontend/src/i18n/locales/en/*.ts`: the English texts, one file per area of the app
  (`builder.ts`, `training.ts` …), and `ui.ts` with the texts of all pages by area and file
  (`ui.data.RowsView.compareRowsOn`). English is the reference;
- `frontend/src/i18n/locales/de/*.ts`: the German texts with the same keys. Each file is
  typed `Messages<typeof en…>`, so a missing or extra key is a compiler error;
- `frontend/src/i18n/i18next.d.ts`: typed keys: `t('builder.toolbar.train')` must name an
  existing text;
- `frontend/src/i18n/mantine.tsx`: Mantine in the language (decimal comma of number fields,
  buttons of confirmation dialogs). The app uses no `@mantine/dates`;
- `frontend/src/i18n/LanguageSwitch.tsx`: the switch.

In components:

```tsx
const { t } = useTranslation();
<Button>{t('builder.toolbar.train')}</Button>
t('builder.toolbar.problems', { count })        // plurals: problems_one / problems_other
t('training.setup.deleteTitle', { name })       // interpolation: 'Delete “{{name}}”?'
<Trans i18nKey="builder.inspector.tipMerge" components={{ b: <b /> }} />  // markup
```

Outside components (formatting functions, notifications in callbacks) use `i18n.t(…)`.
Tags inside texts must not be named like HTML void elements (`<link>`, `<br>`, `<img>`):
react-i18next would treat them as empty.

Every request to the API carries `Accept-Language` with the app's language (not the
browser's), and the layer, step and training catalogues are loaded again when the language
changes.

Tests run in English (jsdom's browser language) and every test starts in English again
(`vitest.setup.mjs`). `frontend/src/i18n/i18n.test.tsx` fails when a key is missing in one of
the languages, a text is empty, or placeholders and tags differ between the languages.

## Backend

Django's gettext with `LOCALE_PATHS = backend/locale`:

- `brick_dnn_core/languages.py`: `ApiLocaleMiddleware` activates the language of
  `Accept-Language` (only `en` and `de`; without the header English; the MCP server always
  English) and answers with `Content-Language` and `Vary: Accept-Language`;
  `user_language()` picks the language of an e-mail;
- `brick_dnn_core/catalog.py`: the `brickdnn` package describes layers, steps, examples and
  options in English and knows no Django. The API translates their text fields (`label`,
  `help`, `description` …) with gettext when it returns them; identifiers stay;
- `brick_dnn_core/messages.py`: messages the `brickdnn` package builds from data (network
  analysis, training checks, run summaries and logs, readiness checks, preparation steps).
  The package writes them in English with f-strings; `templates()` reads its source with
  `ast` and turns every message into a template with numbered placeholders
  (`Kernel size {0} is larger than the (padded) input size {1}.`, context `brickdnn` in the
  `.po` file). The API's JSON renderer matches the text fields of every answer (`message`,
  `errors`, `warnings`, `summary`, `log` …) against them, sentence by sentence, and fills the
  values into the German template. Values are translated too where they are text of the
  package: a sentence put into another one, the label of a layer or a step, counts
  (`3 rows`), whole numbers (`3,072` is `3.072`) and the metrics of a run
  (`validation accuracy 97.1%` is `Validierungsgenauigkeit 97,1 %`). What the extraction
  cannot find is listed in `messages.py`: short and composed messages (`EXTRA_TEMPLATES`,
  e.g. `Finished: {0}`), the labels of the steps a readiness check offers (`LABEL_TEMPLATES`,
  matched only in `fix.label`) and what the training queue stores with a run; a test fails
  when such an entry is no longer in the source. The MCP server stays English; a message
  that matches no template stays English;
- `brick_dnn_core/activity_texts.py`: the agent activity and the approval requests. The
  server stores what an assistant did as English sentences (*Saved network “X” (#3), now
  version 4*); the activity page and the approvals of the web app get them translated:
  the module knows every sentence the describers build as a template with typed placeholders
  (an object such as *network “X” (#3)* with its German case, a count, a status, what came of
  it), matches the stored sentence and puts the translated values into the German template
  (*Netz „X“ (#3) gespeichert, jetzt Version 4*), so older entries are translated too. German
  phrases end with their verb; a summary of something done uses its participle
  (`PARTICIPLES`). Context `agent activity` in `django.po`, objects with their case
  (`agent activity (dative)`). Agents (`get_approval`) and the account export keep English;
  a sentence that matches no template shows as it is;
- `brick_dnn_core/notices.py`: every e-mail is written inside
  `translation.override(<recipient's language>)`;
- `backend/locale/de/LC_MESSAGES/django.po`: the German texts; `django.mo` next to it is
  compiled from it and committed, so neither the Docker image nor CI needs GNU gettext.

API: `GET /api/auth/me/` returns `language` (`""` while none was chosen),
`PATCH /api/auth/account/language/` with `{"language": "de"}` saves it (website login), and
`POST /api/auth/register/` takes an optional `language`.

`tests/test_languages.py` fails when a string has no German translation or the `.po`/`.mo`
files are out of date.

## German terms

One word per thing, the same in the app, the server's messages and the website:

| Thing | German | Not |
| ----- | ------ | --- |
| A training with its results (*run*) | **das Training**, plural **die Trainings** | Lauf, Läufe, Trainingslauf |
| Random inputs to check that a network learns | **zufällige Testdaten** | Demodaten |
| How the learning rate changes (*schedule*) | **Lernratenverlauf** | Scheduler |
| The saved states of a network (*History*) | **Versionen** | Verlauf (that is the course of a training) |
| A node of the network (*layer*) | **Schicht** | Baustein (only as a picture: „aus Bausteinen bauen“) |
| The steps that prepare a table (*preparation*) | **Aufbereitung** | Pipeline (except scikit-learn's) |
| A plan with its name | **der Free-Tarif**, **im Pro-Tarif** | Tarif Free |

Avoid doubles such as „ein Training trainieren“: „Das Training lief auf …“, „Trainieren Sie
das Netz …“. A test in `src/i18n/i18n.test.tsx` fails on „Lauf“, „Läufe“ and „Demodaten“ in
the German texts.

## Changing or adding a text

**Frontend:** add the key to the English file of the area (`locales/en/<area>.ts`) and the
same key to the German file (`locales/de/<area>.ts`), then use it with `t('<area>.<key>')`.
`npx tsc -b --noEmit` and `npx vitest run src/i18n` say what is missing.

New messages of the `brickdnn` package need nothing in the package: write them in English
as before and run `manage.py update_translations`, which adds their templates (context
`brickdnn`); translate them in the `.po` file. Keep the values in placeholders, not in the
literal text, and write a message as one f-string per variant (singular and plural as two
whole sentences, not `{'is' if n == 1 else 'are'}` inside one): a sentence glued together
from parts has no template. A short message (two words) or one that has to be put together
goes into `EXTRA_TEMPLATES` in `brick_dnn_core/messages.py`.

**Backend:** write new user-visible strings with `gettext` (or `gettext_lazy` for module
constants), with named placeholders (`gettext("Saved “%(name)s”.") % {"name": name}`), not
f-strings. Then

```bash
cd backend
python manage.py update_translations          # adds new strings to django.po, compiles django.mo
# translate the new entries (msgstr "") in locale/de/LC_MESSAGES/django.po
python manage.py update_translations          # compiles again
python manage.py update_translations --check  # what CI checks (pytest runs it too)
```

New descriptions in the layer or step catalogue are picked up the same way: the command reads
the catalogues and adds their texts.

## Adding a language

1. Frontend: add the code to `LANGUAGES` and `LANGUAGE_NAMES` in `frontend/src/i18n/index.ts`,
   copy `locales/de` to `locales/<code>`, translate it and register it in `LOADERS` (each
   language other than English is a chunk of its own, loaded when it is needed; name the chunk
   in `vite.config.mjs` like `locale-de`); extend `detectLanguage` and `currentLocale`.
2. Backend: add the code to `LANGUAGES` in `brick_dnn_site/settings.py`, to `LANGUAGES` and
   `LANGUAGE_CHOICES` in `brick_dnn_core/languages.py` and `LANGUAGES` in
   `brick_dnn_core/translations.py` (and the choices of `UserProfile.language`, with a
   migration), run `manage.py update_translations` and translate `locale/<code>/…/django.po`.
3. Legal pages: put `<page>.<code>.md` next to `<page>.md` (see
   [privacy.md](privacy.md#legal-pages-in-several-languages)).

## Known gaps

Still English in the German app:

- some values that the server or the package put into a translated message, e.g. single
  words such as the name of a split or a task inside a sentence, and decimal numbers outside
  the metrics of a run (*skewness 3.6*);
- results of preparation steps and a few readiness messages that are built from several
  clauses (e.g. the summary of an encoding step; the lines under a step are translated part
  by part, `DETAIL_TEMPLATES` in `messages.py`, and feature selection writes one sentence per
  method). Filling missing values and splitting dates
  write one whole sentence per case instead (`FILLED` in `data/steps/missing.py`, the date
  parts as a list that `messages.DATE_PARTS` translates part by part): the way for the others;
- messages of the package outside the translated modules: reading and importing files
  (`brickdnn/data/io.py`, `readers.py`), frozen datasets, training data loading and
  estimates, predictions of a file, and the explanation and inference modules; the Django
  side's own messages of billing, budgets, approvals (what agents are told), sharing and the
  training service (`training_service.py`, `data_service.py`) beyond the account and sign-up;
- a few composed sentences in the frontend whose parts come from separate texts read in
  German word order but are put together in English order (e.g. lists of counts);
- the test e-mail of `manage.py send_test_email` (for the operator).

They are translated step by step with the same mechanisms.
