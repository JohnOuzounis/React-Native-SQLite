import { generateConflictClause, quoteIdent } from '../utils/query-utils';
import { getConflictColumns } from '../utils/model-utils';
import generateInsert from './insert';

const generateUpsert = (model, data, options, sqlite) => {
    const { attributes } = model;

    // undefined = "not provided" (the insert builder drops those keys too)
    const columns = {};
    for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) columns[key] = value;
    }

    const filteredAttributes = Object.entries(attributes)
        .filter(([attrName]) => columns.hasOwnProperty(attrName))
        .reduce((acc, [attrName, config]) => {
            acc[attrName] = config;
            return acc;
        }, {});

    const conflictColumns = getConflictColumns(
        Object.keys(filteredAttributes).length === 0
            ? attributes
            : filteredAttributes,
    );

    const updateAssignments = Object.keys(columns)
        .filter(key => !conflictColumns.includes(key))
        .map(key => `${quoteIdent(key)} = EXCLUDED.${quoteIdent(key)}`);

    // only models with timestamps have an updatedAt column
    if (model.timestamps) {
        updateAssignments.push(
            `${quoteIdent('updatedAt')} = ${sqlite.fn('NOW', ...(model.localtime ? ["'localtime'"] : []))}`,
        );
    }

    const { sql, params } = generateInsert(model, columns, sqlite);
    const insertQuery = sql.replace(/;\s*$/, '');
    const conflictClause = generateConflictClause(conflictColumns);

    const action = updateAssignments.length
        ? `DO UPDATE SET ${updateAssignments.join(', ')}`
        : 'DO NOTHING';

    return { sql: `${insertQuery}${conflictClause} ${action};`, params };
};

export default generateUpsert;
