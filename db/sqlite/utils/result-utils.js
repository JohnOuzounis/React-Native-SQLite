const makeData = (row, spec) => {
    const data = {};

    if (spec.columns) {
        for (const { sqlAlias, key } of spec.columns) data[key] = row[sqlAlias];
    } else {
        // root selected with `Table.*`: copy everything that isn't an included column
        for (const column of Object.keys(row)) {
            if (!spec.reserved.has(column)) data[column] = row[column];
        }
    }

    return data;
};

const createEntry = (row, spec, nodes) => {
    const data = makeData(row, spec);

    // consistent shape: hasMany -> [], belongsTo/hasOne -> null when nothing matched
    for (const node of nodes) data[node.key] = node.isMany ? [] : null;

    return { data, seen: new Map() };
};

const attach = (parent, row, nodes) => {
    for (const node of nodes) {
        const id = row[node.pk.sqlAlias];
        if (id === null || id === undefined) continue; // LEFT JOIN without a match

        let ids = parent.seen.get(node);
        if (!ids) parent.seen.set(node, (ids = new Map()));

        let child = ids.get(id);
        if (!child) {
            child = createEntry(row, node, node.children);
            ids.set(id, child);

            if (node.isMany) parent.data[node.key].push(child.data);
            else parent.data[node.key] = child.data;
        }

        if (node.children.length) attach(child, row, node.children);
    }
};

/** Flat joined rows -> nested objects, using the plan from buildIncludePlan(). */
export const hydrateResults = (rows, plan) => {
    if (!plan || plan.children.length === 0) return rows;

    const roots = new Map();

    for (const row of rows) {
        const id = row[plan.pk.sqlAlias];

        let root = roots.get(id);
        if (!root) {
            root = createEntry(row, plan, plan.children);
            roots.set(id, root);
        }

        attach(root, row, plan.children);
    }

    return Array.from(roots.values(), root => root.data);
};
