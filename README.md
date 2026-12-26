# Flow

An offline workspace for tasks, lists and notes. Made by Nitarii.

**[Download for Windows](https://github.com/Nitarii/Flow/releases/download/v10.1.0/flow-10.1.0-windows-x64.zip)** · **[Open the web app](https://nitarii.github.io/Flow/mobile/)** · **[Install on mobile](https://nitarii.github.io/Flow/connect/?action=install)**

On Windows, unzip and open `flow.exe`. On Android, open Flow in a regular Chrome tab and tap **Install**. If Chrome does not show the system prompt, use **⋮ → Install and create shortcut → Install**. Some versions call this **Add to Home screen**. On iOS use **Share → Add to Home Screen** in Safari. The features below apply to the installable app in `mobile/`. The downloadable Windows release has a separate build.

If Android accepts an installation but the icon never appears or Chrome cannot launch it, open [Flow in the browser](https://nitarii.github.io/Flow/connect/web/) in the same Chrome profile. Use **⋮ → Install and create shortcut → Create shortcut → Add** to add an icon that opens in Chrome. This route shares local project storage with the web app. Clearing site data can remove your work.

## Get started

- Tap **Flow** to reach Home. Search across projects, cards, labels, subtasks and pages. **Today** and **Due dates** show unfinished work.
- Choose **Shopping list** and type an item followed by Enter. Paste several lines to add several items. Hide checked items or uncheck them all to reuse a list.
- Create a project and switch between **Tasks**, **Checklist**, **Canvas** and **Pages**. Checking and reopening a card restores its earlier stage and unfinished subtasks. Drag cards to reorder them or use the stage button on a phone.
- Tap **New note** to write in your notebook. Pages support headings, lists, interactive checkboxes, quotes, code, bold, web links and `[[Page title]]` references to uniquely named pages in the same project. **Preview** shows incoming references. Save to keep your edits. Page history keeps the last ten saved revisions.
- Back closes the top layer before returning to earlier views. Unsaved editor changes ask for confirmation. At the start of the navigation history, Back can leave the app.
- Pick a theme, light or dark mode and motion preferences in settings. System reduced motion is respected.

## Plan and automate

Open **Planner** from Home for all projects, or from a project for just that project. Switch between a sortable table, calendar, timeline and dashboard. Choose **Filters and views** to save a view on this device. The dashboard totals numeric fields with consistent units. In the table, a bulk edit applies to all matching rows, including those beyond the current screen.

Open a card to add labels, start and due dates, an owner, custom fields and dated subtasks. **Also show in** makes a live mirror in another project. Edits and deletions affect the original. Planner counts the source task once. Owner names are for tracking and filtering and do not send invitations or reminders.

Under the project menu, **Edit → Automations** can set priority, add a label or assign a due date on creation or a stage change. A daily, weekly or monthly repeat creates the next card when you complete the current one. Rules run on local edits. Imports and remote sync do not replay them. **Use as template** creates a copy with dates, completion, page history and mirrors reset.

Settings offer Undo and Redo for the last 20 workspace edits during the session. Reloading, replacing a backup or applying a remote workspace clears this stack. Keyboard shortcuts include `Ctrl/Cmd+K` for search, `Ctrl/Cmd+S` to save an editor, and `Ctrl/Cmd+Z` or `Ctrl/Cmd+Shift+Z` to undo or redo outside text fields. Canvas has its own drawing undo.

## Files and device sync

Data stays in this browser’s storage unless you export or link devices. Back up your work before clearing site data or changing browsers. Use **Export data** for a complete Flow backup with attachment files. Browser storage limits apply. Saved Planner views and the Undo stack are device-specific.

**Import a file** accepts these formats.

| Format | Result |
| --- | --- |
| Flow backup JSON | Replaces the workspace after confirmation. Disconnect active sync first. |
| Trello board JSON | Adds active cards in a new project. Common French and English stages are mapped and list names become labels. Includes checklist items, members and custom fields when present. Archived cards, comments and Trello attachments are excluded. |
| Markdown files | Adds pages to a new notebook. Unzip a Notion export first, then select the `.md` files. Linked assets are not copied. |
| UTF-8 CSV | Adds a project with one card per row. Use comma separators, a header row and ISO dates (`YYYY-MM-DD`). The title column or first column becomes the task name. Other unmapped columns become text fields. |

Use Planner to download filtered tasks as a CSV or the page editor to download Markdown. Those exports cover selected content only.

For device sync, scan the QR code in **Settings → Sync**. Open Flow on both devices to sync. The optional GitHub sync uses a separate private repository. Use up-to-date web clients for new fields and pages. Keep an export before syncing with older builds.

## Run locally

The web app is static. Serve it from localhost so the offline service worker can install.

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory mobile
```

Run the unit checks with Node.js 20 or newer. Browser tests use an isolated Chromium profile. With the server running, install Playwright in a temporary directory if needed.

```sh
node tests/workspace.test.js
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" playwright
"$test_dir/node_modules/.bin/playwright" install chromium
NODE_PATH="$test_dir/node_modules" node tests/browser.cjs
```

To also exercise the shortcut, serve `mobile/` and `connect/` as siblings and set `FLOW_URL` to the local URL ending in `/mobile/`. Override `FLOW_URL` for a different local server path or `CHROMIUM` for an existing browser executable. When updating offline assets, bump the cache name in `mobile/sw.js` and include any new files.

[All releases](https://github.com/Nitarii/Flow/releases)
