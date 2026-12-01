const express = require('express');
const router = express.Router();
const { getSearchData } = require('../filters/_search-data');

function renderSearchPage(req, res) {
  const searchRequest = {
    session: req.session,
    query: { q: req.query.q, page: req.query.page }
  };
  res.render('projects/back-office/manage/search/v1/index', {
    ...getSearchData(searchRequest, '/projects/back-office/manage/search/v1', { searchPlanType: true }),
    sessionCaseRefs: (Array.isArray(req.session.cases) ? req.session.cases : []).map(plan => plan.caseRef)
  });
}

router.get('/', renderSearchPage);
router.get('/index', renderSearchPage);

module.exports = router;
