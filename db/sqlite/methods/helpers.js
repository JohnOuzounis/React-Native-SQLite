import { getPrimaryKey } from '../utils/model-utils';
import logger from '../logger/logger';

const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

// source can be a row or a primary key value
export const readKey = async (model, source, key) => {
    let row = source;
    if (source !== null && source !== undefined && typeof source !== 'object') {
        if (key === getPrimaryKey(model)) return source;
        row = await model.findByPk(source);
    }
    if (row && row[key] === undefined) {
        throw new Error(`Select "${key}" on ${model.modelName} to use this helper`);
    }
    return row?.[key] ?? null;
};

export const addGetter = (model, as, resolve) => {
    const name = `get${capitalize(as)}`;
    model.helpers ??= [];
    if (model.helpers.includes(name)) {
        logger.log(`${model.modelName}.${name} already exists, keeping the first one`);
        return;
    }
    model[name] = (source, query = {}) => resolve(source, query);
    model.helpers.push(name);
};

export const attachHelpers = (model, row) => {
    if (!row) return row;
    for (const name of model.helpers ?? []) {
        // non-enumerable, so it never ends up in an INSERT or UPDATE
        Object.defineProperty(row, name, {
            value: query => model[name](row, query),
            configurable: true,
        });
    }
    return row;
};

// adds helpers to hydrated rows, including the nested ones from `include`
export const attachDeep = (model, rows, nodes = []) => {
    for (const row of [rows].flat()) {
        if (!row) continue;
        attachHelpers(model, row);
        for (const node of nodes) attachDeep(node.model, row[node.key], node.children);
    }
    return rows;
};
