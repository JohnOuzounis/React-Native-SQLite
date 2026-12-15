import { generateWhereClause, serializeValue } from '../utils/query-utils';
import { Op } from '../operations';

export const generateUpdate = (model, data, options = {}, sqlite) => {
    const { where } = options;
    const values = { ...data };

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

    const whereClause = generateWhereClause(model.modelName, whereOptions);
    const columns = Object.entries(values)
        .map(([name, value]) => `${name} = ${serializeValue(value)}`)
        .join(', ');

    const updateQuery = `UPDATE ${model.modelName} SET ${columns}${whereClause};`;
    return updateQuery;
};

export default generateUpdate;
