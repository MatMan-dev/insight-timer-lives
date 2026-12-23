// What a teacher does, in their own words: taken from their name, session titles and descriptions, never from
// Insight Timer's tags, which are often wrong. These describe the sessions. Nobody is called a therapist (or
// anything else) unless they say so themselves, and then the page quotes the sentence.
const PRACTICES = [
  ['Hatha yoga', /\bhatha\b/i], ['Vinyasa yoga', /\b(vinyasa|flow yoga|yoga flow)\b/i], ['Yin yoga', /\byin\b(?! (?:and|&) yang)/i],
  ['Restorative yoga', /\brestorative (?:yoga|practice)\b/i], ['Iyengar yoga', /\biyengar\b/i], ['Kundalini', /\bkundalini\b/i],
  ['Ashtanga yoga', /\bashtanga\b/i], ['Chair yoga', /\b(chair|seated) yoga\b/i], ['Yoga nidra', /\b(yoga[ -]?nidra|nsdr)\b/i],
  ['Pilates', /\bpilates\b/i], ['Tai Chi', /\b(tai[ -]?chi|taiji|t'ai chi)\b/i], ['Qigong', /\b(qi[ -]?gong|chi[ -]?kung)\b/i],
  ['IFS / parts work', /\b(IFS|internal family systems|parts work)\b/], ['EFT tapping', /\b(EFT|tapping)\b/], ['Hypnosis', /\bhypno\w*/i],
  ['Coaching', /\bcoach(?:ing)?\b/i], ['Somatic work', /\bsomatic\w*/i], ['Trauma', /\b(trauma|ptsd)\b/i],
  ['Crystals', /\bcrystals?\b(?! (?:clear|(?:singing )?bowls?))/i], ['Reiki', /\breiki\b/i], ['Energy healing', /\benergy (?:healing|clearing|work)\b/i],
  ['Chakras', /\bchakras?\b/i], ['Astrology', /\bastrolog\w*/i], ['Tarot & oracle', /\b(tarot|oracle)\b/i],
  ['Mediumship', /\b(mediumship|psychic|channell?(?:ed|ing))\b/i], ['Shamanic practice', /\bshaman\w*/i], ['Ayurveda', /\bayurved\w*/i],
  ['Sound healing', /\b(sound[ -]?(?:healing|bath|journey|therapy)s?|singing bowls?|crystal bowls?|gongs?)\b/i], ['Drumming', /\bdrum(?:s|ming)?\b/i],
  ['Chanting & mantra', /\b(chant\w*|mantras?|kirtan)\b/i], ['Breathwork', /\b(breath[ -]?work\w*|pranayam\w*)\b/i],
  ['Buddhism', /\b(buddh\w*|dharma|dhamma|zen|vipassana)\b/i], ['Christian prayer', /\b(jesus|gospel|bible|biblical|rosary|centering prayer|christian (?:prayer|meditation|devotion\w*))\b/i],
  ['Loving kindness', /\b(loving[ -]?kindness|metta)\b/i], ['Body scan', /\bbody[ -]?scan\w*/i], ['Mindfulness', /\bmindful\w*/i],
  ['Manifestation', /\bmanifest(?:ing|ation)\b/i], ['Journaling', /\bjournal(?:l?ing)\b/i], ['Inner child', /\binner[ -]child\w*/i],
  ['Sleep', /\b(sleep\w*|insomnia|bedtime)\b/i], ['Anxiety', /\b(anxiety|anxious\w*)\b/i], ['Stress', /\b(stress|burn[ -]?out)\b/i],
  ['Depression', /\bdepress(?:ion|ed)\b/i], ['Grief', /\b(grief|griev\w*|bereave\w*)\b/i], ['Addiction & recovery', /\b(addiction|sobriety|sober|12[ -]steps?)\b/i],
  ['Menopause', /\b(peri)?menopaus\w*/i], ['Self-love', /\bself[ -]?(?:love|compassion)\b/i], ['Nervous system', /\b(nervous system|vagus|vagal|polyvagal)\b/i],
];

// The practices that come up most. Titles count for more than descriptions. sessions: [{ti, d}]
export function practices(name, sessions) {
  return PRACTICES.map(([label, re], i) => {
    let n = re.test(name) ? 3 : 0;
    for (const s of sessions) n += re.test(s.ti) ? 3 : re.test(s.d || '') ? 1 : 0;
    return [label, n, i];
  }).filter(x => x[1]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]).slice(0, 5);
}

const ROLE = /\b(teacher|instructor|therapist|psychotherapist|psychologist|counsell?or|healer|coach|practitioner|hypnotherapist|musician|composer|artist|author|monk|nun|minister|priest(?:ess)?|chaplain|nurse|shaman|astrologer|medium|herbalist|doula|facilitator|founder|yogi)\b/i;
const letters = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// A sentence where the teacher says who they are, word for word, or ''.
export function inTheirWords(name, texts) {
  const first = letters(name).split(/[^\p{L}'’]+/u).find(w => w.length > 2 && !['the', 'and', 'with'].includes(w)) || '';
  let best = '', score = 0;
  for (const text of new Set(texts)) for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.trim();
    if (s.length < 20 || s.length > 260 || !ROLE.test(s) || /\b(not|isn.t|never|guest|https?:|www\.)/i.test(s)) continue;
    const role = s.search(ROLE), me = s.search(/\b(I am|I['’]m)\b/), at = first ? letters(s).search(new RegExp('(?<!\\p{L})' + first.replace(/[^\p{L}]/gu, '.') + '(?!\\p{L})', 'u')) : -1;
    const n = me >= 0 && role > me && role - me < 90 ? 2 : at >= 0 && Math.abs(role - at) < 90 ? 1 : 0;
    if (n > score) { best = s; score = n; }
  }
  return best;
}
