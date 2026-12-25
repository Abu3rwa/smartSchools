const COVERS = ['history', 'technology', 'nature', 'science', 'people', 'story'];

// Whole words, or the start of one when the entry ends with *. Tags come from teachers
// and from AI, in English or Arabic.
const WORDS = {
  history: 'histor* ancient past war wars wartime nation* coloni* independence revolution* empire* civilization* civilisation* explorer* archaeolog* museum* government* president* king* queen* heritage تاريخ* حضار* حرب حروب استقلال ثورة',
  technology: 'tech* computer* device* internet online digital robot* phone* screen* coding software invention* inventor* engineer* machine* ict تقني* تكنولوجيا حاسوب إنترنت هاتف اختراع* أجهزة',
  nature: 'natur* animal* plant* tree* forest* ocean* sea river* desert* environment* climate weather habitat* wildlife bird* fish* insect* geograph* earth pollution recycl* طبيعة حيوان* نبات* بيئة بحر غابة مناخ طقس جغرافيا',
  science: 'scien* biolog* chemi* physic* space planet* energy electric* experiment* astronom* solar matter force* math* علوم علم فضاء طاقة كوكب تجربة رياضيات',
  people: 'people person* famil* friend* communit* culture* health* sport* food* biograph* leader* school* job* career* kindness emotion* feeling* society citizen* ناس أسرة عائلة أصدقاء صداقة مجتمع ثقافة صحة رياضة سيرة',
  story: 'story stories storytelling fiction tale tales fable* folktale* legend* myth* fantasy adventure* myster* novel* poem* poet* drama literature english arabic language* ela reading قصة قصص حكاية خيال أسطورة مغامرة شعر أدب لغة',
};

// A subject says less than a tag, so only the plain school subjects are added here.
const SUBJECTS = { 'social studies': 'history', 'الدراسات الاجتماعية': 'history', 'language arts': 'story' };

const MATCHERS = COVERS.map((name) => [
  name,
  WORDS[name].split(' ').map((word) => (word.endsWith('*')
    ? (token) => token.startsWith(word.slice(0, -1))
    : (token) => token === word)),
]);

const tokensOf = (value) => String(value || '')
  .toLowerCase()
  .split(/[^\p{L}\p{N}]+/u)
  .filter(Boolean)
  .map((token) => token.replace(/^ال(?=.{3})/, ''));

const match = (value) => {
  const tokens = tokensOf(value);
  const found = MATCHERS.find(([, tests]) => tokens.some((token) => tests.some((test) => test(token))));
  return found ? found[0] : null;
};

const fromId = (id) => {
  let hash = 0;
  for (const char of String(id || '')) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return COVERS[hash % COVERS.length];
};

/** Which cover a chapter gets: its tags, then its subject, then one fixed by its id. */
export const coverName = (chapter) => {
  if (chapter?.locked) return 'locked';
  for (const tag of chapter?.text?.topicTags || []) {
    const name = match(tag);
    if (name) return name;
  }
  const subject = String(chapter?.text?.subjectArea || '').trim().toLowerCase();
  return SUBJECTS[subject] || match(subject) || fromId(chapter?._id);
};
