// The starting list of blocked words. It is copied into the database once; after that the seller's own list there
// counts (Settings → Listing words). The website also uses it when that list can't be loaded.
//
// "official" is used only where the marketplace's own document says so. Everything else says honestly that it is a
// restricted claim, a risk or a writing tip. Suggestions never name a fabric, a weave, a place or a brand.

const MEESHO_LEARNING = 'https://supplier.meesho.com/learning-hub/lessons/legal-methodology'
const CCPA = 'https://consumeraffairs.gov.in/public/upload/files/CCPA_Notification_1732707665.pdf'
const GI = 'https://ipindia.gov.in/GI/act_1999'

const FAKE = {
  Meesho: { classification: 'official', verification: 'verified', source: 'Meesho Learning Hub, counterfeit products', sourceUrl: MEESHO_LEARNING },
  Flipkart: { classification: 'high_risk', verification: 'unverified' },
}
const RISK = { classification: 'high_risk', verification: 'unverified' }
const COPY = { ...RISK, severity: 'critical', reason: 'It reads as a copy of another brand’s product. Marketplaces remove counterfeit listings and can block the account.' }
const BRAND = { ...RISK, severity: 'critical', reason: 'It is another company’s brand or designer name. Only its owner or an authorised seller may use it.' }
// India's rules against misleading advertisements: a claim must be true and the seller must be able to prove it.
const CLAIM = { classification: 'restricted', verification: 'verified', source: 'Guidelines for Prevention of Misleading Advertisements, 2022 (clauses 4 and 12)', sourceUrl: CCPA }
const FREE = { ...CLAIM, source: 'Guidelines for Prevention of Misleading Advertisements, 2022 (clause 7)' }
// Flipkart's template: "It should not include any hyperlinks, additional offers, or promotion text."
const PROMO = {
  reason: 'It is an offer or promotion text. Price and offers belong in the price fields, not in the listing text.',
  Flipkart: { classification: 'official', verification: 'verified', severity: 'critical', source: 'Flipkart’s own saree template, help text of the Description column' },
  Meesho: { ...RISK, severity: 'high' },
}
const SEO = { classification: 'seo', verification: 'unverified', severity: 'low' }
const PLACE = {
  classification: 'restricted', verification: 'verified', severity: 'medium', source: 'Geographical Indications of Goods Act, 1999 (section 22)', sourceUrl: GI,
  reason: 'It names a protected regional weave. Use it only when the saree really comes from there.',
  alternatives: ['Traditional', 'Ethnic', 'Festive', 'Classic'], unlessField: 'Type, Saree Type',
}

const LOOKS = ['Elegant', 'Stylish', 'Graceful', 'Attractive']
const FINISH = ['Well-designed', 'Neatly finished', 'Elegant', 'Attractive']

const LIST = [
  // Copies and fakes. There is no honest replacement, so the only advice is to take the words out.
  { word: 'replica', ...COPY, ...FAKE },
  { word: 'fake', ...COPY, ...FAKE },
  { word: 'counterfeit', ...COPY, ...FAKE },
  { word: 'first copy', variants: ['1st copy', 'frist copy'], ...COPY },
  { word: 'master copy', variants: ['mirror copy'], ...COPY },
  { word: 'copy of', ...COPY },
  { word: 'dupe', ...COPY },
  { word: 'inspired by', ...COPY, exceptions: ['inspired by nature', 'inspired by flowers', 'inspired by tradition', 'inspired by traditional', 'inspired by temple'] },
  { word: 'look alike', ...COPY },
  { word: 'nakli', language: 'hinglish', ...COPY },
  { word: 'नकली', language: 'hi', ...COPY },
  { word: 'फर्स्ट कॉपी', language: 'hi', ...COPY },
  // Brands and designers.
  ...['Sabyasachi', 'Manish Malhotra', 'Nalli', 'Pothys', 'Kalki', 'Biba', 'Fabindia', 'Manyavar', 'Mohey', 'Global Desi', 'Satya Paul', 'Ritu Kumar', 'Taneira', 'Kalamandir', 'Soch', 'Meena Bazaar']
    .map((word) => ({ word, ...BRAND, ...(word === 'Sabyasachi' ? { variants: ['Sabyasaachi', 'Sabhyasachi'] } : {}) })),
  { word: 'original brand', variants: ['branded saree', 'branded sari', 'original branded'], ...CLAIM, severity: 'critical', reason: 'It claims a brand without naming proof. Put your approved brand in the Brand field instead.' },

  // Claims that need proof.
  { word: '100% pure', variants: ['100 percent pure', 'cent percent pure'], ...CLAIM, severity: 'critical', reason: 'A purity claim needs proof, such as a lab test or a certificate. Describe the fabric as it is on the invoice.' },
  { word: '100% original', variants: ['100% genuine', '100% authentic', '100 percent original'], ...CLAIM, severity: 'critical', reason: 'It is a claim you must be able to prove.' },
  { word: '100%', variants: ['100 percent', 'hundred percent', 'cent percent'], ...CLAIM, severity: 'medium', reason: 'Keep “100%” only when you can prove it, for example from the fabric invoice.' },
  { word: 'guarantee', variants: ['guaranteed', 'guaranty', 'guarentee', 'guarenteed', 'garantee', 'gaurantee', 'money back guarantee', 'warranty'], ...CLAIM, severity: 'high', reason: 'A guarantee is a promise buyers can hold you to. State a fact about the saree instead.' },
  { word: 'गारंटी', variants: ['गारण्टी'], language: 'hi', ...CLAIM, severity: 'high', reason: 'A guarantee is a promise buyers can hold you to.' },
  { word: 'no 1', variants: ['number 1', 'number one', '#1'], exceptions: ['design no 1', 'style no 1', 'colour no 1', 'color no 1', 'design number 1'], ...CLAIM, severity: 'high', reason: 'A ranking needs proof.', alternatives: LOOKS },
  { word: 'best quality', variants: ['best in quality', 'finest quality', 'highest quality'], ...CLAIM, severity: 'high', reason: '“Best” is an exaggerated claim that can’t be proved.', alternatives: FINISH },
  { word: 'super quality', variants: ['top quality', 'supreme quality', 'world class', 'export quality', 'A1 quality'], ...CLAIM, severity: 'high', reason: 'It is an exaggerated quality claim.', alternatives: FINISH },
  { word: 'premium quality', variants: ['high quality'], ...CLAIM, severity: 'medium', reason: 'It is a quality claim that says nothing exact about the saree.', alternatives: FINISH },
  { word: 'best', exceptions: ['best suited', 'best for', 'best with', 'best worn', 'best paired', 'best matched', 'best seller', 'best selling'], ...CLAIM, severity: 'medium', reason: '“Best” is an exaggerated claim that can’t be proved.', alternatives: LOOKS },
  { word: 'sabse accha', variants: ['sabse achha', 'sabse achi', 'sabse acchi', 'sabse achhi'], language: 'hinglish', ...CLAIM, severity: 'medium', reason: 'It says “the best”, which can’t be proved.', alternatives: ['Sundar', 'Khoobsurat', 'Aakarshak'] },
  { word: 'सबसे अच्छी', variants: ['सबसे अच्छा', 'सर्वश्रेष्ठ', 'सबसे बेस्ट'], language: 'hi', ...CLAIM, severity: 'medium', reason: 'It says “the best”, which can’t be proved.', alternatives: ['सुंदर', 'आकर्षक', 'खूबसूरत'] },
  { word: 'original', exceptions: ['original colour', 'original color', 'original photo', 'original image'], ...CLAIM, severity: 'medium', reason: 'Buyers read “original” as a brand or purity claim.', alternatives: ['Classic', 'Distinctive', 'Traditional', 'Elegant'] },
  { word: 'authentic', ...CLAIM, severity: 'medium', reason: 'It is a claim you must be able to prove.', alternatives: ['Classic', 'Traditional', 'Ethnic', 'Elegant'] },
  { word: 'asli', language: 'hinglish', ...CLAIM, severity: 'medium', reason: 'It says “genuine”, which you must be able to prove.', alternatives: ['Sundar', 'Paramparik', 'Aakarshak'] },
  { word: 'असली', language: 'hi', ...CLAIM, severity: 'medium', reason: 'It says “genuine”, which you must be able to prove.', alternatives: ['सुंदर', 'पारंपरिक', 'आकर्षक'] },
  { word: 'fade proof', variants: ['no fade', 'never fades', 'fade resistant', 'colour guarantee', 'color guarantee', 'shrink proof', 'no shrinkage'], ...CLAIM, severity: 'medium', reason: 'Colour and shrinkage promises cause returns when they fail.' },
  { word: 'eco friendly', variants: ['chemical free', 'organic', 'skin friendly'], ...CLAIM, severity: 'medium', reason: 'An environment or skin claim needs proof.' },
  { word: 'silk mark', variants: ['handloom mark', 'iso certified', 'government approved', 'govt approved'], ...CLAIM, severity: 'high', reason: 'It is a certificate. Write it only if this saree carries the label.' },

  // Materials and techniques. Fine when the saree's own details say the same.
  { word: 'pure silk', variants: ['original silk', 'real silk', 'asli silk'], ...CLAIM, severity: 'high', reason: 'Write “pure silk” only when the Fabric field says Silk. A mismatch causes returns.', unlessField: 'Fabric, Saree Fabric', unlessValue: 'Silk, Pure Silk' },
  { word: 'pure cotton', ...CLAIM, severity: 'high', reason: 'Write “pure cotton” only when the Fabric field says Cotton.', unlessField: 'Fabric, Saree Fabric', unlessValue: 'Cotton, Pure Cotton' },
  { word: 'handloom', variants: ['hand loom', 'hand woven', 'handwoven'], ...CLAIM, severity: 'high', reason: 'Write it only when Loom Type says Handloom.', unlessField: 'Loom Type', unlessValue: 'Handloom, Hand Loom' },
  { word: 'handmade', variants: ['hand made', 'handcrafted', 'hand crafted', 'hand embroidered', 'hand painted'], ...CLAIM, severity: 'medium', reason: 'Write it only if the work was really done by hand.', alternatives: ['Detailed', 'Decorative', 'Intricate', 'Attractive'] },
  { word: 'Kanjivaram', variants: ['Kanjeevaram', 'Kanchipuram', 'Kancheepuram'], exceptions: ['Kanjivaram style', 'Kanjeevaram style', 'Kanchipuram style', 'Kanjivaram look'], ...PLACE, unlessValue: 'Kanjivaram, Kanjeevaram, Kanchipuram' },
  { word: 'Banarasi', variants: ['Banarsi', 'Benarasi'], exceptions: ['Banarasi style', 'Banarasi look'], ...PLACE, unlessValue: 'Banarasi, Banarasi Silk' },
  { word: 'Paithani', exceptions: ['Paithani style', 'Paithani look'], ...PLACE, unlessValue: 'Paithani' },
  { word: 'Pochampally', variants: ['Pochampalli'], exceptions: ['Pochampally style'], ...PLACE, unlessValue: 'Pochampally' },

  // Offers and promotion.
  { word: 'free shipping', variants: ['free delivery', 'free gift', 'free home delivery', 'free blouse', 'buy 1 get 1', 'buy one get one', 'bogo'], ...PROMO, reason: 'It is an offer. Promotion text is not listing text, and “free” must have no hidden cost.' },
  { word: 'cash on delivery', variants: ['cod available', 'cod'], ...PROMO },
  { word: 'discount', variants: ['discounted', 'dicount', 'special offer', 'limited offer', 'limited time offer', 'best offer', 'festive offer', 'offer price', 'mega offer'], ...PROMO },
  { word: 'mega sale', variants: ['big sale', 'festive sale', 'flash sale', 'clearance sale', 'on sale', 'diwali sale', 'special sale'], ...PROMO },
  { word: 'lowest price', variants: ['best price', 'cheapest', 'cheapest price', 'low price', 'wholesale price', 'factory price', 'special price'], ...PROMO },
  { word: 'buy now', variants: ['order now', 'shop now', 'hurry up', 'grab now', 'limited stock', 'only few left'], ...PROMO },
  { word: 'मुफ्त', variants: ['मुफ़्त', 'फ्री डिलीवरी'], language: 'hi', ...PROMO },
  { word: 'छूट', variants: ['डिस्काउंट'], language: 'hi', ...PROMO },
  { word: 'free', exceptions: ['free size', 'wrinkle free', 'crease free', 'hassle free', 'free flowing', 'free fall', 'feel free'], ...FREE, severity: 'medium', reason: '“Free” is allowed only when the buyer pays nothing for it.' },
  { word: 'cheap', variants: ['sasta', 'sasti', 'cheap price'], ...RISK, severity: 'medium', reason: 'It makes the saree look low in quality, and prices belong in the price fields.', alternatives: ['Affordable', 'Budget-friendly', 'Everyday'] },

  // Writing tips.
  { word: 'premium', exceptions: ['premium quality'], ...SEO, reason: 'Buyers don’t search for it, and it says nothing about the saree.', alternatives: ['Elegant', 'Graceful', 'Rich-looking', 'Well-designed'] },
  { word: 'luxury', variants: ['luxurious'], ...SEO, reason: 'It says nothing exact about the saree.', alternatives: ['Elegant', 'Graceful', 'Rich-looking', 'Festive'] },
  { word: 'best seller', variants: ['best selling', 'top selling', 'top seller', 'hot selling', 'most selling'], ...SEO, severity: 'medium', reason: 'A new listing can’t prove its sales rank, and buyers don’t search for it.', alternatives: LOOKS },
  { word: 'trending', variants: ['viral', 'hot item', 'new arrival'], ...SEO, reason: 'It ages quickly and buyers search for details instead.', alternatives: ['Stylish', 'Modern', 'Elegant', 'Graceful'] },
]

const BLANK = { category: '', classification: 'high_risk', severity: 'medium', reason: '', alternatives: [], language: 'en', matchType: 'word', variants: [], exceptions: [], unlessField: '', unlessValue: '', source: '', sourceUrl: '', verification: 'unverified', isActive: true }

/** Every starting rule, one for each marketplace, so the two lists can be changed on their own. */
export const DEFAULT_WORD_RULES = ['Meesho', 'Flipkart'].flatMap((marketplace) =>
  LIST.map(({ Meesho, Flipkart, ...rule }) => ({ ...BLANK, ...rule, ...(marketplace === 'Meesho' ? Meesho : Flipkart), marketplace })))
