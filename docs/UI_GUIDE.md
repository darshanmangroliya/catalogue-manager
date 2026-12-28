# UI guide: Untitled UI

Every screen of this app uses one look, **Untitled UI** ([free Figma kit](https://www.figma.com/community/file/1020079203222518115)). Every new page, dialog and module follows it too. Don't bring in another UI library or theme.

What a page should contain (tables, forms, empty states, wording) is in chapter 12 of the [user guide](USER_GUIDE.md).

## Where the look lives

- `frontend/src/index.css`: every colour, shadow and font, and the shared classes below. Change the look here, never on one page.
- `frontend/src/components/ui/`: the shared components.

The code uses Tailwind's colour names with Untitled UI's values: `slate` is Gray, `indigo` is Brand (purple), `green` and `emerald` are Success, `red` is Error, `amber` and `yellow` are Warning.

## Use these

| For | Use |
| --- | --- |
| Page title and its buttons | `PageHeader` |
| Box | `card` (padding `p-5`) |
| Main, second, delete and quiet button | `btn-primary`, `btn-secondary`, `btn-danger`, `btn-ghost`. One main button per area |
| Text field and its name | `input`, `input-error`, `label` |
| Dropdown | `Select` (react-select). For another react-select, pass `selectStyles()`. No plain `<select>` |
| Tick box, on/off switch | plain `<input type="checkbox">`, `Toggle` |
| Table | `th` and `td` classes, `SkeletonRows` while loading, `Pagination` |
| Status | `Badge`. Add a new status to its list |
| Marketplace name | `MarketplaceTag` |
| Pop-up, "are you sure?" | `Modal`, `ConfirmDialog` |
| Result message | `useToast()` |
| Nothing to show, loading | `EmptyState`, `Spinner` |
| Number card | `StatCard` |
| Card that can be picked | `SelectCard` in `components/wizard/parts.jsx` |
| Icons | `lucide-react`, `h-4 w-4` in buttons |

## Common patterns

- Card heading: `text-base font-semibold text-slate-900`. Text: `text-sm text-slate-600`. Small print: `text-xs text-slate-500`.
- Picked: `border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600`.
- Link: `font-medium text-indigo-700 hover:underline`.
- Corners: `rounded-xl` for cards, `rounded-lg` for buttons, fields and notices, `rounded-md` for tags.
- Tabs: `border-b-2` with `border-indigo-600 text-indigo-700` on the open one (see `flipkartApi/FlipkartApi.jsx`).

## Rules the tests check

`frontend/test/uiStyle.test.js` runs with `npm test` and fails when a screen has its own colour code, shadow or font, or when another UI library is added. The colours of the sarees themselves (`utils/sareeSwatch.js`) and the logo are the only exceptions.

## Only free parts

Untitled UI's paid (PRO) files and code must not be copied into this project. The app uses the kit's design values with its own components.
