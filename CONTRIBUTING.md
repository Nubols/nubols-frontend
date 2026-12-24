# Contributing

Use Bun 1.3.10. Keep changes focused and include a test when behavior changes.

## Checks

```sh
bun install --frozen-lockfile
bun run lint --max-warnings 0
bun audit --audit-level=high
bun test
bun run build
bun scripts/test-consumer.ts
```

The consumer check builds JavaScript and TypeScript apps from the compiled package and removes its temporary files afterward. It does not require the Desktop or Cloud repositories.

GitHub Actions is manual-only. Run checks locally during development; a manual CI run against the exact release revision is recommended before a release. Do not enable automatic push, pull-request or scheduled runs.

## Check the interface

Run `bun run dev` and open `/dev/components`. Check light and dark themes, narrow screens, keyboard focus and Escape behavior.

The following browser fixtures should report `PASS:`:

| Page | Checks |
| --- | --- |
| `/tests/chatStreaming.browser.html` | Streaming, tool cards, links and transcript layout |
| `/tests/composerPanel.browser.html` | Room for the panel above the composer |
| `/tests/unreadChats.browser.html` | The unread dot, and reading a chat by opening it |
| `/tests/messageEditing.browser.html` | Image previews, message editing and draft cleanup |
| `/tests/chatLifecycle.browser.html` | Session changes, approvals, cancellation, history isolation and unmount cleanup |
| `/tests/settingsFocus.browser.html` | Settings focus containment, nested Escape, dismissal and focus restoration |
| `/tests/chatDeletion.browser.html` | Partial bulk deletion failure and catalog refresh ordering |

These pages use mock data. [Visual references](docs/ui-baseline/README.md) cover additional workspace states and sizes.

To list raw controls outside the shared primitives:

```sh
bun scripts/ui-inventory.ts src
```

Optional additional source directories can be passed after `src`.

## Share a change

Keep credentials, local configuration and build output out of commits. Review the diff and run a secret scan before publishing source.

For package changes, follow [packaging](docs/packaging.md) and validate the apps you update. Keep each shared archive version immutable.

## Mandatory staging preview before tagging or pushing to `main`

Mock browser fixtures do not replace running the real app. **Before tagging a
release or pushing to `main`**, build and visually verify the real native
Desktop app against your sibling staging checkouts from `../nubols-desktop`:

```sh
cd ../nubols-desktop
bun run preview:staging              # Windows WebView2 on WSL; Linux GTK on Linux
bun run preview:staging -- --windows # Explicit Windows native preview from WSL
bun run preview:staging -- --linux   # Explicit Linux GTK preview
bun run preview:staging -- --build   # Local portable/installer bundle
```

Open the **Terminal** panel, switch chats, inspect diffs/tooltips, and run a
real turn before creating a version tag or pushing to `main`.
