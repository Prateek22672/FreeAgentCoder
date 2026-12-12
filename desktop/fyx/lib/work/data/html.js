'use strict';

/**
 * Tables out of copied HTML, as Chrome, Edge and Excel put them on the clipboard: the Windows "HTML Format" header
 * (Version:0.9 StartHTML:...), <!--StartFragment--> markers, inline styles, <th>/<td> with colspan and rowspan,
 * <thead>/<tbody>/<tfoot>, links, <br> and <p> inside cells, entities, and tables inside tables.
 */

const NAMED = {
    nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', lsquo: '‘',
    rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', middot: '·', copy: '©',
    reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', times: '×',
    divide: '÷', deg: '°', plusmn: '±', frac12: '½', frac14: '¼', frac34: '¾', para: '¶',
    sect: '§', laquo: '«', raquo: '»', zwj: '‍', zwnj: '‌', shy: '­', thinsp: ' ',
    ensp: ' ', emsp: ' ', rarr: '→', larr: '←', check: '✓', iexcl: '¡', iquest: '¿',
};

function decodeHtml(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (whole, body) => {
        if (body[0] === '#') {
            const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
        }
        const v = NAMED[body.toLowerCase()];
        return v !== undefined && (whole.endsWith(';') || /^(nbsp|amp|lt|gt|quot)$/i.test(body)) ? v : whole;
    });
}

/** The markup of a clipboard HTML payload, without the Windows header, and only the copied fragment if marked. */
function fragmentOf(html) {
    let s = String(html || '');
    if (/^\s*Version:\d/.test(s)) {
        const start = s.search(/<(!--StartFragment|html|body|table|!DOCTYPE)/i);
        s = start >= 0 ? s.slice(start) : s;
    }
    const a = s.indexOf('<!--StartFragment-->');
    const b = s.indexOf('<!--EndFragment-->');
    if (a >= 0 && b > a) {
        // The fragment may open inside a table whose <table> tag sits before the marker (Excel does this): keep the
        // whole document then, the table walk below copes with either.
        const inner = s.slice(a + 20, b);
        if (/<table/i.test(inner) || !/<table/i.test(s)) {
            s = inner;
        }
    }
    return s;
}

const TAG_RE = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<!--[\s\S]*?-->|([^<]+)|</g;
const BLOCK = new Set(['p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'blockquote', 'pre', 'dt', 'dd']);

function attrNumber(attrs, name) {
    const m = new RegExp(`\\b${name}\\s*=\\s*["']?\\s*(\\d+)`, 'i').exec(attrs || '');
    const n = m ? parseInt(m[1], 10) : 1;
    return n >= 1 ? Math.min(n, 1000) : 1;
}

/**
 * Every table in the HTML: [{ grid: string[][], headerRows: number, depth: number, hasInner: boolean }]. Cells spanning
 * rows repeat their text down; header cells spanning columns repeat across (so group labels reach every column);
 * data cells spanning columns fill the first slot only.
 */
function htmlTables(html) {
    const src = fragmentOf(html).replace(/<(script|style|noscript|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');
    const tables = [];
    const stack = [];
    const cur = () => stack[stack.length - 1];
    const addText = (t) => {
        const table = cur();
        if (table && table.cell) {
            table.cell.text += t;
        }
    };
    let m;
    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(src))) {
        if (m[4] !== undefined) {
            addText(m[4].replace(/[\s]+/g, ' '));
            continue;
        }
        if (!m[2]) {
            continue;
        }
        const closing = m[1] === '/';
        const tag = m[2].toLowerCase();
        const attrs = m[3] || '';
        const table = cur();
        switch (tag) {
            case 'table':
                if (!closing) {
                    if (table) {
                        table.hasInner = true;
                    }
                    stack.push({ rows: [], row: null, cell: null, section: 'body', depth: stack.length, parentCell: table ? table.cell : null, hasInner: false });
                } else if (table) {
                    finishCell(table);
                    finishRow(table);
                    stack.pop();
                    tables.push(table);
                    // An inner table's text also reads into the outer cell, a line per row.
                    if (table.parentCell) {
                        table.parentCell.text += '\n' + table.rows.map((r) => r.cells.map((c) => cellText(c.text)).filter(Boolean).join(' ')).join('\n') + '\n';
                    }
                }
                break;
            case 'thead':
            case 'tbody':
            case 'tfoot':
                if (table) {
                    finishCell(table);
                    finishRow(table);
                    table.section = closing ? 'body' : tag === 'thead' ? 'head' : tag === 'tfoot' ? 'foot' : 'body';
                }
                break;
            case 'tr':
                if (table) {
                    finishCell(table);
                    finishRow(table);
                    if (!closing) {
                        table.row = { cells: [], section: table.section };
                    }
                }
                break;
            case 'td':
            case 'th':
                if (table) {
                    finishCell(table);
                    if (!closing) {
                        if (!table.row) {
                            table.row = { cells: [], section: table.section };
                        }
                        table.cell = { text: '', th: tag === 'th', colspan: attrNumber(attrs, 'colspan'), rowspan: attrNumber(attrs, 'rowspan') };
                    }
                }
                break;
            case 'br':
                addText('\n');
                break;
            case 'caption':
                break;
            default:
                if (BLOCK.has(tag)) {
                    addText('\n');
                }
        }
    }
    // Unclosed tables (a fragment cut short) still count.
    while (stack.length) {
        const t = stack.pop();
        finishCell(t);
        finishRow(t);
        tables.push(t);
    }
    return tables.map((t) => buildGrid(t));
}

function finishCell(table) {
    if (table.cell && table.row) {
        table.row.cells.push(table.cell);
    }
    table.cell = null;
}

function finishRow(table) {
    if (table.row && table.row.cells.length) {
        table.rows.push(table.row);
    }
    table.row = null;
}

function cellText(raw) {
    return decodeHtml(raw)
        .replace(/[    ]/g, ' ')
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}

function buildGrid(table) {
    const grid = [];
    const taken = [];
    let headerRows = 0;
    let stillHeader = true;
    table.rows.forEach((row, r) => {
        grid[r] = grid[r] || [];
        taken[r] = taken[r] || [];
        const isHead = row.section === 'head' || (row.cells.length > 0 && row.cells.every((c) => c.th) && row.section !== 'foot');
        if (stillHeader && isHead) {
            headerRows = r + 1;
        } else {
            stillHeader = false;
        }
        let col = 0;
        for (const cell of row.cells) {
            while (taken[r][col]) {
                col++;
            }
            const text = cellText(cell.text);
            for (let dr = 0; dr < cell.rowspan && r + dr < table.rows.length; dr++) {
                grid[r + dr] = grid[r + dr] || [];
                taken[r + dr] = taken[r + dr] || [];
                for (let dc = 0; dc < cell.colspan; dc++) {
                    taken[r + dr][col + dc] = true;
                    const spread = dc === 0 || (stillHeader && isHead);
                    grid[r + dr][col + dc] = spread ? text : '';
                }
            }
            col += cell.colspan;
        }
    });
    const width = Math.max(0, ...grid.map((g) => g.length));
    for (const g of grid) {
        for (let c = 0; c < width; c++) {
            if (g[c] === undefined) {
                g[c] = '';
            }
        }
    }
    return { grid, headerRows, depth: table.depth, hasInner: table.hasInner };
}

/**
 * Column names from several header rows: the labels down each column, a repeat said once ("Name" spanning two rows),
 * a group label put before its sub-label ("Contact Email").
 */
function joinHeaderRows(rows) {
    if (rows.length === 0) {
        return [];
    }
    const width = rows[0].length;
    const names = [];
    for (let c = 0; c < width; c++) {
        const labels = [];
        for (const row of rows) {
            const v = row[c] || '';
            if (v && labels[labels.length - 1] !== v) {
                labels.push(v);
            }
        }
        names.push(labels.join(' '));
    }
    return names;
}

/**
 * The best data table in copied HTML as raw rows (header first) plus how many header rows it had, or null.
 * "Best": the most cells among tables of 2+ rows, preferring ones without tables inside (layout tables hold the real one).
 */
function bestHtmlTable(html) {
    const tables = htmlTables(html).filter((t) => t.grid.length >= 1 && t.grid[0].length >= 1);
    if (tables.length === 0) {
        return null;
    }
    const size = (t) => t.grid.length * (t.grid[0] ? t.grid[0].length : 0);
    const ranked = tables.slice().sort((a, b) => Number(a.hasInner) - Number(b.hasInner) || size(b) - size(a));
    const best = ranked.find((t) => t.grid.length >= 2) || ranked[0];
    if (best.headerRows > 1) {
        const header = joinHeaderRows(best.grid.slice(0, best.headerRows));
        return { rows: [header, ...best.grid.slice(best.headerRows)], headerRows: 1, hadHeader: true };
    }
    return { rows: best.grid, headerRows: best.headerRows, hadHeader: best.headerRows === 1 };
}

/** Plain text of HTML (for clipboard HTML that holds no table). */
function htmlToText(html) {
    return cellText(
        fragmentOf(html)
            .replace(/<(script|style|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
            .replace(/<!--[\s\S]*?-->/g, '')
            .replace(/[\r\n]+/g, ' ')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, '\n')
            .replace(/<\/(td|th)\s*>/gi, '\t')
            .replace(/<[^>]+>/g, ''),
    );
}

module.exports = { htmlTables, bestHtmlTable, joinHeaderRows, decodeHtml, fragmentOf, htmlToText };
