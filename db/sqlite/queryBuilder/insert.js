import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import { createBinder, quoteIdent } from '../utils/query-utils';

// Stay well under SQLITE_MAX_VARIABLE_NUMBER (999 on older SQLite builds).
const MAX_VARIABLES = 900;

const buildRow = (model, input, sqlite) => {
    // copy (never mutate the caller's object); undefined = "not provided"
    const data = {};
    for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) data[key] = value;
    }

    if (model.attributes) {
        for (const [column, attributes] of Object.entries(model.attributes)) {
            const isUuidPrimaryKey =
                attributes.primaryKey &&
                attributes.type === sqlite.datatypes.UUID;

            const needsValue =
                data[column] === undefined || data[column] === null;

            if (isUuidPrimaryKey && needsValue) {
                data[column] = uuidv4();
            }
        }
    }

    if (model.timestamps) {
        data.createdAt = {
            sql: sqlite.fn('NOW', ...(model.localtime ? ["'localtime'"] : [])),
        };
        data.updatedAt = {
            sql: sqlite.fn('NOW', ...(model.localtime ? ["'localtime'"] : [])),
        };
    }

    const columns = Object.keys(data);
    const { params, bind } = createBinder();
    const placeholders = columns.map(column => bind(data[column]));

    return { columns, params, tuple: `(${placeholders.join(', ')})` };
};

const head = (model, columns) =>
    `INSERT INTO ${quoteIdent(model.modelName)} (${columns
        .map(quoteIdent)
        .join(', ')}) VALUES `;

const defaultValuesStatement = model => ({
    sql: `INSERT INTO ${quoteIdent(model.modelName)} DEFAULT VALUES;`,
    params: [],
});

/** One row -> { sql, params } */
const generateInsert = (model, input, sqlite) => {
    const row = buildRow(model, input, sqlite);
    if (row.columns.length === 0) return defaultValuesStatement(model);

    return {
        sql: `${head(model, row.columns)}${row.tuple};`,
        params: row.params,
    };
};

/**
 * Many rows -> [{ sql, params }, ...]
 * Consecutive rows with the same columns are merged into multi-row INSERTs,
 * chunked to stay under the bound-variable limit. Row order is preserved.
 */
export const generateBulkInsert = (
    model,
    rows,
    sqlite,
    maxVariables = MAX_VARIABLES,
) => {
    const built = rows.map(row => buildRow(model, row, sqlite));
    const signature = row => row.columns.join('\u0000');
    const statements = [];

    let i = 0;
    while (i < built.length) {
        const first = built[i];

        if (first.columns.length === 0) {
            statements.push(defaultValuesStatement(model));
            i++;
            continue;
        }

        const sig = signature(first);
        const tuples = [];
        const params = [];

        while (i < built.length && signature(built[i]) === sig) {
            const row = built[i];
            if (
                tuples.length &&
                params.length + row.params.length > maxVariables
            ) {
                break;
            }
            tuples.push(row.tuple);
            params.push(...row.params);
            i++;
        }

        statements.push({
            sql: `${head(model, first.columns)}${tuples.join(', ')};`,
            params,
        });
    }

    return statements;
};

export default generateInsert;
