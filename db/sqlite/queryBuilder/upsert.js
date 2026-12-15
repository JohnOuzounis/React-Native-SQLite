import {
    generateWhereClause,
    generateConflictClause,
} from '../utils/query-utils';
import { getConflictColumns } from '../utils/model-utils';
import generateInsert from './insert';

const generateUpsert = (model, data, options, sqlite) => {
    const { where } = options;
    const { attributes } = model;
    const columns = { ...data };

    const filteredAttributes = Object.entries(attributes)
        .filter(([attrName, config]) => columns.hasOwnProperty(attrName))
        .reduce((acc, [attrName, config]) => {
            acc[attrName] = config;
            return acc;
        }, {});

    const conflictColumns = getConflictColumns(
        Object.keys(filteredAttributes).length === 0
            ? attributes
            : filteredAttributes,
    );

    const updatableColumns = Object.keys(data).filter(
        key => !conflictColumns.includes(key),
    );

    const updateAssignments = updatableColumns.map(
        key => `${key} = EXCLUDED.${key}`,
    );

    // only models with timestamps have an updatedAt column
    if (model.timestamps) {
        updateAssignments.push(
            `updatedAt = ${sqlite.fn('NOW', ...(model.localtime ? ["'localtime'"] : []))}`,
        );
    }

    const insertQuery = generateInsert(model, columns, sqlite).replace(
        /;$/,
        '',
    );
    const conflictClause = generateConflictClause(conflictColumns);
    const whereClause = generateWhereClause(model.modelName, where);

    const action = updateAssignments.length
        ? `DO UPDATE SET ${updateAssignments.join(', ')}`
        : 'DO NOTHING';
    const upsertQuery = `${insertQuery}${conflictClause} ${action};`;

    return upsertQuery;
};

export default generateUpsert;
