const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const filename = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW2/v5/_add-workshop.js');
const localRequire = createRequire(filename);
const routeModule = { exports: {} };
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
  require(name) {
    if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
    return localRequire(name);
  },
  module: routeModule,
  URL,
  console: { log() {} }
}, { filename });

function request(session, method, url, query = {}) {
  let result;
  routeModule.exports.handle({
    method, url, query, session, baseUrl: '/gw2'
  }, {
    status(code) { assert.fail(`Unexpected status ${code}`); },
    redirect(location) { result = { location }; },
    render(view, values) { result = { view, values }; }
  }, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

function sessionWithWorkshops() {
  return {
    data: {},
    hearings: [
      { startDate: '2 June 2026', time: '09:00' },
      {
        startDate: '18/5/2026',
        time: '10:00',
        endTime: '11:30',
        estimatedDays: '3',
        isVirtual: 'Hybrid',
        hasVirtualMeetingLink: 'Yes',
        virtualMeetingLink: 'https://example.com/meeting',
        hasAddress: 'Yes',
        venue: 'Town Hall',
        address: { line1: '42 High Street', town: 'Manchester', postcode: 'M1 1AB' }
      }
    ],
    save(callback) { callback(); }
  };
}

test('editing the date preserves the selected workshop’s other details', () => {
  const session = sessionWithWorkshops();
  assert.equal(request(session, 'GET', '/add-workshop', { edit: '1', step: 'index' }).location, '/gw2/add-workshop/index');
  const initial = request(session, 'GET', '/add-workshop/index').values.addWorkshop;
  assert.equal(initial.date.day, '18');
  assert.equal(initial.date.month, '5');
  Object.assign(session.data, {
    'hearing-date-day': '19', 'hearing-date-month': '5', 'hearing-date-year': '2026',
    'hearing-time-hour': '10', 'hearing-time-minute': '00',
    'hearing-end-time-hour': '11', 'hearing-end-time-minute': '30'
  });
  request(session, 'POST', '/add-workshop/index');
  const estimates = request(session, 'GET', '/add-workshop/has-estimates').values.addWorkshop;
  assert.equal(estimates.estimatedDays, '3');
  assert.equal(estimates.venue, 'Town Hall');
  const check = request(session, 'GET', '/add-workshop/check').values.addWorkshop;
  assert.equal(check.virtualMeetingLink, 'https://example.com/meeting');
  request(session, 'POST', '/add-workshop/check');
  assert.equal(session.hearings.length, 2);
  assert.equal(session.hearings[0].startDate, '2 June 2026');
  assert.equal(session.hearings[1].startDate, '19 May 2026');
  assert.equal(session.hearings[1].estimatedDays, '3');
  assert.equal(session.hearings[1].venue, 'Town Hall');
  assert.equal(session.hearings[1].virtualMeetingLink, 'https://example.com/meeting');
});

test('a direct location edit starts with the selected workshop details', () => {
  const session = sessionWithWorkshops();
  assert.equal(request(session, 'GET', '/add-workshop', { edit: '1', step: 'has-address' }).location, '/gw2/add-workshop/has-address');
  const workshop = request(session, 'GET', '/add-workshop/has-address').values.addWorkshop;
  assert.equal(workshop.hasAddress, 'Yes');
  assert.equal(workshop.address.line1, '42 High Street');
  assert.equal(workshop.isVirtual, 'Hybrid');
});

test('adding a remote meeting link to an existing workshop saves it', () => {
  const session = sessionWithWorkshops();
  session.hearings[1].hasVirtualMeetingLink = 'No';
  session.hearings[1].virtualMeetingLink = '';
  request(session, 'GET', '/add-workshop', { edit: '1', step: 'has-virtual-meeting-link' });
  request(session, 'GET', '/add-workshop/has-virtual-meeting-link');
  session.data.hasVirtualMeetingLink = 'Yes';
  assert.equal(request(session, 'POST', '/add-workshop/has-virtual-meeting-link').location, '/gw2/add-workshop/virtual-meeting');
  request(session, 'GET', '/add-workshop/virtual-meeting');
  session.data.virtualMeetingLink = 'https://example.com/new-meeting';
  assert.equal(request(session, 'POST', '/add-workshop/virtual-meeting').location, '/gw2/add-workshop/check');
  const workshop = request(session, 'GET', '/add-workshop/check').values.addWorkshop;
  assert.equal(workshop.hasVirtualMeetingLink, 'Yes');
  assert.equal(workshop.virtualMeetingLink, 'https://example.com/new-meeting');
  request(session, 'POST', '/add-workshop/check');
  assert.equal(session.hearings[1].virtualMeetingLink, 'https://example.com/new-meeting');
});
