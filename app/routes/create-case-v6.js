const express = require('express');
const router = express.Router();
const { saveExaminationCaseState, restoreExaminationCaseState } = require('./projects/back-office/examination-case-state');
const { getPlanStatusClasses, PLAN_STATUS_CLASS_MAP } = require('./projects/back-office/plan-status-classes');
const { getSearchDemoPlan } = require('../views/projects/back-office/manage/search/filters/_search-data');

const createCaseDraftFields = [
  'caseOfficer', 'lpa', 'planTitle', 'planType', 'lpas', 'lpaRegions',
  'mainContact', 'contacts', 'secondaryLPAContacts', 'addAnotherContact',
  'noticeOfIntentionDate', 'gateway1Date', 'gateway2Date', 'gateway3Date', 'submissionDate'
];
const createCaseFormFields = [
  'caseOfficer', 'plan-title', 'plan-type', 'otherPlanType', 'lpa', 'region',
  'mainContactFullName', 'mainContactFirstName', 'mainContactLastName', 'mainContactEmail',
  'mainContactPhone', 'contactOrganisation', 'firstName', 'lastName', 'email', 'phone',
  'addAnotherContact', 'hasAdditionalLPA', 'mainContactSelection',
  ...['notice-of-intention-date', 'gateway-1-date', 'gateway-2-date', 'gateway-3-date', 'submission-date']
    .flatMap(prefix => ['day', 'month', 'year'].map(part => `${prefix}-${part}`))
];

function takeFields(source, fields) {
  const saved = {};
  for (const field of fields) {
    if (source[field] !== undefined) saved[field] = source[field];
    delete source[field];
  }
  return saved;
}

router.get('/projects/back-office/create-case/v6/cancel', (req, res, next) => {
  const previous = req.session.createCaseV6PreviousContext;
  takeFields(req.session, createCaseDraftFields);
  if (req.session.data) takeFields(req.session.data, createCaseFormFields);
  if (previous) {
    Object.assign(req.session, previous.session);
    if (req.session.data) Object.assign(req.session.data, previous.data);
  }
  delete req.session.createCaseV6PreviousContext;
  req.session.save(error => {
    if (error) return next(error);
    res.redirect('/projects/back-office/create-case/v6/index');
  });
});

// ...existing code...

const REGION_OPTIONS = [
  "East of England",
  "East Midlands",
  "London",
  "North East",
  "North West",
  "South East",
  "South West",
  "West Midlands",
  "Yorkshire and the Humber"
];

// Edit LPA region page
router.get('/projects/back-office/create-case/v6/LPA-region', (req, res) => {
  const isEdit = req.query.edit === 'true';
  const index = req.query.index ? parseInt(req.query.index, 10) : 0;
  const lpas = req.session.lpas || [];
  const lpa = lpas[index];
  const lpaRegions = req.session.lpaRegions || {};
  res.render('projects/back-office/create-case/v6/LPA-region', {
    region: lpaRegions[lpa] || '',
    regionOptions: REGION_OPTIONS,
    isEdit,
    lpa,
    index
  });
});

router.post('/projects/back-office/create-case/v6/LPA-region', (req, res) => {
  if (req.body.action === 'cancel') {
    return res.redirect('/projects/back-office/create-case/v6/check-answers');
  }
  const index = req.body.index ? parseInt(req.body.index, 10) : 0;
  const lpas = req.session.lpas || [];
  const lpa = lpas[index];
  if (!req.body.region) {
    return res.render('projects/back-office/create-case/v6/LPA-region', {
      region: '',
      regionOptions: REGION_OPTIONS,
      isEdit: req.body.isEdit === 'true',
      lpa,
      index,
      error: 'Select the region of the Local Planning Authority'
    });
  }
  if (!req.session.lpaRegions) req.session.lpaRegions = {};
  req.session.lpaRegions[lpa] = req.body.region;
  res.redirect('/projects/back-office/create-case/v6/check-answers');
});

// Start page
router.get('/projects/back-office/create-case/v6/index', (req, res) => {
  // Reinitialize if cases don't exist or are in old format (missing lpas field)
  const needsReinit = !req.session.cases || req.session.cases.length === 0 || (req.session.cases.length > 0 && !req.session.cases[0].lpas) || (req.session.cases.length > 0 && req.session.cases[0].status === 'Submitted');
  if (needsReinit) {
    req.session.cases = [
      {
        caseRef: 'PLAN-000001',
        planTitle: 'Central City Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Jane Smith',
        lpas: ['Birmingham City Council'],
        lpaRegions: {'Birmingham City Council': 'West Midlands'},
        mainContact: {name: 'David Wilson', email: 'd.wilson@birmingham.gov.uk', phone: '0121 303 1234', organisation: 'Birmingham City Council'},
        contacts: [{name: 'Emma Thompson', email: 'e.thompson@birmingham.gov.uk', phone: '0121 303 5678', organisation: 'Birmingham City Council'}],
        noticeOfIntentionDate: '1 March 2026',
        gateway1Date: '15 April 2026',
        gateway2Date: '20 June 2026',
        gateway3Date: '10 September 2026',
        submissionDate: '15 September 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-01-15').toISOString()
      },
      {
        caseRef: 'PLAN-000002',
        planTitle: 'North District Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'John Doe',
        lpas: ['Leeds City Council'],
        lpaRegions: {'Leeds City Council': 'Yorkshire and the Humber'},
        mainContact: {name: 'Sarah Brown', email: 's.brown@leeds.gov.uk', phone: '0113 222 4000', organisation: 'Leeds City Council'},
        contacts: [{name: 'Michael Clarke', email: 'm.clarke@leeds.gov.uk', phone: '0113 222 4001', organisation: 'Leeds City Council'}, {name: 'Lisa Wong', email: 'l.wong@leeds.gov.uk', phone: '0113 222 4002', organisation: 'Leeds City Council'}],
        noticeOfIntentionDate: '5 February 2026',
        gateway1Date: '20 March 2026',
        gateway2Date: '25 May 2026',
        gateway3Date: '15 August 2026',
        submissionDate: '20 August 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-01-20').toISOString()
      },
      {
        caseRef: 'PLAN-000003',
        planTitle: 'Southside Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Alex Johnson',
        lpas: ['Brighton and Hove City Council'],
        lpaRegions: {'Brighton and Hove City Council': 'South East'},
        mainContact: {name: 'Jennifer Lee', email: 'j.lee@brighton-hove.gov.uk', phone: '01273 292 000', organisation: 'Brighton and Hove City Council'},
        contacts: [{name: 'Robert Davis', email: 'r.davis@brighton-hove.gov.uk', phone: '01273 292 001', organisation: 'Brighton and Hove City Council'}],
        noticeOfIntentionDate: '10 January 2026',
        gateway1Date: '25 February 2026',
        gateway2Date: '30 April 2026',
        gateway3Date: '20 July 2026',
        submissionDate: '25 July 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-01-25').toISOString()
      },
      {
        caseRef: 'PLAN-000004',
        planTitle: 'West End Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Jane Smith',
        lpas: ['Manchester City Council'],
        lpaRegions: {'Manchester City Council': 'North West'},
        mainContact: {name: 'Patricia Martin', email: 'p.martin@manchester.gov.uk', phone: '0161 234 5000', organisation: 'Manchester City Council'},
        contacts: [{name: 'Kevin Foster', email: 'k.foster@manchester.gov.uk', phone: '0161 234 5001', organisation: 'Manchester City Council'}, {name: 'Amy Stewart', email: 'a.stewart@manchester.gov.uk', phone: '0161 234 5002', organisation: 'Manchester City Council'}, {name: 'James Murray', email: 'j.murray@manchester.gov.uk', phone: '0161 234 5003', organisation: 'Manchester City Council'}],
        noticeOfIntentionDate: '15 December 2026',
        gateway1Date: '28 January 2026',
        gateway2Date: '5 April 2026',
        gateway3Date: '25 June 2026',
        submissionDate: '30 June 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-02-01').toISOString()
      },
      {
        caseRef: 'PLAN-000005',
        planTitle: 'East Borough Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Michael Brown',
        lpas: ['Norwich City Council'],
        lpaRegions: {'Norwich City Council': 'East of England'},
        mainContact: {name: 'Catherine Bennett', email: 'c.bennett@norwich.gov.uk', phone: '01603 212 000', organisation: 'Norwich City Council'},
        contacts: [{name: 'George Wright', email: 'g.wright@norwich.gov.uk', phone: '01603 212 001', organisation: 'Norwich City Council'}],
        noticeOfIntentionDate: '20 February 2026',
        gateway1Date: '10 April 2026',
        gateway2Date: '15 June 2026',
        gateway3Date: '5 September 2026',
        submissionDate: '10 September 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-02-10').toISOString()
      },
      {
        caseRef: 'PLAN-000006',
        planTitle: 'Riverside Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Sophie Green',
        lpas: ['Nottingham City Council'],
        lpaRegions: {'Nottingham City Council': 'East Midlands'},
        mainContact: {name: 'Victoria Harris', email: 'v.harris@nottingham.gov.uk', phone: '0115 876 5000', organisation: 'Nottingham City Council'},
        contacts: [{name: 'Edward Roberts', email: 'e.roberts@nottingham.gov.uk', phone: '0115 876 5001', organisation: 'Nottingham City Council'}, {name: 'Susan Taylor', email: 's.taylor@nottingham.gov.uk', phone: '0115 876 5002', organisation: 'Nottingham City Council'}],
        noticeOfIntentionDate: '25 January 2026',
        gateway1Date: '12 March 2026',
        gateway2Date: '18 May 2026',
        gateway3Date: '8 August 2026',
        submissionDate: '13 August 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-02-15').toISOString()
      },
      {
        caseRef: 'PLAN-000007',
        planTitle: 'Hilltop Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Chris White',
        lpas: ['Coventry City Council'],
        lpaRegions: {'Coventry City Council': 'West Midlands'},
        mainContact: {name: 'Margaret Wilson', email: 'm.wilson@coventry.gov.uk', phone: '024 7683 3333', organisation: 'Coventry City Council'},
        contacts: [{name: 'Peter Johnson', email: 'p.johnson@coventry.gov.uk', phone: '024 7683 3334', organisation: 'Coventry City Council'}],
        noticeOfIntentionDate: '8 March 2026',
        gateway1Date: '22 April 2026',
        gateway2Date: '28 June 2026',
        gateway3Date: '18 September 2026',
        submissionDate: '23 September 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-02-20').toISOString()
      },
      {
        caseRef: 'PLAN-000008',
        planTitle: 'Market Town Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Rachel Black',
        lpas: ['Bristol City Council'],
        lpaRegions: {'Bristol City Council': 'South West'},
        mainContact: {name: 'Elizabeth Moore', email: 'e.moore@bristol.gov.uk', phone: '0117 922 2000', organisation: 'Bristol City Council'},
        contacts: [{name: 'Richard Turner', email: 'r.turner@bristol.gov.uk', phone: '0117 922 2001', organisation: 'Bristol City Council'}, {name: 'Margaret Phillips', email: 'm.phillips@bristol.gov.uk', phone: '0117 922 2002', organisation: 'Bristol City Council'}],
        noticeOfIntentionDate: '12 February 2026',
        gateway1Date: '28 March 2026',
        gateway2Date: '2 June 2026',
        gateway3Date: '22 August 2026',
        submissionDate: '27 August 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-02-25').toISOString()
      },
      {
        caseRef: 'PLAN-000009',
        planTitle: 'Greenfield Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Tom Harris',
        lpas: ['York City Council'],
        lpaRegions: {'York City Council': 'Yorkshire and the Humber'},
        mainContact: {name: 'Julia Anderson', email: 'j.anderson@york.gov.uk', phone: '01904 613 000', organisation: 'York City Council'},
        contacts: [{name: 'William Jackson', email: 'w.jackson@york.gov.uk', phone: '01904 613 001', organisation: 'York City Council'}],
        noticeOfIntentionDate: '18 March 2026',
        gateway1Date: '5 May 2026',
        gateway2Date: '10 July 2026',
        gateway3Date: '30 September 2026',
        submissionDate: '5 October 2026',
        status: 'Awaiting Gateway 2',
        createdDate: new Date('2024-03-01').toISOString()
      },
      {
        caseRef: 'PLAN-000010',
        planTitle: 'Seaside Local Plan',
        planType: 'Local Plan',
        caseOfficer: 'Anna Lee',
        lpas: ['Southampton City Council'],
        lpaRegions: {'Southampton City Council': 'South East'},
        mainContact: {name: 'Dorothy Garcia', email: 'd.garcia@southampton.gov.uk', phone: '023 8083 3000', organisation: 'Southampton City Council'},
        contacts: [{name: 'Frank Miller', email: 'f.miller@southampton.gov.uk', phone: '023 8083 3001', organisation: 'Southampton City Council'}, {name: 'Helen Davis', email: 'h.davis@southampton.gov.uk', phone: '023 8083 3002', organisation: 'Southampton City Council'}, {name: 'Thomas Brown', email: 't.brown@southampton.gov.uk', phone: '023 8083 3003', organisation: 'Southampton City Council'}],
        noticeOfIntentionDate: '22 January 2026',
        gateway1Date: '8 March 2026',
        gateway2Date: '12 May 2026',
        gateway3Date: '2 June 2026',
        submissionDate: '7 August 2026',
        statusStrategy: 'fixed',
        status: 'Gateway 2 Validation',
        createdDate: new Date('2024-03-05').toISOString()
      }
    ];
  }

  if (needsReinit || req.session.allCasesV4DemoDataVersion !== 3) {
    const examples = [
      ['Central City Local Plan', 'QA'],
      ['North District Local Plan', 'GW3 pending'],
      ['Southside Local Plan', 'Plan adopted'],
      ['West End Local Plan', 'GW2 received'],
      ['East Borough Local Plan', 'Paused'],
      ['Riverside Local Plan', 'Submission received'],
      ['Hilltop Local Plan', 'GW3 received'],
      ['Market Town Local Plan', 'Exam in progress'],
      ['Greenfield Local Plan', 'GW2 workshop confirmed'],
      ['Seaside Local Plan', 'Fact check'],
      ['Meadow Vale Local Plan', 'Awaiting signed SLA'],
      ['Harbour District Local Plan', 'Report issued'],
      ['Oakwood Local Plan', 'GW3 received'],
      ['Lakeside Local Plan', 'Withdrawn'],
      ['Highland Local Plan', 'GW2 pending'],
      ['Coastal District Local Plan', 'Exam pending'],
      ['New Town Local Plan', 'Submission pending']
    ];
    const previousStatuses = [
      'Awaiting signed SLA', 'GW2 pending', 'GW2 received', 'GW2 workshop confirmed',
      'GW3 pending', 'GW3 received', 'Exam pending', 'Submission pending',
      'Submission received', 'Exam in progress', 'QA', 'Fact check',
      'Report issued', 'Plan adopted', 'Paused', 'Withdrawn', 'Ready to start'
    ];
    const legacyStatuses = new Set(['Awaiting Gateway 2', 'Gateway 2 Validation']);
    examples.forEach(([planTitle, status], index) => {
      const caseRef = `PLAN-${String(index + 1).padStart(6, '0')}`;
      const example = req.session.cases.find((item) => item.planTitle === planTitle && (index >= 10 || item.caseRef === caseRef || item.caseRef === caseRef.replace('-', '/')));
      if (example && (legacyStatuses.has(example.status) || example.status === 'Ready to start'
        || (req.session.allCasesV4DemoDataVersion === 1 && example.status === previousStatuses[index]))) {
        example.status = status;
      }
    });

    let nextCaseNumber = Math.max(...req.session.cases.map((item) => Number(item.caseRef.split(/[-/]/)[1]) || 0)) + 1;
    const template = req.session.cases[0];
    examples.forEach(([planTitle, status]) => {
      if (req.session.cases.some((item) => item.status === status)) return;
      req.session.cases.push({
        ...template,
        caseRef: `PLAN-${String(nextCaseNumber++).padStart(6, '0')}`,
        planTitle,
        status,
        statusStrategy: 'fixed',
        createdDate: new Date().toISOString()
      });
    });
    req.session.allCasesV4DemoDataVersion = 3;
  }

  res.render('projects/back-office/create-case/v6/index', {
    cases: req.session.cases.slice().reverse()
  });
});

// Load case - populates session with case data and redirects to manage
router.get('/projects/back-office/create-case/v6/load-case', (req, res) => {
  const { caseRef } = req.query;
  
  const sessionCases = Array.isArray(req.session.cases) ? req.session.cases : [];
  const caseToLoad = sessionCases.find(c => c.caseRef === caseRef) || getSearchDemoPlan(caseRef, sessionCases);
  
  if (!caseToLoad) {
    return res.redirect('/projects/back-office/create-case/v6/index');
  }
  
  saveExaminationCaseState(req.session);

  // Clear all manage-specific fields first
  // This ensures data from previous cases doesn't contaminate the new case
  delete req.session.gateway2AssessorName;
  delete req.session.gateway2PlanStatus;
  delete req.session.gateway2Grade;
  delete req.session.gateway2ActualDate;
  delete req.session.gateway2ValidDate;
  delete req.session.gateway2WorkshopDate;
  delete req.session.gateway2WorkshopVenue;
  delete req.session.gateway2AssessorAppointmentDate;
  delete req.session.gateway2ReportIssuedDate;
  delete req.session.gateway2ReportPublishedDate;
  delete req.session.gateway3AssessorName;
  delete req.session.gateway3PoContact;
  delete req.session.examinationPoContact;
  delete req.session.examinationWebsite;
  delete req.session.examiningInspector1Name;
  delete req.session.examiningInspector2Name;
  delete req.session.examiningInspector3Name;
  delete req.session.qaInspector1Name;
  delete req.session.qaInspector2Name;
  delete req.session.qaInspector3Name;
  delete req.session.examinationEstimatedDate;
  delete req.session.examinationActualDate;
  delete req.session.examiningInspectorAppointmentDate;
  delete req.session.hearingVenue;
  delete req.session.hearingStartDate;
  delete req.session.hearingCloseDate;
  delete req.session.furtherHearingDates;
  delete req.session.letterSentToMhclgDate;
  delete req.session.letterIssueDate;
  delete req.session.qaDate;
  delete req.session.qaReportSentDate;
  delete req.session.qaPanelResponseDate;
  delete req.session.factCheckReceivedDate;
  delete req.session.factCheckDueDate;
  delete req.session.factCheckActualDate;
  delete req.session.factCheckReceivedFromLpaDate;
  delete req.session.finalReportIssueDate;
  delete req.session.planPauseDate;
  delete req.session.planPauseEndDate;
  delete req.session.withdrawnDate;
  delete req.session.planSoundness;
  delete req.session.soundUnsoundDate;
  delete req.session.adoptionDate;
  delete req.session.approvedForCilDate;
  delete req.session.gateway1ActualDate;
  delete req.session.gateway1SlaSentDate;
  delete req.session.gateway1SlaReceivedDate;
  delete req.session.gateway1DsaCheck;
  
  // Populate the session with the case data
  req.session.currentCaseRef = caseRef;
  req.session.planTitle = caseToLoad.planTitle || '';
  req.session.planType = caseToLoad.planType || '';
  req.session.caseOfficer = caseToLoad.caseOfficer || '';
  req.session.lpas = caseToLoad.lpas || [];
  req.session.lpaRegions = caseToLoad.lpaRegions || {};
  req.session.mainContact = caseToLoad.mainContact || null;
  req.session.contacts = caseToLoad.contacts || [];
  req.session.noticeOfIntentionDate = caseToLoad.noticeOfIntentionDate || '';
  // Map gateway dates - create-case-v2 stores as gateway1Date, manage pages expect gateway1EstimatedDate
  req.session.gateway1EstimatedDate = caseToLoad.gateway1Date || '';
  req.session.gateway2EstimatedDate = caseToLoad.gateway2Date || '';
  req.session.gateway3EstimatedDate = caseToLoad.gateway3Date || '';
  req.session.submissionDate = caseToLoad.submissionDate || '';
  req.session.planStatus = caseToLoad.status || 'Submitted';
  caseToLoad.status = req.session.planStatus;
  if (!req.session.data) req.session.data = {};
  req.session.data.planStatus = req.session.planStatus;
  req.session.data.planStatusClasses = getPlanStatusClasses(req.session.planStatus);
  req.session.data.planStatusClassMap = PLAN_STATUS_CLASS_MAP;
  // Populate examination estimated date from gateway3 - stored in D MMMM YYYY format (GOV.UK standard)
  const gateway3Date = caseToLoad.gateway3Date || '';
  req.session.examinationEstimatedDate = (gateway3Date && gateway3Date !== '') ? gateway3Date : '';
  restoreExaminationCaseState(req.session, caseToLoad);
  
  // Redirect to the active manage overview route
  res.redirect('/projects/back-office/manage/overview/v2/index');
});

// Case officer
router.get('/projects/back-office/create-case/v6/0-case-officer-name', (req, res) => {
  const isEdit = req.query.edit === 'true';
  if (!isEdit) delete req.session.createCaseV6MainContactVariant;
  if (!isEdit && !req.session.createCaseV6PreviousContext) {
    req.session.createCaseV6PreviousContext = {
      session: takeFields(req.session, createCaseDraftFields),
      data: req.session.data ? takeFields(req.session.data, createCaseFormFields) : {}
    };
  }
  res.render('projects/back-office/create-case/v6/0-case-officer-name', {
    caseOfficer: req.session.caseOfficer,
    lpa: req.session.lpa,
    isEdit: isEdit
  });
});

router.post('/projects/back-office/create-case/v6/0-case-officer-name', (req, res) => {
  if (!req.body.caseOfficer) {
    return res.render('projects/back-office/create-case/v6/0-case-officer-name', {
      error: 'Select a case officer',
      caseOfficer: req.body.caseOfficer || req.session.caseOfficer,
      lpa: req.session.lpa,
      isEdit: req.body.isEdit === 'true'
    });
  }
  const isEdit = req.body.isEdit === 'true';
  req.session.caseOfficer = req.body.caseOfficer;
  req.session.lpa = req.body.lpa;
  
  if (isEdit) {
    res.redirect('/projects/back-office/create-case/v6/check-answers');
  } else {
    res.redirect('/projects/back-office/create-case/v6/1-plan-title');
  }
});

// Plan title page
router.get('/projects/back-office/create-case/v6/1-plan-title', (req, res) => {
  const isEdit = req.query.edit === 'true';
  res.render('projects/back-office/create-case/v6/1-plan-title', {
    planTitle: req.session.planTitle,
    isEdit: isEdit
  });
});

router.post('/projects/back-office/create-case/v6/1-plan-title', (req, res) => {
  if (!req.body['plan-title']) {
    return res.render('projects/back-office/create-case/v6/1-plan-title', {
      error: 'Enter a plan title',
      planTitle: req.session.planTitle,
      isEdit: req.body.isEdit === 'true'
    });
  }
  const isEdit = req.body.isEdit === 'true';
  req.session.planTitle = req.body['plan-title'];
  
  if (isEdit) {
    res.redirect('/projects/back-office/create-case/v6/check-answers');
  } else {
    res.redirect('/projects/back-office/create-case/v6/2-plan-type');
  }
});

// Plan type page
router.get('/projects/back-office/create-case/v6/2-plan-type', (req, res) => {
  const isEdit = req.query.edit === 'true';
  res.render('projects/back-office/create-case/v6/2-plan-type', {
    planType: req.session.planType,
    isEdit: isEdit
  });
});

router.post('/projects/back-office/create-case/v6/2-plan-type', (req, res) => {
  if (!req.body['plan-type']) {
    return res.render('projects/back-office/create-case/v6/2-plan-type', {
      error: 'Select a plan type',
      planType: req.body['plan-type'] || req.session.planType,
      isEdit: req.body.isEdit === 'true'
    });
  }
  const isEdit = req.body.isEdit === 'true';
  req.session.planType = req.body['plan-type'];
  
  if (isEdit) {
    res.redirect('/projects/back-office/create-case/v6/check-answers');
  } else {
    res.redirect('/projects/back-office/create-case/v6/check-lpa');
  }
});

// Select LPA page
router.get('/projects/back-office/create-case/v6/3-select-LPA', (req, res) => {
  const path = require('path');
  const fs = require('fs');
  const lpaListPath = path.join(__dirname, '../data/lpa-list.json');
  let lpaList = [];
  try {
    lpaList = JSON.parse(fs.readFileSync(lpaListPath, 'utf8'));
  } catch (e) {
    lpaList = [];
  }
  const isEdit = req.query.edit === 'true';
  const index = req.query.index ? parseInt(req.query.index, 10) : 0;
  const returnUrl = req.query.returnUrl || (isEdit
    ? '/projects/back-office/create-case/v6/check-answers'
    : '/projects/back-office/create-case/v6/check-lpa');
  let selectedLPA = undefined;
  if (req.session.lpas && req.session.lpas.length > index) {
    selectedLPA = req.session.lpas[index];
  }
  res.render('projects/back-office/create-case/v6/3-select-LPA', {
    lpaList,
    selectedLPA,
    isEdit,
    index,
    returnUrl
  });
});

router.post('/projects/back-office/create-case/v6/3-select-LPA', (req, res) => {
  const index = req.body.index ? parseInt(req.body.index, 10) : 0;

  if (!req.body.lpa) {
    const path = require('path');
    const fs = require('fs');
    const lpaListPath = path.join(__dirname, '../data/lpa-list.json');
    let lpaList = [];
    try {
      lpaList = JSON.parse(fs.readFileSync(lpaListPath, 'utf8'));
    } catch (e) {
      lpaList = [];
    }

    return res.render('projects/back-office/create-case/v6/3-select-LPA', {
      lpaList,
      selectedLPA: '',
      isEdit: req.body.isEdit === 'true',
      index,
      returnUrl: req.body.returnUrl,
      error: 'You need to add a planning authority'
    });
  }

  if (!req.session.lpas) req.session.lpas = [];
  req.session.lpas[index] = req.body.lpa;

  // Load the LPA to region mapping
  const path = require('path');
  const fs = require('fs');
  const mappingPath = path.join(__dirname, '../data/lpa-to-region-simple.json');
  let lpaToRegion = {};
  try {
    lpaToRegion = JSON.parse(fs.readFileSync(mappingPath, 'utf8'));
  } catch (e) {
    lpaToRegion = {};
  }
  if (!req.session.lpaRegions) req.session.lpaRegions = {};
  req.session.lpaRegions[req.body.lpa] = lpaToRegion[req.body.lpa] || '';

  const returnUrl = req.body.returnUrl || (req.body.isEdit === 'true'
    ? '/projects/back-office/create-case/v6/check-answers'
    : '/projects/back-office/create-case/v6/check-lpa');
  req.session.save(() => res.redirect(returnUrl));
});

// Check LPA list and add another when needed
router.get('/projects/back-office/create-case/v6/check-lpa', (req, res) => {
  const notificationMessage = req.session.createCaseV6LpaNotification || '';
  delete req.session.createCaseV6LpaNotification;
  res.render('projects/back-office/create-case/v6/check-lpa', {
    lpas: req.session.lpas || [],
    notificationMessage,
    fromCheckAnswers: req.query.from === 'check-answers'
  });
});

router.get('/projects/back-office/create-case/v6/remove-LPA', (req, res) => {
  const fromCheckAnswers = req.query.from === 'check-answers';
  const listUrl = `/projects/back-office/create-case/v6/check-lpa${fromCheckAnswers ? '?from=check-answers' : ''}`;
  const index = Number.parseInt(req.query.index, 10);
  const lpas = Array.isArray(req.session.lpas) ? req.session.lpas : [];
  if (!Number.isInteger(index) || index < 0 || index >= lpas.length || lpas.length < 2) {
    return res.redirect(listUrl);
  }

  res.render('projects/back-office/create-case/v6/remove-LPA-confirm', {
    lpa: lpas[index],
    index,
    fromCheckAnswers
  });
});

router.post('/projects/back-office/create-case/v6/remove-LPA', (req, res) => {
  const fromCheckAnswers = req.body.from === 'check-answers';
  const listUrl = `/projects/back-office/create-case/v6/check-lpa${fromCheckAnswers ? '?from=check-answers' : ''}`;
  const index = Number.parseInt(req.body.index, 10);
  const lpas = Array.isArray(req.session.lpas) ? req.session.lpas : [];
  if (!Number.isInteger(index) || index < 0 || index >= lpas.length || lpas.length < 2) {
    return res.redirect(listUrl);
  }

  const [removedLpa] = lpas.splice(index, 1);
  req.session.lpas = lpas;
  if (req.session.lpaRegions) delete req.session.lpaRegions[removedLpa];
  req.session.createCaseV6LpaNotification = `${removedLpa} was removed from this plan.`;
  req.session.save(() => res.redirect(listUrl));
});

router.post('/projects/back-office/create-case/v6/check-lpa', (req, res) => {
  const lpas = req.session.lpas || [];
  const fromCheckAnswers = req.body.from === 'check-answers';
  if (!lpas.length) {
    return res.status(400).render('projects/back-office/create-case/v6/check-lpa', {
      lpas,
      fromCheckAnswers,
      error: 'Add at least 1 planning authority'
    });
  }
  res.redirect(`/projects/back-office/create-case/v6/${fromCheckAnswers ? 'check-answers' : 'check-contact-details'}`);
});

// Backward-compatible alias for the previous yes/no step
router.get('/projects/back-office/create-case/v6/add-additional-lpa', (req, res) => {
  res.redirect('/projects/back-office/create-case/v6/check-lpa');
});

router.post('/projects/back-office/create-case/v6/add-additional-lpa', (req, res) => {
  res.redirect('/projects/back-office/create-case/v6/check-lpa');
});

// Additional LPA page
router.get('/projects/back-office/create-case/v6/additional-LPA', (req, res) => {
  const path = require('path');
  const fs = require('fs');
  const lpaListPath = path.join(__dirname, '../data/lpa-list.json');
  let lpaList = [];
  try {
    lpaList = JSON.parse(fs.readFileSync(lpaListPath, 'utf8'));
  } catch (e) {
    lpaList = [];
  }
  res.render('projects/back-office/create-case/v6/additional-LPA', { lpaList, fromCheckAnswers: req.query.from === 'check-answers' });
});

router.post('/projects/back-office/create-case/v6/additional-LPA', (req, res) => {
  const fromCheckAnswers = req.body.from === 'check-answers';
  if (!req.body.lpa) {
    const path = require('path');
    const fs = require('fs');
    const lpaListPath = path.join(__dirname, '../data/lpa-list.json');
    let lpaList = [];
    try {
      lpaList = JSON.parse(fs.readFileSync(lpaListPath, 'utf8'));
    } catch (e) {
      lpaList = [];
    }

    return res.render('projects/back-office/create-case/v6/additional-LPA', {
      lpaList,
      fromCheckAnswers,
      selectedLPA: '',
      error: 'Select a planning authority'
    });
  }

  if (!req.session.lpas) req.session.lpas = [];
  req.session.lpas.push(req.body.lpa);
  req.session.save(() => res.redirect(`/projects/back-office/create-case/v6/check-lpa${fromCheckAnswers ? '?from=check-answers' : ''}`));
});

// Main contact page (single GET route, uses mainContact)
router.get('/projects/back-office/create-case/v6/main-contact', (req, res) => {
  const isEdit = req.query.edit === 'true';
  const mainContact = req.session.mainContact || {};
  res.render('projects/back-office/create-case/v6/main-contact', {
    lpas: req.session.lpas || [],
    mainContact: {
      ...mainContact,
      fullName: mainContact.fullName || [mainContact.firstName, mainContact.lastName].filter(Boolean).join(' ')
    },
    isEdit: isEdit,
    from: req.query.from || '',
    returnTo: req.query.returnTo === 'check-answers' ? 'check-answers' : ''
  });
});

router.post('/projects/back-office/create-case/v6/main-contact', (req, res) => {
  const isEdit = req.body.isEdit === 'true';
  const from = req.body.from || req.query.from || '';
  const returnTo = req.body.returnTo === 'check-answers' ? 'check-answers' : '';
  const fullName = (req.body.mainContactFullName || '').trim();
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const mainContact = {
    firstName: req.body.mainContactFirstName || nameParts[0] || '',
    lastName: req.body.mainContactLastName || nameParts.slice(1).join(' '),
    fullName,
    email: req.body.mainContactEmail || '',
    phone: req.body.mainContactPhone || '',
    organisation: req.body.contactOrganisation || ''
  };
  const errors = {};
  const errorList = [];

  if (!fullName && !mainContact.firstName) {
    errors.fullName = 'Enter a full name';
    errorList.push({ text: errors.fullName, href: '#main-contact-full-name' });
  }
  if (!mainContact.email) {
    errors.email = 'Enter a valid email address';
    errorList.push({ text: errors.email, href: '#main-contact-email' });
  }
  if ((req.session.lpas || []).length > 1 && !mainContact.organisation) {
    errors.organisation = 'Select a planning authority';
    errorList.push({ text: errors.organisation, href: '#contact-organisation' });
  }

  if (errorList.length > 0) {
    return res.render('projects/back-office/create-case/v6/main-contact', {
      lpas: req.session.lpas || [],
      mainContact,
      isEdit,
      from,
      returnTo,
      selectedOrganisation: mainContact.organisation,
      errors,
      errorList
    });
  }
  
  req.session.mainContact = mainContact;
  
  if (isEdit) {
    const fromPage = from || 'check-answers';
    if (fromPage === 'check-contact-details') {
      res.redirect(`/projects/back-office/create-case/v6/check-contact-details${returnTo ? '?from=check-answers' : ''}`);
    } else {
      res.redirect('/projects/back-office/create-case/v6/check-answers');
    }
  } else {
    res.redirect('/projects/back-office/create-case/v6/check-contact-details');
  }
});

// Remove main contact
router.post('/projects/back-office/create-case/v6/remove-main-contact', (req, res) => {
  req.session.mainContact = null;
  res.redirect('/projects/back-office/create-case/v6/main-contact');
});

// Remove additional contact
router.post('/projects/back-office/create-case/v6/remove-contact', (req, res) => {
  const idx = parseInt(req.body.index, 10);
  if (Array.isArray(req.session.contacts)) {
    req.session.contacts.splice(idx, 1);
  }
  res.redirect('/projects/back-office/create-case/v6/check-contact-details');
});
function contactDetailsData(req) {
  const contacts = req.session.contacts || [];
  const contactCount = (req.session.mainContact ? 1 : 0)
    + contacts.filter(contact => contact && (contact.firstName || contact.lastName || contact.email)).length;
  return {
    mainContact: req.session.mainContact,
    contacts,
    addAnotherContact: req.session.addAnotherContact,
    contactCount,
    showMainContact: req.session.createCaseV6MainContactVariant === true
  };
}

function selectContactVariant(req) {
  if (req.query['contact-version'] === 'main') req.session.createCaseV6MainContactVariant = true;
  if (req.query['contact-version'] === 'standard') delete req.session.createCaseV6MainContactVariant;
}

// Check contact details page
router.get('/projects/back-office/create-case/v6/check-contact-details', (req, res) => {
  selectContactVariant(req);
  if (!req.session.mainContact && Array.isArray(req.session.contacts)) {
    const firstContact = req.session.contacts.findIndex(contact => contact && (contact.firstName || contact.lastName || contact.email));
    if (firstContact !== -1) {
      req.session.mainContact = req.session.contacts.splice(firstContact, 1)[0];
    }
  }
  const notificationMessage = req.session.createCaseV6ContactNotification || '';
  delete req.session.createCaseV6ContactNotification;
  res.render('projects/back-office/create-case/v6/check-contact-details', {
    ...contactDetailsData(req),
    notificationMessage,
    fromCheckAnswers: req.query.from === 'check-answers'
  });
});

router.post('/projects/back-office/create-case/v6/check-contact-details', (req, res) => {
  const fromCheckAnswers = req.body.from === 'check-answers';
  const addAnotherContact = req.body.addAnotherContact;
  if (addAnotherContact === 'yes') {
    req.session.addAnotherContact = addAnotherContact;
    return res.redirect('/projects/back-office/create-case/v6/additional-contact?from=check-contact-details');
  }
  const details = contactDetailsData(req);
  if (!details.contactCount) {
    return res.status(400).render('projects/back-office/create-case/v6/check-contact-details', {
      ...details,
      fromCheckAnswers,
      error: 'Add at least 1 contact'
    });
  }
  res.redirect(`/projects/back-office/create-case/v6/${fromCheckAnswers ? 'check-answers' : 'enter-key-dates'}`);
});

// Add another contact page
router.get('/projects/back-office/create-case/v6/add-another-contact', (req, res) => {
  res.redirect('/projects/back-office/create-case/v6/check-contact-details');
});

router.post('/projects/back-office/create-case/v6/add-another-contact', (req, res) => {
  res.redirect('/projects/back-office/create-case/v6/check-contact-details');
});

// Additional contact add/edit
router.get('/projects/back-office/create-case/v6/additional-contact', (req, res) => {
  let contact = {};
  let editIndex = req.query.edit;
  let fromCheckAnswers = req.query.from === 'check-answers';
  
  if (
    typeof editIndex !== 'undefined' &&
    req.session.contacts &&
    Array.isArray(req.session.contacts) &&
    !isNaN(Number(editIndex)) &&
    req.session.contacts[Number(editIndex)]
  ) {
    editIndex = Number(editIndex);
    contact = req.session.contacts[editIndex];
  } else {
    if (req.session.lpas && req.session.lpas.length === 1) {
      contact.organisation = req.session.lpas[0];
    }
    editIndex = '';
  }
  res.render('projects/back-office/create-case/v6/additional-contact', {
    lpas: req.session.lpas || [],
    contact,
    editIndex,
    fromCheckAnswers,
    from: req.query.from || '',
    returnTo: req.query.returnTo === 'check-answers' ? 'check-answers' : ''
  });
});

router.post('/projects/back-office/create-case/v6/additional-contact', (req, res) => {
  if (!req.session.contacts) req.session.contacts = [];
  const fromCheckAnswers = req.body.fromCheckAnswers === 'true';
  const fromCheckContactDetails = req.query.from === 'check-contact-details' || req.body.from === 'check-contact-details';
  const from = req.body.from || req.query.from || '';
  const returnTo = req.body.returnTo === 'check-answers' ? 'check-answers' : '';
  const contactDetailsUrl = `/projects/back-office/create-case/v6/check-contact-details${returnTo ? '?from=check-answers' : ''}`;

  const contact = {
    firstName: req.body.firstName || '',
    lastName: req.body.lastName || '',
    email: req.body.email || '',
    phone: req.body.phone || '',
    organisation: req.body.contactOrganisation || ''
  };
  const errors = {};
  const errorList = [];

  if (!contact.firstName) {
    errors.firstName = 'Enter a first name';
    errorList.push({ text: errors.firstName, href: '#additional-contact-first-name' });
  }
  if (!contact.lastName) {
    errors.lastName = 'Enter a last name';
    errorList.push({ text: errors.lastName, href: '#additional-contact-last-name' });
  }
  if (!contact.email) {
    errors.email = 'Enter an email address';
    errorList.push({ text: errors.email, href: '#additional-contact-email' });
  }
  if ((req.session.lpas || []).length > 1 && !contact.organisation) {
    errors.organisation = 'Select a planning authority';
    errorList.push({ text: errors.organisation, href: '#contact-organisation' });
  }

  if (errorList.length > 0) {
    return res.render('projects/back-office/create-case/v6/additional-contact', {
      lpas: req.session.lpas || [],
      contact,
      editIndex: req.body.editIndex !== undefined ? req.body.editIndex : '',
      fromCheckAnswers,
      from,
      returnTo,
      selectedOrganisation: contact.organisation,
      errors,
      errorList
    });
  }
  
  if (req.body.editIndex !== undefined && req.body.editIndex !== '') {
    // Editing an existing contact
    req.session.contacts[req.body.editIndex] = {
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
      phone: req.body.phone,
      organisation: req.body.contactOrganisation
    };
    
    if (fromCheckContactDetails) {
      return res.redirect(contactDetailsUrl);
    } else {
      return res.redirect('/projects/back-office/create-case/v6/check-answers');
    }
  } else {
    // Adding a new contact
    req.session.contacts.push({
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
      phone: req.body.phone,
      organisation: req.body.contactOrganisation
    });
    
    if (fromCheckAnswers || fromCheckContactDetails) {
      if (fromCheckContactDetails) {
        return res.redirect(contactDetailsUrl);
      } else {
        return res.redirect('/projects/back-office/create-case/v6/check-answers');
      }
    } else {
      return res.redirect('/projects/back-office/create-case/v6/add-another-contact');
    }
  }
});

router.get('/projects/back-office/create-case/v6/remove-contact-details-page', (req, res) => {
  const editIndex = req.query.edit;
  const type = req.query.type;
  let contact = null;
  let isMain = false;

  if (type === 'main') {
    contact = req.session.mainContact;
    isMain = true;
  } else if (
    typeof editIndex !== 'undefined' &&
    req.session.contacts &&
    Array.isArray(req.session.contacts) &&
    !isNaN(Number(editIndex)) &&
    req.session.contacts[Number(editIndex)]
  ) {
    contact = req.session.contacts[Number(editIndex)];
  }

  res.render('projects/back-office/create-case/v6/remove-contact-details', {
    contact,
    editIndex,
    isMain,
    showMainContact: req.session.createCaseV6MainContactVariant === true,
    returnTo: req.query.returnTo === 'check-answers' ? 'check-answers' : ''
  });
});

router.post('/projects/back-office/create-case/v6/remove-contact-details-page', (req, res) => {
  const editIndex = req.body.editIndex;
  const isMain = req.body.isMain === 'true';
  let removed = false;

  if (isMain && req.session.mainContact) {
    req.session.mainContact = undefined;
    removed = true;
  } else if (!isMain &&
    typeof editIndex === 'string' &&
    /^\d+$/.test(editIndex) &&
    Array.isArray(req.session.contacts) &&
    Number(editIndex) < req.session.contacts.length
  ) {
    req.session.contacts.splice(Number(editIndex), 1);
    removed = true;
  }

  if (removed) req.session.createCaseV6ContactNotification = 'Contact removed';
  res.redirect(`/projects/back-office/create-case/v6/check-contact-details${req.body.returnTo === 'check-answers' ? '?from=check-answers' : ''}`);
});

const keyDateFields = [
  ['noticeOfIntentionDate', 'notice-of-intention-date'],
  ['gateway1Date', 'gateway-1-date'],
  ['gateway2Date', 'gateway-2-date'],
  ['gateway3Date', 'gateway-3-date'],
  ['submissionDate', 'submission-date']
];
const keyDateMonths = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Enter key dates page
router.get('/projects/back-office/create-case/v6/enter-key-dates', (req, res) => {
  const isEdit = req.query.edit === 'true';
  const dateParts = {};
  for (const [field] of keyDateFields) {
    const stored = req.session[field] || '';
    const parts = stored.includes('/') ? stored.split('/') : stored.split(' ');
    const monthIndex = keyDateMonths.indexOf(parts[1]);
    dateParts[field] = [parts[0] || '', monthIndex > 0 ? String(monthIndex) : (parts[1] || ''), parts[2] || ''];
  }
  res.render('projects/back-office/create-case/v6/enter-key-dates', {
    mainContact: req.session.mainContact,
    contacts: req.session.contacts || [],
    noticeOfIntentionDate: req.session.noticeOfIntentionDate,
    gateway1Date: req.session.gateway1Date,
    gateway2Date: req.session.gateway2Date,
    gateway3Date: req.session.gateway3Date,
    submissionDate: req.session.submissionDate,
    dateParts,
    isEdit: isEdit
  });
});

router.post('/projects/back-office/create-case/v6/enter-key-dates', (req, res) => {
  const isEdit = req.body.isEdit === 'true';
  // Helper to format date as D MMMM YYYY (GOV.UK standard)
  const formatDate = (day, month, year) => {
    if (!day || !month || !year) return '';
    const monthName = keyDateMonths[parseInt(month, 10)] || month;
    return `${parseInt(day, 10)} ${monthName} ${year}`;
  };

  const errors = {};
  const errorList = [];
  const dateParts = {};

  keyDateFields.forEach(([field, prefix]) => {
    const day = req.body[`${prefix}-day`] || '';
    const month = req.body[`${prefix}-month`] || '';
    const year = req.body[`${prefix}-year`] || '';
    const hasValue = day || month || year;
    dateParts[field] = [day, month, year];

    if (!hasValue && field === 'noticeOfIntentionDate') {
      errors[field] = 'Enter a date';
    } else if (hasValue) {
      const date = new Date(Number(year), Number(month) - 1, Number(day));
      const validDate = /^\d{1,2}$/.test(day) && /^\d{1,2}$/.test(month) && /^\d{4}$/.test(year)
        && Number(month) >= 1 && Number(month) <= 12
        && Number(day) >= 1 && Number(day) <= 31
        && date.getFullYear() === Number(year)
        && date.getMonth() === Number(month) - 1
        && date.getDate() === Number(day);

      if (!validDate) {
        errors[field] = 'Enter a valid date';
      }
    }
    if (errors[field]) errorList.push({ text: errors[field], href: `#${prefix}-day` });
  });

  if (Object.keys(errors).length > 0) {
    return res.status(400).render('projects/back-office/create-case/v6/enter-key-dates', {
      dateParts,
      errors,
      errorList,
      isEdit
    });
  }
  
  req.session.noticeOfIntentionDate = formatDate(req.body['notice-of-intention-date-day'], req.body['notice-of-intention-date-month'], req.body['notice-of-intention-date-year']);
  req.session.gateway1Date = formatDate(req.body['gateway-1-date-day'], req.body['gateway-1-date-month'], req.body['gateway-1-date-year']);
  req.session.gateway2Date = formatDate(req.body['gateway-2-date-day'], req.body['gateway-2-date-month'], req.body['gateway-2-date-year']);
  req.session.gateway3Date = formatDate(req.body['gateway-3-date-day'], req.body['gateway-3-date-month'], req.body['gateway-3-date-year']);
  req.session.submissionDate = formatDate(req.body['submission-date-day'], req.body['submission-date-month'], req.body['submission-date-year']);
  
  if (isEdit) {
    res.redirect('/projects/back-office/create-case/v6/check-answers');
  } else {
    res.redirect('/projects/back-office/create-case/v6/check-answers');
  }
});

// Check answers page
router.get('/projects/back-office/create-case/v6/check-answers', (req, res) => {
  selectContactVariant(req);
  if (!req.session.contacts) req.session.contacts = [];
  if (!req.session.secondaryLPAContacts) req.session.secondaryLPAContacts = [];
  res.render('/projects/back-office/create-case/v6/check-answers', {
    mainContact: req.session.mainContact,
    showMainContact: req.session.createCaseV6MainContactVariant === true,
    contacts: req.session.contacts,
    secondaryLPAContacts: req.session.secondaryLPAContacts,
    planTitle: req.session.planTitle,
    planType: req.session.planType,
    lpas: req.session.lpas,
    lpaRegions: req.session.lpaRegions || {},
    caseOfficer: req.session.caseOfficer,
    noticeOfIntentionDate: req.session.noticeOfIntentionDate,
    gateway1Date: req.session.gateway1Date,
    gateway2Date: req.session.gateway2Date,
    gateway3Date: req.session.gateway3Date,
    submissionDate: req.session.submissionDate
  });
});

router.post('/projects/back-office/create-case/v6/check-answers', (req, res) => {
  // Initialize cases array if it doesn't exist
  if (!req.session.cases) req.session.cases = [];
  
  // Generate case reference number
  const caseRef = `PLAN-${String(req.session.cases.length + 1).padStart(6, '0')}`;
  
  // Create the case object
  const newCase = {
    caseRef: caseRef,
    planTitle: req.session.planTitle,
    planType: req.session.planType,
    caseOfficer: req.session.caseOfficer,
    lpas: req.session.lpas,
    mainContact: req.session.mainContact,
    contacts: req.session.contacts,
    noticeOfIntentionDate: req.session.noticeOfIntentionDate,
    gateway1Date: req.session.gateway1Date,
    gateway2Date: req.session.gateway2Date,
    gateway3Date: req.session.gateway3Date,
    submissionDate: req.session.submissionDate,
    status: 'Awaiting Gateway 2',
    createdDate: new Date().toISOString()
  };
  
  // Add case to the array
  req.session.cases.push(newCase);
  
  // Store the latest case reference for the confirmation page
  req.session.latestCaseRef = caseRef;
  delete req.session.createCaseV6PreviousContext;
  
  res.redirect('/projects/back-office/create-case/v6/confirmation');
});

// Confirmation page
router.get('/projects/back-office/create-case/v6/confirmation', (req, res) => {
  res.render('projects/back-office/create-case/v6/confirmation', {
    caseRef: req.session.latestCaseRef || 'PLAN-000001'
  });
});

router.get('/projects/back-office/create-case/v6/clear-data', (req, res) => {
  req.session.contacts = [];
  req.session.mainContact = undefined;
  req.session.lpas = [];
  req.session.caseOfficer = undefined;
  req.session.planTitle = undefined;
  req.session.planType = undefined;
  req.session.noticeOfIntentionDate = undefined;
  req.session.gateway1Date = undefined;
  req.session.gateway2Date = undefined;
  req.session.gateway3Date = undefined;
  req.session.submissionDate = undefined;
  req.session.secondaryLPAContacts = [];
  req.session.cases = []; // Clear all cases
  req.session.latestCaseRef = undefined;
  req.session.data = {}; // Also clear the default data object
  req.session.save(() => {
    res.redirect('/projects/back-office/create-case/v6/index');
  });
});

const buildContactOptions = (mainContact, contacts = [], lpas = []) => {
  const toLabel = (contact) => {
    const name = contact?.fullName || `${contact?.firstName || ''} ${contact?.lastName || ''}`.trim();
    return name || contact?.email || 'Contact';
  };

  const toHint = (contact) => {
    return lpas.length > 1 ? (contact?.organisation || '') : '';
  };

  const options = [];

  if (mainContact) {
    options.push({
      value: 'main',
      text: toLabel(mainContact),
      hint: toHint(mainContact)
    });
  }

  contacts.forEach((contact, index) => {
    options.push({
      value: `contact-${index}`,
      text: toLabel(contact),
      hint: toHint(contact)
    });
  });

  return options;
};

router.get('/projects/back-office/create-case/v6/change-main-contact', (req, res) => {
  const contacts = req.session.contacts || [];
  const from = req.query.from === 'check-answers' ? 'check-answers' : '';
  const returnTo = req.query.returnTo === 'check-answers' ? 'check-answers' : '';
  if (!req.session.mainContact || contacts.length === 0) {
    return res.redirect(`/projects/back-office/create-case/v6/check-contact-details${returnTo ? '?from=check-answers' : ''}`);
  }

  res.render('projects/back-office/create-case/v6/change-main-contact', {
    contactOptions: buildContactOptions(req.session.mainContact, contacts, req.session.lpas || []),
    selectedMainContact: 'main',
    error: null,
    from,
    returnTo
  });
});

router.post('/projects/back-office/create-case/v6/change-main-contact', (req, res) => {
  const contacts = Array.isArray(req.session.contacts) ? req.session.contacts : [];
  const from = req.body.from === 'check-answers' ? 'check-answers' : '';
  const returnTo = req.body.returnTo === 'check-answers' ? 'check-answers' : '';
  if (!req.session.mainContact || contacts.length === 0) {
    return res.redirect(`/projects/back-office/create-case/v6/check-contact-details${returnTo ? '?from=check-answers' : ''}`);
  }

  const selectedValue = req.body.mainContactSelection;
  if (!selectedValue) {
    return res.render('projects/back-office/create-case/v6/change-main-contact', {
      contactOptions: buildContactOptions(req.session.mainContact, contacts, req.session.lpas || []),
      selectedMainContact: 'main',
      error: 'Select who should be the main contact for this case',
      from,
      returnTo
    });
  }

  if (selectedValue !== 'main') {
    const contactIndex = parseInt(selectedValue.replace('contact-', ''), 10);
    if (!isNaN(contactIndex) && contacts[contactIndex]) {
      const previousMainContact = { ...req.session.mainContact };
      const selectedContact = { ...contacts[contactIndex] };

      // Swap the records so the old main contact remains in the list.
      req.session.mainContact = selectedContact;
      contacts[contactIndex] = previousMainContact;
      req.session.contacts = contacts;
    }
  }

  res.redirect(`/projects/back-office/create-case/v6/check-contact-details${returnTo ? '?from=check-answers' : ''}`);
});

module.exports = router;