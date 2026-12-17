// The whole meeting lives in one plain object, saved to the device after every change.
import { DEFAULT_TAGS } from './templates.js';

export const KEY = 'sclp-agenda-v1';

export const emptyLive = () => ({
  startedAt: '', endedAt: '', current: 0, currentId: '',
  stamps: {}, notes: {}, motions: {},
  present: '', members: 0, reduced: false,
});

export function newState() {
  return {
    v: 1,
    tab: 'plan',
    meeting: {
      county: '', title: '', template: '',
      date: '', time: '', place: '', link: '',
      chair: '', secretary: '', recipients: '',
      next: { date: '', time: '', place: '' },
    },
    tags: DEFAULT_TAGS.map(t => ({ ...t })),
    items: [],
    live: emptyLive(),
    minutesOverride: null,
  };
}

const isPlain = x => x !== null && typeof x === 'object' && !Array.isArray(x);

// Fill in anything an older saved state lacks, keeping everything it has.
function withDefaults(saved, defaults) {
  if (!isPlain(saved) || !isPlain(defaults)) return saved === undefined ? defaults : saved;
  const out = { ...saved };
  for (const k of Object.keys(defaults)) out[k] = k in saved ? withDefaults(saved[k], defaults[k]) : defaults[k];
  return out;
}

const looksLikeState = x => isPlain(x) && x.v === 1 && isPlain(x.meeting) && Array.isArray(x.items);

export function load(storage) {
  const text = storage.getItem(KEY);
  if (text === null) return newState();
  try {
    const parsed = JSON.parse(text);
    if (!looksLikeState(parsed)) throw new Error('shape');
    return withDefaults(parsed, newState());
  } catch {
    storage.setItem(KEY + '-corrupt', text);
    return newState();
  }
}

export const save = (storage, state) => storage.setItem(KEY, JSON.stringify(state));
export const exportJson = state => JSON.stringify(state, null, 2);

export function importJson(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  if (!looksLikeState(parsed)) throw new Error('Not an SCLP agenda file');
  return withDefaults(parsed, newState());
}
