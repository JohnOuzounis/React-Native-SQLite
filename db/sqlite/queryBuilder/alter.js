import { datatypes } from '../datatypes';
import { rules } from '../utils/column-rules';

const defineColumn = (attributeName, attributeConfig) => {
    let columnDefinition = `${attributeName} ${attributeConfig.type}`;

    for (const key of Object.keys(attributeConfig)) {
        columnDefinition += rules[key]?.(attributeConfig, attributeName) ?? '';
    }
    return columnDefinition;
};

const generateAlter = (model, funcName, args) => {
    const supportedFunctions = {
        RENAMETABLE: ({ newName }) => {
            return `RENAME TO ${newName}`;
        },
        RENAMECOLUMN: ({ columnName, newName }) => {
            return `RENAME ${columnName} TO ${newName}`;
        },
        ADDCOLUMN: ({ columnName, attributes }) => {
            return `ADD COLUMN ${defineColumn(columnName, attributes)}`;
        },
        DROPCOLUMN: ({ columnName }) => {
            return `DROP COLUMN ${columnName}`;
        },
    };

    const upperName = funcName.toUpperCase();
    const funcConfig = supportedFunctions[upperName];

    if (!funcConfig) {
        throw new Error(`Unsupported SQL function: ${funcName}`);
    }

    const alterQuery = `ALTER TABLE ${model.modelName} ${funcConfig(args)};`;
    return alterQuery;
};

export default generateAlter;
