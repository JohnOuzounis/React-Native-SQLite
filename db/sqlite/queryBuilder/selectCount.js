import { Op } from '../operations';
import {
    createBinder,
    generateGroupByClause,
    generateLimitOffsetClause,
    generateOrderByClause,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';
import { buildIncludePlan, generateJoinClauses } from '../utils/include-utils';

// Includes only act as filters here (use `required: true`); rows are not nested.
const generateSelectCount = (model, options = {}) => {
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

    const plan = buildIncludePlan(model, include);
    const hasJoins = plan.children.length > 0;

    const columns =
        attributes && attributes.length > 0
            ? attributes.join(', ')
            : hasJoins
              ? `${quoteIdent(model.modelName)}.*`
              : '*';

    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    // build clauses in textual order so bound params line up with their `?`
    const binder = createBinder();
    const joins = generateJoinClauses(plan.children, model.modelName);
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
        sql: `SELECT ${columns}, COUNT(*) OVER () AS ${quoteIdent(as)} FROM ${quoteIdent(model.modelName)}${joins}${whereClause}${groupByClause}${orderbyClause}${limitClause};`,
        params: binder.params,
    };
};

export default generateSelectCount;
