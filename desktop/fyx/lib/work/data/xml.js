'use strict';

/**
 * A small XML reader for Office parts (.xlsx is a zip of XML). Two modes:
 *   strict  (default) says why a document is not well-formed: used to check every workbook Fyx writes.
 *   lenient keeps going past small faults: used to read workbooks other apps wrote.
 * A node is { name, local, attrs, children } where children are nodes or strings. No DTDs, no external entities.
 */

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const NAME_RE = /^[A-Za-z_][\w.:-]*$/;
// Characters XML 1.0 does not allow at all (tab, newline and carriage return are fine).
const BAD_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/;

function decodeEntities(text, strict) {
    if (text.indexOf('&') < 0) {
        return text;
    }
    return text.replace(/&(?:(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);)?/g, (whole, body) => {
        if (!body) {
            if (strict) {
                throw new Error('a bare "&" in the text (it must be written &amp;)');
            }
            return '&';
        }
        if (body[0] === '#') {
            const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
            if (!(code > 0 && code <= 0x10ffff)) {
                if (strict) {
                    throw new Error(`a character reference out of range (${whole})`);
                }
                return '';
            }
            return String.fromCodePoint(code);
        }
        if (NAMED[body] !== undefined) {
            return NAMED[body];
        }
        if (strict) {
            throw new Error(`an unknown entity ${whole}`);
        }
        return whole;
    });
}

/** "x:row" → "row". */
const localName = (name) => {
    const at = name.indexOf(':');
    return at < 0 ? name : name.slice(at + 1);
};

/**
 * Parses an XML document. Returns the root element.
 * @param {string} src
 * @param {{ strict?: boolean }} [options]
 */
function parseXml(src, options = {}) {
    const strict = options.strict !== false;
    const text = String(src);
    const n = text.length;
    let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    const top = { name: '#document', local: '#document', attrs: {}, children: [] };
    const stack = [top];
    const fail = (why) => {
        const line = text.slice(0, i).split('\n').length;
        throw new Error(`not well-formed XML (line ${line}): ${why}`);
    };
    const addText = (raw, isCdata) => {
        if (!raw) {
            return;
        }
        if (strict && BAD_CHAR_RE.test(raw)) {
            fail('a control character XML does not allow');
        }
        const parent = stack[stack.length - 1];
        if (parent === top) {
            if (raw.trim() && strict) {
                fail('text outside the root element');
            }
            return;
        }
        let value;
        try {
            value = isCdata ? raw : decodeEntities(raw, strict);
        } catch (error) {
            fail(error.message);
        }
        parent.children.push(value);
    };
    let sawRoot = false;
    while (i < n) {
        const lt = text.indexOf('<', i);
        if (lt < 0) {
            addText(text.slice(i), false);
            break;
        }
        if (lt > i) {
            addText(text.slice(i, lt), false);
        }
        i = lt;
        if (text.startsWith('<!--', lt)) {
            const end = text.indexOf('-->', lt + 4);
            if (end < 0) {
                fail('a comment that never closes');
            }
            i = end + 3;
            continue;
        }
        if (text.startsWith('<![CDATA[', lt)) {
            const end = text.indexOf(']]>', lt + 9);
            if (end < 0) {
                fail('a CDATA section that never closes');
            }
            addText(text.slice(lt + 9, end), true);
            i = end + 3;
            continue;
        }
        if (text.startsWith('<?', lt)) {
            const end = text.indexOf('?>', lt + 2);
            if (end < 0) {
                fail('a <? ?> instruction that never closes');
            }
            if (strict && lt !== (text.charCodeAt(0) === 0xfeff ? 1 : 0) && /^<\?xml[\s?]/i.test(text.slice(lt, lt + 6))) {
                fail('the <?xml ?> declaration is not at the very start');
            }
            i = end + 2;
            continue;
        }
        if (text.startsWith('<!', lt)) {
            if (strict) {
                fail('a DOCTYPE (Office files never have one)');
            }
            const end = text.indexOf('>', lt);
            i = end < 0 ? n : end + 1;
            continue;
        }
        if (text[lt + 1] === '/') {
            const end = text.indexOf('>', lt);
            if (end < 0) {
                fail('a closing tag that never ends');
            }
            const name = text.slice(lt + 2, end).trim();
            const open = stack[stack.length - 1];
            if (open === top || open.name !== name) {
                if (strict) {
                    fail(`</${name}> does not close <${open === top ? '' : open.name}>`);
                }
                // Lenient: close up to the matching element when there is one, else ignore the stray tag.
                const at = stack.map((s) => s.name).lastIndexOf(name);
                if (at > 0) {
                    stack.length = at;
                }
            } else {
                stack.pop();
            }
            i = end + 1;
            continue;
        }
        // A start tag: the name, then attributes with quoted values (a ">" may sit inside a value).
        let j = lt + 1;
        while (j < n && !/[\s/>]/.test(text[j])) {
            j++;
        }
        const name = text.slice(lt + 1, j);
        if (!NAME_RE.test(name)) {
            if (strict) {
                fail(`a bad element name "${name}"`);
            }
            addText('<', true);
            i = lt + 1;
            continue;
        }
        const attrs = {};
        let selfClosing = false;
        for (;;) {
            while (j < n && /\s/.test(text[j])) {
                j++;
            }
            if (j >= n) {
                fail(`<${name}> never ends`);
            }
            if (text[j] === '>') {
                j++;
                break;
            }
            if (text[j] === '/' && text[j + 1] === '>') {
                selfClosing = true;
                j += 2;
                break;
            }
            const start = j;
            while (j < n && !/[\s=/>]/.test(text[j])) {
                j++;
            }
            const attrName = text.slice(start, j);
            if (!NAME_RE.test(attrName)) {
                fail(`a bad attribute name "${attrName}" on <${name}>`);
            }
            while (j < n && /\s/.test(text[j])) {
                j++;
            }
            if (text[j] !== '=') {
                if (strict) {
                    fail(`the attribute ${attrName} on <${name}> has no value`);
                }
                attrs[attrName] = '';
                continue;
            }
            j++;
            while (j < n && /\s/.test(text[j])) {
                j++;
            }
            const quote = text[j];
            if (quote !== '"' && quote !== "'") {
                fail(`the attribute ${attrName} on <${name}> is not quoted`);
            }
            const close = text.indexOf(quote, j + 1);
            if (close < 0) {
                fail(`the attribute ${attrName} on <${name}> never closes its quote`);
            }
            const raw = text.slice(j + 1, close);
            if (strict && raw.includes('<')) {
                fail(`a "<" inside the attribute ${attrName}`);
            }
            if (strict && Object.prototype.hasOwnProperty.call(attrs, attrName)) {
                fail(`the attribute ${attrName} twice on <${name}>`);
            }
            try {
                attrs[attrName] = decodeEntities(raw, strict);
            } catch (error) {
                fail(error.message);
            }
            j = close + 1;
        }
        const node = { name, local: localName(name), attrs, children: [] };
        const parent = stack[stack.length - 1];
        if (parent === top) {
            if (sawRoot && strict) {
                fail('a second root element');
            }
            sawRoot = true;
        }
        parent.children.push(node);
        if (!selfClosing) {
            stack.push(node);
        }
        i = j;
    }
    if (stack.length > 1) {
        if (strict) {
            fail(`<${stack[stack.length - 1].name}> is never closed`);
        }
    }
    const root = top.children.find((c) => typeof c === 'object');
    if (!root) {
        throw new Error('not well-formed XML: there is no root element');
    }
    return root;
}

/** The child elements of a node, optionally only those with this local name. */
function kids(node, local) {
    if (!node || !node.children) {
        return [];
    }
    return node.children.filter((c) => typeof c === 'object' && (!local || c.local === local));
}

/** The first child element with this local name. */
function kid(node, local) {
    if (!node || !node.children) {
        return undefined;
    }
    return node.children.find((c) => typeof c === 'object' && c.local === local);
}

/** All the text inside a node, in order. */
function textOf(node) {
    if (typeof node === 'string') {
        return node;
    }
    if (!node || !node.children) {
        return '';
    }
    let out = '';
    for (const c of node.children) {
        out += typeof c === 'string' ? c : textOf(c);
    }
    return out;
}

/** An attribute by its local name ("r:id" found as "id" too). */
function attr(node, local) {
    if (!node) {
        return undefined;
    }
    if (node.attrs[local] !== undefined) {
        return node.attrs[local];
    }
    for (const key of Object.keys(node.attrs)) {
        if (localName(key) === local) {
            return node.attrs[key];
        }
    }
    return undefined;
}

/** Text made safe for XML: & < > (and quotes in attributes), and characters XML cannot hold dropped. */
function escapeXml(value, inAttribute = false) {
    let s = String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
    // A lone half of a surrogate pair is not a character either.
    s = s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
    s = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (inAttribute) {
        s = s.replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;').replace(/\t/g, '&#9;');
    }
    return s;
}

module.exports = { parseXml, kids, kid, textOf, attr, escapeXml, decodeEntities, localName };
