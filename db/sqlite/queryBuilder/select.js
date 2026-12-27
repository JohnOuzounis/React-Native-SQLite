import { Op } from '../operations';
import {
    createBinder,
    generateLimitOffsetClause,
    generateOrderByClause,
    generateWhereClause,
    quoteIdent,
} from '../utils/query-utils';
import {
    buildIncludePlan,
    generateJoinClauses,
    generateSelectColumns,
} from '../utils/include-utils';

/**
 * Returns { sql, params, plan }. `plan` is null unless the query has includes;
 * pass it to hydrateResults() to nest the flat rows.
 */
const generateSelect = (model, options = {}) => {
    const { where, attributes, include, order, limit, offset } = options;

    const plan = buildIncludePlan(model, include, attributes);
    const columns = generateSelectColumns(plan);
    const hasIncludes = plan.children.length > 0;
    const table = quoteIdent(model.modelName);

    const whereOptions = model.paranoid
        ? { ...where, deletedAt: { [Op.IS]: null } }
        : where;

    // build clauses in textual order so bound params line up with their `?`
    const binder = createBinder();
    let sql;

    if (hasIncludes && plan.hasMany && (limit || offset)) {
        // LIMIT must count parent rows, not joined rows: page the parents in a
        // subquery, then join the children onto that page.
        const innerWhere = generateWhereClause(
            model.modelName,
            whereOptions,
            binder,
        );
        const innerOrder = generateOrderByClause(model.modelName, order);
        const innerLimit = generateLimitOffsetClause(limit, offset, binder);
        const joins = generateJoinClauses(plan.children, model.modelName);
        const outerOrder = generateOrderByClause(model.modelName, order);

        sql = `SELECT ${columns} FROM (SELECT * FROM ${table}${innerWhere}${innerOrder}${innerLimit}) AS ${table}${joins}${outerOrder};`;
    } else {
        const joins = generateJoinClauses(plan.children, model.modelName);
        const whereClause = generateWhereClause(
            model.modelName,
            whereOptions,
            binder,
        );
        const orderClause = generateOrderByClause(model.modelName, order);
        const limitClause = generateLimitOffsetClause(limit, offset, binder);

        sql = `SELECT ${columns} FROM ${table}${joins}${whereClause}${orderClause}${limitClause};`;
    }

    return { sql, params: binder.params, plan: hasIncludes ? plan : null };
};

export default generateSelect;
