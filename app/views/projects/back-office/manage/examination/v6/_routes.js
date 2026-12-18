const govukPrototypeKit = require('govuk-prototype-kit');
const router = govukPrototypeKit.requests.setupRouter();
const { DateTime } = require('luxon');
const { getExaminationDateError } = require('./_date-validation');
const { formatHearingTime } = require('./_hearing-time');
const uploadMiqsRouter = require('./_upload-miqs');
const uploadMainModsRouter = require('./_upload-main-mods');
const uploadExaminationReportRouter = require('./_upload-examination-report');
const uploadFinalReportRouter = require('./_upload-final-report');
const { getPlanStatusClasses } = require('../../../../../../routes/projects/back-office/plan-status-classes');
const { getExaminationProgrammeOfficer } = require('../../../../../../routes/projects/back-office/programme-officers');

const EXAMINATION_STATUS_LABELS = {
	'submission-pending': 'Submission pending',
	'submission-received': 'Submission received',
	'exam-in-progress': 'Exam in progress',
	'qa': 'QA',
	'fact-check': 'Fact check',
		'report-issued': 'Report issued',
		'plan-adopted': 'Plan adopted'
};

const EXAMINATION_DOCUMENT_SECTIONS = [
	{ title: 'Procedural documents', documents: [
		{ name: 'Gateway 3 completion statement', filename: 'gateway-3-completion-statement.pdf' },
		{ name: 'Summary of consultation on proposed local plan', filename: 'proposed-plan-consultation-summary.pdf' },
		{ name: 'Statement of compliance', filename: 'statement-of-compliance.pdf' },
		{ name: 'Statement of soundness', filename: 'statement-of-soundness.pdf' },
		{ name: 'Statement explaining changes made since Gateway 3 assessment and details of any additional consultation.', filename: 'changes-statement.pdf' }
	] },
	{ title: 'Consultation documents', documents: [
		{ name: 'Summary of consultation and engagement activities in preparing the proposed local plan', filename: 'consultation-engagement-summary.pdf' },
		{ name: 'Representations on conformity with an operative spatial development strategy', filename: 'sds-conformity-representations.pdf' },
		{ name: 'Representations required in the Gateway 3 report', filename: 'gateway-3-representations.pdf' }
	] },
	{ title: 'Plan content, evidence and background', documents: [
		{ name: 'Local plan submission for examination', filename: 'local-plan-submission.pdf' },
		{ name: 'Examination website', href: 'https://www.example.gov.uk/examination-library' },
		{ name: 'Environmental report', filename: 'environmental-report.pdf' },
		{ name: 'Statement demonstrating that the proposed local plan is unlikely to have significant environmental effects', filename: 'environmental-effects-statement.pdf' },
		{ name: 'Additional evidence documents', filename: 'further-evidence.pdf' },
		{ name: 'Map of proposed local plan policies', filename: 'policies-map.pdf' }
	] }
];

router.use((req, res, next) => {
	if (req.method === 'POST') {
		const redirect = res.redirect.bind(res);
		res.redirect = (...args) => {
			if (!req.session.notificationMessage) req.session.notificationMessage = 'Changes saved';
			return redirect(...args);
		};
	}
	next();
});

function getExaminationStatusText(session) {
	if (session.planPauseStatusState === 'withdrawn') {
		return 'Withdrawn';
	}

	if (session.planPauseStatusState === 'paused') {
		return 'Paused';
	}

	return EXAMINATION_STATUS_LABELS[getExaminationStatusState(session)] || 'Submission pending';
}

function getExaminationStatusState(session) {
	const currentState = session.examinationV3StatusState;
	if (EXAMINATION_STATUS_LABELS[currentState] || ['paused', 'withdrawn'].includes(currentState)) return currentState;
	if (session.qaDate) return 'qa';

	const inspectors = Array.isArray(session.examinationInspectors) ? session.examinationInspectors : [];
	if (inspectors.some((inspector) => inspector.dateAppointed) || session.examiningInspectorAppointmentDate) {
		return 'exam-in-progress';
	}

	if (session.examinationActualDate && session.examinationActualDate !== '-') return 'submission-received';

	const hasGateway3Report = session.gw3v4Submission1DecisionReportStoredFilename
		|| (session.gw3v4Submission1DecisionReportFilename && session.gw3v4Submission1DecisionReportFilename !== '-')
		|| session.gw3v4Submission2DecisionReportStoredFilename
		|| (session.gw3v4Submission2DecisionReportFilename && session.gw3v4Submission2DecisionReportFilename !== '-');
	if (hasGateway3Report) return 'submission-pending';

	return EXAMINATION_STATUS_LABELS[currentState] ? currentState : 'submission-pending';
}

function getExaminationDocuments(req) {
	return getExaminationStatusState(req.session) === 'submission-pending'
		? []
		: EXAMINATION_DOCUMENT_SECTIONS.flatMap(section => section.documents);
}

function normalizePlanOutcome(value) {
	const outcomes = {
		sound: 'Sound',
		'sound with modifications': 'Sound with modifications',
		unsound: 'Unsound'
	};
	return outcomes[String(value || '').trim().toLowerCase()] || '';
}

function normalizeExaminationWebsite(value) {
	const trimmedValue = String(value || '').trim();
	if (!trimmedValue) return '';

	const urlValue = /^https?:\/\//i.test(trimmedValue) ? trimmedValue : `https://${trimmedValue}`;
	try {
		const url = new URL(urlValue);
		return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.toString() : null;
	} catch (error) {
		return null;
	}
}

function formatTimestampForDisplay(timestamp) {
	if (!timestamp) return '-';

	const parsed = DateTime.fromISO(timestamp);
	return parsed.isValid ? parsed.toFormat('d MMMM yyyy') : '-';
}

function formatDateForDisplay(dateString) {
	if (!dateString) return '';
	try {
		const parsed = DateTime.fromFormat(dateString, 'd/M/yyyy');
		if (parsed.isValid) {
			return parsed.toFormat('d MMMM yyyy');
		}
		return dateString;
	} catch (e) {
		return dateString;
	}
}

function hasLegacyHearingData(session) {
	const fields = [
		session.hearingStartDate,
		session.hearingTime,
		session.hearingEndTime,
		session.hearingEstimatedDays,
		session.hearingActualDuration,
		session.hearingEndDate,
		session.hearingVenue,
		session.hearingVirtualMeetingLink
	];

	return fields.some((value) => value && value !== '-');
}

function ensureHearings(session) {
	if (Array.isArray(session.hearings) && session.hearings.length) {
		return session.hearings;
	}

	if (Array.isArray(session.data?.hearings) && session.data.hearings.length) {
		session.hearings = session.data.hearings;
		return session.hearings;
	}

	if (!hasLegacyHearingData(session)) {
		session.hearings = [];
		return session.hearings;
	}

	const legacyHearing = {
		startDate: session.hearingStartDate || '',
		time: session.hearingTime || '',
		endTime: session.hearingEndTime || '',
		estimatedDays: session.hearingEstimatedDays || '',
		actualDuration: session.hearingActualDuration || '',
		endDate: session.hearingEndDate || '',
		isVirtual: session.hearingIsVirtual || '',
		hasVirtualMeetingLink: session.hearingHasVirtualMeetingLink || 'No',
		virtualMeetingLink: session.hearingVirtualMeetingLink || '',
		venue: session.hearingVenue || '-',
		address: session.hearingAddress || {},
		hasAddress: session.hearingHasAddress || 'No'
	};

	session.hearings = [legacyHearing];
	if (session.data) {
		session.data.hearings = session.hearings;
	}

	return session.hearings;
}

router.use((req, res, next) => {
	res.locals.basePath = req.baseUrl || '';
	res.locals.caseRef = req.session.data?.currentCaseRef || req.session.currentCaseRef || '';
	res.locals.showExaminationReferenceCaption = true;
	next();
});

router.get('/manage-examination-documents', (req, res) => {
	const examinationDocuments = getExaminationDocuments(req);
	res.render('projects/back-office/manage/examination/v6/manage-examination-documents', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		examinationDocuments,
		examinationDocumentSections: examinationDocuments.length ? EXAMINATION_DOCUMENT_SECTIONS : []
	});
});

// Main examination page (both /examination and /examination.html)
router.get('/examination', (req, res) => {
	const notificationMessage = req.session.notificationMessage || '';
	delete req.session.notificationMessage;
	delete req.session.examinationV6PauseDraft;
	const examinationDocuments = getExaminationDocuments(req);

	const miqDocuments = uploadMiqsRouter.getMiqDocuments(req);
	const latestMiqDocument = miqDocuments.length ? miqDocuments[miqDocuments.length - 1] : null;

	const mainModsDocuments = uploadMainModsRouter.getMainModsDocuments(req);
	const latestMainModsDocument = mainModsDocuments.length ? mainModsDocuments[mainModsDocuments.length - 1] : null;
	const examinationReportDocuments = uploadExaminationReportRouter.getDocuments(req);
	const latestExaminationReportDocument = examinationReportDocuments.length ? examinationReportDocuments[examinationReportDocuments.length - 1] : null;
	const finalReportDocuments = uploadFinalReportRouter.getDocuments(req);
	const latestFinalReportDocument = finalReportDocuments.length ? finalReportDocuments[finalReportDocuments.length - 1] : null;
	const examinationInspectors = getExaminingInspectors(req).map((inspector) => ({
		...inspector,
		dateAppointed: formatDateForDisplay(inspector.dateAppointed) || '-'
	}));
	const qaInspectors = getQaInspectors(req).map((inspector) => ({
		...inspector,
		dateAppointed: formatDateForDisplay(inspector.dateAppointed) || '-'
	}));
	const hearingsForDisplay = ensureHearings(req.session).map((hearing) => ({
		...hearing,
		startDate: formatDateForDisplay(hearing.startDate) || '-',
		endDate: formatDateForDisplay(hearing.endDate) || '-',
		startTimeDisplay: formatHearingTime(hearing.time)
	}));
	const headerStatusText = getExaminationStatusText(req.session);

	res.render('projects/back-office/manage/examination/v6/examination', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		showExaminationReferenceCaption: false,
		planTitle: req.session.data?.planTitle || req.session.planTitle || '',
		examinationPoContact: getExaminationProgrammeOfficer(req.session),
		examinationInspectors,
		qaInspectors,
		examinationDocumentCount: examinationDocuments.length,
		examinationStatusState: req.session.examinationV3StatusState || '',
		notificationMessage: notificationMessage,
		headerStatusText: headerStatusText,
		headerStatusClasses: getPlanStatusClasses(headerStatusText),
		headerOutcomeText: '',
		examinationEstimatedDate: formatDateForDisplay(req.session.examinationEstimatedDate) || '-',
		examinationActualDate: formatDateForDisplay(req.session.examinationActualDate) || '-',
		examiningInspector1Name: req.session.examiningInspector1Name || '-',
		examiningInspector2Name: req.session.examiningInspector2Name || '-',
		examiningInspector3Name: req.session.examiningInspector3Name || '-',
		examiningInspectorAppointmentDate: formatDateForDisplay(req.session.examiningInspectorAppointmentDate) || '-',
		examinationWebsite: req.session.examinationWebsite || '-',
		examinationWebsiteHref: req.session.examinationWebsite && req.session.examinationWebsite !== '-'
			? (/^https?:\/\//i.test(req.session.examinationWebsite) ? req.session.examinationWebsite : `https://${req.session.examinationWebsite}`)
			: '',
		hearings: hearingsForDisplay,
		miqDocumentsSummary: {
			count: miqDocuments.length,
			latestUploadedAtDisplay: latestMiqDocument ? formatTimestampForDisplay(latestMiqDocument.uploadedAt) : '-',
			hasDocuments: miqDocuments.length > 0
		},
		mainModsDocumentsSummary: {
			count: mainModsDocuments.length,
			latestUploadedAtDisplay: latestMainModsDocument ? formatTimestampForDisplay(latestMainModsDocument.uploadedAt) : '-',
			hasDocuments: mainModsDocuments.length > 0
		},
		examinationReportSummary: {
			count: examinationReportDocuments.length,
			latestUploadedAtDisplay: latestExaminationReportDocument ? formatTimestampForDisplay(latestExaminationReportDocument.uploadedAt) : '-',
			hasDocuments: examinationReportDocuments.length > 0
		},
		finalReportSummary: {
			count: finalReportDocuments.length,
			latestUploadedAtDisplay: latestFinalReportDocument ? formatTimestampForDisplay(latestFinalReportDocument.uploadedAt) : '-',
			hasDocuments: finalReportDocuments.length > 0
		},
		letterSentToMhclgDate: formatDateForDisplay(req.session.letterSentToMhclgDate) || '-',
		letterIssueDate: formatDateForDisplay(req.session.letterIssueDate) || '-',
		qaDate: formatDateForDisplay(req.session.qaDate) || '-',
		qaInspector1Name: req.session.qaInspector1Name || '-',
		qaInspector2Name: req.session.qaInspector2Name || '-',
		qaInspector3Name: req.session.qaInspector3Name || '-',
		qaReportSentDate: formatDateForDisplay(req.session.qaReportSentDate) || '-',
		qaPanelResponseDate: formatDateForDisplay(req.session.qaPanelResponseDate) || '-',
		factCheckReceivedDate: formatDateForDisplay(req.session.factCheckReceivedDate) || '-',
		factCheckDueDate: formatDateForDisplay(req.session.factCheckDueDate) || '-',
		factCheckActualDate: formatDateForDisplay(req.session.factCheckActualDate) || '-',
		factCheckReceivedFromLpaDate: formatDateForDisplay(req.session.factCheckReceivedFromLpaDate) || '-',
		finalReportIssueDate: formatDateForDisplay(req.session.finalReportIssueDate) || '-',
		planPauseHistory: (req.session.examinationV6PauseHistory || []).map((pause) => ({
			...pause,
			date: formatDateForDisplay(pause.date),
			actualEndDate: formatDateForDisplay(pause.actualEndDate)
		})),
		planPauseDate: formatDateForDisplay(req.session.planPauseDate) || '-',
		planPauseReason: req.session.planPauseReason || '-',
		planPauseActualEndDate: formatDateForDisplay(req.session.planPauseActualEndDate) || '-',
		planPauseDecision: req.session.planPauseDecision || '-',
		planPauseDecisionReason: req.session.planPauseDecisionReason || '-',
		planPauseStatusState: req.session.planPauseStatusState || '',
		withdrawnDate: formatDateForDisplay(req.session.withdrawnDate) || '-',
		planSoundness: req.session.planSoundness || '-',
		soundUnsoundDate: formatDateForDisplay(req.session.soundUnsoundDate) || '-',
		adoptionDate: formatDateForDisplay(req.session.adoptionDate) || '-',
		approvedForCilDate: formatDateForDisplay(req.session.approvedForCilDate) || '-'
	});

	req.session.save();
});

router.get('/examination.html', (req, res) => {
	res.redirect('/projects/back-office/manage/examination/v6/examination');
});

router.get(['/programme-officer', '/programme-officer.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/programme-officer', {
		contact: getExaminationProgrammeOfficer(req.session),
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post('/programme-officer', (req, res) => {
	const contact = getExaminationProgrammeOfficer(req.session);
	const updatedContact = {
		firstName: (req.body.firstName || '').trim(),
		lastName: (req.body.lastName || '').trim(),
		email: (req.body.email || '').trim(),
		phone: req.body.phone === undefined ? contact.phone || '' : (req.body.phone || '').trim()
	};
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	const errors = {};
	if (!updatedContact.firstName) errors.firstName = 'Enter a first name';
	if (!updatedContact.lastName) errors.lastName = 'Enter a last name';
	if (!updatedContact.email) errors.email = 'Enter an email address';
	else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updatedContact.email)) errors.email = 'Enter an email address in the correct format';
	const errorList = [
		errors.firstName && { text: errors.firstName, href: '#programme-officer-first-name' },
		errors.lastName && { text: errors.lastName, href: '#programme-officer-last-name' },
		errors.email && { text: errors.email, href: '#programme-officer-email' }
	].filter(Boolean);
	if (errorList.length) {
		return res.status(400).render('projects/back-office/manage/examination/v6/programme-officer', {
			contact: updatedContact,
			returnUrl,
			errors,
			errorList
		});
	}
	req.session.examinationPoContact = updatedContact;
	req.session.save(() => res.redirect(req.body.returnUrl || `${req.baseUrl}/examination`));
});

function removeProgrammeOfficer(req, res) {
	req.session.examinationPoContact = {};
	req.session.save(() => res.redirect(req.body?.returnUrl || req.query.returnUrl || `${req.baseUrl}/examination`));
}

router.get('/programme-officer/remove', removeProgrammeOfficer);
router.post('/programme-officer/remove', removeProgrammeOfficer);

router.get(['/adoption-date', '/adoption-date.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/adoption-date', {
		noticeOfIntentionDate: req.session.adoptionDate || '',
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post(['/adoption-date', '/adoption-date.html'], (req, res) => {
	const { 'adoption-date-day': day, 'adoption-date-month': month, 'adoption-date-year': year, returnUrl } = req.body;
	const dayValue = String(day || '').trim();
	const monthValue = String(month || '').trim();
	const yearValue = String(year || '').trim();
	const error = getExaminationDateError(dayValue, monthValue, yearValue);
	const destination = returnUrl || `${req.baseUrl}/examination`;
	if (error) {
		return res.status(400).render('projects/back-office/manage/examination/v6/adoption-date', {
			noticeOfIntentionDate: [dayValue, monthValue, yearValue].some(Boolean) ? `${dayValue}/${monthValue}/${yearValue}` : '',
			returnUrl: destination,
			error
		});
	}
	const date = DateTime.fromObject({ day: Number(dayValue), month: Number(monthValue), year: Number(yearValue) });
	req.session.adoptionDate = date.toFormat('d/M/yyyy');
	req.session.examinationV3StatusState = 'plan-adopted';
	res.redirect(destination);
});

function getQaInspectors(req) {
	if (Array.isArray(req.session.qaInspectors)) return req.session.qaInspectors;
	const inspectors = [1, 2, 3]
		.map((number) => req.session[`qaInspector${number}Name`])
		.filter((name) => name && name !== '-')
		.map((name, index) => ({ name, dateAppointed: index === 0 ? req.session.qaInspectorAppointmentDate || '' : '' }));
	req.session.qaInspectors = inspectors;
	return inspectors;
}

const examinationDateFields = [
	{ path: 'qa-date', template: 'QA-date', sessionKey: 'qaDate', input: 'qa-date', value: 'qaDate' },
	{ path: 'qa-sent-to-panel-date', template: 'QA-sent-to-panel-date', sessionKey: 'qaReportSentDate', input: 'inspector-report-expected-from-inspector-date', value: 'inspectorReportSentToQAPanelDate' },
	{ path: 'qa-panel-response-sent-date', template: 'QA-panel-response-sent-date', sessionKey: 'qaPanelResponseDate', input: 'qa-panel-response-sent-date', value: 'qaPanelResponseSentDate' },
	{ path: 'examination-estimated', sessionKey: 'examinationEstimatedDate', input: 'examination-estimated-date', value: 'examinationEstimatedDate' },
	{ path: 'examination-actual', sessionKey: 'examinationActualDate', input: 'examination-actual-date', value: 'examinationActualDate' },
	{ path: 'fact-check-received-from-inspector', sessionKey: 'factCheckReceivedDate', input: 'fact-check-received-back-from-inspector-date', value: 'factCheckReceivedFromInspectorDate', errorId: 'fact-check-received-from-inspector-date-day', successMessage: 'Date the report was sent for fact-check has been updated.' },
	{ path: 'fact-check-due-date', sessionKey: 'factCheckDueDate', input: 'fact-check-due-date', value: 'factCheckDueDate', successMessage: 'Date the fact-check response is expected has been updated.' },
	{ path: 'fact-check-actual-date', sessionKey: 'factCheckActualDate', input: 'fact-check-actual-date', value: 'factCheckActualDate', successMessage: 'Date the fact-check response was received has been updated.' },
	{ path: 'fact-check-received-back-from-lpa', sessionKey: 'factCheckReceivedFromLpaDate', input: 'fact-check-received-back-from-lpa-date', value: 'factCheckReceivedBackFromLpaDate' },
	{ path: 'sound-unsound-date', sessionKey: 'soundUnsoundDate', input: 'sound-unsound-date', value: 'noticeOfIntentionDate' },
	{ path: 'approved-for-CIL-date', sessionKey: 'approvedForCilDate', input: 'approved-for-cil-date', value: 'noticeOfIntentionDate' },
	{ path: 'final-report-issue-date', sessionKey: 'finalReportIssueDate', input: 'final-report-issue-date', value: 'finalReportIssueDate' }
];

examinationDateFields.forEach(({ path, template = path, sessionKey, input, value, errorId, successMessage }) => {
	router.get([`/${path}`, `/${path}.html`, `/${template}`, `/${template}.html`], (req, res) => {
		const savedDate = req.session[sessionKey] || '';
		const numericDate = DateTime.fromFormat(savedDate, 'd/M/yyyy');
		const longDate = DateTime.fromFormat(savedDate, 'd MMMM yyyy');
		const date = numericDate.isValid ? numericDate : longDate;
		res.render(`projects/back-office/manage/examination/v6/${template}`, {
			caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
			[value]: date.isValid ? date.toFormat('d/M/yyyy') : '',
			returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
		});
	});

	router.post([`/${path}`, `/${template}`], (req, res) => {
		const day = String(req.body[`${input}-day`] || '').trim();
		const month = String(req.body[`${input}-month`] || '').trim();
		const year = String(req.body[`${input}-year`] || '').trim();
		const error = getExaminationDateError(day, month, year);
		const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
		if (error) {
			return res.status(400).render(`projects/back-office/manage/examination/v6/${template}`, {
				caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
				[value]: [day, month, year].some(Boolean) ? `${day}/${month}/${year}` : '',
				returnUrl,
				error,
				dateErrorId: errorId || `${input}-day`
			});
		}
		const date = DateTime.fromObject({ day: Number(day), month: Number(month), year: Number(year) });
		if (date.isValid) {
			req.session[sessionKey] = date.toFormat('d/M/yyyy');
			if (successMessage) req.session.notificationMessage = successMessage;
			if (sessionKey === 'examinationActualDate' && (!req.session.examinationV3StatusState || req.session.examinationV3StatusState === 'submission-pending')) {
				req.session.examinationV3StatusState = 'submission-received';
				if (req.session.data) req.session.data.examinationV3StatusState = 'submission-received';
			} else if (sessionKey === 'qaDate') {
				req.session.examinationV3StatusState = 'qa';
				if (req.session.data) req.session.data.examinationV3StatusState = 'qa';
				req.session.notificationMessage = 'Date the report was sent for QA has been updated.';
			} else if (sessionKey === 'qaReportSentDate') {
				req.session.notificationMessage = 'Date the report is expected has been updated.';
			} else if (sessionKey === 'qaPanelResponseDate') {
				req.session.notificationMessage = 'Date the QA response was received has been updated.';
			}
		}
		req.session.save(() => res.redirect(returnUrl));
	});
});

router.get(['/examination-website', '/examination-website.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/examination-website', {
		examinationWebsite: req.session.examinationWebsite && req.session.examinationWebsite !== '-' ? req.session.examinationWebsite : '',
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post('/examination-website', (req, res) => {
	const enteredWebsite = String(req.body['examination-website'] || '').trim();
	const examinationWebsite = normalizeExaminationWebsite(enteredWebsite);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	const error = !enteredWebsite
		? 'Enter an examination website address'
		: !examinationWebsite
			? 'Enter a valid website address'
			: '';
	if (error) {
		return res.status(400).render('projects/back-office/manage/examination/v6/examination-website', {
			examinationWebsite: enteredWebsite,
			returnUrl,
			error
		});
	}
	req.session.examinationWebsite = examinationWebsite;
	req.session.notificationMessage = 'Examination website link updated.';
	req.session.save(() => res.redirect(req.body.returnUrl || `${req.baseUrl}/examination`));
});

function addInspectorRoutes(prefix, sessionKey, pagePrefix, checkTemplate, dateTemplate) {
	router.get(`/${prefix}`, (req, res) => {
		const editIndex = req.query.edit;
		const inspectors = sessionKey === 'qaInspectors' ? getQaInspectors(req) : getExaminingInspectors(req);
		res.render(`projects/back-office/manage/examination/v6/${pagePrefix}`, {
			inspector: editIndex !== undefined ? inspectors[Number(editIndex)] || {} : {},
			editIndex: editIndex !== undefined ? editIndex : '',
			returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
		});
	});

	router.post(`/${prefix}`, (req, res) => {
		const name = (req.body.name || '').trim();
		const inspectors = sessionKey === 'qaInspectors' ? getQaInspectors(req) : getExaminingInspectors(req);
		const editIndex = req.body.editIndex;
		if (!name) return res.redirect(`${req.baseUrl}/${prefix}?edit=${editIndex || ''}`);
		if (editIndex !== '') inspectors[Number(editIndex)] = { ...inspectors[Number(editIndex)], name };
		else inspectors.push({ name, dateAppointed: DateTime.now().toFormat('d MMMM yyyy') });
		req.session[sessionKey] = inspectors;
		req.session.save(() => res.redirect(`${req.baseUrl}/${prefix}s/check-answers?returnUrl=${encodeURIComponent(req.body.returnUrl || `${req.baseUrl}/examination`)}`));
	});

	router.get(`/${prefix}s/check-answers`, (req, res) => {
		const inspectors = sessionKey === 'qaInspectors' ? getQaInspectors(req) : getExaminingInspectors(req);
		res.render(`projects/back-office/manage/examination/v6/${checkTemplate}`, {
			inspector: inspectors[inspectors.length - 1] || {},
			index: inspectors.length - 1,
			returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
		});
	});

	router.post(`/${prefix}s/check-answers`, (req, res) => res.redirect(req.body.returnUrl || `${req.baseUrl}/examination`));
	router.get(`/${prefix}/:index/appointed-date`, (req, res) => {
		const inspectors = sessionKey === 'qaInspectors' ? getQaInspectors(req) : getExaminingInspectors(req);
		const inspector = inspectors[Number(req.params.index)] || {};
		res.render(`projects/back-office/manage/examination/v6/${dateTemplate}`, { index: req.params.index, dateParts: inspector.dateAppointed ? inspector.dateAppointed.split(' ') : ['', '', ''], returnUrl: req.query.returnUrl || `${req.baseUrl}/${prefix}s/check-answers` });
	});
	router.post(`/${prefix}/:index/appointed-date`, (req, res) => {
		const inspectors = sessionKey === 'qaInspectors' ? getQaInspectors(req) : getExaminingInspectors(req);
		const inspector = inspectors[Number(req.params.index)];
		const date = DateTime.fromObject({ day: Number(req.body.day), month: Number(req.body.month), year: Number(req.body.year) });
		if (inspector && date.isValid) inspector.dateAppointed = date.toFormat('d MMMM yyyy');
		res.redirect(req.body.returnUrl || `${req.baseUrl}/${prefix}s/check-answers`);
	});
	router.get(`/${prefix}/:index/remove`, (req, res) => {
		const inspectors = sessionKey === 'qaInspectors' ? getQaInspectors(req) : getExaminingInspectors(req);
		inspectors.splice(Number(req.params.index), 1);
		res.redirect(req.query.returnUrl || `${req.baseUrl}/examination`);
	});
}

router.get('/qa-inspector', (req, res) => {
	const editIndex = req.query.edit;
	const inspectors = getQaInspectors(req);
	const returnUrl = req.query.returnUrl || `${req.baseUrl}/examination`;
	res.render('projects/back-office/manage/examination/v6/qa-inspector', {
		inspector: editIndex !== undefined ? inspectors[Number(editIndex)] || {} : {},
		editIndex: editIndex !== undefined ? editIndex : '',
		returnUrl,
		from: req.query.from || '',
		cancelUrl: req.query.from === 'notification' ? `${req.baseUrl}/qa-inspectors/check-answers?returnUrl=${encodeURIComponent(returnUrl)}` : returnUrl
	});
});

router.post('/qa-inspector', (req, res) => {
	const name = (req.body.name || '').trim();
	const inspectors = getQaInspectors(req);
	const editIndex = req.body.editIndex;
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	if (!name) {
		return res.status(400).render('projects/back-office/manage/examination/v6/qa-inspector', {
			inspector: { name },
			editIndex: editIndex || '',
			returnUrl,
			from: req.body.from || '',
			cancelUrl: req.body.from === 'notification' ? `${req.baseUrl}/qa-inspectors/check-answers?returnUrl=${encodeURIComponent(returnUrl)}` : returnUrl,
			error: "Select the inspector's name"
		});
	}
	let index = inspectors.length;
	if (editIndex !== undefined && editIndex !== '') {
		index = Number(editIndex);
		if (!Number.isInteger(index) || index < 0 || !inspectors[index]) return res.status(400).send('Invalid QA inspector');
		inspectors[index] = { ...inspectors[index], name };
	} else inspectors.push({ name, dateAppointed: DateTime.now().toFormat('d MMMM yyyy') });
	req.session.qaInspectors = inspectors;
	req.session.pendingQaInspectorIndex = index;
	const checkAnswersUrl = `${req.baseUrl}/qa-inspectors/check-answers?returnUrl=${encodeURIComponent(req.body.returnUrl || `${req.baseUrl}/examination`)}`;
	req.session.save((error) => {
		if (error) return res.status(500).send('Unable to save QA inspector');
		res.redirect(checkAnswersUrl);
	});
});

router.get('/qa-inspectors/check-answers', (req, res) => {
	const inspectors = getQaInspectors(req);
	const index = req.session.pendingQaInspectorIndex;
	if (!Number.isInteger(index) || !inspectors[index]) return res.redirect(req.query.returnUrl || `${req.baseUrl}/examination`);
	res.render('projects/back-office/manage/examination/v6/qa-inspectors-check-answers', {
		inspector: { ...inspectors[index], dateAppointed: formatDateForDisplay(inspectors[index].dateAppointed) },
		index,
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post('/qa-inspectors/check-answers', (req, res) => {
	const index = req.session.pendingQaInspectorIndex;
	const inspector = Number.isInteger(index) ? getQaInspectors(req)[index] : null;
	if (inspector) {
		req.session.notificationMessage = `${inspector.name} added as a QA inspector for this plan.`;
		delete req.session.pendingQaInspectorIndex;
	}
	res.redirect(req.body.returnUrl || `${req.baseUrl}/examination`);
});

router.get('/qa-inspector/:index/appointed-date', (req, res) => {
	const inspector = getQaInspectors(req)[Number(req.params.index)] || {};
	const date = DateTime.fromFormat(inspector.dateAppointed || '', 'd MMMM yyyy');
	res.render('projects/back-office/manage/examination/v6/qa-inspector-appointed-date', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		index: req.params.index,
		dateParts: date.isValid ? date.toFormat('d M yyyy').split(' ') : ['', '', ''],
		returnUrl: req.query.returnUrl || `${req.baseUrl}/qa-inspectors/check-answers`
	});
});

router.post('/qa-inspector/:index/appointed-date', (req, res) => {
	const inspector = getQaInspectors(req)[Number(req.params.index)];
	const day = String(req.body.day || '').trim();
	const month = String(req.body.month || '').trim();
	const year = String(req.body.year || '').trim();
	const error = getExaminationDateError(day, month, year);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/qa-inspectors/check-answers`;
	if (error) {
		return res.status(400).render('projects/back-office/manage/examination/v6/qa-inspector-appointed-date', {
			caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
			index: req.params.index,
			dateParts: [day, month, year],
			returnUrl,
			error
		});
	}
	const date = DateTime.fromObject({ day: Number(day), month: Number(month), year: Number(year) });
	if (inspector) inspector.dateAppointed = date.toFormat('d MMMM yyyy');
	res.redirect(returnUrl);
});

router.get('/qa-inspector/:index/remove', (req, res) => {
	const index = Number(req.params.index);
	const inspector = getQaInspectors(req)[index];
	const returnUrl = req.query.returnUrl || `${req.baseUrl}/examination`;
	if (!inspector) return res.redirect(returnUrl);

	res.render('projects/back-office/manage/examination/v6/inspector-remove-confirm', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		inspectorName: inspector.name,
		inspectorType: 'QA inspector',
		formAction: `${req.baseUrl}/qa-inspector/${index}/remove`,
		returnUrl
	});
});

router.post('/qa-inspector/:index/remove', (req, res) => {
	const inspectors = getQaInspectors(req);
	const index = Number(req.params.index);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	if (!Number.isInteger(index) || index < 0 || index >= inspectors.length) return res.redirect(returnUrl);

	const [removedInspector] = inspectors.splice(index, 1);
	req.session.qaInspectors = inspectors;
	if (req.session.pendingQaInspectorIndex === index) delete req.session.pendingQaInspectorIndex;
	else if (req.session.pendingQaInspectorIndex > index) req.session.pendingQaInspectorIndex--;
	req.session.notificationMessage = `${removedInspector.name} removed as a QA inspector for this plan.`;
	req.session.save(() => res.redirect(returnUrl));
});

function getExaminingInspectors(req) {
	if (Array.isArray(req.session.examinationInspectors)) return req.session.examinationInspectors;
	const inspectors = [1, 2, 3]
		.map((number) => req.session[`examiningInspector${number}Name`])
		.filter((name) => name && name !== '-')
		.map((name, index) => ({
			name,
			dateAppointed: index === 0 ? req.session.examiningInspectorAppointmentDate || '' : ''
		}));
	req.session.examinationInspectors = inspectors;
	return inspectors;
}

router.get('/inspectors/check-answers', (req, res) => {
	const inspectors = getExaminingInspectors(req);
	const index = req.session.pendingExamInspectorIndex;
	if (!Number.isInteger(index) || !inspectors[index]) return res.redirect(req.query.returnUrl || `${req.baseUrl}/examination`);
	res.render('projects/back-office/manage/examination/v6/inspectors-check-answers', {
		inspector: { ...inspectors[index], dateAppointed: formatDateForDisplay(inspectors[index].dateAppointed) },
		index,
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post('/inspectors/check-answers', (req, res) => {
	if (Number.isInteger(req.session.pendingExamInspectorIndex) && getExaminingInspectors(req)[req.session.pendingExamInspectorIndex]) {
		req.session.notificationMessage = 'Inspector added';
		delete req.session.pendingExamInspectorIndex;
	}
	res.redirect(req.body.returnUrl || `${req.baseUrl}/examination`);
});

router.get('/inspector', (req, res) => {
	const editIndex = req.query.edit;
	const inspectors = getExaminingInspectors(req);
	const returnUrl = req.query.returnUrl || `${req.baseUrl}/examination`;
	res.render('projects/back-office/manage/examination/v6/inspector', {
		inspector: editIndex !== undefined ? inspectors[Number(editIndex)] || {} : {},
		editIndex: editIndex !== undefined ? editIndex : '',
		returnUrl,
		from: req.query.from || '',
		cancelUrl: req.query.from === 'notification' ? `${req.baseUrl}/inspectors/check-answers?returnUrl=${encodeURIComponent(returnUrl)}` : returnUrl
	});
});

router.post('/inspector', (req, res) => {
	const name = (req.body.name || '').trim();
	const inspectors = getExaminingInspectors(req);
	const editIndex = req.body.editIndex;
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	if (!name) {
		return res.status(400).render('projects/back-office/manage/examination/v6/inspector', {
			inspector: { name },
			editIndex: editIndex || '',
			returnUrl,
			from: req.body.from || '',
			cancelUrl: req.body.from === 'notification' ? `${req.baseUrl}/inspectors/check-answers?returnUrl=${encodeURIComponent(returnUrl)}` : returnUrl,
			error: "Select the inspector's name"
		});
	}
	let index = inspectors.length;
	if (editIndex !== undefined && editIndex !== '') {
		index = Number(editIndex);
		if (!Number.isInteger(index) || index < 0 || !inspectors[index]) return res.status(400).send('Invalid inspector');
		inspectors[index] = { ...inspectors[index], name };
	} else inspectors.push({ name, dateAppointed: DateTime.now().toFormat('d MMMM yyyy') });
	req.session.examinationInspectors = inspectors;
	req.session.pendingExamInspectorIndex = index;
	if (inspectors.some((inspector) => inspector.dateAppointed)) {
		req.session.examinationV3StatusState = 'exam-in-progress';
		if (req.session.data) req.session.data.examinationV3StatusState = 'exam-in-progress';
	}
	req.session.save((error) => {
		if (error) return res.status(500).send('Unable to save inspector');
		res.redirect(`${req.baseUrl}/inspectors/check-answers?returnUrl=${encodeURIComponent(returnUrl)}`);
	});
});

router.get('/inspector/:index/appointed-date', (req, res) => {
	const inspector = getExaminingInspectors(req)[Number(req.params.index)] || {};
	const date = DateTime.fromFormat(inspector.dateAppointed || '', 'd MMMM yyyy');
	res.render('projects/back-office/manage/examination/v6/inspector-appointed-date', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		index: req.params.index,
		dateParts: date.isValid ? date.toFormat('d M yyyy').split(' ') : ['', '', ''],
		returnUrl: req.query.returnUrl || `${req.baseUrl}/inspectors/check-answers`
	});
});

router.post('/inspector/:index/appointed-date', (req, res) => {
	const inspector = getExaminingInspectors(req)[Number(req.params.index)];
	const day = String(req.body.day || '').trim();
	const month = String(req.body.month || '').trim();
	const year = String(req.body.year || '').trim();
	const error = getExaminationDateError(day, month, year);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/inspectors/check-answers`;
	if (error) {
		return res.status(400).render('projects/back-office/manage/examination/v6/inspector-appointed-date', {
			caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
			index: req.params.index,
			dateParts: [day, month, year],
			returnUrl,
			error
		});
	}
	const date = DateTime.fromObject({ day: Number(day), month: Number(month), year: Number(year) });
	if (inspector) inspector.dateAppointed = date.toFormat('d MMMM yyyy');
	req.session.save(() => res.redirect(returnUrl));
});

router.post('/inspector/remove', (req, res) => {
	const inspectors = getExaminingInspectors(req);
	inspectors.splice(Number(req.body.index), 1);
	req.session.examinationInspectors = inspectors;
	req.session.save(() => res.redirect(req.body.returnUrl || `${req.baseUrl}/examination`));
});

router.get('/inspector/:index/remove', (req, res) => {
	const inspectors = getExaminingInspectors(req);
	const index = Number(req.params.index);
	const returnUrl = req.query.returnUrl || `${req.baseUrl}/examination`;
	const inspector = inspectors[index];
	if (!Number.isInteger(index) || index < 0 || !inspector) return res.redirect(returnUrl);

	res.render('projects/back-office/manage/examination/v6/inspector-remove-confirm', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		inspectorName: inspector.name,
		inspectorType: 'inspector',
		formAction: `${req.baseUrl}/inspector/${index}/remove`,
		returnUrl
	});
});

router.post('/inspector/:index/remove', (req, res) => {
	const inspectors = getExaminingInspectors(req);
	const index = Number(req.params.index);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	if (!Number.isInteger(index) || index < 0 || index >= inspectors.length) return res.redirect(returnUrl);

	inspectors.splice(index, 1);
	req.session.examinationInspectors = inspectors;
	if (req.session.pendingExamInspectorIndex === index) delete req.session.pendingExamInspectorIndex;
	else if (req.session.pendingExamInspectorIndex > index) req.session.pendingExamInspectorIndex--;
	req.session.notificationMessage = 'Inspector removed';
	req.session.save(() => res.redirect(returnUrl));
});

router.get(['/sound-unsound', '/sound-unsound.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/sound-unsound', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		planType: (req.session.planSoundness || '').toLowerCase(),
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post('/sound-unsound', (req, res) => {
	const planOutcome = normalizePlanOutcome(req.body['plan-soundness']);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;
	if (!planOutcome) {
		return res.status(400).render('projects/back-office/manage/examination/v6/sound-unsound', {
			caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
			planType: '',
			returnUrl,
			error: 'Select an answer'
		});
	}
	req.session.planSoundness = planOutcome;
	req.session.soundUnsoundDate = req.session.soundUnsoundDate || DateTime.now().toFormat('d/M/yyyy');
	req.session.save(() => res.redirect(returnUrl));
});

router.get('/final-report/sound-unsound', (req, res) => {
	res.render('projects/back-office/manage/examination/v6/sound-unsound', {
		caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
		planType: (req.session.planSoundness || '').toLowerCase(),
		finalReport: true,
		returnUrl: req.query.returnUrl || `${req.baseUrl}/examination`
	});
});

router.post('/final-report/sound-unsound', (req, res) => {
	const planOutcome = normalizePlanOutcome(req.body['plan-soundness']);
	const returnUrl = req.body.returnUrl || `${req.baseUrl}/examination`;

	if (!planOutcome) {
		return res.status(400).render('projects/back-office/manage/examination/v6/sound-unsound', {
			caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
			planType: '',
			finalReport: true,
			returnUrl,
			error: 'Select an answer'
		});
	}
	req.session.planSoundness = planOutcome;
	req.session.soundUnsoundDate = req.session.soundUnsoundDate || new Date().toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});
	req.session.examinationV3StatusState = 'report-issued';

	req.session.save(() => {
		res.redirect(`${req.baseUrl}/upload/final-report/upload-bo?returnUrl=${encodeURIComponent(returnUrl)}`);
	});
});

// Mount local examination routes.
router.use('/', require('./_add-hearing-estimates'));
router.use('/', require('./_add-hearing'));
router.use('/', require('./_cancel-hearing'));
router.use('/', require('./_edit-hearing'));
router.use('/', require('./_edit-hearing-estimates'));
router.use('/', require('./_plan-pause'));
router.use('/', uploadMiqsRouter);
router.use('/', uploadMainModsRouter);
router.use('/', uploadExaminationReportRouter);
router.use('/', uploadFinalReportRouter);
router.use('/', require('./_set-status'));
module.exports = router;