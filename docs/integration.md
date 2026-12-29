# Use the UI in your app

The package is named `@nebula/runtime-ui`. It is distributed as a compiled local archive; see [packaging](packaging.md). Install React and React DOM at versions compatible with the package's peer dependencies.

## Mount a workspace

```tsx
import { RuntimeWorkspace } from '@nebula/runtime-ui/workspace'
import type { RuntimeTransport } from '@nebula/runtime-ui/transport'
import '@nebula/runtime-ui/styles.css'

export function App({ transport }: { transport: RuntimeTransport }) {
  return <RuntimeWorkspace transport={transport} />
}
```

Your application supplies the transport. It handles requests, streaming, authentication and routing to an Agent. The UI uses Runtime API version 1.

A browser application can use `createHttpRuntimeTransport` with its authenticated gateway. Desktop can use `createLocalRuntimeTransport` for its local Agent. Both are exported from `@nebula/runtime-ui/transport`.

### While the runtime starts

Don't show a separate "starting" screen. Mount the workspace at once on `createDeferredRuntimeTransport(ready)`, where `ready` resolves to the runtime's transport once it answers. Requests and streams wait for it, and the workspace shows its own loading skeletons in the meantime, so nothing is swapped when the runtime comes up. If the runtime fails to start, show your error and mount the workspace again (a new `key`) on a new deferred transport when the user retries.

## Loading skeletons

A loading state is the real view rendered with placeholder data inside `Skeleton` (`src/components/ui/skeleton.tsx`). Its text, icons and meters are hidden and drawn as bars at the places the real ones take, so the skeleton has the view's exact layout and follows it when the view changes. The placeholder data lives in `src/lib/placeholders.ts`; it only needs typical shapes and lengths.

```tsx
<SkeletonWhen loading={loading} label="Loading agents">
  <AgentGrid agents={loading ? PLACEHOLDER_AGENTS : agents} />
</SkeletonWhen>
```

Show an empty state ("No agents yet") only after loading finishes. Never show it as the loading state.

## Styles

Import `@nebula/runtime-ui/styles.css`. The package contains compiled CSS; consumers do not need to compile this repository's TypeScript or GLSL.

If your app also builds Tailwind utilities, add this to a stylesheet inside its `src/` directory, adjusting the relative path if needed:

```css
@import "tailwindcss";
@source "../node_modules/@nebula/runtime-ui/dist";
```

This keeps your app's base utilities from overriding the package's responsive styles.

On phones, include `viewport-fit=cover` in the page's viewport tag:

```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
```

The composer and sidebar footer then keep clear of rounded screen corners and the home indicator. Without it, browsers report no safe-area insets.

## Native features and preferences

`configureRuntimeHostServices` supplies optional file pickers, clipboard images, external-link handling and preference storage. Configure it once before mounting the workspace. Without overrides, the UI uses browser defaults for preferences and links.

The host supplies native integration and account access. Keep those details out of shared components.

## Machines and remote controls

Every app says **machine** for a runtime the user can open, and **remote
control** for a device that may use one. Each has one page in Settings, side by
side in the `CONNECT_GROUP` group:

- `MachinesSettings` lays out the Machines page: the list, **Add machine**, and
  the chosen machine's details, which the host fills in. Pass it as an
  `additionalSettingsSections` entry with `group: CONNECT_GROUP`, and open it
  from `runtimeDirectory.add`.
- Remote controls is built in for a machine whose `environment` is `local`. For
  any other, such as Nubols Cloud, the host brings the page as `remoteControls`.

Settings has three groups: **App**, **Settings** and **Connect**. General,
Providers, Models and Remote controls show one machine's settings. List every
machine, the current one included, in `runtimeDirectory.machines`
(`SettingsMachine`); with two or more, the page's title gets a menu to choose
one, which never changes the machine in use. Each entry says how to reach it
(`transport`), where its preferences are kept, and optionally:

- `providerHostServices`: sign-ins that run on that machine.
- `general`: more of its General page, such as the Linux environment on Windows.
- `look` and `onLook`: its icon and color, and how to save them. `MachineIcon` draws
  one. `useOwnMachine` and `saveOwnLook` keep this computer's in its runtime;
  `readMachineLook` and `saveMachineLook` keep another machine's on this device.
- `locked`: why this device cannot change its providers and models. Its agents and
  capabilities are then only shown too.
- `usage`: its `UsageDataSource`, when its own runtime does not keep its usage.

The same list gives the sidebar's pages their machines. Agents and Capabilities
get the menu. Search and `PersonalDashboard` ask every machine at once and show
the results together, naming those that did not answer. The host does nothing
more than pass the list; opening a result calls `runtimeDirectory.open`. With one
machine, none of these pages mentions machines.

`runtimeDirectory.device` says what the app itself is. The foot of the sidebar
names it, whichever machine is in use.

`settingsRequest` opens a page, for a given `machine` when it is not the current
one.

`notification` is drawn over the pages, and under the phone's sidebar, tools and
Settings. It places itself on the screen.

Build host pages with `SettingsPage` and `SettingsRow`, so that every title and
row matches the built-in ones.

## Usage views

`PersonalDashboard` accepts a `UsageDataSource` from its host. Import both from `@nebula/runtime-ui/dashboard`. `runtimeUsageDataSource(transport, cacheKey)` reads it from the runtime itself. Local usage stays local; the UI does not synchronize accounts across devices.

The personal dashboard needs `GET /usage?days=7|30|90`. An older runtime may not provide it. Usage views distinguish subscription activity, estimated API costs and missing usage reports.

## Package entry points

| Import | Contents |
| --- | --- |
| `@nebula/runtime-ui` | Workspace and shared exports |
| `/workspace` | Workspace and host interfaces |
| `/primitives` | Shared controls and layout components |
| `/transport` | Runtime requests and streaming |
| `/dashboard` | Personal usage views and data interfaces |
| `/theme`, `/brand`, `/shader`, `/code` | Theme, logo, background and code blocks |
| `/testing` | Mock runtime fixtures |
| `/styles.css` | Compiled styles |
