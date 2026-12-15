import { Op } from '../operations';
import {
    generateGroupByClause,
    generateWhereClause,
} from '../utils/query-utils';

// NOTE: now receives the model (not just its name) so soft-deleted rows can be excluded
const generateCount = (model, where, as = 'count', groupBy) => {
    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    const groupByClause = generateGroupByClause(model.modelName, groupBy);
    const whereClause = generateWhereClause(model.modelName, whereOptions);
    const countQuery = `SELECT COUNT(*) as ${as} FROM ${model.modelName}${whereClause}${groupByClause};`;

    return countQuery;
};

export default generateCount;
