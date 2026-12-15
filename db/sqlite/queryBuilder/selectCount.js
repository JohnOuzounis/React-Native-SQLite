import { Op } from '../operations';
import {
    generateGroupByClause,
    generateIncludeClause,
    generateLimitClause,
    generateOffsetClause,
    generateOrderByClause,
    generateWhereClause,
} from '../utils/query-utils';

const generateSelectCount = (model, options, sqlite) => {
    const {
        where,
        attributes,
        include,
        order,
        limit,
        offset,
        as = 'count',
        groupBy,
    } = options;

    const columns =
        attributes && attributes.length > 0 ? attributes.join(', ') : '*';

    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    const whereClause = generateWhereClause(model.modelName, whereOptions);
    const limitClause = generateLimitClause(limit);
    const offsetClause = generateOffsetClause(offset);
    const orderbyClause = generateOrderByClause(model.modelName, order);
    const includeClause = generateIncludeClause(
        model.modelName,
        include,
        sqlite,
    );
    const groupByClause = generateGroupByClause(model.modelName, groupBy);

    // clause order matters in SQL: WHERE -> GROUP BY -> ORDER BY -> LIMIT -> OFFSET
    const selectQuery =
        `SELECT ${columns}, COUNT(*) OVER () AS ${as} FROM ${model.modelName}${includeClause}${whereClause}${groupByClause}${orderbyClause}${limitClause}${offsetClause};`.trim();
    return selectQuery;
};

export default generateSelectCount;
