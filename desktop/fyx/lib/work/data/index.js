'use strict';

/**
 * Fyx's data skills: copied text and data (category 4) and spreadsheets and lists (category 7).
 * See ../README.md for the skill contract and REPORT.md here for what each does and how it was tested.
 */

const copied = require('./copied');
const sheets = require('./sheets');

module.exports = [...copied, ...sheets];
