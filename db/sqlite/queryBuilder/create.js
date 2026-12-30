import { rules } from '../utils/column-rules';

const setTimestamps = (model, sqlite) => {
    const { attributes, timestamps, localtime, paranoid } = model;

    if (timestamps) {
        attributes.createdAt = {
            type: sqlite.datatypes.DATE,
            defaultValue: sqlite.fn(
                'NOW',
                ...(localtime ? ["'localtime'"] : []),
            ),
            allowNull: false,
        };
        attributes.updatedAt = {
            type: sqlite.datatypes.DATE,
            defaultValue: sqlite.fn(
                'NOW',
                ...(localtime ? ["'localtime'"] : []),
            ),
            allowNull: false,
        };
    }

    if (paranoid) {
        attributes.deletedAt = {
            type: sqlite.datatypes.DATE,
        };
    }
};

const createColumns = (model, sqlite) => {
    const columns = [];
    const { attributes } = model;

    setTimestamps(model, sqlite);

    if (
        !attributes.hasOwnProperty('id') &&
        !Object.entries(attributes).find(([, config]) => config.primaryKey)
    ) {
        columns.push('id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL');
    }

    for (const [attributeName, attributeConfig] of Object.entries(attributes)) {
        let columnDefinition = `${attributeName} ${attributeConfig.type}`;

        for (const key of Object.keys(attributeConfig)) {
            columnDefinition +=
                rules[key]?.(attributeConfig, attributeName) ?? '';
        }

        columns.push(columnDefinition);
    }

    return columns;
};

const createConstraints = model => {
    const constraints = [];

    const assoc = createAssociationConstraints(model);
    constraints.push(...assoc);

    return constraints;
};

const createAssociationConstraints = model =>
    Object.values(model.associations || {})
        .filter(a => a.associationType === 'belongsTo')
        .map(
            a =>
                `FOREIGN KEY (${a.foreignKey}) REFERENCES ${a.target.modelName}(${a.referenceKey}) ON DELETE ${a.onDelete} ON UPDATE CASCADE`,
        );

const generateCreate = (model, sqlite) => {
    const columns = createColumns(model, sqlite);
    const constraints = createConstraints(model);

    const createQuery = `CREATE TABLE IF NOT EXISTS ${model.modelName} (${[
        ...columns,
        ...constraints,
    ].join(', ')});`;

    return createQuery;
};

export default generateCreate;
