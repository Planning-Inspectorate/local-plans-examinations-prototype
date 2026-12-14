const assert = require('node:assert/strict');
const { test } = require('node:test');
const router = require('../app/routes/create-case-v6');
const v4Router = require('../app/routes/create-case-v4');

const base = '/projects/back-office/create-case/v6';

function request(session, method, path, body = {}, query = {}) {
  let result;
  router.handle({ method, url: `${base}${path}`, body, query, session }, {
    status(code) { this.statusCode = code; return this; },
    render(view, values) { result = { view, values, status: this.statusCode }; },
    redirect(location) { result = { location }; }
  }, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${path}`);
  });
  assert.ok(result);
  return result;
}

function getIndexCases(indexRouter, version) {
  let cases;
  const indexBase = `/projects/back-office/create-case/${version}`;
  indexRouter.handle({ method: 'GET', url: `${indexBase}/index`, query: {}, session: {} }, {
    render(view, values) { cases = values.cases; }
  }, error => {
    if (error) throw error;
    assert.fail(`No index route handled ${version}`);
  });
  assert.ok(cases);
  return cases;
}

function sessionWithExistingCase() {
  return {
    cases: [{ caseRef: 'PLAN/000001', planTitle: 'Existing plan', lpas: ['Existing authority'] }],
    currentCaseRef: 'PLAN/000001',
    planTitle: 'Existing plan',
    lpas: ['Existing authority'],
    contacts: [{ firstName: 'Existing' }],
    data: { 'plan-title': 'Existing plan', firstName: 'Existing', unrelated: 'Keep' },
    save(callback) { if (callback) callback(); }
  };
}

test('v6 starts with the same demo cases as v4', () => {
  const v4Cases = getIndexCases(v4Router, 'v4');
  const v6Cases = getIndexCases(router, 'v6');
  const withoutCreatedDate = cases => cases.map(({ createdDate, ...item }) => item);

  assert.equal(v6Cases.length, 16);
  assert.deepEqual(withoutCreatedDate(v6Cases), withoutCreatedDate(v4Cases));
});

test('continuing requires at least one planning authority', () => {
  const session = sessionWithExistingCase();
  request(session, 'GET', '/0-case-officer-name');
  const empty = request(session, 'POST', '/check-lpa');
  assert.equal(empty.status, 400);
  assert.equal(empty.values.error, 'Add at least 1 planning authority');
  session.lpas = ['Birmingham City Council'];
  assert.equal(request(session, 'POST', '/check-lpa').location, `${base}/check-contact-details`);
});

test('adding a planning authority requires a selection', () => {
  const session = sessionWithExistingCase();
  request(session, 'GET', '/0-case-officer-name');
  const result = request(session, 'POST', '/additional-LPA');
  assert.equal(result.values.error, 'Select a planning authority');
  assert.equal(session.lpas, undefined);
});

test('adding a planning authority returns to the planning authorities list', () => {
  const session = sessionWithExistingCase();
  const result = request(session, 'POST', '/additional-LPA', { lpa: 'Birmingham City Council' });
  assert.equal(result.location, `${base}/check-lpa`);
  assert.deepEqual(session.lpas, ['Existing authority', 'Birmingham City Council']);
});

test('planning authority edits retain the check answers return journey', () => {
  const session = sessionWithExistingCase();
  const from = { from: 'check-answers' };
  assert.equal(request(session, 'GET', '/check-lpa', {}, from).values.fromCheckAnswers, true);
  assert.equal(request(session, 'POST', '/additional-LPA', from).values.fromCheckAnswers, true);
  assert.equal(request(session, 'POST', '/additional-LPA', { ...from, lpa: 'Leeds City Council' }).location, `${base}/check-lpa?from=check-answers`);
  assert.equal(request(session, 'GET', '/remove-LPA', {}, { ...from, index: '1' }).values.fromCheckAnswers, true);
  assert.equal(request(session, 'POST', '/remove-LPA', { ...from, index: '1' }).location, `${base}/check-lpa?from=check-answers`);
  assert.equal(request(session, 'POST', '/check-lpa', from).location, `${base}/check-answers`);
  session.lpas = [];
  assert.equal(request(session, 'POST', '/check-lpa', from).values.fromCheckAnswers, true);
});

test('removing a planning authority shows a one-time success message', () => {
  const session = sessionWithExistingCase();
  session.lpas.push('Second authority');
  request(session, 'GET', '/remove-LPA', {}, { index: '1' });
  assert.equal(request(session, 'GET', '/check-lpa').values.notificationMessage, '');
  request(session, 'POST', '/remove-LPA', { index: '9' });
  assert.equal(request(session, 'GET', '/check-lpa').values.notificationMessage, '');
  assert.equal(request(session, 'POST', '/remove-LPA', { index: '1', from: 'check-answers' }).location, `${base}/check-lpa?from=check-answers`);
  assert.equal(request(session, 'GET', '/check-lpa', {}, { from: 'check-answers' }).values.notificationMessage, 'Planning authority removed');
  assert.equal(request(session, 'GET', '/check-lpa').values.notificationMessage, '');
});

test('removing either contact shows a one-time success message', () => {
  for (const body of [{ isMain: 'true' }, { editIndex: '0' }]) {
    const session = sessionWithExistingCase();
    session.mainContact = { firstName: 'Jane' };
    request(session, 'GET', '/remove-contact-details-page', {}, body.isMain ? { type: 'main' } : { edit: '0' });
    assert.equal(request(session, 'GET', '/check-contact-details').values.notificationMessage, '');
    assert.equal(request(session, 'POST', '/remove-contact-details-page', { ...body, returnTo: 'check-answers' }).location, `${base}/check-contact-details?from=check-answers`);
    assert.equal(request(session, 'GET', '/check-contact-details', {}, { from: 'check-answers' }).values.notificationMessage, 'Contact removed');
    assert.equal(request(session, 'GET', '/check-contact-details').values.notificationMessage, '');
  }
  const session = sessionWithExistingCase();
  request(session, 'POST', '/remove-contact-details-page', { editIndex: '-1' });
  assert.equal(session.contacts.length, 1);
  assert.equal(request(session, 'GET', '/check-contact-details').values.notificationMessage, '');
});

test('continuing from contacts requires at least one contact', () => {
  const session = sessionWithExistingCase();
  request(session, 'GET', '/0-case-officer-name');
  session.contacts = [{}];
  const empty = request(session, 'POST', '/check-contact-details');
  assert.equal(empty.status, 400);
  assert.equal(empty.values.error, 'Add at least 1 contact');
  assert.equal(empty.values.contactCount, 0);
  session.contacts = [{ firstName: 'Jane', email: 'jane@example.com' }];
  assert.equal(request(session, 'POST', '/check-contact-details').location, `${base}/enter-key-dates`);
  session.contacts = [];
  session.mainContact = { firstName: 'John' };
  assert.equal(request(session, 'POST', '/check-contact-details').location, `${base}/enter-key-dates`);
});

test('contact name errors refer to a name rather than your name', () => {
  const session = sessionWithExistingCase();
  const result = request(session, 'POST', '/additional-contact');
  assert.equal(result.values.errors.firstName, 'Enter a first name');
  assert.equal(result.values.errors.lastName, 'Enter a last name');
  assert.deepEqual(result.values.errorList.slice(0, 2).map(error => error.text), [
    'Enter a first name',
    'Enter a last name'
  ]);
});

test('the first timetable date is required and invalid entries are preserved', () => {
  const session = sessionWithExistingCase();
  const missing = request(session, 'POST', '/enter-key-dates');
  assert.equal(missing.status, 400);
  assert.equal(missing.values.errors.noticeOfIntentionDate, 'Enter a date');
  assert.equal(missing.values.errorList[0].href, '#notice-of-intention-date-day');

  const invalid = request(session, 'POST', '/enter-key-dates', {
    'notice-of-intention-date-day': '27',
    'notice-of-intention-date-month': '3',
    'notice-of-intention-date-year': '26',
    'gateway-1-date-day': '1/2',
    isEdit: 'true'
  });
  assert.equal(invalid.values.errors.noticeOfIntentionDate, 'Enter a valid date');
  assert.deepEqual(invalid.values.dateParts.noticeOfIntentionDate, ['27', '3', '26']);
  assert.deepEqual(invalid.values.dateParts.gateway1Date, ['1/2', '', '']);
  assert.equal(invalid.values.isEdit, true);

  assert.equal(request(session, 'POST', '/enter-key-dates', {
    'notice-of-intention-date-day': '27',
    'notice-of-intention-date-month': '3',
    'notice-of-intention-date-year': '2026'
  }).location, `${base}/check-answers`);
  assert.equal(session.noticeOfIntentionDate, '27 March 2026');
  assert.deepEqual(request(session, 'GET', '/enter-key-dates', {}, { edit: 'true' }).values.dateParts.noticeOfIntentionDate, ['27', '3', '2026']);
});

test('the first contact is the main contact and can be changed or removed', () => {
  const session = sessionWithExistingCase();
  request(session, 'GET', '/0-case-officer-name');
  const jane = { firstName: 'Jane', lastName: 'Smith', email: 'jane@example.com' };
  const john = { firstName: 'John', lastName: 'Smith', email: 'john@example.com' };
  request(session, 'POST', '/additional-contact', { ...jane, from: 'check-contact-details' });
  request(session, 'POST', '/additional-contact', { ...john, from: 'check-contact-details' });
  request(session, 'GET', '/check-contact-details');
  assert.equal(session.mainContact.firstName, 'Jane');
  assert.equal(session.contacts[0].firstName, 'John');
  assert.equal(request(session, 'GET', '/change-main-contact').values.selectedMainContact, 'main');
  request(session, 'POST', '/change-main-contact', { mainContactSelection: 'contact-0' });
  assert.equal(session.mainContact.firstName, 'John');
  assert.equal(session.contacts[0].firstName, 'Jane');
  assert.equal(request(session, 'POST', '/remove-contact-details-page', { isMain: 'true' }).location, `${base}/check-contact-details`);
  request(session, 'GET', '/check-contact-details');
  assert.equal(session.mainContact.firstName, 'Jane');
  assert.equal(session.contacts.length, 0);
});

test('main contact exploration is separate from the standard journey', () => {
  const session = sessionWithExistingCase();
  session.mainContact = { firstName: 'Jane', email: 'jane@example.com' };
  assert.equal(request(session, 'GET', '/check-contact-details').values.showMainContact, false);
  assert.equal(request(session, 'GET', '/check-answers').values.showMainContact, false);
  assert.equal(request(session, 'GET', '/check-contact-details', {}, { 'contact-version': 'main' }).values.showMainContact, true);
  assert.equal(request(session, 'GET', '/check-answers').values.showMainContact, true);
  assert.equal(request(session, 'GET', '/check-answers', {}, { 'contact-version': 'standard' }).values.showMainContact, false);
  assert.equal(session.mainContact.firstName, 'Jane');
  request(session, 'GET', '/check-answers', {}, { 'contact-version': 'main' });
  request(session, 'GET', '/0-case-officer-name');
  assert.equal(request(session, 'GET', '/check-contact-details').values.showMainContact, false);
});

test('contact changes retain the check answers return journey', () => {
  const session = sessionWithExistingCase();
  session.mainContact = { firstName: 'Jane', email: 'jane@example.com' };
  const from = { from: 'check-answers' };
  const returnTo = { returnTo: 'check-answers' };
  assert.equal(request(session, 'GET', '/check-contact-details', {}, from).values.fromCheckAnswers, true);
  assert.equal(request(session, 'GET', '/main-contact', {}, { ...returnTo, from: 'check-contact-details', edit: 'true' }).values.returnTo, 'check-answers');
  assert.equal(request(session, 'POST', '/main-contact', {
    ...returnTo, from: 'check-contact-details', isEdit: 'true',
    mainContactFullName: 'Jane Smith', mainContactEmail: 'jane@example.com'
  }).location, `${base}/check-contact-details?from=check-answers`);
  assert.equal(request(session, 'POST', '/additional-contact', {
    ...returnTo, from: 'check-contact-details', firstName: 'John', lastName: 'Smith', email: 'john@example.com'
  }).location, `${base}/check-contact-details?from=check-answers`);
  assert.equal(request(session, 'POST', '/change-main-contact', { ...returnTo, mainContactSelection: 'contact-0' }).location, `${base}/check-contact-details?from=check-answers`);
  assert.equal(request(session, 'POST', '/remove-contact-details-page', { ...returnTo, editIndex: '0' }).location, `${base}/check-contact-details?from=check-answers`);
  assert.equal(request(session, 'POST', '/check-contact-details', from).location, `${base}/check-answers`);
});

test('cancelling a new case discards its draft without changing existing cases or context', () => {
  const session = sessionWithExistingCase();
  const start = request(session, 'GET', '/0-case-officer-name');
  assert.equal(start.values.caseOfficer, undefined);
  assert.equal(session.planTitle, undefined);
  assert.equal(session.data['plan-title'], undefined);
  request(session, 'POST', '/0-case-officer-name', { caseOfficer: 'Jane Smith' });
  request(session, 'POST', '/1-plan-title', { 'plan-title': 'Unfinished plan' });
  session.lpas = ['Draft authority'];
  session.contacts = [{ firstName: 'Draft' }];
  session.data['plan-title'] = 'Unfinished plan';
  session.data.firstName = 'Draft';
  const result = request(session, 'GET', '/cancel');
  assert.equal(result.location, `${base}/index`);
  assert.equal(session.planTitle, 'Existing plan');
  assert.deepEqual(session.lpas, ['Existing authority']);
  assert.deepEqual(session.contacts, [{ firstName: 'Existing' }]);
  assert.equal(session.caseOfficer, undefined);
  assert.equal(session.data['plan-title'], 'Existing plan');
  assert.equal(session.data.firstName, 'Existing');
  assert.equal(session.data.unrelated, 'Keep');
  assert.equal(session.cases.length, 1);
  assert.equal(session.cases[0].planTitle, 'Existing plan');
  assert.equal(session.currentCaseRef, 'PLAN/000001');
  assert.equal(session.createCaseV6PreviousContext, undefined);
  request(session, 'GET', '/0-case-officer-name');
  assert.equal(session.planTitle, undefined);
});

test('editing validation and nested contact screens retain their cancel destination', () => {
  const session = sessionWithExistingCase();
  const title = request(session, 'POST', '/1-plan-title', { isEdit: 'true', 'plan-title': '' });
  assert.equal(title.values.isEdit, true);
  const mainContact = request(session, 'GET', '/main-contact', {}, { edit: 'true', from: 'check-contact-details' });
  assert.equal(mainContact.values.from, 'check-contact-details');
  const additional = request(session, 'GET', '/additional-contact', {}, { from: 'check-contact-details' });
  assert.equal(additional.values.from, 'check-contact-details');
});

test('submitting a case clears the cancellation snapshot without losing the created case', () => {
  const session = sessionWithExistingCase();
  request(session, 'GET', '/0-case-officer-name');
  request(session, 'POST', '/1-plan-title', { 'plan-title': 'New plan' });
  session.lpas = ['New authority'];
  request(session, 'POST', '/check-answers');
  assert.equal(session.createCaseV6PreviousContext, undefined);
  assert.equal(session.cases[1].planTitle, 'New plan');
  assert.equal(session.cases[1].caseRef, 'PLAN-000002');
  request(session, 'GET', '/0-case-officer-name');
  request(session, 'GET', '/cancel');
  assert.equal(session.cases[1].planTitle, 'New plan');
  assert.deepEqual(session.cases[1].lpas, ['New authority']);
});
