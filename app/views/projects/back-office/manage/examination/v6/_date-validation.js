const { DateTime } = require('luxon');

function getExaminationDateError(day, month, year) {
	const values = [day, month, year].map((value) => String(value || '').trim());
	if (values.some((value) => !value)) return 'Enter a valid date';
	if (!/^\d{1,2}$/.test(values[0]) || !/^\d{1,2}$/.test(values[1]) || !/^\d{4}$/.test(values[2])) {
		return 'Enter a valid date';
	}

	const date = DateTime.fromObject({ day: Number(values[0]), month: Number(values[1]), year: Number(values[2]) });
	return date.isValid && date.day === Number(values[0]) && date.month === Number(values[1]) && date.year === Number(values[2])
		? ''
		: 'Enter a valid date';
}

module.exports = { getExaminationDateError };
