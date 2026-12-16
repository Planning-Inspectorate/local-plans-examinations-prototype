const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const versionPath = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v6');

function loadRouter(filename, mockStatusMiddleware = false) {
  const localRequire = createRequire(filename);
  const routeModule = { exports: {} };

  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require(name) {
      if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
      if (name === './_set-status' && mockStatusMiddleware) return (req, res, next) => next();
      return localRequire(name);
    },
    module: routeModule,
    URL,
    URLSearchParams
  }, { filename });

  return routeModule.exports;
}

function request(router, method, url, session, query = {}, body = {}) {
  let result;
  router.handle({
    method,
    url,
    session,
    query,
    body,
    params: {}
  }, {
    locals: {},
    render(view, values) { result = { view, values }; },
    redirect(location) { result = { location }; },
    status(code) { result = { statusCode: code }; return this; },
    sendStatus(code) { result = { statusCode: code }; return this; },
    send(message) { result = { message }; return this; }
  }, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

test('GW3 v6 overview renders its own template and is linked from the versions page', () => {
  const router = loadRouter(path.join(versionPath, '_routes.js'), true);
  const session = {
    data: {},
    gw3v5OverviewState: 'pass',
    gw3v6OverviewState: 'submitted',
    gw3v6Submissions: {
      '1': {
        expectedDate: '2/6/2026',
        receivedDate: '5/6/2026',
        assessors: [{ fullName: 'Alex Morgan', dateAppointed: '2026-05-01' }]
      }
    }
  };
  const result = request(router, 'GET', '/gateway-3.html', session);
  const versionsPage = fs.readFileSync(path.resolve(versionPath, '../index.html'), 'utf8');

  assert.equal(result.view, 'projects/back-office/manage/GW3/v6/gateway-3');
  assert.equal(result.values.gateway3OverviewState, 'submitted');
  assert.equal(result.values.submission1ExpectedDate, '2 June 2026');
  assert.equal(result.values.submission1ReceivedDate, '5 June 2026');
  assert.equal(result.values.submission1Assessors[0].assessorName, 'Alex Morgan');
  assert.equal(result.values.submission2ExpectedDate, 'Not provided');
  assert.equal(session.gw3v5OverviewState, 'pass');
  assert.match(versionsPage, /GW3\/v6\/gateway-3/);
});

test('submission expected dates are editable and received dates are read-only', () => {
  const router = loadRouter(path.join(versionPath, '_routes.js'), true);
  const submission1 = { expectedDate: '2/6/2026', receivedDate: '5/6/2026', assessors: [] };
  const session = {
    data: {},
    gw3v6Submissions: { '1': submission1, '2': { assessors: [] } },
    save(callback) { callback(); }
  };

  const expectedDatePage = request(router, 'GET', '/gateway-3-date/estimated', session, { submissionVersion: '2' });
  assert.equal(expectedDatePage.view, 'projects/back-office/manage/GW3/v6/gateway-3-date');
  assert.equal(expectedDatePage.values.dateTitle, 'When is Submission 2 expected?');

  const expectedDateSave = request(router, 'POST', '/gateway-3-date/estimated', session, {}, {
    submissionVersion: '2', 'date-day': '12', 'date-month': '7', 'date-year': '2026'
  });
  assert.equal(expectedDateSave.location, '/projects/back-office/manage/GW3/v6/gateway-3');
  assert.equal(session.gw3v6Submissions['2'].expectedDate, '12/7/2026');
  assert.equal(session.gw3v6Submissions['1'], submission1);
  assert.equal(session.gw3v6Submissions['1'].expectedDate, '2/6/2026');

  const receivedDatePage = request(router, 'GET', '/gateway-3-date/actual', session, { submissionVersion: '2' });
  assert.equal(receivedDatePage.statusCode, 404);
  const receivedDateSave = request(router, 'POST', '/gateway-3-date/actual', session, {}, {
    submissionVersion: '2', 'date-day': '18', 'date-month': '7', 'date-year': '2026'
  });
  assert.equal(receivedDateSave.statusCode, 404);
  assert.equal(session.gw3v6Submissions['2'].receivedDate, undefined);
  assert.equal(session.gw3v6Submissions['1'].receivedDate, '5/6/2026');
});

test('assessor subheading and name rows adapt to the number of assessors', () => {
  const assessorPartial = fs.readFileSync(path.join(versionPath, 'partials/submission-assessors.njk'), 'utf8');
  const overview = fs.readFileSync(path.join(versionPath, 'gateway-3.html'), 'utf8');
  const metadataPartial = fs.readFileSync(path.join(versionPath, 'partials/submission-metadata.njk'), 'utf8');

  assert.match(assessorPartial, /Assessor\{\{ 's' if submissionAssessors\.length > 1 else '' \}\}/);
  assert.match(assessorPartial, /Assessor\{\{ ' ' ~ loop\.index if submissionAssessors\.length > 1 else '' \}\}/);
  assert.match(assessorPartial, /<dt class="govuk-summary-list__key">Appointed<\/dt>/);
  assert.match(assessorPartial, /remove-assessor\?submissionVersion=/);
  assert.doesNotMatch(assessorPartial, /date-appointed\?submissionVersion=/);
  assert.doesNotMatch(assessorPartial, /additional-contact[^"]*">Change/);

  assert.match(metadataPartial, /<dl class="govuk-summary-list govuk-summary-list-timetable">[\s\S]*Submission expected[\s\S]*Submission received[\s\S]*Documents[\s\S]*<\/dl>/);
  assert.doesNotMatch(metadataPartial, /gateway-3-date\/actual/);
  assert.match(overview, /submissionDocumentsDisplay = 'Not provided' if gateway3OverviewState == 'initial'/);
  assert.match(overview, /submissionDocumentsAction = 'View' if submission3DecisionIssued else 'Review'/);
  assert.doesNotMatch(overview, /<div class="govuk-summary-list__key">Documents<\/div>/);

  const outcomeBlock = overview.slice(
    overview.indexOf('{% if submission1DocumentsCount > 0 or submission1DecisionIssued %}'),
    overview.indexOf('{% if isResubmissionRequired %}')
  );
  assert.ok(outcomeBlock.indexOf('<h4 class="govuk-heading-s">Outcome and report</h4>') < outcomeBlock.indexOf('<dl class="govuk-summary-list govuk-summary-list-timetable">'));
});

test('assessor page headings retain their GW3 wording', () => {
  const additionalContact = fs.readFileSync(path.join(versionPath, 'additional-contact.html'), 'utf8');
  const notification = fs.readFileSync(path.join(versionPath, 'assessor-notification.html'), 'utf8');
  const removeAssessor = fs.readFileSync(path.join(versionPath, 'remove-assessor.html'), 'utf8');

  assert.match(additionalContact, /<h1 class="govuk-fieldset__heading">Appoint a GW3 assessor<\/h1>/);
  assert.match(notification, /<h1 class="govuk-heading-l">Check details and notify<\/h1>/);
  assert.match(removeAssessor, /from this plan\?<\/h1>/);
});

test('assessors can be added and removed within one submission only', () => {
  const router = loadRouter(path.join(versionPath, '_routes.js'), true);
  const submission1Assessor = { fullName: 'Submission 1 assessor', dateAppointed: '2026-03-01' };
  const session = {
    data: {},
    gw3v6Submissions: {
      '1': { assessors: [submission1Assessor] },
      '2': { assessors: [] }
    }
  };
  const added = request(router, 'POST', '/additional-contact', session, {}, {
    submissionVersion: '2',
    fullName: 'Submission 2 assessor'
  });
  assert.equal(added.location, '/projects/back-office/manage/GW3/v6/assessor-notification?submissionVersion=2');

  const notification = request(router, 'GET', '/assessor-notification', session, { submissionVersion: '2' });
  assert.equal(notification.values.contact.fullName, 'Submission 2 assessor');
  request(router, 'POST', '/assessor-notification', session, {}, { submissionVersion: '2' });
  assert.equal(session.gw3v6Submissions['1'].assessors[0], submission1Assessor);
  assert.equal(session.gw3v6Submissions['2'].assessors[0].fullName, 'Submission 2 assessor');

  const removePage = request(router, 'GET', '/remove-assessor', session, { submissionVersion: '2', edit: '0' });
  assert.equal(removePage.values.submissionVersion, '2');
  request(router, 'POST', '/remove-assessor', session, {}, { submissionVersion: '2', editIndex: '0' });
  assert.equal(session.gw3v6Submissions['2'].assessors.length, 0);
  assert.equal(session.gw3v6Submissions['1'].assessors[0], submission1Assessor);

  const appointmentDatePage = request(router, 'GET', '/date-appointed', session, {
    submissionVersion: '1',
    edit: '0',
    returnUrl: '/projects/back-office/manage/GW3/v6/gateway-3'
  });
  assert.equal(appointmentDatePage.statusCode, 404);
  const appointmentDateSave = request(router, 'POST', '/date-appointed', session, {}, {
    submissionVersion: '1',
    editIndex: '0',
    returnUrl: '/projects/back-office/manage/GW3/v6/gateway-3',
    day: '12',
    month: '7',
    year: '2026'
  });
  assert.equal(appointmentDateSave.statusCode, 404);
  assert.equal(session.gw3v6Submissions['1'].assessors[0].dateAppointed, '2026-03-01');
});

test('GW3 v6 status scenarios only reset v6-specific session state', () => {
  const router = loadRouter(path.join(versionPath, '_set-status.js'));
  const v5Decisions = { '1': { outcome: 'Ready' } };
  const v5Assessors = [{ fullName: 'Existing assessor' }];
  const session = {
    data: {},
    gw3v5IssuedDecisions: v5Decisions,
    gw3v5AssessorContacts: v5Assessors,
    gw3v4OverviewState: 'v5 state',
    gw3v6IssuedDecisions: { '1': { outcome: 'Not ready' } },
    gw3v6OverviewState: 'submitted',
    save(callback) { callback(); }
  };
  const result = request(router, 'GET', '/set-status', session, { state: 'initial' });

  assert.equal(result.location, '/projects/back-office/manage/GW3/v6/gateway-3?gateway3OverviewState=initial');
  assert.equal(session.gw3v5IssuedDecisions, v5Decisions);
  assert.equal(session.gw3v5AssessorContacts, v5Assessors);
  assert.equal(session.gw3v4OverviewState, 'v5 state');
  assert.equal(Object.keys(session.gw3v6IssuedDecisions).length, 0);
  assert.equal(session.gw3v6OverviewState, 'initial');
});
