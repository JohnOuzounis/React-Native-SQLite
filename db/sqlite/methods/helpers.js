const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

export const getPk = model =>
    Object.keys(model.attributes).find(k => model.attributes[k].primaryKey) || 'id';

export const getFkName = (owner, options) =>
    typeof options.foreignKey === 'string'
        ? options.foreignKey
        : options.foreignKey?.name ?? `${owner.modelName.toLowerCase()}Id`;

// source can be a row or a primary key value
export const readKey = async (model, source, key) => {
    let row = source;
    if (source !== null && typeof source !== 'object') {
        if (key === getPk(model)) return source;
        row = await model.findByPk(source);
    }
    if (row && row[key] === undefined) {
        throw new Error(`Select "${key}" on ${model.modelName} to use this helper`);
    }
    return row?.[key] ?? null;
};

export const addGetter = (model, as, resolve) => {
    const name = `get${capitalize(as)}`;
    model[name] = (source, query = {}) => resolve(source, query);
    model.helpers = [...new Set([...(model.helpers || []), name])];
};

export const attachHelpers = (model, row) => {
    if (!row) return row;
    for (const name of model.helpers || []) {
        // non-enumerable, so it never ends up in an INSERT or UPDATE
        Object.defineProperty(row, name, {
            value: query => model[name](row, query),
            configurable: true,
        });
    }
    return row;
};