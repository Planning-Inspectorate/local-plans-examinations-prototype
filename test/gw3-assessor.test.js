const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const filename = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/_routes.js');
const localRequire = createRequire(filename);
const routeModule = { exports: {} };
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
  require(name) {
    if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
    if (name === './_set-status') return (req, res, next) => next();
    return localRequire(name);
  },
  module: routeModule,
  URL,
  URLSearchParams
}, { filename });

function request(session, method, url, options = {}) {
  let result;
  routeModule.exports.handle({
    method, url, session, body: options.body || {}, query: options.query || {}
  }, {
    locals: {},
    render(view, values) { result = { view, values }; },
    redirect(location) { result = { location }; }
  }, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

test('assessor name validation uses the GW2 wording without creating an assessor', () => {
  const session = { data: {} };
  const result = request(session, 'POST', '/additional-contact', { body: { fullName: '  ' } });
  assert.equal(result.view, 'projects/back-office/manage/GW3/v5/additional-contact');
  assert.equal(result.values.error, "Select the assessor's name");
  assert.equal(session.gw3v5AssessorContacts, undefined);
});

test('assessor section heading is singular for zero or one assessor and plural for multiple', () => {
  const templatePath = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/gateway-3.html');
  const overviewTemplate = fs.readFileSync(templatePath, 'utf8');

  assert.match(overviewTemplate, /<h3 class="govuk-heading-l" id="assessors">Assessor\{\{ 's' if assessorContacts and assessorContacts\.length > 1 else '' \}\}<\/h3>/);
});

test('assessors can be appointed, changed before notification, and removed independently of GW2', () => {
  const gw2Contacts = [{ fullName: 'GW2 assessor' }];
  const session = { data: {}, gw2v6AssessorContacts: gw2Contacts };
  const gw3 = '/projects/back-office/manage/GW3/v5';
  assert.equal(request(session, 'POST', '/additional-contact', { body: { fullName: 'Alex Morgan' } }).location, `${gw3}/assessor-notification`);
  assert.equal(request(session, 'GET', '/assessor-notification').values.contact.fullName, 'Alex Morgan');
  request(session, 'POST', '/additional-contact', { body: { fullName: 'Alex Taylor', from: 'notification' } });
  assert.equal(session.gw3v5AssessorContacts.length, 1);
  assert.equal(request(session, 'GET', '/assessor-notification').values.contact.fullName, 'Alex Taylor');
  assert.equal(request(session, 'POST', '/assessor-notification').location, `${gw3}/gateway-3`);
  assert.equal(session.gw3v5AssessorMessage, 'Assessor added');

  request(session, 'POST', '/additional-contact', { body: { fullName: 'Sam Jones' } });
  request(session, 'POST', '/assessor-notification');
  const overview = request(session, 'GET', '/gateway-3.html', { query: {} }).values;
  assert.equal(overview.assessorContacts.length, 2);
  assert.equal(overview.assessorContacts[0].fullName, 'Alex Taylor');
  assert.equal(overview.assessorContacts[1].fullName, 'Sam Jones');
  assert.notEqual(overview.assessorContacts[0].dateAppointedDisplay, 'Not provided');

  assert.equal(request(session, 'GET', '/remove-assessor', { query: { edit: '0' } }).values.contact.fullName, 'Alex Taylor');
  request(session, 'POST', '/remove-assessor', { body: { editIndex: '0' } });
  assert.equal(session.gw3v5AssessorContacts.length, 1);
  assert.equal(session.gw3v5AssessorContacts[0].fullName, 'Sam Jones');
  assert.equal(session.gw3v5AssessorMessage, 'Assessor removed');
  assert.equal(session.gw2v6AssessorContacts, gw2Contacts);
  assert.equal(gw2Contacts[0].fullName, 'GW2 assessor');
});

test('GW3 assessor journey returns to overview and keeps the legacy name in sync', () => {
  const session = { data: {}, gw3v5AssessorContacts: [{ fullName: 'First' }] };
  const returnUrl = '/projects/back-office/manage/overview/v2/index';
  const confirmation = request(session, 'POST', '/additional-contact', { body: { fullName: 'Second', returnUrl } });
  assert.equal(confirmation.location, `/projects/back-office/manage/GW3/v5/assessor-notification?returnUrl=${encodeURIComponent(returnUrl)}`);
  assert.equal(request(session, 'GET', '/assessor-notification', { query: { returnUrl } }).values.returnUrl, returnUrl);
  assert.equal(request(session, 'POST', '/assessor-notification', { body: { returnUrl } }).location, returnUrl);
  assert.equal(request(session, 'POST', '/additional-contact', { body: { fullName: 'Updated', editIndex: '0', returnUrl } }).location, returnUrl);
  assert.equal(session.gateway3AssessorName, 'Updated');
  assert.equal(request(session, 'POST', '/remove-assessor', { body: { editIndex: '0', returnUrl } }).location, returnUrl);
  assert.equal(session.gateway3AssessorName, 'Second');
});
