import { quoteIdent } from './query-utils';
import { getDefaultAttributes, getPrimaryKey } from './model-utils';
import { isMultiAssociation, resolveAssociation } from './association-utils';

const PLAIN_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const JOIN_TYPES = new Set(['INNER', 'LEFT']);

const isModel = value =>
    value && typeof value === 'object' && typeof value.modelName === 'string';

/**
 * include entries may be:
 *   'items'                              association alias (or target model name)
 *   Model                                a model object
 *   { association: 'items', ... }        preferred object form
 *   { model: 'OrderItems', as: 'items' } legacy form, still supported
 * options: attributes, required (INNER JOIN), type, on, include
 */
const normalizeEntry = entry => {
    if (typeof entry === 'string') return { ref: entry };
    if (isModel(entry)) return { ref: entry.modelName };

    if (entry && typeof entry === 'object') {
        const model = isModel(entry.model)
            ? entry.model.modelName
            : entry.model;
        const ref = entry.association ?? entry.as ?? model;
        if (!ref) {
            throw new Error(
                'include entries need an "association" (alias or model name)',
            );
        }
        return { ...entry, ref };
    }

    throw new TypeError(`Invalid include entry: ${String(entry)}`);
};

const lastSegment = source => {
    const tail = source.slice(source.lastIndexOf('.') + 1);
    return PLAIN_IDENTIFIER.test(tail) ? tail : source;
};

/**
 * Turns an attribute source into SQL.
 *  - plain column name            -> `alias`.`column` (when qualifying)
 *  - "ModelName.column" (legacy)  -> `alias`.column
 *  - anything else                -> trusted raw expression, e.g. COUNT(*)
 */
const resolveSource = (source, model, alias, qualify) => {
    if (typeof source !== 'string') {
        throw new TypeError(`Attribute must be a string, got ${typeof source}`);
    }

    if (PLAIN_IDENTIFIER.test(source)) {
        return qualify ? `${quoteIdent(alias)}.${quoteIdent(source)}` : source;
    }

    const prefix = `${model.modelName}.`;
    if (source.toLowerCase().startsWith(prefix.toLowerCase())) {
        return `${quoteIdent(alias)}.${source.slice(prefix.length)}`;
    }

    return source;
};

/** attributes: ['name', ['price', 'cost'], ['Orders.id', 'id'], [expr, 'alias']] */
const buildColumns = ({ model, alias, attributes, isRoot, qualify }) => {
    const pkName = getPrimaryKey(model);
    const prefix = `${model.modelName}.`.toLowerCase();
    const select = [];
    const columns = [];
    let pk = null;

    for (const attribute of attributes) {
        const [source, renamed] = Array.isArray(attribute)
            ? attribute
            : [attribute, null];

        const key = renamed ?? lastSegment(source);
        const sqlAlias = isRoot ? key : `${alias}.${key}`;
        const expression = resolveSource(source, model, alias, qualify);

        const aliased =
            renamed !== null ||
            !isRoot ||
            (qualify && PLAIN_IDENTIFIER.test(source));
        select.push(
            aliased ? `${expression} AS ${quoteIdent(sqlAlias)}` : expression,
        );
        columns.push({ sqlAlias, key });

        const refersToOwnPk =
            lastSegment(source) === pkName &&
            (PLAIN_IDENTIFIER.test(source) ||
                source.toLowerCase().startsWith(prefix));
        if (refersToOwnPk && !pk) pk = { sqlAlias, key };
    }

    // grouping needs the primary key even if the caller did not ask for it
    if (!pk) {
        const hiddenAlias = isRoot ? '__pk' : `${alias}.__pk`;
        select.push(
            `${quoteIdent(alias)}.${quoteIdent(pkName)} AS ${quoteIdent(hiddenAlias)}`,
        );
        pk = { sqlAlias: hiddenAlias, key: pkName, hidden: true };
    }

    return { select, columns, pk };
};

const buildChildren = (parent, includes, rootModel) => {
    const list = Array.isArray(includes) ? includes : [includes];
    const children = list.map(entry => buildNode(parent, entry, rootModel));

    const keys = children.map(child => child.key);
    if (new Set(keys).size !== keys.length) {
        throw new Error(
            `Association included twice under "${parent.alias}": ${keys.join(', ')}`,
        );
    }

    return children;
};

const buildNode = (parent, rawEntry, rootModel) => {
    const entry = normalizeEntry(rawEntry);
    const association = resolveAssociation(parent.model, entry.ref);

    const key = association.as;
    // unique per path, so the same association can appear at several depths
    const alias = parent.isRoot ? key : `${parent.alias}__${key}`;

    if (alias.toLowerCase() === rootModel.modelName.toLowerCase()) {
        throw new Error(
            `Association alias "${key}" collides with table "${rootModel.modelName}": give the association an \`as\``,
        );
    }

    const model = association.target;
    const attributes = entry.attributes ?? getDefaultAttributes(model);
    const { select, columns, pk } = buildColumns({
        model,
        alias,
        attributes,
        isRoot: false,
        qualify: true,
    });

    const joinType = String(
        entry.type ?? (entry.required ? 'INNER' : 'LEFT'),
    ).toUpperCase();
    if (!JOIN_TYPES.has(joinType)) {
        throw new Error(`Unsupported join type: ${joinType}`);
    }

    const node = {
        key,
        alias,
        model,
        association,
        joinType,
        on: entry.on,
        isMany: isMultiAssociation(association.associationType),
        select,
        columns,
        pk,
        children: [],
        hasMany: false,
    };

    node.children = entry.include
        ? buildChildren(node, entry.include, rootModel)
        : [];
    node.hasMany = node.isMany || node.children.some(child => child.hasMany);

    return node;
};

const collectSelect = nodes =>
    nodes.flatMap(node => [...node.select, ...collectSelect(node.children)]);

const collectAliases = nodes =>
    nodes.flatMap(node => [
        ...node.columns.map(column => column.sqlAlias),
        node.pk.sqlAlias,
        ...collectAliases(node.children),
    ]);

/**
 * Resolves `include` once into a plan used for the SELECT list, the JOINs and
 * for hydrating flat rows into nested objects.
 */
export const buildIncludePlan = (rootModel, include, rootAttributes) => {
    const hasIncludes = Array.isArray(include)
        ? include.length > 0
        : Boolean(include);

    const root = { model: rootModel, alias: rootModel.modelName, isRoot: true };
    const children = hasIncludes ? buildChildren(root, include, rootModel) : [];
    const rootRef = quoteIdent(rootModel.modelName);
    const pkName = getPrimaryKey(rootModel);

    let select;
    let columns = null; // null = copy every column of the root row
    let pk = { sqlAlias: pkName, key: pkName };

    if (rootAttributes && rootAttributes.length > 0) {
        ({ select, columns, pk } = buildColumns({
            model: rootModel,
            alias: rootModel.modelName,
            attributes: rootAttributes,
            isRoot: true,
            qualify: hasIncludes,
        }));
    } else {
        select = [hasIncludes ? `${rootRef}.*` : '*'];
    }

    const reserved = new Set(collectAliases(children));
    if (pk.hidden) reserved.add(pk.sqlAlias);

    return {
        model: rootModel,
        select,
        columns,
        pk,
        reserved,
        children,
        hasMany: children.some(child => child.hasMany),
    };
};

export const generateSelectColumns = plan =>
    [...plan.select, ...collectSelect(plan.children)].join(', ');

export const generateJoinClauses = (nodes, parentAlias) =>
    nodes
        .map(node => {
            const parent = quoteIdent(parentAlias);
            const self = quoteIdent(node.alias);
            const { associationType, foreignKey, referenceKey } =
                node.association;

            let left;
            let right;

            if (node.on) {
                const [leftCol, rightCol] = node.on;
                left = `${parent}.${quoteIdent(leftCol)}`;
                right = `${self}.${quoteIdent(rightCol)}`;
            } else if (associationType === 'belongsTo') {
                left = `${parent}.${quoteIdent(foreignKey)}`;
                right = `${self}.${quoteIdent(referenceKey)}`;
            } else if (
                associationType === 'hasOne' ||
                associationType === 'hasMany'
            ) {
                left = `${parent}.${quoteIdent(referenceKey)}`;
                right = `${self}.${quoteIdent(foreignKey)}`;
            } else {
                throw new Error(
                    `Unsupported association type: ${associationType}`,
                );
            }

            let condition = `${left} = ${right}`;

            // soft-deleted children never show up in includes
            if (node.model.paranoid) {
                condition += ` AND ${self}.${quoteIdent('deletedAt')} IS NULL`;
            }

            return (
                ` ${node.joinType} JOIN ${quoteIdent(node.model.modelName)} ${self} ON ${condition}` +
                generateJoinClauses(node.children, node.alias)
            );
        })
        .join('');
