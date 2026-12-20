# OpenTick packs

A **pack** is one small JSON file that carries **sections**, **themes**, **icon sets**, **extra fields for tasks and notes** and/or **quick buttons** from one person to another.
It is the format behind *Settings → Sections & packs* (export, add from a file, add from pasted text, **add by code**) and the **pack library**: everything the library lists is
one of these files. A **bundle** is a short list of packs that is installed with one code.

> **The complete guide for authors is in the pack library's documentation:** **[OpenTick-Packs/docs](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/README.md)** has one page for every part of a pack (sections, look, themes, task fields, buttons, icons, bundles, permissions, updates, publishing). This page is the reference for what the app itself accepts: formats 1 and 2 in full, format 3 in summary.

- [What a pack is (and is not)](#what-a-pack-is-and-is-not) · [Format](#format) · [Sections](#sections) · [Fields](#fields) · [Entries](#entries) · [Themes](#themes) · [Format 5](#format-5-read-and-write-every-section) · [Format 3](#format-3-look-fields-buttons-icons-and-updates) · [Format 4](#format-4-references-slots-and-links-to-any-section) · [Format 6](#format-6-panels-drawing-a-fuller-theme-and-more-sections) · [Limits](#limits)
- [How the app reads a pack](#how-the-app-reads-a-pack) · [Making and sharing one](#making-and-sharing-one) · [The pack library](#the-pack-library) · [Updating](#updating-a-pack) · [Compatibility](#compatibility)

## What a pack is (and is not)

A pack is **data**, with one exception that is off until you turn it on: the code of a *panel* (see "Format 6" below). It has no scripts that run in the app, no remote files and no code that touches your data on its own: a section is a list of named fields and some optional starter
entries; a theme is a set of colour variables and, optionally, a little CSS that OpenTick cleans and fences in to that theme (it cannot load anything, reach outside the theme or hide the app's own controls); an icon set is drawings that OpenTick rebuilds from a short list of SVG shapes. OpenTick checks everything in a file and cuts it down to what the format knows *before* keeping anything,
and nothing in a pack is ever run in the app itself or inserted as HTML. (A panel's code runs only in a sandbox that has no internet and no access to the app or your data, only after you turn that panel on, and it can ask the app for something only through a permission you gave the pack.) Adding a pack only **adds** (new sections with new ids, new themes, new buttons, new icon sets). It never changes or
removes what you already have, never reads your data, never contacts the internet and never switches the theme you are using. A pack that wants to do more than that (add buttons, add fields to every task or note, create tasks, set reminders, and from format 5 read, change or delete records in any section) has to **ask**, and nothing is allowed until the person ticks it ([permissions](#permissions-permissions)). Updating a pack you already have is the one case where a pack's *own* parts are changed, in place: see [Updating a pack](#updating-a-pack).

## Format

```json
{
  "opentick": "pack",
  "format": 1,
  "id": "reading-list",
  "name": "Reading list",
  "version": "1.0.0",
  "author": "Your name",
  "description": "Books to read, reading now and finished.",
  "license": "CC0-1.0",
  "homepage": "https://example.com/reading-list",
  "sections": [ … ],
  "themes":   [ … ]
}
```

| Key | Meaning |
| --- | --- |
| `opentick` | Always `"pack"`. A file without it is refused. |
| `format` | `1` for a pack that uses only what 0.9.0 knew, `2` for a pack that uses [advanced fields](#advanced-fields-format-2), [actions, related entries, reminders or permissions](#actions-related-entries-reminders-and-permissions-format-2), `3` for a pack that uses [what 0.10.0 added](#format-3-look-fields-buttons-icons-and-updates), `4` for a pack that uses [what 0.10.1 added](#format-4-references-slots-and-links-to-any-section). Use the lowest number that holds everything in the pack (the app's *Export as a pack* does). An OpenTick older than the pack's format refuses it politely and says a newer OpenTick is needed; this version shows a **warning** for a format newer than it knows and reads the parts it recognises. |
| `requires` | Optional, `{ "app": "0.10.0" }`: the OpenTick version the pack was made for. A pack that needs a newer app than yours shows a **warning** and you can still go on; it is not an error. |
| `id` | Lower-case words joined by hyphens (40 characters at most). |
| `name`, `description`, `author`, `version`, `license`, `homepage` | Shown when the pack is previewed. `homepage` must be `https://` or `http://`. The library asks for a semantic version (`1.2.3`) and an open licence (see [The pack library](#the-pack-library)). |
| `sections`, `themes`, `extends`, `buttons`, `icons` | At least one of them must have something in it. |

## Sections

```json
{
  "name": "Books", "icon": "book-open", "color": "#8e5cf7", "title": "Title",
  "view": "cards", "checkable": false,
  "sort": { "f": "rating", "dir": "desc" }, "group": "status",
  "fields": [ … ], "entries": [ … ]
}
```

| Key | Meaning |
| --- | --- |
| `name` | The section's name in the sidebar (40 characters). Required. |
| `icon` | An icon name from OpenTick's icon set (for example `book-open`, `leaf`, `home`, `graduation`, `gift`, `map`). An unknown name falls back to a default icon. |
| `color` | `#rgb` or `#rrggbb`. |
| `title` | What each entry's first line is called (“Title”, “Recipe”, “Place”). |
| `view` | `list`, `cards` or `table`. People can change it later. |
| `checkable` | `true` gives every entry a tick box, so the section works like a to-do list. |
| `sort` | `{ "f": <field key>, "dir": "asc" \| "desc" }`. `f` may also be `"title"` or `"created"` (date added). Entries with no value for the field go last either way. |
| `group` | The key of a `select` or `check` field to group by, or `""`. |

## Fields

Each field is `{ "key", "name", "type", "opts" }`. `key` (letters, digits, `-` and `_`, 24 characters) is how entries refer to the field inside the pack; OpenTick gives every field a fresh id when the pack is added.

| `type` | Value in an entry | Notes |
| --- | --- | --- |
| `text` | a string (500 characters) | one line |
| `note` | a string (5 000 characters) | several lines, Markdown |
| `number` | a number | |
| `date` | `"YYYY-MM-DD"` | |
| `check` | `true` | a tick box; leave it out for unticked |
| `select` | one of `opts` | `opts` is the list of choices (30 at most, 40 characters each); also what `group` and `sort` follow |
| `rating` | `1` to `5` | shown as stars |
| `url` | `"https://…"` | only `http` and `https` links are ever made clickable |
| `tags` | `["a", "b"]` | lower-case words |
| `multiselect` | `["a", "b"]` | several of `opts` (format 2) |
| `calculated` | *(none: it is worked out)* | read-only, from a `formula` (format 2) |

## Advanced fields (format 2)

A field can say much more than its type. Every property below is optional; a pack that uses any of them (or `multiselect`, `calculated`, `groups` or `templates`) is `"format": 2`.

```json
{
  "key": "pages-read", "name": "Pages read", "type": "number",
  "description": "Where you are now", "placeholder": "e.g. 120", "default": 0, "required": false,
  "min": 0, "max": 5000, "integer": true,
  "format": { "unit": "pages", "decimals": 0, "thousands": true },
  "group": "progress",
  "visibleWhen": { "field": "status", "in": ["Reading", "Finished"] }
}
```

| Property | Applies to | Meaning |
| --- | --- | --- |
| `description` | every type | A line of help under the field (200 characters). |
| `placeholder` | text, note, url, number, date, select, tags, multiselect | The grey hint in an empty box (60). |
| `default` | every type but `calculated` | What a **new** entry starts with. A date may be `"today"`. It must fit the field's own rules, or it is left out. |
| `required` | every type but `check` and `calculated` | An entry cannot be saved while the field is shown and empty. |
| `min`, `max` | `number`: the smallest and largest value. `date`: `"YYYY-MM-DD"` or `"today"`. `multiselect`, `tags`: how many may be chosen. | A range nobody could meet (`min` above `max`) is left out, with a warning. |
| `minLength`, `maxLength` | text, note, url | How long the text may be. |
| `integer` | number | Whole numbers only. |
| `format` | number, calculated, date | How the value is shown: `prefix`, `suffix` (spaces you type are kept), `unit`, `decimals` (0 to 6), `style` (`number`, `integer`, `percent` shows 45 as 45%, `ratio` shows 0.45 as 45%, and for calculated fields `date`), `thousands` (`false` turns grouping off), `dateFormat` (`short`, `long`, `iso`), `progress` (`true` draws a bar) and `progressMax` (the value at which the bar is full, 100 unless set; for `ratio` 1 is full). |
| `group` | every type | The `key` of one of the section's `groups`. |
| `visibleWhen` | every type | When the field is shown, see below. |

**Groups and templates** belong to the section:

```json
"groups": [ { "key": "progress", "name": "Reading progress", "description": "optional" } ],
"templates": [ { "key": "ebook", "name": "Ebook", "description": "optional", "title": "New ebook",
                 "notes": "optional", "values": { "status": "Reading", "genres": ["Fiction"] } } ]
```

Fields without a group come first in the entry form, then each group in its own box. A template is a starting point for a new entry: its `values` (by field key) are written over the field defaults, and applying it to an entry that is being edited fills only what is empty, never what was typed. Up to 8 groups and 8 templates per section.

**`visibleWhen`** says when a field is shown. One condition is `{ "field": <key>, <test> }`, the test being one of `"equals": v`, `"notEquals": v`, `"in": [..]`, `"notIn": [..]` or `"filled": true | false`. `{ "all": [..] }` and `{ "any": [..] }` combine up to four conditions (one level deep). `equals: ""` means "has no value"; for a tick box `equals: true` means ticked. A field that is hidden **keeps whatever was typed** but counts as empty for everything else: other conditions, formulas, required and the other rules, the list, the search and the sort. A condition that leads back to itself (A shown when B, B shown when A) is left out with a warning.

**Calculated fields** have `"type": "calculated"` and a `formula`:

```json
{ "key": "percentage-done", "name": "Percentage done", "type": "calculated",
  "formula": "min(100, round(100 * [pages-read] / [total-pages], 1))",
  "format": { "style": "percent", "decimals": 1, "progress": true } }
```

A formula is read by a small parser inside OpenTick (`src/js/formula.js`): it is **never run as code**, there is no `eval`, no `Function`, and nothing in it can reach anything but the numbers, dates, tick boxes and ratings of the same entry. It has numbers, `+ - * / % ^` and parentheses, comparisons (`< <= > >= = == != <>`, giving 1 or 0), the constants `pi`, `e`, `true` and `false`, and the functions `min`, `max`, `round(x, digits)`, `abs`, `floor`, `ceil`, `sqrt`, `pow`, `mod`, `sum`, `avg`, `clamp(x, lo, hi)`, `if(test, then, else)`, `and`, `or`, `not`, `n(x)` (a missing value as 0), `blank(x)` and `today()`. `[key]` names a field; in the app's editor people write `[Field name]` and OpenTick stores ids, so a rename breaks nothing.

- An input that is **empty makes the result empty** (not 0): a half-filled entry shows nothing instead of a wrong number. Use `n([x])` to count a missing value as 0.
- Dividing by zero, a missing field, a field that is text, tags or a choice (only numbers, dates, tick boxes and ratings can be used), a formula that refers to itself (even through other formulas), and a formula over 300 characters, 120 steps or 24 levels deep are all **errors**: the field shows a warning with the reason and the entry can still be saved. In the app's editor, a formula that does not work cannot be saved.
- A calculated field is **not stored**. It is worked out whenever it is shown, so it can never disagree with its inputs, and it is never synced; every device works out the same value. Dates are whole days, so `today() - [started]` is a number of days.
- A calculated field can be used by other formulas and by `visibleWhen`, shown in the list, sorted by and searched. **Pack actions and reminders read stored values**: a reminder can follow a stored date field, not a calculated one. A hidden field counts as empty for them too, and `{key}` in a message or link gives a calculated field's result as it is shown.

**What the app does with all of this.** When a pack is read, every value is checked: a property of the wrong kind for a field, a default or template value its own field would refuse, an unknown group, a condition that needs a field the section does not have, a formula that does not work, or an entry value that breaks a rule (a number out of range, a choice that is not in `opts`, a link that is not a web address, a text too long) is left out and listed in the warnings; the library's checks require **no warnings**. An entry that is missing a required value is **kept** and marked *needs attention* on the page: nothing a person has is ever deleted by a rule. Data that arrives by **sync** is treated the same way: it is never discarded for breaking a rule, only marked, so a device that is behind (or ahead) cannot lose entries on another.

## Actions, related entries, reminders and permissions (format 2)

A pack is data, so it can never *run* anything. What a section can do is **declare** things that OpenTick then does for it, and OpenTick does them only as far as the person has allowed. The Reading tracker pack (`packs/reading-tracker.json` in the [pack library](https://github.com/JebbyCodes/OpenTick-Packs), from library version 1.1.0) is a complete example that uses all four.

### Permissions: `permissions`

A pack that wants to touch Tasks, Notes or reminders lists what it needs at the top level. Each permission is **one capability on one target**; there is no "everything in Tasks".

```json
"permissions": { "sections": [
  { "id": "tasks", "reason": "So a book can have its own reading tasks.", "capabilities": [
    { "id": "search_records",      "scope": { "fields": ["title"] },                     "required": false, "reason": "Look up a task you already have by its title." },
    { "id": "view_record_summary", "scope": { "fields": ["title", "status", "due-date"] }, "required": false },
    { "id": "create_record",       "required": false },
    { "id": "complete_record",     "scope": { "records": "pack-created" },              "required": false }
  ] },
  { "id": "reminders", "capabilities": [ { "id": "create_reminder", "required": false } ] }
] }
```

| Target | Capabilities (scope that can narrow them) |
| --- | --- |
| `tasks` | `discover_section`, `discover_fields`, `list_records`, `search_records` (fields: `title`, `tags`), `view_record_summary` (fields: `title`, `status`, `due-date`, `priority`, `tags`), `view_record_details`, `create_record`, `update_specific_fields` (fields; records), `delete_own_records`, `link_records`, `view_relationships`, `unlink_own_records`, `complete_record` (records), `reopen_record` (records) |
| `notes` | `discover_section`, `discover_fields`, `list_records`, `search_records` (fields: `title`, `tags`), `view_record_summary` (fields: `title`, `tags`, `updated`), `view_record_details`, `create_record`, `update_specific_fields` (fields; records), `delete_own_records`, `link_records`, `view_relationships`, `unlink_own_records` |
| `habits` | `discover_section`, `list_records` (title only), `search_records`, `view_record_summary`, `read_statistics`; from 0.10.2 `create_record`, `update_specific_fields`, `delete_own_records`, `delete_records`, `complete_record`, `reopen_record`, linking |
| `projects` | `discover_section`, `list_records` (title only), `search_records` (title only), `view_record_summary`, linking; from 0.10.2 `create_record`, `update_specific_fields`, `delete_own_records`, `delete_records` |
| `countdowns`, `contacts`, `classes`, `lessons`, `periods`, `timezones`, `templates`, `lists`, `slots` (0.10.1 / 0.10.2) | The same family: `discover_section`, `list_records`, `search_records`, `view_record_summary`, `create_record`, `update_specific_fields`, `delete_own_records`, `delete_records`, linking. Each section's own fields, the contact personal details and the lists' missing delete are in the library's [permissions page](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/permissions.md). |
| `pack:<id>` (another installed pack's sections) | `discover_section`, `list_records`, `search_records` (title), `view_record_summary` (title, done) |
| `reminders` | `create_reminder`, `view_own_reminders`, `view_user_reminders`, `edit_own_reminders`, `edit_user_reminders`, `cancel_own_reminders`, `cancel_user_reminders`, `snooze_dismiss` |

**Scopes** make a permission smaller and are shown to the person in plain words. `fields` is which fields may be read or changed; `records` is `pack-created` (only records this pack made through OpenTick, as OpenTick recorded it, never as the pack says), `pack-linked` (records the pack's own entries are linked to) or, from 0.10.2, `all` (any record of that section: never ticked for the person on the install screen, marked *Wide*, and confirmed when allowed later). A capability that does not exist, a field that cannot be shared or a record rule that is not supported is **left out with a warning in the preview**, never silently widened. The limits are 12 permission groups and 24 capabilities in each. `required` only decides whether the box starts ticked on the install screen (and shows a "Required" label); the person can untick it, and a pack that is refused a permission still installs, with the parts that need it not working. A pack that marks nothing `required` (as the library's Reading tracker does) asks for nothing by default.

**How the person decides.** The preview shows every permission with what it reads or changes and why. **Nothing is allowed unless it is ticked**, and only a permission the pack marks `required` starts ticked. They can change any of them later in *Settings → Sections & packs* (the pack's **Permissions** button) and take one back at any moment. Decisions are stored with the rest of the person's data, so they are synced and sealed like it. A permission that is revoked on any device is revoked everywhere (a grant made without knowing about a later revocation counts for nothing), and merging two devices can only ever narrow a scope. A device that joins an account **after** permissions were decided asks the person to review them once before they apply there; until then nothing a pack declared runs on it.

**Enforcement is in OpenTick, not on the screen.** Every call a pack's declarations lead to, from a button, a panel or a background reminder, asks the permission check first. A switched-off or removed pack, a revoked permission or a field outside its scope is refused whatever called it, and the refusal is written to the activity list. That list (*Settings → Sections & packs*, the pack's **Activity** button) records what each pack did or was refused, with the permission involved but **never the contents** of a task, note or reminder, and a task or note a pack created can be undone from it.

### Actions: `actions` (up to 8 in a section)

An action is a button on an entry.

```json
{ "id": "reading-task", "name": "Add a reading task", "icon": "checklist", "op": "create_task", "link": true,
  "map": { "title": "Read {title}", "due": "{finish-by}", "notes": "{author}", "tags": "reading" } }
```

| `op` | Does | Permissions it needs |
| --- | --- | --- |
| `create_task` | adds a task (`map`: `title`, `due`, `notes`, `priority`, `tags`) | `tasks.create_record` (+ `tasks.link_records` with `"link": true`) |
| `create_note` | adds a note (`map`: `title`, `body`, `tags`) | `notes.create_record` (+ `notes.link_records` with `"link": true`) |
| `link_task`, `link_note` | links a task or note the person picks by title | `search_records`, `link_records`, `view_record_summary` on that target |
| `complete_linked` | marks the linked tasks done | `tasks.view_relationships`, `tasks.complete_record` |
| `reopen_linked` | opens them again | `tasks.view_relationships`, `tasks.reopen_record` |
| `create_record`, `edit_record`, `update_linked`, `delete_record` (format 5) | make, change or delete records in any section, with a confirmation and Undo for the last three; see [Format 5](#format-5-read-and-write-every-section) | the matching capability on the target |

In `map`, `{title}` is the entry's title and `{field-key}` is the value of one of the section's fields. An action whose permissions are not in the pack's `permissions` could never run, so it is **left out with a warning**. An action only ever runs when the person presses it. With `complete_linked` and a `records: "pack-created"` scope, a task the person linked themselves is left alone.

### Related entries: `related` (one per target, `tasks` and `notes`)

A panel on an entry that lists the tasks or notes linked to it: `{ "target": "tasks", "fields": ["title", "status", "due-date"], "title": "Reading tasks" }`. It needs `view_relationships` and `view_record_summary` on that target, and shows only the fields the permission allows (for Tasks: `title`, `status`, `due-date`, `priority`, `tags`; for Notes: `title`, `tags`, `updated`).

### Reminders: `reminders` (up to 8 in a section)

```json
{ "id": "finish-by", "name": "Finish by", "kind": "date", "field": "finish-by", "before": [1440, 0], "time": "09:00",
  "title": "Finish {title}", "skipWhen": { "field": "status", "equals": "Paused" } },
{ "id": "read-a-little", "name": "Read a little", "kind": "repeat", "every": { "n": 1, "unit": "day" }, "time": "20:00",
  "from": "started", "until": "finished", "on": false }
```

| Key | Meaning |
| --- | --- |
| `id`, `name` | Lower-case id (30 characters, unique in the section) and the name the person sees. |
| `kind` | `date`: at a date field of the entry. `repeat`: every `every.n` `day`/`week`/`month` (n up to 365), optionally only on `days` (0 Sunday to 6 Saturday). |
| `field` | For `date`: the date field. If it is empty or the field is hidden, there is no reminder. |
| `before` | For `date`: minutes before the date's `time` (up to five values, each 0 to 43200). `[1440, 0]` is a day before and on the day. |
| `time` | `HH:MM`, the person's local time. |
| `from`, `until` | For `repeat`: date fields that bound it. An empty `from` is the day the entry was created; an empty `until` means no end. |
| `scope` | `entry` (the default) or, for `repeat`, `section`: one reminder for the whole section that lists how many entries are open. |
| `title`, `body` | Text with `{title}` and `{field-key}`. |
| `on` | Whether it starts switched on (default `true`). The person can switch each reminder on or off, for one entry or the whole section, and set its time. |
| `skipDone`, `skipWhen` | Skip ticked-off entries (default `true`) or entries whose field equals a value. |

Reminders need `reminders.create_reminder`; without it they are left out with a warning, and until the person allows it nothing is scheduled. There is no second reminder engine: they appear in OpenTick's own reminder list and can be snoozed or dismissed like any other, and what the person dismissed on one device stays dismissed on another. The person can also add one-off reminders to an entry themselves, which do not need any permission.

### Installing, switching off, removing and syncing

Installing a pack, its permission decisions, its reminder settings, its sections and entries and the activity list all travel with the account's own sync (and its encryption). **Events are not replayed**: a task a pack created on one device exists once because the *task* is synced, and an action is never run again on another device merely because its entry in the activity list arrived. Switching a pack off, or removing it, keeps the person's entries and any tasks and notes it made; it only stops what the pack declared.

## Library-only: `tags`

A pack that is submitted to the [pack library](https://github.com/JebbyCodes/OpenTick-Packs) may carry one more top-level field, `"tags": ["study", "school"]`: up to six lower-case words that the library's website and the in-app browser use to find the pack by topic. OpenTick itself ignores the field when it adds a pack, so a pack with or without it behaves the same.

## Entries

```json
{ "title": "Dune", "vals": { "author": "Frank Herbert", "status": "Finished", "rating": 5 }, "notes": "Read it twice.", "done": false }
```

`vals` is keyed by the field `key`s. Starter entries are optional (a pack of empty sections is fine and often best). Links to people (`contactIds`) are never part of a pack, in either direction.

## Themes

```json
{ "name": "Forest", "base": "dark", "vars": { "--bg": "#16201b", "--text": "#e3ede6", "--acc": "#5fbf8a" } }
```

`base` is `dark` or `light` (what the theme is closest to). `vars` may use only these variables, and a theme must set at least `--bg`, `--text` and `--acc`:

`--bg` page · `--side` sidebar and panels · `--text` · `--muted` · `--line` borders · `--hover` · `--sel` selected row · `--acc` accent · `--on-acc` text on the accent · `--red` overdue · `--p1` `--p2` `--p3` priorities · `--card` · `--shadow`

A value is a colour (`#rgb`, `#rrggbb`, `rgb()`, `rgba()`, `hsl()`) or, for `--shadow`, a box-shadow of at most 80 characters made of letters, digits and `# ( ) , . % / -`. Anything containing `url`, `var(`, `import`, `expression` or `javascript` is refused, as is a value with unbalanced brackets. Themes are added to *Settings → Appearance → Custom themes*; the person picks one.

## Format 3: look, fields, buttons, icons and updates

Format 3 (OpenTick 0.10.0) adds the parts below. Each is described in full, with examples, in the library's documentation (linked); the names here are what `packClean` reads.

| Key | What it is | Needs a permission? | Guide |
| --- | --- | --- | --- |
| `sections[].ui` | A section's own look, drawn by OpenTick from a few choices and mixed into the person's theme: `look` (`accent`, `radius`, `density`, `surface`, `font`, `size`), `header` (`tagline`, `banner`), `card` (`title`, `subtitle`, `footer`, `badge`, `meter`, `stars`, `meta`, `accent`), `summary` tiles (up to 6), a `board` (columns from a choice field), `views` and `empty`. Never CSS. | No | [look](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/look.md) |
| `themes[].css` and `themes[].options` | Extra CSS for a theme, cleaned and scoped to `html:root[data-custom="<id>"]` (only `data:image/` and `data:font/` addresses; nothing that imports, loads or runs), and options the person can change: `range`, `toggle`, `choice`, `color`, which become `--opt-<id>` variables and `data-opt-<id>` attributes. | No | [themes](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/themes.md) |
| `extends` | Up to 4 sets of extra fields (`target`: `tasks` or `notes`, with `key`, `name`, `fields`, `fgroups`, `row`) on every task or note, with the person's own values kept per record. | Yes: `tasks.extend_fields` or `notes.extend_fields`, asked automatically | [task-fields](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/task-fields.md) |
| `buttons` | Up to 6 quick buttons (`id`, `name`, `icon`, `color`, `act`: `task`, `note`, `entry`, `timer` or `go`, with its settings in `arg`, and the starting `mode` (`sticky` or `free`), `anchor`, `ox`, `oy` and `size`). The person can move, hide or give each button a key of its own; a pack can never run a command. | Yes: `buttons.add_buttons`, asked automatically | [buttons](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/buttons.md) |
| `icons` | Up to 3 icon sets (`key`, `name`, `style` `stroke`\|`fill`, `weight` 0.5–3, `round`, `viewBox`, `replace{}` for OpenTick's own icons, `add{}` for new icons named `<pack>.<name>`). Drawings are SVG shapes only, rebuilt from an allow-list; at most 6,000 characters each. | No | [icons](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/icons.md) |

**Stable keys.** Give every section, field, starter entry, button and set of extra fields or icons a `key` and never change it once published. An update matches the new version to what the person has by these keys (see [Updating a pack](#updating-a-pack)).

**Bundles** are separate files, `{ "opentick": "bundle", "format": 1, "id", "name", "version", … "packs": [{ "id", "note", "optional" }] }` with 2 to 12 packs. A bundle's code works like a pack's (it comes from the bundle's id). A bundle holds no data and asks for no permission of its own: OpenTick shows each pack in it, lets the person untick the optional ones, and installs each pack as itself, so every pack asks for its own permissions. Packs that need no permission and have no warnings are installed without extra questions. Guide: [bundles](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/bundles.md).

## Format 4: references, slots and links to any section

Format 4 (OpenTick 0.10.1) lets a pack's entries point at other records. The full guide, with two complete tested examples, is **[OpenTick-Packs/docs/format-4.md](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/format-4.md)**; this is what `packClean` reads.

| Key | What it is | Needs a permission? |
| --- | --- | --- |
| a field with `"type": "reference"` and `"ref": { "to", "multi" }` | A link to a record. `to` is `self` (same section), `section:<key>` (another section of the pack), `slot:<name>` (a section the person chooses), or `tasks`, `notes`, `habits`, `projects`, `contacts`, `countdowns` (and, from format 5, `classes`, `lessons`, `periods`, `timezones`, `templates`, `lists`, `slots`). `multi: true` allows up to 30 links. A reference whose target is missing, or names a slot the pack does not declare, becomes a text field and the file is read with a warning. | No: the pack never reads the records, the person picks them. |
| `"@key"`, `"@section/key"` in an entry's `vals` | How a starter entry names another entry of the pack (same section, or in another section). They become real links when the pack is added; one that points at nothing is left out. | No |
| `permissions.slots` | Up to 4 slots, `{ id, name, reason, accepts: "any"\|"custom", required }`: "a section the person chooses". Until they choose, the slot means nothing. The choice is stored with the rest of their data (synced, sealed when encryption is on). | The slot is the *target* `slot:<id>` for permissions |
| `actions[].op: "link_record"` with `target` | Opens a picker over the target and links the pick to the entry. Target: `slot:<id>`, `tasks`, `notes`, `habits`, `projects` or `countdowns`. | `search_records`, `link_records`, `view_record_summary` on the target |
| `related[].target` | A related panel for `slot:<id>`, `habits`, `projects` or `countdowns` as well as `tasks` and `notes`. | `view_relationships`, `view_record_summary` |
| permissions on `slot:<id>` and `countdowns` | Capabilities as listed in the library's [permissions page](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/permissions.md); `habits` and `projects` gained `link_records`, `view_relationships` and `unlink_own_records`. | |

**Contacts:** in format 4 a pack had no permission on contacts; from format 5 (0.10.2) it can have one, limited to the name unless more is listed, with every other contact field a *personal detail* the person allows on its own. A reference field can point at a contact either way (the person picks it, and only the name is offered). **Sync:** a data file that contains a reference field is written with sync schema 9 (and only then), so an older device refuses it rather than losing the links ([SYNC-AUDIT](SYNC-AUDIT.md)). Update behaviour is unchanged: keep every `key`.

## Format 5: read and write every section

Format 5 (OpenTick 0.10.2) lets a pack read and write **every section** — Tasks, Notes, Habits, Projects, Contacts, Countdowns, Classes, Lessons, Lesson times, Time zones, Templates, Task lists, Weekly slots, and sections the person chose or other packs add — **one explicit permission at a time**, exactly as before. The full guide and a tested example are in **[OpenTick-Packs/docs/format-5.md](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/format-5.md)**; this is what `packClean` and `pkFormat5` read.

- **Nothing is allowed until the person allows it.** A pack only acts when its button is pressed; every call goes through the same permission check as before (and is refused while the vault is locked), and is written to the pack's Activity list.
- **New capabilities and scope:** `create_record` and `update_specific_fields` on every section, `delete_records` (any record in scope; `delete_own_records` is unchanged), `complete_record`/`reopen_record` for habits, and `records: "all"`. Lists can be created and renamed but never deleted by a pack. Days off, saved boards, statistics, history and settings are not reachable.
- **Wide permissions** (`all`, and any personal detail of a contact) start unticked on the install screen, carry a badge, and ask to confirm when allowed later. Narrowing a granted permission applies at once; widening it asks again.
- **New actions:** `create_record`, `edit_record`, `update_linked` and `delete_record` (target any section; `map` keys are the target's field names; `{field.ref}` fills a link). Editing and deleting confirm first and offer Undo, which only restores a record that is still exactly as the button left it. A value that does not fit refuses the whole action and changes nothing.
- **Panels** can show a whole section (`"show": "all"`, `limit`), cut to the allowed fields.
- **References** may point at `classes`, `lessons`, `periods`, `timezones`, `templates`, `lists` and `slots` too.
- **Tasks** have the fields `kind` (`exam` or `homework`) and `class`, so a pack can add a task that Classes shows as an exam of a class.
- **Compatibility:** OpenTick works out the format from what a pack uses, so a pack that uses none of this keeps its format. An older OpenTick opens a format 5 pack with a warning and only the parts it knows. Nothing published changes. **Sync:** no new data shape: deletions are the usual tombstones and an edit made after a deletion on another device brings the record back ([SYNC-AUDIT](SYNC-AUDIT.md)).

## Format 6: panels, drawing, a fuller theme and more sections

> **Early stage.** Packs are still changing quickly, and updates made at this stage **may introduce breaking changes**. Format 6 is new in OpenTick 0.11.0.

Format 6 (OpenTick 0.11.0) lets a pack do much more than before. The full guide, with three tested examples, is in the library's documentation: **[format-6](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/format-6.md)**, **[panels](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/panels.md)**, **[drawing](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/drawing.md)** and **[screenshots](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/screenshots.md)**. This is a summary of what `packClean` reads:

- **Page panels (`panels`, up to 6 per pack).** A panel is drawn on one of the pack's own sections or on one of OpenTick's pages (`place`: `{ "section": … }` or `{ "page": "focus" }`, above or below what the page shows) and always says which pack it is from. A panel is either an **embed**, which OpenTick draws itself (`focus.timer` is the real Focus timer, `records` is a live list of up to 20 records and 4 fields of any section the pack may read, `value` is one number, `drawing` shows one of the pack's stencils, `text` shows a note of text), or a **panel with code** (`html`, `css`, `js`). Embeds are data. **A panel with code is the one place a pack carries code, and it is off until the person turns it on, for exactly that code.** It runs in a sandboxed frame (`sandbox="allow-scripts"`, no same-origin, a content-security policy with no network and no outside files) and in a worker, so it cannot touch the app, its storage or the internet. It can only ask the app for something through an `ot` call (`discover`, `fields`, `list`, `search`, `table`, `browse`, `summary`, `details`, `stats`, and, when the person presses something in the panel, `create`, `update`, `complete`, `reopen`, `remove`), and every call passes the same permission check as a button of the pack, is budgeted (20 a second, 240 a minute, 15 seconds to answer) and goes to the pack's Activity list. Changing a panel's code in an update switches it off again.
- **A kit for drawing (`draw`).** Colour `palettes` (up to 12, 4 to 24 colours each), `papers` (up to 12; a plain, grid, lines or dots page with a paper colour) and `stencils` (up to 40, up to 400 strokes each) for the drawing editor in notes. A pack can also read and write the **Drawings** section, like any other section.
- **More in a theme.** Besides colours and CSS, a theme may carry `font` (typefaces for the interface, text and code, line height, up to two embedded font files), `sounds` (up to 8 notes per sound, for done, undo, tick, add, scheduled, trash, start, chime, streak and error), `layout` (row spacing, corner radius, sidebar side and width, detail width), `glass` (blur, tint, saturation, edge, shine, wallpaper colours), `kw` (the colours of the words typed into a new task: date, time, length, priority, tag, list, class, repeat, reminder, contact, kind and your own keywords) and `draw` (the colours, paper and pen width new drawings start with). A theme's `base` may be any built-in theme, including the new Glass themes. Every value is checked against a fixed list or range and cut to it.
- **More sections.** Ten sections can now be named in permissions, actions, related panels, references and `sync` rules: `focus` (the timer), `calendar`, `stats`, `history`, `boards`, `daysoff`, `drawings`, `files` (attached files), `tags` and `settings`. `focus` and `settings` are **wide**: they are never pre-ticked and ask to confirm.
- **Keeping a section in step (`sync`, up to 4 rules per section).** A rule says that every record of one section (`from`, for example your classes) becomes an entry of the pack's section, and that renaming or removing the record updates the entry. The `a-level-revision-planner` pack uses it to fill its subjects from *Classes*.

**Compatibility.** OpenTick works the number out from what a pack uses, so a pack that uses none of this keeps its format. An OpenTick before 0.11.0 opens a format 6 pack with a warning and keeps only the parts it knows. **Updates:** the update screen lists a new panel, a panel whose code changed (it is switched off until you look and turn it on again), a removed panel, and new or removed palettes, papers and stencils. **Sync:** drawings are an ordinary synced collection and need no new schema for a pack's use of them.

**Pictures in the library.** The library website shows a picture of every pack and bundle. OpenTick tells the page which look it has (its theme name and colours, nothing else, in the part of the address after `#`, which is never sent to a server), so the picture shown is the one that matches. *Settings → Sections & packs → Pictures in the library* turns the pictures off: nothing is asked for then.

## Limits

12 sections, 24 fields per section, 500 entries per section, 30 choices per field, 6 themes (each with up to 12 options), 4 sets of extra fields, 6 buttons, 3 icon sets, 2 MB per file. If a pack is over a limit the app reads what fits and says what it left out. The library keeps packs under 400 KB.

## How the app reads a pack

`packClean` (in `src/js/packs.js`) builds a **new** object from the file: keys the format does not name are not copied, text is cleaned of control characters and cut to length, colours and links are checked, entry values are cut to their field's type, and anything that does not fit is dropped with a plain-language **warning** in the preview (*“2 values in ‘Books’ did not fit their field and were left out”*). Text is always shown as text (escaped), and notes are rendered as Markdown without raw HTML.

## Making and sharing one

1. Build the section in the app. Set up its fields, view, sort and grouping.
2. *Settings → Sections & packs → Export as a pack*. Choose the sections and whether to include the entries. Give it a name, author and licence.
3. Send the file to someone, or share it with everyone by adding it to the [pack library](#the-pack-library) (below). The library's checks read your file the way the app does and tell you if the app would change anything in it.

## Updating a pack

A new version of a pack you already have replaces it **in place**; it is not added a second time. OpenTick recognises the pack by its `id` and matches the parts of the new version to the old by their stable `key`s:

- sections, fields, starter entries, buttons, sets of extra fields and icon sets that keep their `key` are **updated** (names, looks, choices, formulas); what the person typed into them is kept;
- parts that are new in the version are added, and the person's permission decisions that still apply carry over; an update that asks for a **new** permission asks again first;
- a section or field the new version no longer lists is **kept** as the person's own, not deleted;
- installing an **older** version over a newer one asks first.

**Checking for updates is off by default** (*Settings → Sections & packs*). The daily check is a switch the person turns on; a second switch (also off) installs an update without asking only when it is by the same author and leaves nothing to decide (no new or wider permission, no warnings); *Update all…* shows what each update changes. A check asks the library for its public `index.json` and compares version numbers on the device: nothing about the person, their packs or their data is sent, and there is no telemetry. Installed packs and what they changed sync with the account, encrypted with it.

## The pack library

The library is its own repository, **[OpenTick-Packs](https://github.com/JebbyCodes/OpenTick-Packs)**, and its website lists every pack with a preview, a download button and a **code**.

**Using it, in the app.** *Settings → Sections & packs → Pack library* (or the command palette, or *New section → By code…*):

- **Open with app (from the website).** Every pack's window on the library website has **Open with app** beside **Copy code**. It opens the OpenTick app on that device with *Add a pack by code* and the code already filled in (`opentick://pack/<CODE>`, or `web+opentick:pack/<CODE>`). It does nothing else: it needs no integrations, adds nothing, and does not even look the code up. You press *Find pack*, look the pack over, and confirm as usual. macOS, iOS, Android and the `.deb` register the link by themselves; on Windows and other Linux installs, switch on *Settings → Sections & packs → Pack library → Open library links in this app* once (device only, off by default). A browser cannot tell the page whether an app opened, so the website says what to try if nothing seems to; the web app (`?pack=<CODE>`), the code and the file always work. A locked app waits for the unlock first.
- **Type a code.** Every pack has a code like `K7QM-3XRD` (8 letters and digits, no I, L, O or U, so nothing looks like anything else). Type it in any case, with or without the dash. OpenTick finds the pack, shows what is in it, and adds it when you say so.
- **Browse.** Search by name, author, topic or code, filter by kind (sections, themes, icons, fields, buttons, bundles), and open any pack to look inside before adding it.
- **From the website.** Each pack on the website has the same code, a Download button (the plain file, which *Add a pack…* reads) and an *Open in OpenTick* link for the web app.

OpenTick contacts the library only when you press one of those buttons. It sends nothing about you or your data. (The one optional exception, [pack usage counts](#pack-usage-counts-optional-off-by-default), is off until you turn it on.) Everything it fetches goes through the same checks as a file from disk, and the file must match the size and SHA-256 the library's index lists.

### Pack usage counts (optional, off by default)

The library's website can show "Installed 312 times · Used 1,245 times" for a pack and sort by "Most installed" or "Most used". The numbers come from people who turned on **Settings → Sections & packs → Pack usage counts**. It is **off** until you turn it on; while it is off OpenTick makes no request and makes no token. (If you turned it on before, the device keeps a short list of the packs it already counted, only on the device, so that turning it back on does not count them twice.)

- **What counts as an install (0.10.1):** a pack that you add *from the library* on this device, once per pack per device. A pack from a file or pasted text is never counted, and neither are browsing the library or the *Download* button on the website (the website counts those itself, as "downloads").
- **What counts as use:** after a pack was added *from the library*, the first time on this device that you save or tick off one of its entries, run one of its actions, or pick one of its colour themes. Browsing the library and downloading a file are not use. A pack is counted once per device.
- **What is sent, once per pack per device and kind of count:** the pack's id, for an install also the pack's version number, and a random code made for that pack on that device, and nothing else. No entry, note, task, name or field value; no account, user or device identifier; no OpenTick version. The code is there only so that a retry is not counted twice; it is deleted from the device as soon as the service confirms the count, is never shared by two packs, and is not synced. A request like any other carries the IP address; the service does not store it.
- **Where it goes:** the address of the library's service, which the library publishes in `index.json` (`"service"`, and `"usage"` for apps from before 0.10.1; it is the same address). OpenTick checks it (https only, no login, no query) and learns it only while counting is on. If the library publishes none, nothing can be sent and nothing is shown. If the service cannot be reached the count waits on the device and is tried again later; turning counting off throws away what is still waiting.
- **What the numbers mean:** only people who turned counting on are in them, so the real number of people using a pack is higher, and two devices of the same person count twice. They are a guide, not a ranking of quality. The website says so beside the figures and never shows a made-up zero: with no figures available it shows no number at all.

How the service works, what it keeps (a total per pack and a hash of each code for 60 days) and how to put it online: [`docs/service.md`](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/service.md) and [`usage/README.md`](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/usage/README.md) in the library's repository.

### Library account (optional, off by default)

The library's website can let you **rate packs (1–5 stars) and write a short review**, and show which packs you already have. For that it needs to know *which person* is rating, and it does not use a password, an e-mail address or your sync account. A device is **linked** instead:

1. On the website, press **Sign in**. It shows a short code (`ABCD-EFGH`, valid for 10 minutes) and an **Open in OpenTick** link.
2. In OpenTick, open the link, or go to *Settings → Sections & packs → Library account → Link this device…* and type the code. OpenTick shows **who asked** (the website's address) and **what is sent**, and waits. Only when you press *Link this device* does it make a key pair on the device. The private key is created so that it **cannot be exported** (not even by OpenTick), stays in the device's own storage and is **never synced, exported or put in a backup**; OpenTick sends the code, the public half, a device name you can change, and a signature that proves it holds the key.
3. The website's page, which was waiting, is signed in.

Things to know:

- A link or a code only ever **offers**: nothing is linked, and nothing is sent to the service, until you have read the screen and pressed the button. OpenTick links only to the service that the library itself publishes (`"service"` in `index.json`); a link that names another address is refused before anything is sent.
- **Share installed packs with my library account** is a separate switch, **off** after linking. When on, OpenTick sends the **library id and version** of each pack that came from the library (a pack from a file is never included, and nothing a pack holds or that you wrote), signed with the device key, a few seconds after a pack is added, updated or removed, and at most about once a day otherwise. The website uses it to mark the packs you have. Nothing is read or sent while OpenTick is locked by encryption. It works the same with encrypted sync, because it does not use your synced data at all.
- Every request after linking is signed (method, address, time, a one-time number, a hash of the body). The service refuses one whose clock is more than five minutes off, one it has seen before, and one that has been changed. If it says the clock is off, Settings says so.
- **Unlink** (Settings → Library account) deletes the key and tells the service to forget the device. *Delete all data* does the same. You can also remove a device, or delete your whole account (its reviews, devices and lists), on the website. If a device was removed there, OpenTick notices the next time it talks to the service and unlinks itself.
- The link is **per device** and is not restored from a backup: link again on a new device.

What the service keeps, for how long, and what it cannot know: [`docs/service.md`](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/service.md).

### Report a problem, and Open on the website

A pack or bundle that came from the library has two small buttons: on its screen (*Settings → Sections & packs → Pack library → open a pack*, or by code) and, for installed packs, in *Settings → Sections & packs → Installed packs*:

- **Open on the website** opens the library's page for that pack in your browser.
- **Report a problem** asks what kind of problem (bug, it does not work, documentation, compatibility, harmful content, security, other), an optional description, and whether to include technical details (OpenTick version, platform, pack format and up to ten of the pack's own warnings; nothing from your data). It needs no account. The library service files it as a **public issue** in the library's GitHub so the author and the maintainers see it, so write nothing private; a **security** report is not made public (it is kept privately, and the screen also points to GitHub's private vulnerability reporting, which lets us answer you). If the library has no report service, GitHub's own form opens instead.

A pack from a file has neither button: there is nobody to report it to.

**Adding yours.** Open a pull request to OpenTick-Packs with one file, `packs/<id>.json` (or `bundles/<id>.json`; an icon pack's drawings live in `sources/<id>/`; the repository's `CONTRIBUTING.md` has the steps and its `docs/` the format; the GitHub web editor is enough). Robots check it and the maintainer reviews it:

- the app reads it **with no warnings** (nothing had to be dropped or changed);
- its `id` matches its file name, and `version` looks like `1.2.3` (and goes up when you update a pack that is already there);
- it is under a licence that lets everyone use and share it: `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `MIT`, `Apache-2.0`, `ISC` or `Unlicense`;
- it has an author and a description, contains no personal data, and is under 400 KB;
- **a performance and error run:** the pack is installed into a real OpenTick in a headless browser (with the processor slowed down to about a phone's speed), and the app's start-up time, memory, screen-drawing time and console are compared with the same app without the pack. A pack that makes start-up or a section slow, or that makes the app throw an error, fails.

Once the pull request is merged, the library's website and index are rebuilt, and the pack's code starts working in every OpenTick within a few minutes. The code is worked out from the pack's `id`, so it never changes, and the check shows it in the pull request before it is merged.

**How the library is built** (for the curious, and for forks). `index.json` has one row per pack (and a separate `bundles` list with one row per bundle): `code`, `id`, `file`, `name`, `version`, `author`, `description`, `license`, `sections`, `themes`, `entries`, `tags`, `size`, `sha256`, `updated`, and for packs the parts it holds. The app (`src/js/packlib.js`) reads it from the library's website, drops any row that is not well formed, and refuses a file that does not match its row. Point `PKL.base` at your own copy to run a library of your own.

## Compatibility

`format` only changes when old packs could no longer be read. New OpenTick versions keep reading every earlier format; a pack that uses nothing new stays `"format": 1` and works in every version that reads packs. An older OpenTick that meets a newer `format` refuses it politely instead of guessing, which is why a pack that uses advanced fields says `2` and a 0.9.0 app says it needs a newer OpenTick instead of showing a calculated field as an empty text box. This version warns about a format newer than it knows and reads the parts it recognises.

A pack that says a lower `format` than it uses is still read by this version (with a warning, so the author fixes the number; the library refuses it). A pack whose `requires.app` is newer than the app shows a warning and the person can still add it. Sections made before 0.9.1 are unchanged by it: a field that has none of the new properties is stored exactly as before.
