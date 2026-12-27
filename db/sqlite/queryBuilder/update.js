import {
    createBinder,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';
import { Op } from '../operations';

export const generateUpdate = (model, data, options = {}, sqlite) => {
    const { where } = options;

    const values = {};
    for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) values[key] = value; // undefined = "leave unchanged"
    }

    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    if (model.timestamps) {
        if (!sqlite) {
            throw new Error(
                `update/delete on "${model.modelName}" needs the sqlite instance to generate updatedAt`,
            );
        }
        values.updatedAt = {
            sql: sqlite.fn('NOW', ...(model.localtime ? ["'localtime'"] : [])),
        };
    }

    if (Object.keys(values).length === 0) {
        throw new Error(`Nothing to update on "${model.modelName}"`);
    }

    // placeholders must be produced in the order they appear in the SQL: SET, then WHERE
    const binder = createBinder();
    const assignments = Object.entries(values)
        .map(([name, value]) => `${quoteIdent(name)} = ${binder.bind(value)}`)
        .join(', ');
    const whereClause = generateWhereClause(
        model.modelName,
        whereOptions,
        binder,
    );

    return {
        sql: `UPDATE ${quoteIdent(model.modelName)} SET ${assignments}${whereClause};`,
        params: binder.params,
    };
};

export default generateUpdate;
