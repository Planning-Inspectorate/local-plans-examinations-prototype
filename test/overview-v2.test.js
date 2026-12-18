const assert = require('node:assert/strict');
const { test } = require('node:test');
const router = require('../app/views/projects/back-office/manage/overview/v2/_routes');

function overview(session) {
  let context;
  router.handle({
    method: 'GET',
    url: '/index',
    session: { data: {}, ...session }
  }, {
    locals: {},
    render(view, values) {
      assert.equal(view, 'projects/back-office/manage/overview/v2/index');
      context = values;
    }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the overview route to handle the request');
  });
  assert.ok(context);
  return context;
}

function contactRequest(session, method, url, body = {}, query = {}) {
  let result;
  router.handle({ method, url, session, body, query }, {
    locals: {},
    status(code) { this.statusCode = code; return this; },
    render(view, values) { result = { view, values, status: this.statusCode }; },
    redirect(location) { result = { location }; },
    send(message) { result = { message, status: this.statusCode }; }
  }, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

test('removing a planning authority shows a one-time success message', () => {
  const session = {
    data: {},
    lpas: ['First Council', 'Second Council'],
    lpaRegions: { 'First Council': 'North', 'Second Council': 'South' },
    mainContact: { organisation: 'Second Council' },
    contacts: [{ organisation: 'Second Council' }, { organisation: 'First Council' }],
    save(callback) { callback(); }
  };
  const listUrl = '/projects/back-office/manage/overview/v2/check-lpa';
  assert.equal(contactRequest(session, 'GET', '/remove-LPA', {}, { index: '1' }).values.lpa, 'Second Council');
  assert.equal(contactRequest(session, 'GET', '/check-lpa').values.notificationMessage, '');
  assert.equal(contactRequest(session, 'POST', '/remove-LPA', { index: '9' }).location, listUrl);
  assert.equal(contactRequest(session, 'GET', '/check-lpa').values.notificationMessage, '');
  assert.equal(contactRequest(session, 'POST', '/remove-LPA', { index: '1' }).location, listUrl);
  assert.deepEqual(session.lpas, ['First Council']);
  assert.deepEqual(session.lpaRegions, { 'First Council': 'North' });
  assert.equal(session.mainContact.organisation, '');
  assert.equal(session.contacts[0].organisation, '');
  assert.equal(session.contacts[1].organisation, 'First Council');
  assert.equal(contactRequest(session, 'GET', '/check-lpa').values.notificationMessage, 'Second Council was removed from this plan.');
  assert.equal(contactRequest(session, 'GET', '/check-lpa.html').values.notificationMessage, '');
  assert.equal(contactRequest(session, 'POST', '/remove-LPA', { index: '0' }).location, listUrl);
  assert.equal(contactRequest(session, 'GET', '/check-lpa').values.notificationMessage, '');
});

test('overview contacts can be added, changed and removed for the current case', () => {
  const session = {
    data: {},
    currentCaseRef: 'PLAN-000001',
    cases: [{ caseRef: 'PLAN-000001' }, { caseRef: 'PLAN-000002', contacts: [{ firstName: 'Other' }] }],
    lpas: ['First Council', 'Second Council'],
    mainContact: { name: 'Jane Smith', email: 'jane@example.com', organisation: 'First Council' },
    contacts: [],
    save(callback) { callback(); }
  };
  const invalid = contactRequest(session, 'POST', '/contact', {});
  assert.equal(invalid.status, 400);
  assert.equal(invalid.values.errors.firstName, 'Enter a first name');
  assert.equal(invalid.values.errors.organisation, 'Select a planning authority');
  const john = { firstName: 'John', lastName: 'Jones', email: 'john@example.com', contactOrganisation: 'Second Council' };
  assert.equal(contactRequest(session, 'POST', '/contact', john).location, '/projects/back-office/manage/overview/v2/contacts');
  assert.equal(session.cases[0].contacts[0].firstName, 'John');
  assert.equal(session.cases[1].contacts[0].firstName, 'Other');
  contactRequest(session, 'POST', '/contact', { id: 'main', firstName: 'Janet', lastName: 'Smith', email: 'janet@example.com', contactOrganisation: 'First Council' });
  assert.equal(session.cases[0].mainContact.name, 'Janet Smith');
  assert.equal(overview(session).planningAuthorityContacts[0].fullName, 'Janet Smith');
  assert.equal(contactRequest(session, 'POST', '/remove-contact', { id: 'main' }).location, '/projects/back-office/manage/overview/v2/contacts');
  assert.equal(session.cases[0].mainContact, null);
  const last = contactRequest(session, 'POST', '/remove-contact', { id: '0' });
  assert.equal(last.status, 400);
  assert.equal(last.values.error, 'At least 1 contact must remain');
  assert.equal(session.cases[0].contacts.length, 1);
  assert.equal(contactRequest(session, 'POST', '/contacts').location, '/projects/back-office/manage/overview/v2/index');
  session.contacts = [];
  const empty = contactRequest(session, 'POST', '/contacts');
  assert.equal(empty.status, 400);
  assert.equal(empty.values.error, 'Add at least 1 contact');
});

test('overview receives the stored assessor and website values', () => {
  const context = overview({
    gateway2AssessorName: 'Sarah Johnson',
    gateway3AssessorName: 'James Wilson',
    examinationWebsite: 'https://example.com',
    gateway3PoContact: { email: 'officer@example.com' },
    examinationInspectors: [{ name: 'Jane Smith' }],
    qaInspectors: [{ name: 'Pat Jones' }]
  });

  assert.equal(context.gateway2AssessorName, 'Sarah Johnson');
  assert.equal(context.gateway3AssessorName, 'James Wilson');
  assert.equal(context.examinationWebsite, 'https://example.com');
  assert.equal(context.examinationWebsiteHref, 'https://example.com/');
  assert.equal(context.programmeOfficerContact.email, 'officer@example.com');
  assert.equal(context.examiningInspector1Name, 'Jane Smith');
  assert.equal(context.qaInspector1Name, 'Pat Jones');
  assert.equal(context.programmeOfficerEditUrl, '/projects/back-office/manage/GW3/v5/gateway-3-po-details');
});

test('overview makes safe examination website URLs clickable', () => {
  assert.equal(overview({ examinationWebsite: 'example.gov.uk/library' }).examinationWebsiteHref, 'https://example.gov.uk/library');
  assert.equal(overview({ examinationWebsite: 'javascript:alert(1)' }).examinationWebsiteHref, '');
});

test('overview lists all roles and opens active management journeys', () => {
  const session = {
    data: {},
    gateway2AssessorName: 'Legacy assessor',
    gateway2AssessorAppointmentDate: '2024-12-01',
    gw2v6AssessorContacts: [{ fullName: 'Second assessor', dateAppointed: '2025-01-03' }],
    gw3v5AssessorContacts: [{ fullName: 'GW3 assessor', dateAppointed: '2025-02-04' }],
    examinationInspectors: [{ name: 'First inspector', dateAppointed: '5 March 2025' }, { name: 'Second inspector' }],
    qaInspectors: [{ name: 'QA inspector', dateAppointed: '6 March 2025' }],
    planStage: 'Examination'
  };
  const context = overview(session);
  assert.deepEqual(context.gateway2Assessors, ['Legacy assessor', 'Second assessor']);
  assert.deepEqual(context.gateway3Assessors, ['GW3 assessor']);
  assert.deepEqual(context.examinationInspectorNames, ['First inspector', 'Second inspector']);
  assert.deepEqual(context.qaInspectorNames, ['QA inspector']);
  assert.deepEqual(context.gateway2AssessorEntries.map(({ index, displayName, dateAppointedDisplay }) => ({ index, displayName, dateAppointedDisplay })), [
    { index: 0, displayName: 'Legacy assessor', dateAppointedDisplay: '1 December 2024' },
    { index: 1, displayName: 'Second assessor', dateAppointedDisplay: '3 January 2025' }
  ]);
  assert.equal(context.gateway3AssessorEntries[0].dateAppointedDisplay, '4 February 2025');
  assert.equal(context.examinationInspectorEntries[0].dateAppointedDisplay, '5 March 2025');
  assert.equal(context.qaInspectorEntries[0].dateAppointedDisplay, '6 March 2025');
  assert.equal(context.programmeOfficerEditUrl, '/projects/back-office/manage/examination/v6/programme-officer');
});

test('overview handles absent details and legacy missing-value sentinels', () => {
  const empty = overview({});
  assert.deepEqual(empty.programmeOfficerContact, {});
  for (const field of ['gateway2AssessorName', 'gateway3AssessorName', 'examinationWebsite', 'examiningInspector1Name', 'qaInspector1Name']) {
    assert.equal(empty[field], '');
  }

  const legacy = overview({
    gateway2AssessorName: '-',
    gateway3AssessorName: '-',
    examinationWebsite: '-',
    examiningInspector1Name: '-',
    qaInspector1Name: '-'
  });
  for (const field of ['gateway2AssessorName', 'gateway3AssessorName', 'examinationWebsite', 'examiningInspector1Name', 'qaInspector1Name']) {
    assert.equal(legacy[field], '-');
  }
});

test('new case notes use 12-hour timestamps on both overview pages', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 9, 27, 10, 36) });

  for (const [url, hour, minute, expected] of [
    ['/index', 10, 36, '10:36am'],
    ['/index-side', 12, 0, '12:00pm'],
    ['/index', 0, 5, '12:05am']
  ]) {
    t.mock.timers.setTime(new Date(2026, 9, 27, hour, minute).getTime());
    const session = { data: {}, caseOfficer: 'Case officer', save: callback => callback() };
    let redirected = false;
    router.handle({
      method: 'POST',
      url,
      session,
      body: { comment: 'A note' }
    }, {
      locals: {},
      redirect() { redirected = true; }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the case-note route to handle the request');
    });

    assert.ok(redirected);
    assert.equal(session.caseNotes[0].tableDate, '27 October 2026');
    assert.equal(session.caseNotes[0].tableTime, expected);
    assert.equal(session.caseNotes[0].meta, `27 October 2026 at ${expected} by Case officer`);
  }
});
