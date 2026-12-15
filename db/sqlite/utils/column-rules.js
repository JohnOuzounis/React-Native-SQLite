import { datatypes } from '../datatypes';

export const rules = {
    primaryKey: () => ' PRIMARY KEY',
    autoIncrement: attribute =>
        attribute.type === datatypes.INTEGER ? ' AUTOINCREMENT' : '',
    allowNull: attribute => (attribute.allowNull === false ? ' NOT NULL' : ''),
    unique: () => ' UNIQUE',
    check: (attribute, name) =>
        Array.isArray(attribute.check)
            ? ` CHECK (${name} IN (${attribute.check
                  .map(att => `'${att}'`)
                  .join(', ')}))`
            : '',
    defaultValue: attribute =>
        attribute.defaultValue !== undefined
            ? ` DEFAULT (${attribute.defaultValue})`
            : '',
};
