import { Op } from '../operations';

const COMPARISON_OPERATORS = new Set([
    Op.EQ,
    Op.NE,
    Op.GT,
    Op.GTE,
    Op.LT,
    Op.LTE,
    Op.IN,
    Op.NOT_IN,
    Op.IS,
]);

// Backticks (not quotes): SQLite never falls back to treating a backtick-quoted
// name as a string literal, so a typo'd column is an error instead of a silent no-op.
export const quoteIdent = name => `\`${String(name).replace(/`/g, '``')}\``;

const toInt = (value, label) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) {
        throw new TypeError(`${label} must be a non-negative integer`);
    }
    return n;
};

/** { sql: '...' } marks a trusted raw SQL fragment (what builders wrap sqlite.fn() output in). */
export const isRaw = value =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof Uint8Array) &&
    typeof value.sql === 'string';

/** JS value -> value expo-sqlite can bind. Dates become UTC 'YYYY-MM-DD HH:MM:SS.mmm'. */
export const toBindValue = value => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string') return value;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) {
            throw new TypeError(`Cannot bind number ${value}`);
        }
        return value;
    }
    if (typeof value === 'bigint') return value.toString();
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) {
            throw new TypeError('Cannot bind an invalid Date');
        }
        return value.toISOString().replace('T', ' ').replace('Z', '');
    }
    if (value instanceof Uint8Array) return value;
    throw new TypeError(`Unsupported value type: ${typeof value}`);
};

/**
 * Collects bound values in the order their placeholders appear in the SQL.
 * Builders must build SQL fragments in the same order they concatenate them.
 */
export const createBinder = () => {
    const params = [];
    const bind = value => {
        if (isRaw(value)) return value.sql;
        params.push(toBindValue(value));
        return '?';
    };
    return { params, bind };
};

const isOperatorObject = value =>
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof Uint8Array) &&
    !isRaw(value);

export const generateWhereClause = (modelName, where, { bind }) => {
    if (!where || Object.keys(where).length === 0) return '';

    const column = key => `${quoteIdent(modelName)}.${quoteIdent(key)}`;

    const compare = (key, op, value) => {
        if (!COMPARISON_OPERATORS.has(op)) {
            throw new Error(`Unsupported operator: ${op}`);
        }

        if (op === Op.IN || op === Op.NOT_IN) {
            if (!Array.isArray(value)) {
                throw new Error(`Operator ${op} requires an array (${key})`);
            }
            return `${column(key)} ${op} (${value.map(v => bind(v)).join(', ')})`;
        }

        if (Array.isArray(value)) {
            throw new Error(`Operator ${op} does not accept an array (${key})`);
        }

        if (value === null) {
            if (op === Op.EQ || op === Op.IS) return `${column(key)} IS NULL`;
            if (op === Op.NE) return `${column(key)} IS NOT NULL`;
        }

        return `${column(key)} ${op} ${bind(value)}`;
    };

    const buildCondition = (key, condition) => {
        // `where: { id: undefined }` must never silently widen a query/delete
        if (condition === undefined) {
            throw new Error(`Undefined value in where for "${key}"`);
        }
        if (Array.isArray(condition)) return compare(key, Op.IN, condition);
        if (condition === null) return compare(key, Op.IS, null);

        if (isOperatorObject(condition)) {
            const entries = Object.entries(condition);
            if (entries.length === 0) {
                throw new Error(`Empty operator object in where for "${key}"`);
            }
            return entries.map(([op, v]) => compare(key, op, v)).join(' AND ');
        }

        return compare(key, Op.EQ, condition);
    };

    const buildClause = where => {
        return Object.entries(where)
            .map(([key, value]) => {
                if (key === Op.OR || key === Op.AND) {
                    if (!Array.isArray(value) || value.length === 0) {
                        throw new Error(`${key} requires a non-empty array`);
                    }
                    const subConditions = value
                        .map(subWhere => `${buildClause(subWhere)}`)
                        .join(` ${key} `);
                    return `(${subConditions})`;
                }
                return buildCondition(key, value);
            })
            .join(` ${Op.AND} `);
    };

    return ` WHERE ${buildClause(where)}`;
};

// LIMIT / OFFSET are bound too. SQLite has no OFFSET without LIMIT, so LIMIT -1 = "no limit".
export const generateLimitOffsetClause = (limit, offset, { bind }) => {
    const lim = limit ? toInt(limit, 'limit') : null;
    const off = offset ? toInt(offset, 'offset') : null;
    if (lim === null && off === null) return '';

    let clause = ` LIMIT ${bind(lim ?? -1)}`;
    if (off !== null) clause += ` OFFSET ${bind(off)}`;
    return clause;
};

export const generateOrderByClause = (model, order) => {
    if (!order || order.length === 0) return '';

    const parts = order.map(([col, dir]) => {
        const direction =
            String(dir ?? 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
        return `${quoteIdent(model)}.${quoteIdent(col)} ${direction}`;
    });
    return ` ORDER BY ${parts.join(', ')}`;
};

export const generateGroupByClause = (model, group) => {
    if (!group || group.length === 0) return '';

    return ` GROUP BY ${group
        .map(col => `${quoteIdent(model)}.${quoteIdent(col)}`)
        .join(', ')}`;
};

export const generateConflictClause = conflictColumns => {
    const conflictClause =
        conflictColumns && conflictColumns.length > 0
            ? ` ON CONFLICT(${conflictColumns.map(quoteIdent).join(', ')})`
            : '';

    return conflictClause;
};
