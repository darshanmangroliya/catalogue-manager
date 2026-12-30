# UI guide

Every screen of this app uses one look: **indigo-dyed cloth with a zari border**. A deep indigo menu with a fine woven gold edge, a pale cool page, white surfaces, thin lines and very few shadows. It was built for this app in December 2026 and replaces the Untitled UI look. Every new page, dialog and module follows it too. Don't bring in another UI library or theme.

What a page should contain (tables, forms, empty states, wording) is in chapter 12 of the [user guide](USER_GUIDE.md).

## Where the look lives

- `frontend/src/index.css`: every colour, shadow and font, and the shared classes below. Change the look here, never on one page.
- `frontend/src/components/ui/`: the shared components.

## Colours

Pages use Tailwind's colour names, and `index.css` gives them the app's values.

| Name | For | Main value |
| --- | --- | --- |
| `indigo` | The app's colour: menu, main button, links, focus, what is picked | `#3f4599` |
| `slate` | Page (`50`), lines (`200`), quiet text (`500`), text (`700`), headings (`900`) | `#f6f6fa` to `#181a29` |
| `zari` | Gold. Only the menu's edge, the sign-in page's border and "this is waiting for you" | `#dfae3a` |
| `green`, `emerald` | Worked, live | `#067647` |
| `amber`, `yellow` | Look at this, pending | |
| `red`, `rose` | Failed, refused, delete | |
| `sky` | Information | |
| `blue`, `fuchsia` | Flipkart, Meesho. Nothing else | |

A colour never stands alone: a status always has its word, and a warning its icon. Text needs a contrast of 4.5 to 1 or more, so use `700` for coloured text on white or on a tint.

## Type

Anek Latin (Ek Type, free licence), served by the app itself. Numbers line up in columns by themselves.

| For | Use |
| --- | --- |
| Page title | `page-title` (`PageHeader` has it): 24 px, 22 px on a phone |
| Section or card heading | `text-base font-semibold text-slate-900` |
| Text and tables | `text-sm` (14 px) |
| Field name | `label` |
| Hint, small print | `text-xs text-slate-500` (12 px) |

Weights: normal, `font-medium`, `font-semibold`. Sentence case everywhere; no capitals-only labels.

## Spacing and corners

- Steps of 4 px. 16 px (`p-4`, `px-4`) inside cards and table cells, 24 px (`mb-6`, `gap-6`) between the sections of a page, 8 px between buttons.
- Corners: `rounded-xl` for cards, `rounded-lg` for notices, `rounded-md` for buttons and fields, `rounded` for tags.
- Shadows only for what floats: menus, dialogs, drawers, messages. A card has a line, not a shadow.
- Don't put a card inside a card. Use a line (`divide-y`, `border-t`) between parts.

## Use these

| For | Use |
| --- | --- |
| Page title and its buttons | `PageHeader` |
| Box | `card` |
| Main, second, delete and quiet button | `btn-primary`, `btn-secondary`, `btn-danger`, `btn-ghost`. One main button per area |
| Button with only an icon | `btn-icon`, always with an `aria-label` |
| Text field and its name | `input`, `input-error`, `label` with `htmlFor` |
| Search field | `SearchInput` (has its clear button) |
| Dropdown | `Select` (react-select). For another react-select, pass `selectStyles()`. No plain `<select>` |
| Tick box, on/off switch | plain `<input type="checkbox">`, `Toggle` with a `label` |
| Table | `th` and `td` classes, `SkeletonRows` while loading, `Pagination` |
| A row's or file's other actions | `Menu` (the three dots) |
| Tabs | `tab` and `tab-active` |
| The steps of a longer job | `StepBar`. Give each step a `short` name for small screens, and a `note` that shows what was chosen once it is finished |
| The sign-in page's cloth | `SareeCloth`. Only there |
| Status | `Badge`. Add a new status to its list |
| Marketplace name | `MarketplaceTag` |
| A question or a short form | `Modal`, `ConfirmDialog` |
| Reading details without leaving the list | `Drawer` |
| Notice on the page: error, warning, success, information | `Alert`, with a title that says what happened and a way on |
| Result of an action | `useToast()`. Errors stay until closed |
| Nothing to show, loading | `EmptyState` with the next action, `Spinner` |
| A row of numbers | `StatRow` with `StatCard` |
| Card that can be picked | `SelectCard` in `components/wizard/parts.jsx` |
| Character count under a text field | `CharCount` in `components/wizard/designParts.jsx` |
| Icons | `lucide-react`, `h-4 w-4` in buttons |

Links in text: `font-medium text-indigo-700 hover:underline`. Picked: `border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600`.

## States

| State | How it looks |
| --- | --- |
| Hover | One step darker, or `bg-slate-50` on a row |
| Keyboard focus | A 2 px indigo ring. It comes by itself: never remove it |
| Disabled | Half strength. Say beside it, or in `title`, what is still needed |
| Working | A `Spinner` in the button that was pressed, and the button off |
| Error in a field | `input-error`, and the reason under the field in `text-xs text-red-600` |

Movement only answers something the person did, and takes 160 ms or less. People who switch animations off in Windows get none.

## Small screens

- The menu is 15 rem wide, can be narrowed to icons, and is a drawer below 1024 px. A bar beside it uses `--sidebar-w`.
- Give a table the class `stack-table`: on a phone each row becomes a card. Each cell needs a `data-label`, or one of `stack-title` (the row's name), `stack-corner` (its checkbox), `stack-actions` (its buttons).
- Between 768 and 1200 px, hide the least needed columns (`md:max-[1200px]:hidden`), so the buttons at the end stay on screen.
- Check a new screen at 390, 820, 1024 and 1440 px. The page itself never scrolls sideways.

## Rules the tests check

`frontend/test/uiStyle.test.js` runs with `npm test` and fails when a screen has its own colour code, shadow or font, or when another UI library is added. The colours of the sarees themselves (`utils/sareeSwatch.js`) and the logo are the only exceptions.
