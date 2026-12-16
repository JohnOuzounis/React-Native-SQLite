import { Op } from '../operations';
import {
    createBinder,
    generateGroupByClause,
    generateIncludeClause,
    generateLimitOffsetClause,
    generateOrderByClause,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';

const generateSelectCount = (model, options = {}, sqlite) => {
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

    // build clauses in textual order so bound params line up with their `?`
    const binder = createBinder();
    const includeClause = generateIncludeClause(
        model.modelName,
        include,
        sqlite,
    );
    const whereClause = generateWhereClause(
        model.modelName,
        whereOptions,
        binder,
    );
    const groupByClause = generateGroupByClause(model.modelName, groupBy);
    const orderbyClause = generateOrderByClause(model.modelName, order);
    const limitClause = generateLimitOffsetClause(limit, offset, binder);

    // clause order matters in SQL: WHERE -> GROUP BY -> ORDER BY -> LIMIT -> OFFSET
    return {
        sql: `SELECT ${columns}, COUNT(*) OVER () AS ${quoteIdent(as)} FROM ${quoteIdent(model.modelName)}${includeClause}${whereClause}${groupByClause}${orderbyClause}${limitClause};`,
        params: binder.params,
    };
};

export default generateSelectCount;
