'use strict';

/**
 * Fyx's file skills: Files and documents (category 2), Collecting what you need (6), Life admin (10).
 * See ../README.md for the skill contract and ./REPORT.md for what each does and how it was tested.
 *
 * Also exported for other areas: textOf (the words inside a file), readInvoice, and createWatcher (the invoice watcher
 * main.js starts).
 */

const findFile = require('./find-file');
const organizeFolder = require('./organize-folder');
const findDuplicates = require('./find-duplicates');
const renameByContent = require('./rename-by-content');
const invoiceWatch = require('./invoice-watch');
const compareDocs = require('./compare-docs');
const prepareFolder = require('./prepare-folder');
const lifeAdmin = require('./life-admin');
const { textOf } = require('./text');
const { readInvoice } = require('./invoice');

/** @type {import('../skill').Skill[]} */
const skills = [
    findFile,
    organizeFolder,
    findDuplicates,
    renameByContent,
    invoiceWatch.skill,
    compareDocs,
    prepareFolder,
    ...lifeAdmin.skills,
];

module.exports = skills;
module.exports.skills = skills;
module.exports.textOf = textOf;
module.exports.readInvoice = readInvoice;
module.exports.createWatcher = invoiceWatch.createWatcher;
