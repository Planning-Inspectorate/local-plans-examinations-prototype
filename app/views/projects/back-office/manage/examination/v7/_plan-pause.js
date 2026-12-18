const govukPrototypeKit = require('govuk-prototype-kit');
const { DateTime } = require('luxon');
const { getExaminationDateError } = require('../v6/_date-validation');
const router = govukPrototypeKit.requests.setupRouter();

function getPauseCaseRef(req) {
	return req.session.data?.currentCaseRef || req.session.currentCaseRef || '';
}

router.use((req, res, next) => {
	res.locals.caseRef = getPauseCaseRef(req);
	next();
});

const DEFAULT_RETURN_PATH = '/examination';
const DATE_FORMAT = 'd/M/yyyy';
const WITHDRAWAL_EVIDENCE_KEY = 'withdrawalSupportingEvidence';
const pauseTemplates = new Set(['plan-pause', 'plan-pause-reason', 'plan-pause-actual-end']);

function pauseTemplate(path) {
	return `projects/back-office/manage/examination/${pauseTemplates.has(path) ? 'v7' : 'v6'}/${path}`;
}

function parseDateFields(day, month, year) {
	if (!day || !month || !year) return '';
	return `${parseInt(day, 10)}/${parseInt(month, 10)}/${year}`;
}

function resolveReturnUrl(req, value) {
	return value || `${req.baseUrl}${DEFAULT_RETURN_PATH}`;
}

function stepUrl(req, path, returnUrl) {
	return `${req.baseUrl}${path}?returnUrl=${encodeURIComponent(resolveReturnUrl(req, returnUrl))}`;
}

const historicalPauseFields = [
	{ path: 'plan-pause', field: 'date', value: 'planPauseDate', input: 'plan-pause-date' },
	{ path: 'plan-pause-reason', field: 'reason', value: 'planPauseReason', input: 'plan-pause-reason' },
	{ path: 'plan-pause-actual-end', field: 'actualEndDate', value: 'planPauseActualEndDate', input: 'plan-pause-actual-end-date' },
	{ path: 'plan-pause-decision', field: 'decision', value: 'planPauseDecision', input: 'plan-pause-decision' },
	{ path: 'plan-pause-decision-reason', field: 'decisionReason', value: 'planPauseDecisionReason', input: 'plan-pause-decision-reason' }
];

historicalPauseFields.filter(({ field }) => field === 'date' || field === 'actualEndDate').forEach(({ path, value, input }) => {
	router.post([`/${path}`, `/${path}.html`], (req, res, next) => {
		const day = String(req.body[`${input}-day`] || '').trim();
		const month = String(req.body[`${input}-month`] || '').trim();
		const year = String(req.body[`${input}-year`] || '').trim();
		const error = path === 'plan-pause-actual-end' && !day && !month && !year
			? '' : getExaminationDateError(day, month, year);
		if (error) {
			return res.status(400).render(pauseTemplate(path), {
				caseRef: getPauseCaseRef(req),
				[value]: `${day}/${month}/${year}`,
				pauseIndex: req.body.pauseIndex,
				newPause: req.body.newPause === 'true',
				pauseFlow: req.body.pauseFlow === 'true',
				isEdit: req.body.isEdit,
				returnUrl: resolveReturnUrl(req, req.body.returnUrl),
				error
			});
		}
		req.body[`${input}-day`] = day;
		req.body[`${input}-month`] = month;
		req.body[`${input}-year`] = year;
		next();
	});
});

historicalPauseFields.forEach(({ path, field, value, input }) => {
	router.get([`/${path}`, `/${path}.html`], (req, res, next) => {
		if (req.query.pauseIndex === undefined) return next();
		const pauseIndex = Number(req.query.pauseIndex);
		const pause = Number.isInteger(pauseIndex) && pauseIndex >= 0 && req.query.pauseIndex !== ''
			? req.session.examinationV6PauseHistory?.[pauseIndex] : null;
		if (!pause) return res.status(404).send('Pause not found');
		res.render(pauseTemplate(path), {
			caseRef: getPauseCaseRef(req),
			planPauseDecision: pause.decision || '',
			pauseResolved: pause.decision === 'Resolved' && !!pause.actualEndDate,
			[value]: pause[field] || '',
			pauseIndex,
			returnUrl: resolveReturnUrl(req, req.query.returnUrl)
		});
	});

	router.post([`/${path}`, `/${path}.html`], (req, res, next) => {
		if (req.body.pauseIndex === undefined || req.body.pauseIndex === '') return next();
		const pauseIndex = Number(req.body.pauseIndex);
		const pause = Number.isInteger(pauseIndex) && pauseIndex >= 0
			? req.session.examinationV6PauseHistory?.[pauseIndex] : null;
		if (!pause) return res.status(404).send('Pause not found');
		if (field === 'decision') {
			if (!['Resolved', 'Withdrawn'].includes(req.body[input])) return res.status(400).send('Choose a pause outcome');
			pause.decision = req.body[input];
			pause.status = pause.decision === 'Resolved' ? 'resolved' : 'withdrawn';
		} else if (field === 'date' || field === 'actualEndDate') {
			pause[field] = parseDateFields(req.body[`${input}-day`], req.body[`${input}-month`], req.body[`${input}-year`]);
		} else {
			pause[field] = (req.body[input] || '').trim();
		}
		if (field === 'reason') req.session.notificationMessage = 'Pause details updated';
		req.session.save(() => res.redirect(resolveReturnUrl(req, req.body.returnUrl)));
	});
});

router.get(['/plan-pause', '/plan-pause.html'], (req, res) => {
	const newPause = req.query.newPause === 'true';
	res.render('projects/back-office/manage/examination/v7/plan-pause', {
		caseRef: getPauseCaseRef(req),
		planPauseDate: req.query.pauseFlow === 'true' ? req.session.examinationV6PauseDraft?.date || '' : (newPause ? '' : (req.session.planPauseDate && req.session.planPauseDate !== '-' ? req.session.planPauseDate : '')),
		newPause,
		isEdit: req.query.isEdit === 'true',
		pauseFlow: req.query.pauseFlow === 'true',
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.get(['/withdrawn-date', '/withdrawn-date.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/withdrawn-date', {
		caseRef: getPauseCaseRef(req),
		withdrawnDate: req.session.withdrawnDate || '',
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post(['/withdrawn-date', '/withdrawn-date.html'], (req, res) => {
	const {
		'withdrawn-date-day': day,
		'withdrawn-date-month': month,
		'withdrawn-date-year': year,
		returnUrl
	} = req.body;

	req.session.withdrawnDate = parseDateFields(day, month, year) || req.session.withdrawnDate || '';
	req.session.save(() => {
		res.redirect(stepUrl(req, '/withdrawal-reason', returnUrl));
	});
});

router.post(['/plan-pause', '/plan-pause.html'], (req, res) => {
	const {
		'plan-pause-date-day': day,
		'plan-pause-date-month': month,
		'plan-pause-date-year': year,
		returnUrl
	} = req.body;

	const newPause = req.body.newPause === 'true';
	if (req.body.isEdit === 'true') {
		req.session.planPauseDate = parseDateFields(day, month, year);
		req.session.notificationMessage = 'Pause details updated';
		return req.session.save(() => res.redirect(resolveReturnUrl(req, returnUrl)));
	}
	req.session.examinationV6PauseDraft = {
		...(req.body.pauseFlow === 'true' ? req.session.examinationV6PauseDraft : {}),
		date: parseDateFields(day, month, year)
	};

	req.session.save(() => {
		res.redirect(`${stepUrl(req, '/plan-pause-reason', returnUrl)}&pauseFlow=true${newPause ? '&newPause=true' : ''}`);
	});
});

router.get(['/plan-pause-reason', '/plan-pause-reason.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v7/plan-pause-reason', {
		caseRef: getPauseCaseRef(req),
		planPauseReason: req.query.pauseFlow === 'true'
			? req.session.examinationV6PauseDraft?.reason ?? (req.query.newPause === 'true' ? '' : req.session.planPauseReason || '')
			: req.session.planPauseReason || '',
		newPause: req.query.newPause === 'true',
		pauseFlow: req.query.pauseFlow === 'true',
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post('/plan-pause-reason', (req, res) => {
	const { 'plan-pause-reason': reason, returnUrl } = req.body;

	if (req.body.pauseFlow === 'true') {
		req.session.examinationV6PauseDraft = { ...req.session.examinationV6PauseDraft, reason: (reason || '').trim() };
		return req.session.save(() => {
			res.redirect(`${stepUrl(req, '/plan-pause-actual-end', returnUrl)}&pauseFlow=true${req.body.newPause === 'true' ? '&newPause=true' : ''}`);
		});
	}

	req.session.planPauseReason = (reason || '').trim();
	req.session.notificationMessage = 'Pause details updated';
	req.session.save(() => res.redirect(resolveReturnUrl(req, returnUrl)));
});

router.get(['/plan-pause-actual-end', '/plan-pause-actual-end.html'], (req, res) => {
	const pauseFlow = req.query.pauseFlow === 'true';
	const newPause = req.query.newPause === 'true';
	res.render('projects/back-office/manage/examination/v7/plan-pause-actual-end', {
		caseRef: getPauseCaseRef(req),
		planPauseActualEndDate: newPause ? '' : req.session.planPauseActualEndDate || '',
		pauseFlow,
		newPause,
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post(['/plan-pause-actual-end', '/plan-pause-actual-end.html'], (req, res) => {
	const {
		'plan-pause-actual-end-date-day': day,
		'plan-pause-actual-end-date-month': month,
		'plan-pause-actual-end-date-year': year,
		returnUrl
	} = req.body;

	if (req.body.pauseFlow !== 'true') {
		req.session.planPauseActualEndDate = parseDateFields(day, month, year);
		return req.session.save(() => res.redirect(resolveReturnUrl(req, returnUrl)));
	}

	const draft = req.session.examinationV6PauseDraft;
	if (!draft?.date || typeof draft.reason !== 'string') return res.redirect(resolveReturnUrl(req, returnUrl));
	if (req.body.newPause === 'true') {
		if (!Array.isArray(req.session.examinationV6PauseHistory)) req.session.examinationV6PauseHistory = [];
		if (req.session.planPauseDate && req.session.planPauseDate !== '-') {
			req.session.examinationV6PauseHistory.push({
				date: req.session.planPauseDate,
				reason: req.session.planPauseReason || '',
				actualEndDate: req.session.planPauseActualEndDate || '',
				decision: req.session.planPauseDecision || '',
				decisionReason: req.session.planPauseDecisionReason || '',
				status: req.session.planPauseStatusState || ''
			});
		}
		delete req.session.planPauseActualEndDate;
	}
	req.session.planPauseDate = draft.date;
	delete req.session.planPauseEndDate;
	req.session.planPauseReason = draft.reason;
	req.session.planPauseActualEndDate = parseDateFields(day, month, year);
	delete req.session.examinationV6PauseDraft;

	// Remember the pre-pause examination status so a resolved pause can revert to it.
	if (req.session.planPauseStatusState !== 'paused') {
		req.session.planPauseStatusBefore = req.session.examinationV3StatusState || 'exam-in-progress';
	}
	req.session.planPauseStatusState = 'paused';
	req.session.examinationV3StatusState = 'paused';
	if (req.session.data) req.session.data.examinationV3StatusState = 'paused';
	delete req.session.planPauseDecision;
	delete req.session.planPauseDecisionReason;
	req.session.notificationMessage = 'Examination paused';

	req.session.save(() => {
		res.redirect(resolveReturnUrl(req, returnUrl));
	});
});

router.get(['/plan-pause-decision', '/plan-pause-decision.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/plan-pause-decision', {
		caseRef: getPauseCaseRef(req),
		planPauseDecision: req.session.planPauseDecision || '',
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post('/plan-pause-decision', (req, res) => {
	const { 'plan-pause-decision': decision, returnUrl } = req.body;

	req.session.planPauseDecision = decision || req.session.planPauseDecision || '';

	req.session.save(() => {
		if (req.session.planPauseDecision === 'Withdrawn') {
			return res.redirect(`${stepUrl(req, '/withdrawal-reason', returnUrl)}&fromPause=true`);
		}
		res.redirect(stepUrl(req, '/plan-pause-decision-reason', returnUrl));
	});
});

router.get('/withdrawal-reason', (req, res) => {
	res.render('projects/back-office/manage/examination/v6/withdrawal-reason', {
		caseRef: getPauseCaseRef(req),
		withdrawalReason: req.session.planPauseDecisionReason || '',
		returnUrl: resolveReturnUrl(req, req.query.returnUrl),
		fromPause: req.query.fromPause === 'true'
	});
});

router.post('/withdrawal-reason', (req, res) => {
	req.session.planPauseDecisionReason = (req.body['withdrawal-reason'] || '').trim();
	req.session.planPauseDecision = 'Withdrawn';
	req.session.save(() => {
		res.redirect(stepUrl(req, '/withdrawal-evidence', req.body.returnUrl));
	});
});

router.get('/withdrawal-evidence', (req, res) => {
	res.render('projects/back-office/manage/examination/v6/withdrawal-evidence', {
		caseRef: getPauseCaseRef(req),
		uploadedDocuments: req.session[WITHDRAWAL_EVIDENCE_KEY] || [],
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post('/withdrawal-evidence', (req, res) => {
	const fileData = req.session.data && req.session.data.fileData;
	try {
		req.session[WITHDRAWAL_EVIDENCE_KEY] = typeof fileData === 'string' ? JSON.parse(fileData) : (fileData || []);
	} catch (error) {
		req.session[WITHDRAWAL_EVIDENCE_KEY] = [];
	}
	req.session.save(() => {
		res.redirect(stepUrl(req, '/withdrawal-check-answers', req.body.returnUrl));
	});
});

router.get('/withdrawal-check-answers', (req, res) => {
	const withdrawnDate = DateTime.fromFormat(req.session.withdrawnDate || '', DATE_FORMAT);
	res.render('projects/back-office/manage/examination/v6/withdrawal-check-answers', {
		caseRef: getPauseCaseRef(req),
		withdrawnDate: withdrawnDate.isValid ? withdrawnDate.toFormat('d MMMM yyyy') : (req.session.withdrawnDate || ''),
		withdrawalReason: req.session.planPauseDecisionReason || '',
		uploadedDocuments: req.session[WITHDRAWAL_EVIDENCE_KEY] || [],
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post('/withdrawal-check-answers', (req, res) => {
	req.session.planPauseDecision = 'Withdrawn';
	req.session.planPauseStatusState = 'withdrawn';
	req.session.examinationV3StatusState = 'withdrawn';
	if (req.session.data) req.session.data.examinationV3StatusState = 'withdrawn';
	req.session.withdrawnDate = req.session.withdrawnDate || DateTime.now().toFormat(DATE_FORMAT);
	req.session.save(() => {
		res.redirect(resolveReturnUrl(req, req.body.returnUrl));
	});
});

router.get(['/plan-pause-decision-reason', '/plan-pause-decision-reason.html'], (req, res) => {
	res.render('projects/back-office/manage/examination/v6/plan-pause-decision-reason', {
		caseRef: getPauseCaseRef(req),
		planPauseDecision: req.session.planPauseDecision || '',
		planPauseDecisionReason: req.session.planPauseDecisionReason || '',
		pauseResolved: req.session.planPauseDecision === 'Resolved' && !!req.session.planPauseActualEndDate,
		returnUrl: resolveReturnUrl(req, req.query.returnUrl)
	});
});

router.post('/plan-pause-decision-reason', (req, res) => {
	const { 'plan-pause-decision-reason': reason, returnUrl } = req.body;

	req.session.planPauseDecisionReason = (reason || '').trim();

	if (req.session.planPauseDecision === 'Withdrawn') {
		req.session.planPauseStatusState = 'withdrawn';
		req.session.examinationV3StatusState = 'withdrawn';
		if (req.session.data) req.session.data.examinationV3StatusState = 'withdrawn';
		req.session.withdrawnDate = req.session.withdrawnDate || DateTime.now().toFormat(DATE_FORMAT);
	} else if (req.session.planPauseDecision === 'Resolved') {
		req.session.planPauseStatusState = 'resolved';
		req.session.examinationV3StatusState = req.session.planPauseStatusBefore || req.session.examinationV3StatusState || 'exam-in-progress';
		if (req.session.data) req.session.data.examinationV3StatusState = req.session.examinationV3StatusState;
		delete req.session.planPauseStatusBefore;
	}

	req.session.save(() => {
		res.redirect(resolveReturnUrl(req, returnUrl));
	});
});

module.exports = router;
