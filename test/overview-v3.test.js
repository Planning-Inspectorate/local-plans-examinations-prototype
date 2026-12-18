const assert = require('node:assert/strict');
const { test } = require('node:test');
const router = require('../app/views/projects/back-office/manage/overview/v3/_routes');
const manageRouter = require('../app/routes/projects/back-office/manage');

const indexUrl = '/projects/back-office/manage/overview/v3/index';

function request(session, method, url, body = {}) {
  let result;
  router.handle({ method, url, session, body, query: {} }, {
    locals: {},
    status(code) { this.statusCode = code; return this; },
    render(view, values) { result = { view, values, status: this.statusCode }; },
    redirect(location) { result = { location }; }
  }, error => {
    if (error) throw error;
    assert.fail(`No route handled ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

function sessionWithOutcome(planSoundness) {
  return {
    data: {},
    currentCaseRef: 'PLAN-1',
    cases: [{ caseRef: 'PLAN-1' }, { caseRef: 'PLAN-2' }],
    planSoundness,
    save(callback) { callback(); }
  };
}

test('adoption is available only for sound outcomes', () => {
  for (const [outcome, expected] of [['Sound', true], ['Sound with modifications', true], ['Unsound', false], ['', false]]) {
    const session = sessionWithOutcome(outcome);
    assert.equal(request(session, 'GET', '/index').values.showAdoptionDate, expected);
    const page = request(session, 'GET', '/adoption-date');
    assert.equal(expected ? page.view : page.location,
      expected ? 'projects/back-office/manage/overview/v3/adoption-date' : indexUrl);
    if (!expected) {
      assert.equal(request(session, 'POST', '/adoption-date', {
        'adoption-date-day': '1', 'adoption-date-month': '10', 'adoption-date-year': '2026'
      }).location, indexUrl);
      assert.equal(session.adoptionDate, undefined);
    }
  }
  const legacySession = sessionWithOutcome('');
  legacySession.soundUnsound = 'Sound';
  assert.equal(request(legacySession, 'GET', '/index').values.showAdoptionDate, true);
  legacySession.planSoundness = 'Unsound';
  assert.equal(request(legacySession, 'GET', '/index').values.showAdoptionDate, false);
});

test('plan found sound footer state enables adoption without clearing existing data', () => {
  const session = sessionWithOutcome('Unsound');
  session.adoptionDate = '1/10/2026';
  assert.equal(request(session, 'GET', '/set-plan-sound').location, indexUrl);
  assert.equal(session.planSoundness, 'Sound');
  assert.equal(session.adoptionDate, '1/10/2026');
  assert.equal(session.examinationV3StatusState, 'report-issued');
  assert.equal(session.planStatus, 'Report issued');
  assert.equal(session.data.planStatus, 'Report issued');
  assert.equal(session.cases[0].status, 'Report issued');
  assert.equal(session.cases[0].statusStrategy, 'fixed');
  assert.equal(session.cases[0].examinationOutcomeAndPause.planSoundness, 'Sound');
  const res = { locals: {} };
  manageRouter.handle({ method: 'GET', url: '/_overview-status-test', session }, res, error => {
    if (error) throw error;
  });
  assert.equal(res.locals.headerStatus.text, 'Report issued');
  const overview = request(session, 'GET', '/index').values;
  assert.equal(overview.showAdoptionDate, true);
  const withoutCase = sessionWithOutcome('Unsound');
  withoutCase.cases = [];
  request(withoutCase, 'GET', '/set-plan-sound');
  assert.equal(request(withoutCase, 'GET', '/index').values.headerStatusText, 'Report issued');
});

test('adoption date validates input and saves for the current case', () => {
  const session = sessionWithOutcome('Sound with modifications');
  const invalid = request(session, 'POST', '/adoption-date', {
    'adoption-date-day': '31', 'adoption-date-month': '2', 'adoption-date-year': '2026'
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.values.error, 'Enter a valid date');
  assert.equal(invalid.values.adoptionDate, '31/2/2026');
  assert.equal(session.adoptionDate, undefined);

  assert.equal(request(session, 'POST', '/adoption-date', {
    'adoption-date-day': '01', 'adoption-date-month': '10', 'adoption-date-year': '2026'
  }).location, indexUrl);
  assert.equal(session.adoptionDate, '1/10/2026');
  assert.equal(session.examinationV3StatusState, 'plan-adopted');
  assert.equal(session.planStatus, 'Plan adopted');
  assert.equal(session.cases[0].examinationOutcomeAndPause.adoptionDate, '1/10/2026');
  assert.equal(session.cases[1].examinationOutcomeAndPause, undefined);
  assert.equal(request(session, 'GET', '/index').values.adoptionDate, '1 October 2026');
  assert.equal(request(session, 'GET', '/adoption-date').values.adoptionDate, '1/10/2026');
});
