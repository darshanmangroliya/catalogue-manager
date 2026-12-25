// Words that buyers in villages and small towns search with: their own language typed in English letters. The AI gets
// these lists, so it doesn't have to invent regional words. Colours have no word for some languages on purpose:
// buyers there type the English one. To correct a word, change it here.
export const LOCAL_WORDS = {
  hi: { label: 'Hindi', states: 'UP, Bihar, MP, Rajasthan and all Hindi areas', saree: 'sadi', wedding: 'shaadi wali sadi', colours: 'red lal, green hari, blue neeli, yellow peeli, pink gulabi, black kali, white safed, purple baingani, orange narangi, maroon mehroon, golden sunehri' },
  gu: { label: 'Gujarati', states: 'Gujarat', saree: 'sadi', wedding: 'lagan mate sadi', colours: 'red lal, green lili, blue vadli, yellow pili, pink gulabi, black kali, white safed' },
  mr: { label: 'Marathi', states: 'Maharashtra', saree: 'sadi', wedding: 'lagnasathi sadi', colours: 'red lal, green hirvi, blue nili, yellow pivli, pink gulabi, black kali, white pandhri, purple jambhli' },
  bn: { label: 'Bengali', states: 'West Bengal, Tripura', saree: 'sharee', wedding: 'biyer sharee', colours: 'red lal, green sobuj, blue neel, yellow holud, pink golapi, black kalo, white sada' },
  te: { label: 'Telugu', states: 'Andhra Pradesh, Telangana', saree: 'cheera', wedding: 'pelli cheera', colours: 'red erra, green aakupacha, blue neelam, yellow pasupu, pink gulabi, black nalla, white tella' },
  ta: { label: 'Tamil', states: 'Tamil Nadu', saree: 'pudavai', wedding: 'kalyana pudavai', colours: 'red sivappu, green pachai, blue neela, yellow manjal, black karuppu, white vellai' },
  kn: { label: 'Kannada', states: 'Karnataka', saree: 'seere', wedding: 'maduve seere', colours: 'red kempu, green hasiru, blue neeli, yellow haladi, pink gulabi, black kappu, white bili' },
  or: { label: 'Odia', states: 'Odisha', saree: 'sadhi', wedding: 'bahaghara sadhi', colours: 'red lal, green sabuja, blue nila, yellow haladia, pink golapi, black kala, white dhala' },
}
export const LANGUAGES = Object.keys(LOCAL_WORDS)
