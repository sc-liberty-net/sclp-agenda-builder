# SCLP Agenda Builder

Build a South Carolina Libertarian Party county meeting agenda in a few minutes, send it with the
24-hour notice, run the meeting from it, and leave with the minutes. A companion to the
[SCLP County Organizer](https://sc-liberty-net.github.io/sclp-county-organizer/), in the same style.

- **Agenda:** start from the County Committee order, a County Meetup (business, then Action Hour and
  Social Hour), or a blank page. Each item's time comes from its tag: base minutes plus minutes per
  bullet point. Every item shows its clock time once a start time is set.
- **Notice:** shows the deadline 24 hours before the meeting (SCLP Rule 3 §4(g)) and opens an email
  to the committee with the agenda in it. Prints a clean one-page agenda.
- **Meeting:** attendance and quorum (one-third of voting members, Rule 10(b)); each item is stamped
  with the time it starts; notes, finished points and motions are recorded.
- **Minutes:** a draft written from the meeting, to download, email and print.
- **Next meeting:** copies the agenda forward. Unfinished New Business becomes Old Business, and
  Approval Of Minutes names the meeting just held.

Everything stays on the device (browser storage). Nothing is sent anywhere. It works offline once opened.

Plain HTML, CSS and JavaScript; no build step. Tests: `npm test`.
