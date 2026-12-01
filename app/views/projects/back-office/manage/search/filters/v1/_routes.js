const express = require('express');
const router = express.Router();
const { getSearchData } = require('../_search-data');

function renderSearchPage(req, res) {
  res.render('projects/back-office/manage/search/filters/v1/index', {
    ...getSearchData(req, '/projects/back-office/manage/search/filters/v1', { roleFilters: true })
  });
}

router.get('/', renderSearchPage);
router.get('/index', renderSearchPage);

module.exports = router;