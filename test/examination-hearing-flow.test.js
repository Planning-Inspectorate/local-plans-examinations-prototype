const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');

function loadRouter(name) {
  const filename = path.resolve(__dirname, `../app/views/projects/back-office/manage/examination/v6/${name}.js`);
  const routeModule = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require: createRequire(filename),
    module: routeModule,
    URL,
    console: { log() {} }
  }, { filename });
  return routeModule.exports;
}

const hearingRouter = loadRouter('_add-hearing');
const deleteRouter = loadRouter('_cancel-hearing');

function request(router, session, method, url, query = {}, body = {}) {
  let result;
  const response = {
    status(code) { this.statusCode = code; return this; },
    redirect(location) { result = { location }; },
    render(view, values) { result = { view, values, status: this.statusCode }; }
  };
  router.handle({ method, url, query, body, session, baseUrl: '/exam' }, response, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

function sessionWithHearings() {
  return {
    data: {},
    hearings: [
      { startDate: '2 June 2026', time: '09:00' },
      {
        startDate: '18/5/2026', time: '10:00', endTime: '11:30',
        estimatedDays: '3', actualDuration: '2', endDate: '20/5/2026',
        isVirtual: 'Hybrid', hasVirtualMeetingLink: 'Yes',
        virtualMeetingLink: 'https://example.com/meeting', hasAddress: 'Yes',
        venue: 'Town Hall', address: { line1: '42 High Street', town: 'Manchester', postcode: 'M1 1AB' }
      }
    ],
    save(callback) { callback(); }
  };
}

test('editing a hearing preserves other details and hydrates dates and end time', () => {
  const session = sessionWithHearings();
  request(hearingRouter, session, 'GET', '/add-hearing', { edit: '1', step: 'index' });
  const initial = request(hearingRouter, session, 'GET', '/add-hearing/index').values.addHearing;
  assert.equal(initial.date.day, '18');
  assert.equal(initial.endDate.day, '20');
  assert.equal(initial.endTime.minute, '30');
  Object.assign(session.data, {
    'hearing-date-day': '19', 'hearing-date-month': '5', 'hearing-date-year': '2026',
    'hearing-time-hour': '10', 'hearing-time-minute': '00',
    'hearing-end-time-hour': '12', 'hearing-end-time-minute': '30'
  });
  request(hearingRouter, session, 'POST', '/add-hearing/index');
  const estimates = request(hearingRouter, session, 'GET', '/add-hearing/has-estimates').values.addHearing;
  assert.equal(estimates.estimatedDays, '3');
  assert.equal(estimates.venue, 'Town Hall');
  request(hearingRouter, session, 'GET', '/add-hearing/has-address');
  const check = request(hearingRouter, session, 'GET', '/add-hearing/check').values.addHearing;
  assert.equal(check.virtualMeetingLink, 'https://example.com/meeting');
  request(hearingRouter, session, 'POST', '/add-hearing/check');
  assert.equal(session.hearings[0].startDate, '2 June 2026');
  assert.equal(session.hearings[1].startDate, '19 May 2026');
  assert.equal(session.hearings[1].endTime, '12:30');
  assert.equal(session.hearings[1].endDate, '20 May 2026');
  assert.equal(session.hearings[1].actualDuration, '2');
  assert.equal(session.hearings[1].address.line1, '42 High Street');
  assert.equal(session.hearings[1].virtualMeetingLink, 'https://example.com/meeting');
});

test('adding a meeting link while editing keeps the other hearing details', () => {
  const session = sessionWithHearings();
  session.hearings[1].hasVirtualMeetingLink = 'No';
  session.hearings[1].virtualMeetingLink = '';
  request(hearingRouter, session, 'GET', '/add-hearing', { edit: '1', step: 'has-virtual-meeting-link' });
  session.data.hasVirtualMeetingLink = 'Yes';
  assert.match(request(hearingRouter, session, 'POST', '/add-hearing/has-virtual-meeting-link').location, /virtual-meeting/);
  session.data.virtualMeetingLink = 'www.example.com/meeting';
  request(hearingRouter, session, 'POST', '/add-hearing/virtual-meeting');
  request(hearingRouter, session, 'GET', '/add-hearing/check');
  request(hearingRouter, session, 'POST', '/add-hearing/check');
  assert.equal(session.hearings[1].virtualMeetingLink, 'www.example.com/meeting');
  assert.equal(session.hearings[1].venue, 'Town Hall');
  assert.equal(session.hearings[1].endTime, '11:30');
});

test('invalid hearing meeting links show an online link error', () => {
  const session = sessionWithHearings();
  request(hearingRouter, session, 'GET', '/add-hearing', { edit: '1', step: 'virtual-meeting' });
  session.data.virtualMeetingLink = 'not a link';
  const response = request(hearingRouter, session, 'POST', '/add-hearing/virtual-meeting');
  assert.equal(response.status, 400);
  assert.equal(response.values.errors.virtualMeetingLink, 'Enter a valid online meeting link');
});

test('end time is optional but must be complete and valid when entered', () => {
  const session = { data: {}, save(callback) { callback(); } };
  Object.assign(session.data, {
    'hearing-date-day': '19', 'hearing-date-month': '5', 'hearing-date-year': '2026',
    'hearing-time-hour': '10', 'hearing-time-minute': '00',
    'hearing-end-time-hour': '12'
  });
  let response = request(hearingRouter, session, 'POST', '/add-hearing/index');
  assert.equal(response.status, 400);
  assert.equal(response.values.errors.endTime, 'Enter a complete hearing end time');
  session.data['hearing-end-time-minute'] = '75';
  response = request(hearingRouter, session, 'POST', '/add-hearing/index');
  assert.equal(response.values.errors.endTime, 'Enter a valid hearing end time');
  session.data['hearing-end-time-hour'] = '';
  session.data['hearing-end-time-minute'] = '';
  assert.match(request(hearingRouter, session, 'POST', '/add-hearing/index').location, /has-estimates/);
});

test('setting up a hearing retains the optional end time through confirmation', () => {
  const session = { data: {}, save(callback) { callback(); } };
  request(hearingRouter, session, 'GET', '/add-hearing');
  Object.assign(session.data, {
    'hearing-date-day': '19', 'hearing-date-month': '5', 'hearing-date-year': '2026',
    'hearing-time-hour': '10', 'hearing-time-minute': '00',
    'hearing-end-time-hour': '12', 'hearing-end-time-minute': '30'
  });
  request(hearingRouter, session, 'POST', '/add-hearing/index');
  request(hearingRouter, session, 'GET', '/add-hearing/has-estimates');
  session.data.hasEstimates = 'No';
  request(hearingRouter, session, 'POST', '/add-hearing/has-estimates');
  session.data.isVirtual = 'Remote';
  request(hearingRouter, session, 'POST', '/add-hearing/is-virtual');
  session.data.hasVirtualMeetingLink = 'Yes';
  request(hearingRouter, session, 'POST', '/add-hearing/has-virtual-meeting-link');
  session.data.virtualMeetingLink = 'https://example.com/meeting';
  request(hearingRouter, session, 'POST', '/add-hearing/virtual-meeting');
  const check = request(hearingRouter, session, 'GET', '/add-hearing/check').values.addHearing;
  assert.equal(check.endTime.hour, '12');
  assert.equal(check.endTime.minute, '30');
  request(hearingRouter, session, 'POST', '/add-hearing/check');
  assert.equal(session.hearings[0].endTime, '12:30');
  assert.equal(session.notificationMessage, 'Hearing set up');
});

test('check page displays hearing times in 12-hour format without changing the saved values', () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/examination/v6/add-hearing/check.html'), 'utf8');
  assert.match(template, /Start time<\/dt>\s*<dd[^>]*>\s*{{ startTimeDisplay }}\s*<\/dd>/);
  assert.match(template, /{% if addHearing\.endTime and addHearing\.endTime\.hour and addHearing\.endTime\.minute %}[\s\S]*?End time<\/dt>\s*<dd[^>]*>{{ endTimeDisplay }}<\/dd>/);

  for (const [start, end, expectedStart, expectedEnd] of [
    [['00', '00'], ['12', '00'], '12:00am', '12:00pm'],
    [['9', '5'], ['13', '01'], '9:05am', '1:01pm'],
    [['23', '59'], null, '11:59pm', null]
  ]) {
    const time = { hour: start[0], minute: start[1] };
    const endTime = end && { hour: end[0], minute: end[1] };
    const session = { data: { addHearing: { time, endTime } } };
    const values = request(hearingRouter, session, 'GET', '/add-hearing/check').values;
    assert.equal(values.startTimeDisplay, expectedStart);
    assert.equal(values.endTimeDisplay, expectedEnd || '');
    assert.deepEqual(session.data.addHearing.time, { hour: start[0], minute: start[1] });
    assert.deepEqual(session.data.addHearing.endTime, end && { hour: end[0], minute: end[1] });
  }
});

test('cancelling an edit leaves the saved hearing unchanged', () => {
  const session = sessionWithHearings();
  request(hearingRouter, session, 'GET', '/add-hearing', { edit: '1', step: 'has-address' });
  session.data.addHearing.venue = 'Different venue';
  request(hearingRouter, session, 'GET', '/add-hearing/cancel');
  assert.equal(session.hearings[1].venue, 'Town Hall');
  assert.equal(session.data.addHearing, undefined);
});

test('deleting a hearing removes only the selected hearing and syncs end time', () => {
  const session = sessionWithHearings();
  request(deleteRouter, session, 'GET', '/cancel-hearing', { index: '0' });
  request(deleteRouter, session, 'POST', '/cancel-hearing', {}, { hearingIndex: '0' });
  assert.equal(session.hearings.length, 1);
  assert.equal(session.hearingEndTime, '11:30');
  assert.equal(session.notificationMessage, 'Hearing has been deleted');
  request(deleteRouter, session, 'POST', '/cancel-hearing', {}, { hearingIndex: '0' });
  assert.equal(session.hearingEndTime, undefined);
  assert.equal(session.hearingEndDate, undefined);
});

test('hearing overview numbers multiple hearings and keeps hearing-specific actions', () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/examination/v6/examination.html'), 'utf8');
  assert.match(template, /Hearing{% if hearings.length > 1 %} {{ loop.index }}{% endif %} details/);
  assert.match(template, /Delete hearing{% if hearings.length > 1 %} {{ loop.index }}{% endif %}/);
  assert.match(template, /Set up another hearing/);
  assert.match(template, /hearing\.actualDuration/);
  assert.match(template, /hearing\.endDate/);
});
