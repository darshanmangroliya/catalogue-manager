// Write "Without AI": the listing text made by fixed rules from the confirmed details. No service, no limit, no cost.
// The answer has the shape of the AI's answer (schemas.js) and goes through the same checks (textRules.js).
// `variant` picks other wording, so Regenerate gives something new.
import { COLOUR_TEXT, SELLER_ATTRIBUTES, TEXT } from './schemas.js'
import { LOCAL_WORDS } from './localWords.js'

const NAME_LIMIT = 100
const COLOUR_WORDS = /\b(?:dark|light|deep|royal|navy|sky|red|maroon|wine|pink|rani|peach|orange|rust|yellow|mustard|green|olive|mint|teal|rama|turquoise|blue|purple|violet|lavender|magenta|brown|beige|cream|white|black|gr[ea]y|gold(?:en)?|silver|copper)(?:[- ]colou?red)?\b/gi

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim()
const lowerFirst = (t) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)
const upperFirst = (t) => (t ? t[0].toUpperCase() + t.slice(1) : '')
const sentence = (t) => (clean(t) ? `${upperFirst(clean(t)).replace(/[.!?]+$/, '')}.` : '')
const listText = (items, and = 'and') => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1)}` : items[0] || '')
// The thing itself, without what follows: "small butis all over" → "small butis".
const head = (p) => clean(p.split(/\b(?:with|all|of|on|in|along|over)\b/i)[0]) || p
const withArticle = (p) => (/s$/i.test(head(p)) || /^(?:an?|the|no)\b/i.test(p) ? p : `${/^[aeiou]/i.test(p) ? 'an' : 'a'} ${p}`)
const firstPart = (value, more = '') => clean(String(value || '').split(new RegExp(`[;\\n${more}]|\\.(?!\\d)`))[0])
const pick = (options, n) => options[n % options.length]

const SMALL = new Set(['with', 'and', 'for', 'of', 'in', 'on', 'the', 'a', 'an'])
const titleCase = (t) => clean(t).split(' ').map((w, i) => (i && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.replace(/(^|-)\p{Ll}/gu, (m) => m.toUpperCase()))).join(' ')

/** The first `n` words of the first part of a detail, without a loose "with" or "and" at the end. */
function short(value, n = 4) {
  const w = head(firstPart(value, ',(')).split(' ').slice(0, n)
  while (w.length && SMALL.has(w.at(-1).toLowerCase())) w.pop()
  return w.join(' ')
}
const bare = (t) => clean(t.replace(/\b(?:sarees?|saris?|sadis?)\b/gi, ' '))
// "Broad" → "broad border"; "Wide gold border" stays.
const about = (value, noun) => {
  const v = lowerFirst(firstPart(value))
  if (!v || new RegExp(`\\b${noun}`, 'i').test(v)) return v
  return v.split(' ').length <= 3 ? `${v} ${noun}` : `${noun} with ${v}`
}
/** A phrase without colour words: for the other colours of a design, whose border may differ. */
const colourless = (p) => clean(p.replace(COLOUR_WORDS, ' ').replace(/\b(?:and|with)\s+(?=border|pallu|$)/gi, ''))

function factsOf(attributes) {
  const v = (k) => (attributes[k]?.confirmed ? clean(attributes[k].value) : '')
  const print = lowerFirst(firstPart(v('print')))
  const isNoun = /\b(?:design|pattern|print|work|motif|buti|butta|flower|leaf|dot|stripe|check|line|figure)(?:e?s)?\b/i.test(print)
  const occasions = [...new Set(v('occasions').toLowerCase().split(/[,/&\n]|\band\b/).map((o) => clean(o.replace(/\b(?:wear|occasions?|functions?)\b/g, ' ').replace(/\bweddings\b/, 'wedding').replace(/\bfestivals?\b/, 'festive'))).filter(Boolean))].slice(0, 5)
  const fabric = bare(short(v('fabric')))
  const type = bare(short(v('type'), 3))
  return {
    colour: short(v('baseColour'), 3),
    secondary: v('secondaryColours').toLowerCase(),
    fabric,
    type: type.toLowerCase() === fabric.toLowerCase() ? '' : type,
    print: print && !isNoun ? `${print} design` : print,
    printAdj: print && !isNoun && print.split(' ').length <= 2 ? print : '',
    border: about(v('border'), 'border'),
    pallu: about(v('pallu'), 'pallu'),
    blouse: about(v('blouse'), 'blouse'),
    noBlouse: /^(?:no|without)\b/i.test(v('blouse')),
    decoration: lowerFirst(v('decoration')),
    technique: /\b(printed|embroidered|woven)\b/i.exec(v('technique'))?.[1].toLowerCase() || '',
    work: lowerFirst(v('work')),
    style: bare(short(v('style'), 2)).toLowerCase(),
    occasions,
    facts: v('facts'),
  }
}
const kindOf = (f) => clean(`${f.fabric} ${f.type}`)

/** A title from parts: words are not repeated, and the last parts are left out until it fits. */
function title(limit, ...parts) {
  for (let n = parts.length; n > 0; n--) {
    const seen = new Set()
    const words = clean(parts.slice(0, n).filter(Boolean).join(' ')).split(' ').filter((w) => {
      const k = w.toLowerCase()
      return SMALL.has(k) || (!seen.has(k) && seen.add(k))
    })
    while (words.length && SMALL.has(words.at(-1).toLowerCase())) words.pop()
    const t = titleCase(words.join(' '))
    if (t.length <= limit || n === 1) return t.slice(0, limit).trim()
  }
  return ''
}

const WEDDING = /wedding|bridal|marriage|shaadi/
const hasWedding = (f) => f.occasions.some((o) => WEDDING.test(o))

/** The colour in one of the local languages; its own name when the list has no word for it. */
export function localColour(language, colour) {
  const names = colour.toLowerCase().split(/[\s-]+/)
  const pairs = LOCAL_WORDS[language].colours.split(', ').map((p) => p.split(' '))
  return pairs.find(([en]) => names.at(-1) === en)?.[1] || colour.toLowerCase()
}

/** Up to 30 searches, the first 5 for Flipkart's file: two about the saree, one occasion, two local languages. */
function keywordsFor(f, colour, languages, variant = 0) {
  const c = colour.toLowerCase()
  const kind = kindOf(f).toLowerCase()
  const border = short(f.border).toLowerCase()
  const pallu = short(f.pallu).toLowerCase()
  const blouse = f.blouse && !f.noBlouse ? 'with blouse piece' : ''
  const local = (l) => {
    const w = LOCAL_WORDS[l]
    const own = localColour(l, colour)
    return hasWedding(f) ? `${own} ${w.wedding}` : l === 'hi' ? `${own} rang ki ${w.saree} ladies ke liye` : `${own} ${w.saree} for women`
  }
  const [a, b, ...others] = languages
  const first = [
    `${kind} saree for women ${border ? `with ${border}` : blouse}`,
    `${c} ${f.printAdj} saree ${border || pallu || f.print ? `with ${border || pallu || short(f.print)}` : 'for women'}`,
    f.occasions[0] ? `${c} ${kind} saree for ${f.occasions[0]} wear` : `${c} ${kind} colour saree for ladies`,
    a ? local(a) : `${c} saree ${blouse || 'for ladies'}`,
    b ? local(b) : `${kind} ${f.style} saree for ladies`,
  ]
  const own = [
    `${c} saree`, kind && `${c} ${kind} saree`, `${c} saree for women`, ...f.occasions.map((o) => `${c} ${o} saree`), f.type && `${c} ${f.type} saree`, f.fabric && `${c} ${f.fabric} saree`,
    f.printAdj && `${c} ${f.printAdj} saree`, border && `${c} saree with ${border}`, pallu && `${c} saree with ${pallu}`, f.style && `${c} ${f.style} saree`, `${c} colour saree`, `${c} sari`, blouse && `${c} saree ${blouse}`,
  ]
  const spoken = [a, b, ...others].filter(Boolean).map((l) => `${localColour(l, colour)} ${LOCAL_WORDS[l].saree}`)
  const plain = [
    kind && `${kind} saree`, f.fabric && `${f.fabric} saree for women`, f.type && `${f.type} saree`, ...f.occasions.map((o) => `${o} saree for women`), f.printAdj && `${f.printAdj} saree`, border && `saree with ${border}`,
    f.style && `${f.style} saree`, blouse && `saree ${blouse}`, 'saree for ladies', 'sari for women', 'ladies saree', 'saree for women', `${c} saree for ladies`, `${c} saree design`, `${c} saree for girls`, 'saree for girls', 'saree new design', 'sari for ladies', `${c} colour sari`, `${c} ladies saree`, `ladies sari`,
    ...(languages.includes('hi') ? ['ladies sadi', 'sadi for women', `${localColour('hi', colour)} rang ki sadi`] : []),
  ]
  const tail = [...own.filter(Boolean), ...spoken, ...plain.filter(Boolean)]
  const turn = (variant * 4) % tail.length
  const seen = new Set()
  return [...first, ...tail.slice(turn), ...tail.slice(0, turn)].map((p) => {
    const used = new Set()
    return clean(p.toLowerCase()).split(' ').filter((w) => !used.has(w) && used.add(w)).join(' ')
  }).filter((p) => {
    const key = p.split(' ').sort().join(' ')
    return p && !seen.has(key) && seen.add(key)
  }).slice(0, 30)
}

const HINDI_OCCASION = [[WEDDING, 'shaadi'], [/festiv|diwali|navratri/, 'tyohar'], [/pooja|puja/, 'pooja'], [/party|reception/, 'party'], [/daily|casual|regular/, 'roz pehnne'], [/office|formal|work/, 'office']]
const hindiOccasions = (f) => [...new Set(f.occasions.map((o) => HINDI_OCCASION.find(([re]) => re.test(o))?.[1]).filter(Boolean))].slice(0, 3)

const points = (f) => [
  kindOf(f) && `${upperFirst(kindOf(f))} saree`, f.border && upperFirst(f.border), f.pallu && upperFirst(f.pallu), f.print && upperFirst(f.print),
  f.blouse && (f.noBlouse ? 'Comes without a blouse piece' : `With ${f.blouse}`), f.occasions.length && `For ${listText(f.occasions)} wear`, f.work && upperFirst(f.work), f.colour && `Main colour: ${f.colour}`, f.style && `${upperFirst(f.style)} style`,
].filter(Boolean).slice(0, 5)

function write({ attributes, photos = [], languages, colours, limits, variant }) {
  const f = factsOf(attributes)
  const v = variant
  const nameLimit = Math.min(limits?.Meesho?.name || NAME_LIMIT, NAME_LIMIT)
  const kind = kindOf(f)
  const core = `${f.colour} ${kind} saree`
  const border = f.border && `with ${short(f.border)}`
  const pallu = f.pallu && `with ${short(f.pallu)}`
  const design = f.print && `with ${short(f.print)}`
  const [occ, occ2] = f.occasions
  const forOcc = occ && `for ${occ}${WEDDING.test(occ) ? '' : ' wear'}`
  const main = border || design || pallu
  const other = [design, pallu, border].find((p) => p && p !== main) || ''
  const t = (...parts) => title(NAME_LIMIT, ...parts)
  const drafts = {
    best: t(core, main, forOcc || 'for women'),
    seo: t(`${kind} saree for women`, main, `in ${f.colour}`),
    premium: t(`${pick(['elegant', 'graceful', 'refined', 'classic'], v)} ${core}`, other || main),
    traditional: t(`traditional ${f.colour} ${f.type || f.fabric} saree`, border || main, 'for women'),
    modern: t(`${pick(['stylish', 'modern', 'smart', 'trendy'], v)} ${f.colour} ${f.printAdj} saree for women`, main),
    occasion: t(`${f.colour} ${occ ? `${occ} ${occ2 ? `and ${occ2} ` : ''}wear` : ''} saree`, 'for women', main),
    colour: t(`${f.colour} colour ${kind} saree`, f.secondary && !main ? `with ${short(f.secondary)}` : main, 'for ladies'),
    design: t(`${f.printAdj || f.technique} saree`, main, `in ${f.colour}`, forOcc),
    search: t(`ladies ${core}`, forOcc, main),
    simple: t(`${f.colour} ${f.fabric || f.type} saree`, f.blouse && !f.noBlouse ? 'with blouse piece' : 'for women'),
  }
  // With few details two titles can come out the same.
  const titles = {}
  for (const [k, x] of Object.entries(drafts)) titles[k] = [x, ...['for women', 'for ladies', 'for girls', 'new design', 'simple design'].map((more) => t(x.replace(/ for (?:Women|Ladies)$/, ''), more))].find((y) => !Object.values(titles).includes(y)) || x

  const shade = f.colour.toLowerCase()
  const kindText = lowerFirst(kind)
  const opening = clean(pick([
    `This ${shade} ${kindText} saree is made for women who like ${f.style ? `a ${f.style} look` : 'a neat look'}.`,
    `A ${shade} ${kindText} saree for women${f.style ? ` with a ${f.style} look` : ''}.`,
    `Here is a ${shade} ${kindText} saree${f.style ? ` in a ${f.style} style` : ' for women'}.`,
    `${upperFirst(f.colour)} is the main colour of this ${kindText} saree for women.`,
  ], v))
  const details = [
    f.secondary && `The other colours in it are ${f.secondary}.`,
    f.print && `The body has ${withArticle(f.print)}.`,
    f.technique && `The design is ${f.technique}.`,
    f.border && pick([`It has ${withArticle(f.border)}.`, `Along the edge is ${withArticle(f.border)}.`], v),
    f.pallu && pick([`It comes with ${withArticle(f.pallu)}.`, `When draped, ${withArticle(f.pallu)} shows over the shoulder.`], v),
    f.work && `Work on the saree: ${f.work}.`,
    f.decoration && `Other details: ${f.decoration}.`,
    f.fabric && `The fabric is ${lowerFirst(f.fabric)}.`,
    f.blouse && (f.noBlouse ? 'It comes without a blouse piece.' : `The saree comes with ${withArticle(f.blouse)}.`),
    f.facts && sentence(f.facts),
  ].filter(Boolean)
  const wear = f.occasions.length ? `You can wear it for ${listText(f.occasions)} occasions.` : ''
  const cut = (text, limit) => {
    let out = clean(text)
    while (limit && out.length > limit && /[.!?] /.test(out)) out = out.slice(0, out.lastIndexOf('. ') + 1)
    return out
  }
  const hindi = languages.includes('hi') ? hindiOccasions(f) : []
  const flipkart = [opening, ...details, wear, 'Please look at all the photos to check the colour, border and pallu before you order.'].filter(Boolean).join(' ')
  const meesho = [
    pick([`Look nice in this ${shade} saree!`, `A lovely ${shade} saree for you.`, `Do you like ${shade}? This saree is for you.`], v),
    kind && `It is ${withArticle(`${kindText} saree`)}.`,
    f.print && `You get ${withArticle(f.print)} on the body.`,
    f.border && `The saree has ${withArticle(f.border)}.`,
    f.pallu && `See ${withArticle(f.pallu)} in the photos.`,
    f.work && `Work: ${f.work}.`,
    f.blouse && (f.noBlouse ? 'No blouse piece comes with it.' : `You also get ${withArticle(f.blouse)}.`),
    f.facts && sentence(f.facts),
    hindi.length ? `Good for ${listText(hindi, 'aur')}.` : f.occasions.length && `Good for ${listText(f.occasions)} wear.`,
    'Easy to pair with jewellery you already have.',
  ].filter(Boolean).join(' ')

  const all = keywordsFor(f, f.colour, languages, v)
  const long = (p) => p.split(' ').length >= 4
  const spoken = languages.map((l) => `${localColour(l, f.colour)} ${LOCAL_WORDS[l].saree}`)
  const c = f.colour.toLowerCase()
  const some = (...list) => [...new Set(list.filter(Boolean).map((x) => clean(x.toLowerCase())))]
  const keywords = {
    primary: some(`${c} saree`, kind && `${kind} saree`, occ && `${occ} saree`, 'saree for women').slice(0, 6),
    secondary: some(...all.slice(5).filter((p) => !long(p) && !spoken.includes(p))).slice(0, 10),
    longTail: some(...all.filter((p) => long(p))).slice(0, 10),
    phrases: some(border && `${c} saree ${border}`, pallu && `${c} saree ${pallu}`, design && `${c} saree ${design}`, f.technique && `${c} ${f.technique} saree`, f.work && `saree with ${short(f.work)}`, occ && `${c} ${kind} saree for ${occ}`).slice(0, 10),
    alternatives: some(`${c} sari`, kind && `${kind} sari`, ...spoken, 'ladies saree').slice(0, 12),
  }

  const unsure = (k) => !attributes[k]?.confirmed || !clean(attributes[k].value)
  const roles = new Set(photos.map((p) => p.role))
  const tips = {
    sellingPoints: points(f),
    highlight: points(f).slice(0, 3),
    attractive: [f.border && `The ${f.border}`, f.pallu && `The ${f.pallu}`, f.print && `The ${f.print}`, f.colour && `The ${f.colour} colour`].filter(Boolean),
    questions: [unsure('fabric') && 'Which fabric is it?', 'How long is the saree?', unsure('blouse') && 'Is a blouse piece included, and how long is it?', 'How should it be washed?', 'Is the colour the same as in the photos?', 'Is the cloth thin or thick?'].filter(Boolean),
    extraPhotos: [['front', 'Full front view, draped'], ['back', 'Back view'], ['border', 'Close photo of the border'], ['pallu', 'The full pallu, spread open'], ['blouse', 'The blouse piece']].filter(([r]) => !roles.has(r)).map(([, x]) => x).concat('Close photo of the cloth in daylight'),
  }

  const sets = colours.map(({ name, languages: spokenHere }, i) => {
    // Only the colour is known to differ, so colours of the border and the other parts are left out.
    const g = { ...f, border: colourless(f.border), pallu: colourless(f.pallu), print: colourless(f.print), printAdj: colourless(f.printAdj), secondary: '' }
    const own = [g.border && `with ${short(g.border)}`, g.print && `with ${short(g.print)}`, forOcc, 'for women'].filter(Boolean)
    const occs = hindiOccasions(g)
    const inHindi = spokenHere.includes('hi')
    const lc = localColour('hi', name)
    return {
      keywords: keywordsFor(g, name, spokenHere, v),
      productName: title(nameLimit, `${pick(['', 'beautiful', 'stylish', '', 'elegant', 'new design'], i + v)} ${name} ${kind} saree`, pick(own, i + v)),
      line: inHindi
        ? pick([`Yeh ${lc} rang ki sadi ${occs.length ? `${listText(occs, 'aur')} ke liye` : 'pehnne mein'} achhi lagti hai.`, `${upperFirst(lc)} rang ki yeh sadi ${occs.length ? `${listText(occs, 'aur')} ke liye pehnein` : 'aap par achhi lagegi'}.`], i + v) + ' Photo mein rang dekh lein.'
        : `This one is ${name}. ${g.occasions.length ? `Wear it for ${listText(g.occasions)}.` : 'See the photos for the exact colour.'}`,
      flipkartLine: [
        pick([`This is the ${name} saree of this design.`, `You are looking at the ${name} colour of this saree.`, `This listing is for the ${name} saree.`], i + v),
        g.occasions.length ? `The ${name} colour suits ${listText(g.occasions)} wear.` : `Choose it if you like ${name} sarees.`,
        g.style ? `The look is ${g.style}, and it goes well with simple or heavy jewellery.` : 'It goes well with simple or heavy jewellery.',
        'Compare the photos of each colour before you choose.',
      ].join(' '),
    }
  })

  return {
    titles,
    flipkart: {
      title: titles.best,
      shortDescription: [opening, details[0]].filter(Boolean).join(' '),
      description: cut(flipkart, limits?.Flipkart?.description),
      keyFeatures: points(f),
      searchKeywords: all,
      confirm: [unsure('fabric') && 'Fabric', unsure('blouse') && 'Blouse piece', unsure('work') && 'Work or technique', 'Saree length', 'Wash care', ...(unsure('occasions') ? ['Occasions'] : [])].filter(Boolean),
    },
    meesho: {
      productName: title(nameLimit, `${f.colour} ${kind} saree`, other || main, 'for women'),
      description: cut(meesho, limits?.Meesho?.description),
      highlights: points(f).reverse(),
      searchKeywords: all.slice(0, 10),
      occasions: f.occasions.map(upperFirst),
      sellingPoints: [f.border && `Looks good with its ${f.border}`, f.occasions.length && `One saree for ${listText(f.occasions)}`, f.blouse && !f.noBlouse && 'Blouse piece comes with the saree', 'Goes with jewellery you already have'].filter(Boolean),
    },
    keywords,
    tips,
    colours: sets,
  }
}

/** The asked parts in the shape of readText(): { section: { field } , colours: [{ name, … }] }. Lists may be empty. */
export function writeBasic({ targets, colours, ...context }) {
  const text = write({ ...context, colours })
  const out = {}
  for (const [s, field] of targets) {
    if (s === 'colours') out.colours = colours.map((c, i) => ({ name: c.name, ...Object.fromEntries(Object.keys(COLOUR_TEXT).map((k) => [k, text.colours[i][k]])) }))
    else for (const k of field ? [field] : Object.keys(TEXT[s])) (out[s] ||= {})[k] = text[s][k]
  }
  return out
}

// ---- Reading the seller's description, without AI ----
const FABRIC = /\b(?:(?:soft|pure|heavy|light)\s+)?(?:art silk|cotton silk|silk blend|cotton blend|litchi silk|silk|cotton|georgette|chiffon|crepe|satin|organza|linen|khadi|velvet|tissue|net|jacquard|viscose|rayon|polyester|tussar(?: silk)?|modal|mulmul|brocade|lycra)\b/i
const TYPE = /\b(?:banarasi|kanjivaram|kanjeevaram|kanchipuram|paithani|patola|jamdani|maheshwari|pochampally|chanderi|bandhani|kalamkari|ajrakh|ikat|chikankari|leheriya|daily wear|half and half)\b/gi
const OCCASION = /\b(?:wedding|bridal|festival|festive|party|pooja|puja|casual|daily wear|office|reception|function|diwali|navratri)\b/gi
const WORK = /\b(?:zari|embroider\w*|sequins?|stone|mirror|gota|zardozi|hand ?work|printed|woven|weaving|lace|thread)\b/i
const DESIGN = /\b(?:floral|flowers?|paisley|peacock|geometric|checks?|checked|stripes?|striped|butis?|butta|motifs?|dots?|leheriya|plain|solid|print|pattern|design)\b/i
const SIZE = /\d+(?:\.\d+)?\s*(?:m|mtr|metres?|meters?|inch(?:es)?|cm|g|gram)\b/i

/** Sorts the words the seller typed into details: { key: value }, each value taken from the description as it is. */
export function detailsInNotes(notes) {
  const out = {}
  const add = (k, v) => { out[k] = out[k] ? `${out[k]}, ${v}` : v }
  for (const part of notes.split(/[,;\n]|\.(?!\d)|\bwith\b|\band\b/i).map(clean).filter(Boolean)) {
    if (/\bblouse\b/i.test(part)) { add('blouse', part); continue }
    if (/^(?:no|not|without)\b/i.test(part)) continue
    if (/\bborder\b/i.test(part)) add('border', part)
    else if (/\bpallu\b/i.test(part)) add('pallu', part)
    else {
      const fabric = FABRIC.exec(part)?.[0]
      const occasions = part.match(OCCASION)
      if (fabric) add('fabric', fabric)
      if (part.match(TYPE)) add('type', part.match(TYPE).join(', '))
      if (occasions) add('occasions', occasions.join(', '))
      if (WORK.test(part)) add('work', part)
      else if (DESIGN.test(part)) add('print', bare(part))
      if (SIZE.test(part) || /\bwash|dry clean/i.test(part)) add('facts', part)
    }
  }
  return Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'type' || k in SELLER_ATTRIBUTES))
}
