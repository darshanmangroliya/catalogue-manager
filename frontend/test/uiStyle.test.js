// Keeps every screen on the one shared look (docs/UI_GUIDE.md): colours, shadows and fonts come from src/index.css.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(frontend, 'src')

// The sarees' own colours, and the logo.
const EXCEPT = ['utils/sareeSwatch.js', 'components/ui/Logo.jsx']

const RULES = [
  [/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b(?=['"`\]\s;,)])/i, 'its own colour code: use a colour from index.css, such as text-slate-600 or var(--color-slate-300)'],
  [/\b(?:rgba?|hsla?|oklch)\(/, 'its own colour code: use a colour from index.css'],
  [/\bshadow-\[/, 'its own shadow: use shadow-xs, shadow-sm, shadow-lg or shadow-xl'],
  [/\bfont-(?:serif|\[)|fontFamily/, 'its own font'],
]

function styleProblems(text) {
  return text.split('\n').flatMap((line, i) => RULES.filter(([re]) => re.test(line)).map(([, why]) => `line ${i + 1} has ${why}`))
}

test('finds a colour, shadow or font of its own, and leaves normal code alone', () => {
  for (const bad of ["color: '#1d8077'", 'className="bg-[#fff] p-2"', "background: 'rgb(1 2 3)'", 'className="shadow-[0_1px_2px_red]"', 'className="font-serif"']) {
    assert.equal(styleProblems(bad).length, 1, bad)
  }
  for (const good of ['className="shadow-xs text-slate-600"', "href={'#top'}", "color: 'var(--color-slate-400)'", '// see PR #123']) {
    assert.deepEqual(styleProblems(good), [], good)
  }
})

test('every screen takes its colours, shadows and font from index.css', () => {
  const problems = fs.readdirSync(src, { recursive: true })
    .map((f) => f.split(path.sep).join('/'))
    .filter((f) => /\.jsx?$/.test(f) && !EXCEPT.includes(f))
    .flatMap((f) => styleProblems(fs.readFileSync(path.join(src, f), 'utf8')).map((p) => `${f}, ${p}`))
  assert.deepEqual(problems, [], 'See docs/UI_GUIDE.md')
})

test('no second UI library is installed', () => {
  const { dependencies, devDependencies } = JSON.parse(fs.readFileSync(path.join(frontend, 'package.json'), 'utf8'))
  const others = Object.keys({ ...dependencies, ...devDependencies })
    .filter((n) => /^(@mui|@chakra-ui|@mantine|@headlessui|@fluentui|@heroui|@nextui-org)\/|^(antd|bootstrap|react-bootstrap|daisyui|flowbite(-react)?|primereact|rsuite|semantic-ui-react)$/.test(n))
  assert.deepEqual(others, [], 'The app has one look: see docs/UI_GUIDE.md')
})
