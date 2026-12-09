const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getSearchData, getSearchDemoPlan } = require('../app/views/projects/back-office/manage/search/filters/_search-data');

const path = '/projects/back-office/manage/search/filters/v1';

function search(query = {}, cases = []) {
  return getSearchData({ query, session: { cases } }, path, { roleFilters: true });
}

test('sample references use hyphens and numbering supports both reference formats', () => {
  assert.ok(search().filteredCases.every(plan => /^PLAN-\d+$/.test(plan.caseRef)));
  for (const reference of ['PLAN/999999', 'PLAN-999999']) {
    const data = search({}, [{ caseRef: reference, planTitle: 'Existing plan' }]);
    assert.ok(data.plans.some(plan => plan.caseRef === reference));
    assert.ok(data.plans.some(plan => plan.caseRef === 'PLAN-1000000'));
  }
});

test('sample roles reflect stages and allow multiple GW3 assessors', () => {
  const data = search();
  const pending = data.filteredCases.find(plan => plan.status === 'Submission pending');
  const gw3 = data.filteredCases.find(plan => plan.gateway3Assessors.length > 1);
  assert.deepEqual(pending.gateway2Assessors, []);
  assert.deepEqual(pending.examiningInspectors, []);
  assert.ok(gw3);
  const filtered = search({ assessor: gw3.gateway3Assessors[1] });
  assert.ok(filtered.filteredCases.some(plan => plan.caseRef === gw3.caseRef));
});

test('generated search cases can be loaded with their displayed case and role data', () => {
  const generated = search().filteredCases.find(plan => plan.caseRef === 'PLAN-000025');
  const loaded = getSearchDemoPlan(generated.caseRef);

  assert.equal(loaded.planTitle, generated.planTitle);
  assert.equal(loaded.caseOfficer, generated.caseOfficer);
  assert.deepEqual(loaded.lpas, generated.lpas);
  assert.equal(loaded.status, generated.status);
  assert.deepEqual(loaded.gateway2Assessors, generated.gateway2Assessors);
  assert.deepEqual(loaded.gateway3Assessors, generated.gateway3Assessors);
  assert.deepEqual(loaded.examinationInspectors.map(person => person.name), generated.examiningInspectors);
  assert.deepEqual(loaded.qaInspectors.map(person => person.name), generated.qaInspectors);
});

test('pagination demo cases can be loaded at the reference shown in search', () => {
  const cases = Array.from({ length: 10 }, (_, index) => ({ caseRef: `PLAN-${String(index + 1).padStart(6, '0')}` }));
  const displayed = search({}, cases).plans.find(plan => plan.caseRef === `PLAN-${String(require('../app/data/lpa-list.json').length + 1).padStart(6, '0')}`);
  const loaded = getSearchDemoPlan(displayed.caseRef, cases);

  assert.deepEqual(loaded.gateway2Assessors, displayed.gateway2Assessors);
  assert.deepEqual(loaded.gateway3Assessors, displayed.gateway3Assessors);
  assert.deepEqual(loaded.examiningInspectors, displayed.examiningInspectors);
  assert.deepEqual(loaded.qaInspectors, displayed.qaInspectors);
  assert.equal(getSearchDemoPlan('PLAN-999999', cases), null);
});

test('role filters match both roles, combine, and use stored assignments', () => {
  const cases = [{
    caseRef: 'PLAN/999999',
    planTitle: 'Real plan',
    status: 'Exam in progress',
    gateway2AssessorName: 'First Assessor',
    gateway3Assessors: ['Second Assessor', 'Third Assessor'],
    examiningInspector1Name: 'First Inspector',
    qaInspector1Name: 'Second Inspector'
  }];
  const data = search({ assessor: 'Third Assessor', inspector: 'Second Inspector' }, cases);
  assert.equal(data.pagination.totalResults, 1);
  assert.deepEqual(data.filteredCases[0].gateway3Assessors, ['Second Assessor', 'Third Assessor']);
  assert.deepEqual(data.filteredCases[0].qaInspectors, ['Second Inspector']);
  assert.equal(search({ assessor: 'First Assessor', inspector: 'First Inspector' }, cases).pagination.totalResults, 1);
  assert.equal(search({ assessor: 'Third Assessor', inspector: 'Other Inspector' }, cases).pagination.totalResults, 0);
});

test('pagination and removing one filter retain the other selections', () => {
  const data = search({ assessor: 'Aisha Khan', inspector: 'Alice Bennett', q: 'Plan' });
  assert.ok(data.pagination.totalPages > 1);
  const next = new URL(data.pagination.nextHref, 'http://localhost');
  assert.equal(next.pathname, path);
  assert.equal(next.searchParams.get('assessor'), 'Aisha Khan');
  assert.equal(next.searchParams.get('inspector'), 'Alice Bennett');
  assert.equal(next.searchParams.get('q'), 'Plan');
  const assessorTag = data.selectedFilterGroups.find(group => group.heading === 'Assessor').items[0];
  const removed = new URL(assessorTag.href, 'http://localhost');
  assert.equal(removed.pathname, path);
  assert.equal(removed.searchParams.has('assessor'), false);
  assert.equal(removed.searchParams.get('inspector'), 'Alice Bennett');
  const cleared = new URL(data.clearFiltersHref, 'http://localhost');
  assert.equal(cleared.pathname, path);
  assert.equal(cleared.searchParams.has('assessor'), false);
  assert.equal(cleared.searchParams.has('inspector'), false);
  assert.equal(cleared.searchParams.get('q'), 'Plan');
});

test('other search versions do not apply role filters', () => {
  const data = getSearchData({ query: { assessor: 'Nobody' }, session: {} }, '/projects/back-office/manage/search/filters/v2');
  assert.ok(data.pagination.totalResults > 0);
  assert.equal(data.selectedAssessors.length, 0);
});

test('basic search matches every displayed case attribute, including type', () => {
  const cases = [{
    caseRef: 'PLAN/987654',
    planTitle: 'Unique Borough Plan',
    planType: 'Minerals and waste plan',
    lpas: ['Unique Borough Council'],
    caseOfficer: 'Taylor Unique',
    status: 'Unique status'
  }];
  const path = '/projects/back-office/manage/search/v1';
  for (const q of ['987654', 'borough plan', 'MINERALS', 'borough council', 'taylor', 'unique status']) {
    const data = getSearchData({ query: { q }, session: { cases } }, path, { searchPlanType: true });
    assert.ok(data.plans.some(plan => plan.caseRef === 'PLAN/987654'), q);
  }
  const noMatch = getSearchData({ query: { q: 'no-such-case-987654' }, session: { cases } }, path, { searchPlanType: true });
  assert.equal(noMatch.pagination.totalResults, 0);
  const existingSearch = getSearchData({ query: { q: 'minerals' }, session: { cases } }, path);
  assert.equal(existingSearch.pagination.totalResults, 0);
});
