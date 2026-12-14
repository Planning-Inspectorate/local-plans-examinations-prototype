const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const directory = path.resolve(__dirname, '../app/views/projects/back-office/manage/examination/v6');

function loadRouter(name, stubChildren = false) {
  const filename = path.join(directory, `${name}.js`);
  const localRequire = createRequire(filename);
  const routeModule = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require(moduleName) {
      if (moduleName === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
      if (stubChildren && moduleName.startsWith('./_') && !['./_date-validation', './_hearing-time'].includes(moduleName)) {
        const child = express.Router();
        child.getMiqDocuments = child.getMainModsDocuments = child.getDocuments = () => [];
        return child;
      }
      return localRequire(moduleName);
    },
    module: routeModule,
    URL,
    console: { log() {} }
  }, { filename });
  return routeModule.exports;
}

const router = loadRouter('_routes', true);
const pauseRouter = loadRouter('_plan-pause');
const hearingRouter = loadRouter('_add-hearing');

function request(target, session, method, url, body = {}, query = {}) {
  let result;
  const response = {
    locals: {},
    status(code) { this.statusCode = code; return this; },
    render(view, values) { result = { view, values, status: this.statusCode }; },
    redirect(location) { result = { location }; },
    send(message) { result = { message, status: this.statusCode }; }
  };
  target.handle({ method, url, body, query, session, baseUrl: '/exam' }, response, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

function newSession() {
  return { data: {}, save(callback) { if (callback) callback(); } };
}

test('examination index links each previous version to its own prototype', () => {
  const index = fs.readFileSync(path.join(directory, '../index.html'), 'utf8');
  for (const version of [1, 2, 3, 4, 5]) {
    const block = index.match(new RegExp(`{% set v${version}HTML %}([\\s\\S]*?){% endset -%}`));
    assert.ok(block, `Missing version ${version} section`);
    const page = version === 2 ? 'examination-hearings-flat' : 'examination';
    assert.ok(block[1].includes(`href: '/projects/back-office/manage/examination/v${version}/${page}'`));
    assert.ok(fs.existsSync(path.join(directory, `../v${version}/${page}.html`)));
  }
});

for (const role of [
  { singular: 'inspector', plural: 'inspectors', key: 'examinationInspectors', other: 'qaInspectors', title: 'Inspector', error: "Select the inspector's name" },
  { singular: 'qa-inspector', plural: 'qa-inspectors', key: 'qaInspectors', other: 'examinationInspectors', title: 'QA inspector', error: "Select the inspector's name" }
]) {
  test(`${role.title} appointment, editing, confirmation and removal`, () => {
    const session = newSession();
    session[role.other] = [{ name: 'Other role', dateAppointed: '1 May 2026' }];
    const input = `/${role.singular}`;
    const confirmation = `/${role.plural}/check-answers`;
    const invalid = request(router, session, 'POST', input, { name: '  ', returnUrl: '/exam/examination' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.values.error, role.error);
    assert.equal(session[role.key].length, 0);

    request(router, session, 'POST', input, { name: ' First Person ', returnUrl: '/exam/examination' });
    let check = request(router, session, 'GET', confirmation, {}, { returnUrl: '/exam/examination' }).values;
    assert.equal(check.inspector.name, 'First Person');
    assert.ok(check.inspector.dateAppointed);
    assert.notEqual(session.notificationMessage, `${role.title} added`);
    const firstDate = check.inspector.dateAppointed;
    request(router, session, 'POST', confirmation, { returnUrl: '/exam/examination' });
    assert.equal(session.notificationMessage, `${role.title} added`);
    delete session.notificationMessage;

    request(router, session, 'POST', input, { name: 'Second Person', returnUrl: '/exam/examination' });
    request(router, session, 'POST', input, { name: 'Changed First', editIndex: '0', from: 'notification', returnUrl: '/exam/examination' });
    check = request(router, session, 'GET', confirmation, {}, { returnUrl: '/exam/examination' }).values;
    assert.equal(check.index, 0);
    assert.equal(check.inspector.name, 'Changed First');
    assert.equal(check.inspector.dateAppointed, firstDate);
    assert.equal(session[role.key].length, 2);
    assert.equal(session[role.key][1].name, 'Second Person');
    const edit = request(router, session, 'GET', input, {}, { edit: '0', from: 'notification', returnUrl: '/exam/examination' }).values;
    assert.equal(edit.cancelUrl, `/exam${confirmation}?returnUrl=%2Fexam%2Fexamination`);
    request(router, session, 'POST', confirmation, { returnUrl: '/exam/examination' });
    assert.equal(session.notificationMessage, `${role.title} added`);

    const remove = request(router, session, 'GET', `${input}/0/remove`, {}, { returnUrl: '/exam/examination' });
    assert.equal(remove.view, 'projects/back-office/manage/examination/v6/inspector-remove-confirm');
    assert.equal(remove.values.inspectorName, 'Changed First');
    assert.equal(remove.values.inspectorType, role.singular === 'inspector' ? 'inspector' : 'QA inspector');
    assert.equal(remove.values.formAction, `/exam${input}/0/remove`);
    assert.equal(remove.values.returnUrl, '/exam/examination');
    assert.equal(session[role.key].length, 2);
    request(router, session, 'POST', `${input}/0/remove`, { returnUrl: '/exam/examination' });
    assert.equal(session[role.key].length, 1);
    assert.equal(session[role.key][0].name, 'Second Person');
    assert.equal(session.notificationMessage, `${role.title} removed`);
    assert.equal(session[role.other][0].name, 'Other role');
    if (role.singular === 'inspector') assert.equal(session.examinationV3StatusState, 'exam-in-progress');
    else assert.equal(session.examinationV3StatusState, undefined);
  });
}

test('QA inspector overview links to the named removal confirmation with a cancel link', () => {
  const overview = fs.readFileSync(path.join(directory, 'examination.html'), 'utf8');
  const confirmation = fs.readFileSync(path.join(directory, 'inspector-remove-confirm.html'), 'utf8');
  assert.match(overview, /qa-inspector\/{{ loop\.index0 }}\/remove/);
  assert.match(confirmation, /remove {{ inspectorName }} from this examination/);
  assert.match(confirmation, /href="{{ returnUrl }}">Cancel/);
  assert.match(confirmation, /text: "Remove inspector"/);
});

test('report-issued overview shows the status without a secondary outcome tag', () => {
  for (const outcome of ['Sound', 'Sound with modifications', 'Unsound']) {
    const session = newSession();
    session.examinationV3StatusState = 'report-issued';
    session.planSoundness = outcome;
    const overview = request(router, session, 'GET', '/examination').values;
    assert.equal(overview.headerStatusText, 'Report issued');
    assert.equal(overview.headerOutcomeText, '');
    assert.equal(overview.planSoundness, outcome);
  }
});

test('examination documents appear in the requested order in one table', () => {
  const session = newSession();
  session.examinationV3StatusState = 'submission-received';
  const documents = request(router, session, 'GET', '/manage-examination-documents').values.examinationDocuments;
  assert.deepEqual(Array.from(documents, document => document.name), [
    'Local plan submission for examination',
    'Map of proposed local plan policies',
    'Gateway 3 completion statement',
    'Summary of consultation and engagement activities in preparing the proposed local plan',
    'Summary of consultation on proposed local plan',
    'Representations on conformity with an operative spatial development strategy',
    'Statement of compliance',
    'Statement of soundness',
    'Environmental report',
    'Statement demonstrating that the proposed local plan is unlikely to have significant environmental effects',
    'Additional evidence documents',
    'Statement explaining changes made since Gateway 3 assessment and details of any additional consultation.',
    'Representations required in the Gateway 3 report',
    'Examination website'
  ]);
  assert.equal(documents[0].filename, 'local-plan-submission.pdf');
  assert.equal(documents[13].href, 'https://www.example.gov.uk/examination-library');
  assert.equal(request(router, session, 'GET', '/examination').values.examinationDocumentCount, 14);

  const template = fs.readFileSync(path.join(directory, 'manage-examination-documents.html'), 'utf8');
  assert.equal((template.match(/<table\b/g) || []).length, 1);
  assert.match(template, /<th scope="col"[^>]*>Document<\/th>/);
  assert.match(template, /<th scope="col"[^>]*>Name<\/th>/);
  assert.match(template, /<th scope="row"[^>]*>{{ document\.name }}<\/th>/);
  assert.match(template, /href="{{ document\.href }}">{{ document\.href }}/);
  assert.match(template, /application-details-submitted#">{{ document\.filename }}/);
  assert.doesNotMatch(template, /document\.group|>Required<\/h2>|>Other<\/h2>/);

  session.examinationV3StatusState = 'submission-pending';
  assert.equal(request(router, session, 'GET', '/manage-examination-documents').values.examinationDocuments.length, 0);
  assert.equal(request(router, session, 'GET', '/examination').values.examinationDocumentCount, 0);
});

test('hearing start times show am or pm without changing saved times', () => {
  const session = newSession();
  const times = ['00:00', '09:05', '12:00', '13:30', '23:59', '9:5', '-', '9:00 am', '24:00'];
  session.hearings = times.map(time => ({ time }));
  const overview = request(router, session, 'GET', '/examination').values;
  assert.deepEqual(Array.from(overview.hearings, hearing => hearing.startTimeDisplay), [
    '12:00am', '9:05am', '12:00pm', '1:30pm', '11:59pm', '9:05am', '-', '9:00am', '24:00'
  ]);
  assert.deepEqual(session.hearings.map(hearing => hearing.time), times);
});

test('both examination outcome forms use the requested selection error', () => {
  for (const url of ['/sound-unsound', '/final-report/sound-unsound']) {
    const session = newSession();
    const result = request(router, session, 'POST', url);
    assert.equal(result.status, 400);
    assert.equal(result.values.error, 'Select an answer');
    assert.equal(result.values.finalReport, url.startsWith('/final-report/') || undefined);
    assert.equal(session.planSoundness, undefined);
  }
});

test('saving current and historical pause notes confirms the details were updated', () => {
  const session = newSession();
  session.planPauseDate = '1/6/2026';
  session.planPauseStatusState = 'paused';
  session.examinationV6PauseHistory = [{ date: '1/5/2026', reason: 'Earlier notes', status: 'resolved' }];

  request(pauseRouter, session, 'POST', '/plan-pause-reason', { 'plan-pause-reason': ' Current notes ' });
  assert.equal(session.planPauseReason, 'Current notes');
  assert.equal(session.notificationMessage, 'Pause details updated');
  delete session.notificationMessage;

  request(pauseRouter, session, 'POST', '/plan-pause-reason', { pauseIndex: '0', 'plan-pause-reason': ' Revised notes ' });
  assert.equal(session.examinationV6PauseHistory[0].reason, 'Revised notes');
  assert.equal(session.examinationV6PauseHistory[0].status, 'resolved');
  assert.equal(session.planPauseReason, 'Current notes');
  assert.equal(session.notificationMessage, 'Pause details updated');
});

test('examination date routes reject blank, partial, malformed and impossible dates consistently', () => {
  for (const [day, month, year] of [['', '', ''], ['1', '', '2026'], ['abc', '2', '2026'], ['31', '2', '2026']]) {
    const body = { 'qa-date-day': day, 'qa-date-month': month, 'qa-date-year': year };
    const response = request(router, newSession(), 'POST', '/qa-date', body);
    assert.equal(response.status, 400);
    assert.equal(response.values.error, 'Enter a valid date');
    assert.equal(response.values.dateErrorId, 'qa-date-day');
    const pause = request(pauseRouter, newSession(), 'POST', '/plan-pause', {
      'plan-pause-date-day': day, 'plan-pause-date-month': month, 'plan-pause-date-year': year
    });
    assert.equal(pause.values.error, 'Enter a valid date');
  }
  const session = newSession();
  request(router, session, 'POST', '/qa-date', { 'qa-date-day': '29', 'qa-date-month': '2', 'qa-date-year': '2024' });
  assert.equal(session.qaDate, '29/2/2024');
});

test('hearing start and end date errors use the same wording', () => {
  const session = newSession();
  session.data['hearing-date-day'] = '31';
  session.data['hearing-date-month'] = '2';
  session.data['hearing-date-year'] = '2026';
  const start = request(hearingRouter, session, 'POST', '/add-hearing/index');
  assert.equal(start.values.errors.date, 'Enter a valid date');
  assert.equal(start.values.errorList.find(error => error.href === '#hearing-date-day').text, 'Enter a valid date');
  session.hearings = [{ startDate: '1 June 2026' }];
  session.data.editHearingIndex = '0';
  const end = request(hearingRouter, session, 'POST', '/add-hearing/end-date');
  assert.equal(end.values.errors.endDate, 'Enter a valid date');
});
