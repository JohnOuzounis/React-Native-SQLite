import { Op } from './operations';

const VALID_OPERATORS = new Set(Object.values(Op));

const quoteIdent = name => `\`${String(name).replace(/`/g, '``')}\``;

const toInt = (value, label) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) {
        throw new TypeError(`${label} must be a non-negative integer`);
    }
    return n;
};

/**
 * Single place that turns a JS value into a SQL literal.
 * - Dates are written as UTC 'YYYY-MM-DD HH:MM:SS.mmm' so they sort/compare
 *   consistently with DATETIME('now').
 * - { sql: '...' } objects are raw SQL fragments (used by sqlite.fn()).
 */
export const serializeValue = value => {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'string') return `'${value.replace(/'/g, "''")}'`;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) {
            throw new TypeError(`Cannot serialize number ${value}`);
        }
        return value;
    }
    if (typeof value === 'bigint') return value.toString();
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) {
            throw new TypeError('Cannot serialize an invalid Date');
        }
        return `'${value.toISOString().replace('T', ' ').replace('Z', '')}'`;
    }
    if (typeof value === 'object' && typeof value.sql === 'string') {
        return value.sql;
    }
    throw new TypeError(`Unsupported value type: ${typeof value}`);
};

export const generateColumns = (attributes, include) => {
    if (!attributes || attributes.length === 0) return '*';

    const processIncludeColumns = includeArray => {
        return includeArray.flatMap(joinObj => {
            const columns = (joinObj.attributes || []).map(attr => {
                if (Array.isArray(attr)) {
                    const func = attr[0];
                    const alias = attr[1];
                    return `${func} AS ${alias}`;
                }
                return `${joinObj.model}.${attr}`;
            });

            if (joinObj.include) {
                return [...columns, ...processIncludeColumns(joinObj.include)];
            }
            return columns;
        });
    };

    const mainColumns = attributes.map(attr => {
        if (Array.isArray(attr)) {
            const func = attr[0];
            const alias = attr[1];
            return `${func} AS ${alias}`;
        }
        return attr;
    });

    const includeColumns = include ? processIncludeColumns(include) : [];

    return [...mainColumns, ...includeColumns].join(', ');
};

const isOperatorObject = value =>
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date);

export const generateWhereClause = (modelName, where) => {
    if (!where || Object.keys(where).length === 0) return '';

    const column = key => `${quoteIdent(modelName)}.${quoteIdent(key)}`;

    const buildCondition = ([key, condition]) => {
        if (Array.isArray(condition)) {
            const values = condition.map(v => serializeValue(v)).join(', ');
            return `${column(key)} ${Op.IN} (${values})`;
        }

        if (condition === null) {
            return `${column(key)} ${Op.IS} NULL`;
        }

        if (isOperatorObject(condition)) {
            const clauses = Object.entries(condition).map(([op, value]) => {
                if (!VALID_OPERATORS.has(op)) {
                    throw new Error(`Unsupported operator: ${op}`);
                }
                if (Array.isArray(value)) {
                    const values = value.map(v => serializeValue(v)).join(', ');
                    return `${column(key)} ${op} (${values})`;
                }

                return `${column(key)} ${op} ${serializeValue(value)}`;
            });
            return clauses.join(' AND ');
        }

        return `${column(key)} ${Op.EQ} ${serializeValue(condition)}`;
    };

    const buildClause = where => {
        return Object.entries(where)
            .map(([key, value]) => {
                if (key === Op.OR || key === Op.AND) {
                    const subConditions = value
                        .map(subWhere => `${buildClause(subWhere)}`)
                        .join(` ${key} `);
                    return `(${subConditions})`;
                } else {
                    return buildCondition([key, value]);
                }
            })
            .join(` ${Op.AND} `);
    };

    return ` WHERE ${buildClause(where)}`;
};

export const generateLimitClause = limit =>
    limit ? ` LIMIT ${toInt(limit, 'limit')}` : '';
export const generateOffsetClause = offset =>
    offset ? ` OFFSET ${toInt(offset, 'offset')}` : '';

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

export const generateIncludeClause = (modelName, include = []) => {
    if (include.length === 0) return '';

    const processInclude = includeArray => {
        return includeArray
            .map(joinObj => {
                const {
                    model,
                    on,
                    type = 'INNER',
                    include: nestedInclude = [],
                    target = modelName,
                } = joinObj;
                const [leftCol, rightCol] = on;

                let joinClause = ` ${type.toUpperCase()} JOIN ${model} ON ${target}.${leftCol} = ${model}.${rightCol}`;

                if (nestedInclude.length) {
                    joinClause += processInclude(nestedInclude);
                }

                return joinClause;
            })
            .join(' ');
    };

    return processInclude(include);
};

export const getConflictColumns = attributes =>
    Object.keys(attributes).filter(
        attr => attributes[attr].primaryKey || attributes[attr].unique,
    );

export const generateConflictClause = conflictColumns => {
    const conflictClause =
        conflictColumns && conflictColumns.length > 0
            ? ` ON CONFLICT(${conflictColumns.join(', ')})`
            : '';

    return conflictClause;
};

export const getGroupedResults = (results, model, include, sqlite) => {
    if (!include) return results;

    const pk = Object.keys(model.attributes).find(
        attr => model.attributes[attr].primaryKey,
    );

    const processInclude = (
        groupedResult,
        result,
        includeArray,
        parentModel,
    ) => {
        includeArray.forEach(inc => {
            const {
                model: incModel,
                attributes: incAttributes,
                on,
                as = incModel,
                target = parentModel.modelName,
                include: nestedInclude = [],
            } = inc;

            const groupModel = sqlite.models[target];
            const foreignKey = on[1];

            const hasOneAssoc = groupModel.associations?.hasOne?.find(
                assoc =>
                    assoc.target === incModel &&
                    assoc.foreignKey === foreignKey,
            );

            const hasManyAssoc = groupModel.associations?.hasMany?.find(
                assoc =>
                    assoc.target === incModel &&
                    assoc.foreignKey === foreignKey,
            );

            const belongsToManyAssoc = sqlite.models[
                incModel
            ].associations?.belongsToMany?.find(
                assoc => assoc.through === target,
            );

            const relatedItem = {};
            incAttributes.forEach(attr => {
                const key = Array.isArray(attr) ? attr[1] : attr;
                relatedItem[key] = result[key];
                delete groupedResult[key];
            });

            if (hasOneAssoc) {
                groupedResult[as] = relatedItem;
            } else if (hasManyAssoc || belongsToManyAssoc) {
                if (!groupedResult[as]) {
                    groupedResult[as] = [];
                }

                groupedResult[as].push(relatedItem);
            }

            if (nestedInclude.length) {
                processInclude(
                    relatedItem,
                    result,
                    nestedInclude,
                    sqlite.models[incModel],
                );
            }
        });
    };

    return results.reduce((acc, result) => {
        let groupedResult = acc.find(item => item[pk] === result[pk]);

        if (!groupedResult) {
            groupedResult = { ...result };
            acc.push(groupedResult);
        }

        processInclude(groupedResult, result, include, model);

        return acc;
    }, []);
};
