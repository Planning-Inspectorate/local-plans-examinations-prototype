const govukPrototypeKit = require('govuk-prototype-kit');
const router = govukPrototypeKit.requests.setupRouter();

router.use((req, res, next) => {
	res.locals.basePath = req.baseUrl || '';
	const render = res.render.bind(res);
	res.render = (view, ...args) => render(
		view === 'projects/back-office/manage/examination/v6/examination'
			? 'projects/back-office/manage/examination/v7/examination'
			: view,
		...args
	);
	next();
});

router.get('/examination.html', (req, res) => res.redirect(`${req.baseUrl}/examination`));
router.use('/', require('./_plan-pause'));
router.use('/', require('../v6/_routes'));

module.exports = router;
