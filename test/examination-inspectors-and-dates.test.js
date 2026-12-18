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
      if (stubChildren && moduleName === '../v6/_routes') return router;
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
const v7Router = loadRouter('../v7/_routes', true);
const pauseRouter = loadRouter('_plan-pause');
const pauseV7Router = loadRouter('../v7/_plan-pause');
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

for (const [version, target] of [['v6', router], ['v7', v7Router]]) {
  test(`${version} examination website updates show a one-time success message`, () => {
    const session = newSession();
    const returnUrl = '/exam/examination';
    const invalid = request(target, session, 'POST', '/examination-website', {
      'examination-website': 'not-a-domain', returnUrl
    });
    assert.equal(invalid.status, 400);
    assert.equal(session.notificationMessage, undefined);
    const saved = request(target, session, 'POST', '/examination-website', {
      'examination-website': 'example.gov.uk/examination', returnUrl
    });
    assert.equal(saved.location, returnUrl);
    assert.equal(session.examinationWebsite, 'https://example.gov.uk/examination');
    const overview = request(target, session, 'GET', '/examination');
    assert.equal(overview.view, `projects/back-office/manage/examination/${version}/examination`);
    assert.equal(overview.values.notificationMessage, 'Examination website link updated.');
    assert.equal(request(target, session, 'GET', '/examination').values.notificationMessage, '');
  });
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

    const saved = request(router, session, 'POST', input, { name: ' First Person ', returnUrl: '/exam/examination' });
    assert.equal(saved.location, `/exam${confirmation}?returnUrl=%2Fexam%2Fexamination`);
    let check = request(router, session, 'GET', confirmation, {}, { returnUrl: '/exam/examination' }).values;
    assert.equal(check.inspector.name, 'First Person');
    assert.ok(check.inspector.dateAppointed);
    assert.notEqual(session.notificationMessage, `${role.title} added`);
    const firstDate = check.inspector.dateAppointed;
    request(router, session, 'POST', confirmation, { returnUrl: '/exam/examination' });
    assert.equal(session.notificationMessage, role.singular === 'qa-inspector'
      ? 'First Person added as a QA inspector for this plan.'
      : 'Inspector added');
    if (role.singular === 'qa-inspector') {
      assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage,
        'First Person added as a QA inspector for this plan.');
    }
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
    assert.equal(session.notificationMessage, role.singular === 'qa-inspector'
      ? 'Changed First added as a QA inspector for this plan.'
      : 'Inspector added');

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
    assert.equal(session.notificationMessage, role.singular === 'qa-inspector'
      ? 'Changed First removed as a QA inspector for this plan.'
      : 'Inspector removed');
    assert.equal(session[role.other][0].name, 'Other role');
    if (role.singular === 'inspector') assert.equal(session.examinationV3StatusState, 'exam-in-progress');
    else assert.equal(session.examinationV3StatusState, undefined);
  });
}

test('QA inspectors share a summary list with one row per inspector', () => {
  const overview = fs.readFileSync(path.join(directory, 'examination.html'), 'utf8');
  const section = overview.split('<h2 class="govuk-heading-l" id="qa-inspectors">QA</h2>')[1].split('Add QA inspector')[0];
  assert.match(section, /<dl[^>]*>\s*{% for inspector in qaInspectors %}\s*<div class="govuk-summary-list__row">/);
  assert.match(section, /<dt class="govuk-summary-list__key">QA inspector<\/dt>/);
  assert.match(section, /{% endfor %}\s*<\/dl>/);
  assert.doesNotMatch(section, /<h[3-6]\b/);
  assert.match(section, /qa-inspector\/{{ loop\.index0 }}\/remove/);
});

test('QA inspector removal names the removed inspector in the success message', () => {
  const session = newSession();
  session.qaInspectors = [{ name: 'Jane Smith' }, { name: 'Alex Jones' }];
  const result = request(router, session, 'POST', '/qa-inspector/0/remove', { returnUrl: '/exam/examination' });
  assert.equal(result.location, '/exam/examination');
  assert.equal(session.qaInspectors[0].name, 'Alex Jones');
  assert.equal(session.notificationMessage, 'Jane Smith removed as a QA inspector for this plan.');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, 'Jane Smith removed as a QA inspector for this plan.');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, '');
});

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

test('examination documents appear in the requested groups and order', () => {
  const session = newSession();
  session.examinationV3StatusState = 'submission-received';
  const context = request(router, session, 'GET', '/manage-examination-documents').values;
  const documents = context.examinationDocuments;
  assert.deepEqual(Array.from(documents, document => document.name), [
    'Gateway 3 completion statement',
    'Summary of consultation on proposed local plan',
    'Statement of compliance',
    'Statement of soundness',
    'Statement explaining changes made since Gateway 3 assessment and details of any additional consultation.',
    'Summary of consultation and engagement activities in preparing the proposed local plan',
    'Representations on conformity with an operative spatial development strategy',
    'Representations required in the Gateway 3 report',
    'Local plan submission for examination',
    'Examination website',
    'Environmental report',
    'Statement demonstrating that the proposed local plan is unlikely to have significant environmental effects',
    'Additional evidence documents',
    'Map of proposed local plan policies'
  ]);
  assert.deepEqual(Array.from(context.examinationDocumentSections, section => ({
    title: section.title,
    names: Array.from(section.documents, document => document.name)
  })), [
    { title: 'Procedural documents', names: Array.from(documents.slice(0, 5), document => document.name) },
    { title: 'Consultation documents', names: Array.from(documents.slice(5, 8), document => document.name) },
    { title: 'Plan content, evidence and background', names: Array.from(documents.slice(8), document => document.name) }
  ]);
  assert.equal(documents[8].filename, 'local-plan-submission.pdf');
  assert.equal(documents[9].href, 'https://www.example.gov.uk/examination-library');
  assert.equal(request(router, session, 'GET', '/examination').values.examinationDocumentCount, 14);

  const template = fs.readFileSync(path.join(directory, 'manage-examination-documents.html'), 'utf8');
  assert.equal((template.match(/<table\b/g) || []).length, 1);
  assert.match(template, /<th scope="col"[^>]*>Document<\/th>/);
  assert.match(template, /<th scope="col"[^>]*>Name<\/th>/);
  assert.match(template, /<th scope="row"[^>]*>{{ document\.name }}<\/th>/);
  assert.match(template, /href="{{ document\.href }}">{{ document\.href }}/);
  assert.match(template, /application-details-submitted#">{{ document\.filename }}/);
  assert.match(template, /<h2 class="govuk-heading-m">{{ section\.title }}<\/h2>/);
  assert.match(template, /{% for document in section\.documents %}/);

  session.examinationV3StatusState = 'submission-pending';
  assert.equal(request(router, session, 'GET', '/manage-examination-documents').values.examinationDocuments.length, 0);
  assert.equal(request(router, session, 'GET', '/manage-examination-documents').values.examinationDocumentSections.length, 0);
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

for (const restartDate of [null, ['12', '9', '2026']]) {
  test(`pausing an examination with ${restartDate ? 'a restart date' : 'no restart date'}`, () => {
    const session = newSession();
    session.examinationV3StatusState = 'exam-in-progress';
    const returnUrl = '/exam/examination.html';
    const start = request(pauseV7Router, session, 'POST', '/plan-pause', {
      'plan-pause-date-day': '1', 'plan-pause-date-month': '8', 'plan-pause-date-year': '2026', returnUrl
    });
    assert.ok(start.location.includes('/plan-pause-reason?'));
    assert.ok(start.location.includes('pauseFlow=true'));
    assert.equal(session.planPauseDate, undefined);
    const reason = request(pauseV7Router, session, 'POST', '/plan-pause-reason', {
      'plan-pause-reason': ' Waiting for evidence ', pauseFlow: 'true', returnUrl
    });
    assert.ok(reason.location.includes('/plan-pause-actual-end?'));
    assert.equal(session.planPauseStatusState, undefined);
    const body = {
      'plan-pause-actual-end-date-day': restartDate?.[0] || '',
      'plan-pause-actual-end-date-month': restartDate?.[1] || '',
      'plan-pause-actual-end-date-year': restartDate?.[2] || '',
      pauseFlow: 'true', returnUrl
    };
    const invalid = request(pauseV7Router, session, 'POST', '/plan-pause-actual-end', {
      ...body, 'plan-pause-actual-end-date-day': '32', 'plan-pause-actual-end-date-month': '1', 'plan-pause-actual-end-date-year': '2026'
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.values.pauseFlow, true);
    assert.equal(session.planPauseStatusState, undefined);
    assert.equal(session.notificationMessage, undefined);
    const saved = request(pauseV7Router, session, 'POST', '/plan-pause-actual-end', body);
    assert.equal(saved.location, returnUrl);
    assert.equal(session.planPauseDate, '1/8/2026');
    assert.equal(session.planPauseReason, 'Waiting for evidence');
    assert.equal(session.planPauseActualEndDate, restartDate ? '12/9/2026' : '');
    assert.equal(session.planPauseStatusState, 'paused');
    assert.equal(session.examinationV3StatusState, 'paused');
    assert.equal(session.planPauseStatusBefore, 'exam-in-progress');
    assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, 'Examination paused');
    assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, '');
  });
}

test('pause again retains earlier details and restart date edits do not resolve a pause', () => {
  const session = newSession();
  Object.assign(session, {
    planPauseDate: '1/5/2026', planPauseReason: 'Earlier pause', planPauseActualEndDate: '1/6/2026',
    planPauseStatusState: 'resolved', examinationV3StatusState: 'qa'
  });
  const returnUrl = '/exam/examination.html';
  request(pauseV7Router, session, 'POST', '/plan-pause', {
    'plan-pause-date-day': '1', 'plan-pause-date-month': '7', 'plan-pause-date-year': '2026', newPause: 'true', returnUrl
  });
  request(pauseV7Router, session, 'POST', '/plan-pause-reason', {
    'plan-pause-reason': 'New pause', newPause: 'true', pauseFlow: 'true', returnUrl
  });
  request(pauseV7Router, session, 'POST', '/plan-pause-actual-end', { newPause: 'true', pauseFlow: 'true', returnUrl });
  assert.equal(session.examinationV6PauseHistory[0].reason, 'Earlier pause');
  assert.equal(session.examinationV6PauseHistory[0].actualEndDate, '1/6/2026');
  assert.equal(session.planPauseReason, 'New pause');
  assert.equal(session.planPauseStatusBefore, 'qa');
  request(pauseV7Router, session, 'POST', '/plan-pause-actual-end', {
    'plan-pause-actual-end-date-day': '2', 'plan-pause-actual-end-date-month': '8',
    'plan-pause-actual-end-date-year': '2026', returnUrl
  });
  assert.equal(session.planPauseActualEndDate, '2/8/2026');
  assert.equal(session.planPauseStatusState, 'paused');
  assert.equal(session.planPauseDecision, undefined);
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

test('saving the QA date shows a one-time success message', () => {
  const session = newSession();
  const invalid = request(router, session, 'POST', '/qa-date', {
    'qa-date-day': '31', 'qa-date-month': '2', 'qa-date-year': '2026'
  });
  assert.equal(invalid.status, 400);
  assert.equal(session.notificationMessage, undefined);
  const saved = request(router, session, 'POST', '/qa-date', {
    'qa-date-day': '10', 'qa-date-month': '8', 'qa-date-year': '2026'
  });
  assert.equal(saved.location, '/exam/examination');
  assert.equal(session.qaDate, '10/8/2026');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, 'Date the report was sent for QA has been updated.');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, '');
});

test('report expected date form saves and validates all three date fields', () => {
  const session = newSession();
  session.qaReportSentDate = '12/8/2026';
  const returnUrl = '/exam/examination.html';
  const page = request(router, session, 'GET', '/qa-sent-to-panel-date.html', {}, { returnUrl });
  assert.equal(page.values.inspectorReportSentToQAPanelDate, '12/8/2026');
  const prefix = 'inspector-report-expected-from-inspector-date';
  const template = fs.readFileSync(path.join(directory, 'QA-sent-to-panel-date.html'), 'utf8');
  for (const part of ['day', 'month', 'year']) {
    assert.ok(template.includes(`name="${prefix}-${part}"`));
    assert.ok(template.includes(`id="${prefix}-${part}"`));
  }
  const body = {
    [`${prefix}-day`]: '29', [`${prefix}-month`]: '2', [`${prefix}-year`]: '2024', returnUrl
  };
  assert.equal(request(router, session, 'POST', '/QA-sent-to-panel-date', body).location, returnUrl);
  assert.equal(session.qaReportSentDate, '29/2/2024');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, 'Date the report is expected has been updated.');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, '');
  const invalid = request(router, session, 'POST', '/QA-sent-to-panel-date', { ...body, [`${prefix}-year`]: '2026' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.values.dateErrorId, `${prefix}-day`);
  assert.equal(invalid.values.inspectorReportSentToQAPanelDate, '29/2/2026');
  assert.equal(session.qaReportSentDate, '29/2/2024');
  assert.equal(session.notificationMessage, undefined);
});

test('saving the QA response date shows a one-time success message', () => {
  const session = newSession();
  const body = {
    'qa-panel-response-sent-date-day': '15',
    'qa-panel-response-sent-date-month': '8',
    'qa-panel-response-sent-date-year': '2026'
  };
  const invalid = request(router, session, 'POST', '/QA-panel-response-sent-date', { ...body, 'qa-panel-response-sent-date-day': '32' });
  assert.equal(invalid.status, 400);
  assert.equal(session.notificationMessage, undefined);
  assert.equal(request(router, session, 'POST', '/QA-panel-response-sent-date', body).location, '/exam/examination');
  assert.equal(session.qaPanelResponseDate, '15/8/2026');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, 'Date the QA response was received has been updated.');
  assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, '');
});

test('fact-check date changes show the corresponding one-time success message', () => {
  for (const [path, input, sessionKey, message] of [
    ['fact-check-received-from-inspector', 'fact-check-received-back-from-inspector-date', 'factCheckReceivedDate', 'Date the report was sent for fact-check has been updated.'],
    ['fact-check-due-date', 'fact-check-due-date', 'factCheckDueDate', 'Date the fact-check response is expected has been updated.'],
    ['fact-check-actual-date', 'fact-check-actual-date', 'factCheckActualDate', 'Date the fact-check response was received has been updated.']
  ]) {
    const session = newSession();
    const body = { [`${input}-day`]: '12', [`${input}-month`]: '9', [`${input}-year`]: '2026' };
    const invalid = request(router, session, 'POST', `/${path}`, { ...body, [`${input}-day`]: '32' });
    assert.equal(invalid.status, 400);
    assert.equal(session.notificationMessage, undefined);
    assert.equal(request(router, session, 'POST', `/${path}`, body).location, '/exam/examination');
    assert.equal(session[sessionKey], '12/9/2026');
    assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, message);
    assert.equal(request(router, session, 'GET', '/examination').values.notificationMessage, '');
  }
});

test('editing the examination submission date preserves later status and returns to the overview', () => {
  const session = newSession();
  session.examinationActualDate = '20/9/2026';
  session.examinationV3StatusState = 'report-issued';
  const returnUrl = '/exam/examination';
  const page = request(router, session, 'GET', '/examination-actual', {}, { returnUrl });
  assert.equal(page.values.examinationActualDate, '20/9/2026');
  assert.equal(page.values.returnUrl, returnUrl);
  const save = request(router, session, 'POST', '/examination-actual', {
    'examination-actual-date-day': '21',
    'examination-actual-date-month': '9',
    'examination-actual-date-year': '2026',
    returnUrl
  });
  assert.equal(save.location, returnUrl);
  assert.equal(session.examinationActualDate, '21/9/2026');
  assert.equal(session.examinationV3StatusState, 'report-issued');
  assert.match(fs.readFileSync(path.join(directory, 'examination-actual.html'), 'utf8'), /name="returnUrl" value="{{ returnUrl }}"/);

  const pending = newSession();
  pending.examinationV3StatusState = 'submission-pending';
  request(router, pending, 'POST', '/examination-actual', {
    'examination-actual-date-day': '21',
    'examination-actual-date-month': '9',
    'examination-actual-date-year': '2026'
  });
  assert.equal(pending.examinationV3StatusState, 'submission-received');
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
