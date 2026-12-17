import test from 'node:test';
import assert from 'node:assert/strict';
import {
  itemMinutes, addMinutes, clock12, schedule, noticeStatus, quorumNeeded,
  agendaText, rollover, minutesText, insertAt, moveItem, liveIndex, setLive,
  showIn, readIn,
} from '../js/agenda.js';
import { DEFAULT_TAGS, fromTemplate } from '../js/templates.js';
import { newState } from '../js/store.js';

const tags = DEFAULT_TAGS;
const tag = id => tags.find(t => t.id === id);
const pts = (...xs) => xs.map((text, i) => ({ id: `p${i}`, text, done: false }));

test('an item takes its tag time plus time per bullet point', () => {
  const it = tag('it');
  const item = { id: 'a', title: 'CiviCRM Status Report', tag: 'it', mins: null,
    points: pts('Security vulnerabilities', 'Duplicate members', 'Cold & dead lists') };
  assert.equal(itemMinutes(item, tags), it.base + 3 * it.perPoint);
});

test('blank bullet points add no time and are left out of the agenda', () => {
  const item = { tag: 'it', mins: null, points: pts('Duplicates', '', '  ') };
  assert.equal(itemMinutes(item, tags), tag('it').base + tag('it').perPoint);
  const s = fromTemplate(newState(), 'blank');
  s.items[0].points = pts('Quorum', '');
  assert.equal(agendaText(s).match(/•/g).length, 1);
});

test('a new committee item goes after the other reports; other items go before the next meeting', () => {
  const s = fromTemplate(newState(), 'committee');
  const titles = () => s.items.map(i => i.title);
  s.items.splice(insertAt(s.items, s.tags, 'it'), 0, { id: 'x', title: 'CiviCRM', tag: 'it', points: [] });
  assert.equal(titles()[titles().indexOf('Committee Reports') + 1], 'CiviCRM');
  s.items.splice(insertAt(s.items, s.tags, 'membership'), 0, { id: 'y', title: 'Membership', tag: 'membership', points: [] });
  assert.equal(titles()[titles().indexOf('CiviCRM') + 1], 'Membership');
  s.items.splice(insertAt(s.items, s.tags, 'vote'), 0, { id: 'z', title: 'Budget Vote', tag: 'vote', points: [] });
  assert.equal(titles()[titles().indexOf('Call Of Next Meeting') - 1], 'Budget Vote');
});

test('a typed-in time overrides the tag', () => {
  assert.equal(itemMinutes({ tag: 'it', mins: 12, points: pts('a', 'b') }, tags), 12);
});

test('an untagged item gets five minutes', () => {
  assert.equal(itemMinutes({ tag: '', mins: null, points: [] }, tags), 5);
});

test('clock arithmetic wraps past midnight and reads as 12-hour time', () => {
  assert.equal(addMinutes('18:30', 75), '19:45');
  assert.equal(addMinutes('23:50', 20), '00:10');
  assert.equal(clock12('18:05'), '6:05 PM');
  assert.equal(clock12('00:10'), '12:10 AM');
  assert.equal(clock12('12:00'), '12:00 PM');
});

test('schedule stamps each item with its planned clock time and the end time', () => {
  const items = [
    { id: 'a', tag: '', mins: 10, points: [] },
    { id: 'b', tag: '', mins: 15, points: [] },
  ];
  const s = schedule(items, tags, '18:30');
  assert.deepEqual(s.rows.map(r => [r.id, r.start, r.mins]), [['a', '18:30', 10], ['b', '18:40', 15]]);
  assert.equal(s.end, '18:55');
  assert.equal(s.total, 25);
});

test('notice must go out 24 hours before the meeting (Rule 3 §4(g))', () => {
  const meeting = { date: '2027-01-14', time: '18:30' };
  const early = noticeStatus(meeting, new Date(2027, 0, 12, 9, 0));
  assert.equal(early.state, 'ok');
  assert.equal(early.sendBy.getDate(), 13);
  assert.equal(early.sendBy.getHours(), 18);
  assert.equal(noticeStatus(meeting, new Date(2027, 0, 14, 9, 0)).state, 'late');
  assert.equal(noticeStatus(meeting, new Date(2027, 0, 15, 9, 0)).state, 'past');
  assert.equal(noticeStatus({ date: '', time: '' }, new Date()).state, 'unset');
});

test('quorum is one-third of the voting members, rounded up (Rule 10(b))', () => {
  assert.equal(quorumNeeded(7, false), 3);
  assert.equal(quorumNeeded(9, false), 3);
  assert.equal(quorumNeeded(3, false), 1);
  assert.equal(quorumNeeded(0, false), null);
  // Rule 10(c): after two properly noticed meetings without a quorum, those present.
  assert.equal(quorumNeeded(9, true), 1);
});

test('the agenda text lists items with times, bullets and the next meeting', () => {
  const s = fromTemplate(newState(), 'committee');
  s.meeting.county = 'Richland';
  s.meeting.date = '2027-01-14';
  s.meeting.time = '18:30';
  s.meeting.place = 'Lizard\'s Thicket, Columbia';
  s.meeting.next = { date: '2027-02-11', time: '18:30', place: '' };
  const text = agendaText(s);
  assert.match(text, /Libertarian Party of Richland County/);
  assert.match(text, /County Committee Meeting/);
  assert.match(text, /Thursday, January 14, 2027 · 6:30 PM/);
  assert.match(text, /6:30 PM\s+1\. Call To Order/);
  assert.match(text, /Attendance & Quorum/);
  assert.match(text, /Thursday, February 11, 2027 · 6:30 PM/);
});

test('next meeting: unfinished new business becomes old business; finished items drop off', () => {
  const s = fromTemplate(newState(), 'committee');
  s.meeting.date = '2027-01-14';
  s.meeting.next = { date: '2027-02-11', time: '19:00', place: 'Library' };
  const nb = s.items.find(i => i.tag === 'new');
  const ob = s.items.find(i => i.tag === 'old');
  nb.points = pts('Defend The Guard phonebank', 'Booth at Soda City');
  nb.points[1].done = true;
  ob.points = pts('Ballot access fund');
  ob.points[0].done = true;
  s.live.stamps = { x: '18:31' };
  s.items.find(i => i.tag === 'announce').points = pts('Gun show Saturday');

  const n = rollover(s);
  assert.equal(n.meeting.date, '2027-02-11');
  assert.equal(n.meeting.time, '19:00');
  assert.equal(n.meeting.place, 'Library');
  assert.deepEqual(n.meeting.next, { date: '', time: '', place: '' });
  assert.deepEqual(n.items.find(i => i.tag === 'old').points.map(p => p.text), ['Defend The Guard phonebank']);
  assert.deepEqual(n.items.find(i => i.tag === 'new').points, []);
  assert.deepEqual(n.items.find(i => i.tag === 'announce').points, []);
  assert.deepEqual(n.items.find(i => i.role === 'minutes').points.map(p => p.text), ['Minutes Of January 14, 2027']);
  assert.deepEqual(n.live.stamps, {});
  // The source meeting is untouched.
  assert.equal(s.meeting.date, '2027-01-14');
});

test('next meeting adds an Old Business item when the agenda had none', () => {
  const s = fromTemplate(newState(), 'committee');
  s.items = s.items.filter(i => i.tag !== 'old');
  s.items.find(i => i.tag === 'new').points = pts('Cultural saturation');
  const n = rollover(s);
  const oldIdx = n.items.findIndex(i => i.tag === 'old');
  const newIdx = n.items.findIndex(i => i.tag === 'new');
  assert.ok(oldIdx >= 0 && oldIdx < newIdx);
  assert.deepEqual(n.items[oldIdx].points.map(p => p.text), ['Cultural saturation']);
});

test('minutes record real start times, notes, motions and attendance', () => {
  const s = fromTemplate(newState(), 'committee');
  s.meeting.county = 'Laurens';
  s.meeting.date = '2027-01-14';
  s.meeting.time = '18:30';
  const open = s.items[0], nb = s.items.find(i => i.tag === 'new');
  s.live.startedAt = '18:34';
  s.live.endedAt = '19:40';
  s.live.present = 'Ann Smith, Bob Jones, Cal Lee';
  s.live.members = 6;
  s.live.stamps = { [open.id]: '18:34', [nb.id]: '19:10' };
  s.live.notes = { [nb.id]: 'Discussed the booth.' };
  s.live.motions = { [nb.id]: [{ text: 'Spend $150 on a booth', by: 'Ann Smith', second: 'Bob Jones', result: 'passed' }] };
  const m = minutesText(s);
  assert.match(m, /called to order at 6:34 PM/);
  assert.match(m, /Present \(3\): Ann Smith, Bob Jones, Cal Lee/);
  assert.match(m, /Quorum \(2 of 6\): present/);
  assert.match(m, /7:10 PM — New Business/);
  assert.match(m, /Discussed the booth\./);
  assert.match(m, /Motion by Ann Smith, seconded by Bob Jones: Spend \$150 on a booth\. Passed\./);
  assert.match(m, /adjourned at 7:40 PM/);
});

test('the meetup layout ends at Adjournment: a social hour follows the meeting, not on its agenda', () => {
  const s = fromTemplate(newState(), 'meetup');
  assert.equal(s.items.at(-1).title, 'Adjournment');
  assert.ok(!s.items.some(it => /social/i.test(it.title)));
  assert.ok(!DEFAULT_TAGS.some(t => t.id === 'social'));
});

test('moving an item puts it at the new place and keeps the rest in order', () => {
  const ids = items => items.map(x => x.id).join('');
  const list = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  assert.equal(ids(moveItem(list, 0, 2)), 'bcad');
  assert.equal(ids(moveItem(list, 3, 0)), 'dabc');
  assert.equal(ids(moveItem(list, 1, 1)), 'abcd');
  assert.equal(ids(moveItem(list, 0, -1)), 'abcd', 'off the top: no change');
  assert.equal(ids(moveItem(list, 3, 4)), 'abcd', 'off the bottom: no change');
  assert.equal(ids(list), 'abcd', 'the original list is left alone');
});

test('the live meeting stays on its item when items are added or moved above it', () => {
  const s = fromTemplate(newState(), 'committee');
  setLive(s, 3);
  const here = s.items[3].id;
  s.items.splice(1, 0, { id: 'new', title: 'IT Report', tag: 'committee', mins: null, points: [] });
  assert.equal(s.items[liveIndex(s)].id, here);
  s.items = moveItem(s.items, liveIndex(s), 0);
  assert.equal(s.items[liveIndex(s)].id, here);
});

test('a saved meeting from before items were tracked by id still opens on its item', () => {
  const s = fromTemplate(newState(), 'committee');
  s.live.current = 2;
  delete s.live.currentId;
  assert.equal(liveIndex(s), 2);
  s.live.current = 99;
  assert.equal(liveIndex(s), s.items.length - 1, 'never past the last item');
});

test('minutes with a decimal are rounded, so clock times stay whole minutes', () => {
  assert.equal(addMinutes('19:00', 2.5), '19:03');
  const it = { id: 'a', title: 'A', tag: 'new', mins: 2.4, points: [] };
  assert.equal(itemMinutes(it, tags), 2);
  const sch = schedule([it, { ...it, id: 'b' }], tags, '19:00');
  assert.equal(sch.rows[1].start, '19:02');
  assert.equal(sch.total, 4);
  assert.equal(itemMinutes({ ...it, mins: null }, [{ id: 'new', base: 1.5, perPoint: 0 }]), 2);
});

test('an item can be at most 600 minutes, and a plan running past midnight is flagged', () => {
  const it = { id: 'a', title: 'A', tag: 'new', mins: 2000, points: [] };
  assert.equal(itemMinutes(it, tags), 600);
  assert.equal(schedule([it], tags, '19:00').pastMidnight, true);
  assert.equal(schedule([{ ...it, mins: 30 }], tags, '19:00').pastMidnight, false);
});

test('an untitled item reads "(Untitled)" in the minutes, as in the agenda', () => {
  const s = fromTemplate(newState(), 'committee');
  s.items[1].title = '';
  s.live.startedAt = '19:00';
  s.live.stamps[s.items[1].id] = '19:05';
  assert.match(minutesText(s), /7:05 PM — \(Untitled\)\n/);
});

test('with no meeting date, the place stays in the minutes heading', () => {
  const s = fromTemplate(newState(), 'committee');
  Object.assign(s.meeting, { date: '', place: 'Main Library' });
  const head = minutesText(s).split('\n\n')[0].split('\n');
  assert.equal(head.at(-1), 'Main Library');
});

test('under Rule 10(c) the quorum line says those present are the quorum, whatever the member count', () => {
  const s = fromTemplate(newState(), 'committee');
  Object.assign(s.live, { members: 0, reduced: true, present: 'Ann, Bo' });
  const text = minutesText(s);
  assert.doesNotMatch(text, /of 0/);
  assert.match(text, /Quorum: those present \(2\), under Rule 10\(c\)/);
});

test('with no date, the next agenda doesn\'t keep naming older minutes', () => {
  const s = fromTemplate(newState(), 'committee');
  const mins = s.items.find(it => it.role === 'minutes');
  mins.points = [{ id: 'm', text: 'Minutes Of Thursday, March 4, 2027', done: false }];
  s.meeting.date = '';
  const next = rollover(s).items.find(it => it.role === 'minutes');
  assert.doesNotMatch(next.points.map(p => p.text).join(' '), /March 4/);
});

test('an item\'s minutes show in minutes or hours, and hours read back as minutes', () => {
  assert.equal(showIn(90, 'min'), '90');
  assert.equal(showIn(90, 'h'), '1.5');
  assert.equal(showIn(20, 'h'), '0.33');
  assert.equal(showIn(null, 'h'), '');
  assert.equal(readIn('1.5', 'h'), 90);
  assert.equal(readIn('2', 'min'), 2);
  assert.equal(readIn('', 'h'), null);
  assert.equal(readIn('20', 'h'), 600);
  assert.equal(readIn('-3', 'min'), 0);
});
