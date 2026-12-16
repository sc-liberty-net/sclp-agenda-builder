// Starting agendas and the tag library. A tag sets an item's time: a base plus
// minutes for each bullet point under it. Every number here can be changed in the app.

// group decides what "Next Meeting" does with an item's bullet points:
//   new      unfinished points move to Old Business, the rest drop off
//   old      finished points drop off, unfinished ones stay
//   announce points are cleared
//   other    points stay as they are
export const DEFAULT_TAGS = [
  { id: 'procedure', name: 'Procedure', base: 2, perPoint: 1, group: 'other' },
  { id: 'intro', name: 'Introductions', base: 2, perPoint: 2, group: 'other' },
  { id: 'officer', name: 'Officer Reports', base: 2, perPoint: 4, group: 'other' },
  { id: 'committee', name: 'Committee Report', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'membership', name: 'Membership Committee', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'it', name: 'IT Committee', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'campaigns', name: 'Campaigns Committee', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'media', name: 'Media & Communications', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'finance', name: 'Finance & Fundraising', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'activism', name: 'Activism & Events', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'legislative', name: 'Legislative Affairs', base: 3, perPoint: 2, group: 'other', report: true },
  { id: 'old', name: 'Old Business', base: 2, perPoint: 3, group: 'old' },
  { id: 'new', name: 'New Business', base: 2, perPoint: 5, group: 'new' },
  { id: 'vote', name: 'Motion & Vote', base: 3, perPoint: 3, group: 'other' },
  { id: 'announce', name: 'Announcements', base: 1, perPoint: 1, group: 'announce' },
  { id: 'public', name: 'Public Comment', base: 10, perPoint: 2, group: 'other' },
  { id: 'action', name: 'Action Hour', base: 60, perPoint: 0, group: 'other' },
  { id: 'social', name: 'Social Hour', base: 60, perPoint: 0, group: 'other' },
];

let n = 0;
export const newId = prefix => `${prefix}${Date.now().toString(36)}${(++n).toString(36)}`;

export const point = text => ({ id: newId('p'), text, done: false });
export const item = (title, tag, points = [], role = '') =>
  ({ id: newId('i'), title, tag, mins: null, points: points.map(point), role });

export const TEMPLATES = {
  committee: {
    label: 'County Committee Meeting',
    note: 'The order the State Committee uses: reports, business, public comment.',
    items: () => [
      item('Call To Order', 'procedure', ['Attendance & Quorum', 'Introduction Of Guests'], 'open'),
      item('Approval Of Agenda', 'procedure'),
      item('Approval Of Minutes', 'procedure', [], 'minutes'),
      item('Officers\' Reports', 'officer', ['Chair', 'Treasurer', 'Secretary']),
      item('Committee Reports', 'committee'),
      item('Old Business', 'old'),
      item('New Business', 'new'),
      item('Announcements', 'announce'),
      item('Public Comment', 'public'),
      item('Call Of Next Meeting', 'procedure', [], 'next'),
      item('Adjournment', 'procedure', [], 'close'),
    ],
  },
  meetup: {
    label: 'County Meetup',
    note: 'A shorter business meeting, then an hour to get work done and an hour to socialize.',
    items: () => [
      item('Call To Order', 'procedure', [], 'open'),
      item('Approval Of Agenda', 'procedure'),
      item('Approval Of Minutes', 'procedure', [], 'minutes'),
      item('Introductions', 'intro', ['Regular Members', 'New Attendees', 'Special Guests']),
      item('Officer Reports', 'officer', ['Chair', 'Secretary', 'Treasurer']),
      item('Old Business', 'old'),
      item('New Business', 'new'),
      item('Announcements', 'announce'),
      item('Action Hour', 'action', ['Emails, calls, posts: tasks done in the room']),
      item('Call Of Next Meeting', 'procedure', [], 'next'),
      item('Adjournment', 'procedure', [], 'close'),
      item('Social Hour', 'social', ['Open forum, Q&A, food and conversation']),
    ],
  },
  blank: {
    label: 'Blank Agenda',
    note: 'Just Call To Order and Adjournment; add the rest yourself.',
    items: () => [
      item('Call To Order', 'procedure', [], 'open'),
      item('Call Of Next Meeting', 'procedure', [], 'next'),
      item('Adjournment', 'procedure', [], 'close'),
    ],
  },
};

// Put a template's items and title into a state (keeps the county, date and place).
export function fromTemplate(state, key) {
  const t = TEMPLATES[key] || TEMPLATES.committee;
  state.meeting.template = key;
  state.meeting.title = t.label;
  state.items = t.items();
  return state;
}
