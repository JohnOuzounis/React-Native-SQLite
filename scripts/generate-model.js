#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const modelName = process.argv[2];

if (!modelName) {
    console.error('Usage: sqlite-model <ModelName>');
    process.exit(1);
}

const projectRoot = process.cwd();

const configFile = path.join(projectRoot, 'config', 'sqlite.conf.json');

let config = {};

if (fs.existsSync(configFile)) {
    try {
        config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    } catch (error) {
        console.error('Invalid sqlite config:', error.message);
        process.exit(1);
    }
}

// Default: /models
const modelsPath = config.paths?.models ?? 'models';

const outputDirectory = path.resolve(projectRoot, modelsPath);

const fields = {
    id: `        id: {
            type: Datatypes.UUID,
            primaryKey: true,
            allowNull: false,
        },`,
    name: `        name: {
            type: Datatypes.STRING,
            unique: true,
            allowNull: false,
        },`,
};

const template = `/**
 * @param {import('react-native-sqlite/types').Sqlite} sqlite
 * @param {import('react-native-sqlite/types').DataTypes} Datatypes
 * @param {import('react-native-sqlite/types').Models} models
 *
 * @returns {import('react-native-sqlite/types').Model}
 */
export default (sqlite, Datatypes, models) => {
    const ${modelName} = sqlite.define('${modelName}', {
${Object.values(fields).join('\n')}
    });

    ${modelName}.associate = () => {
        // Define associations here.
    };

    return ${modelName};
};
`;

const outputFile = path.join(outputDirectory, `${modelName}.js`);

fs.mkdirSync(outputDirectory, { recursive: true });

if (fs.existsSync(outputFile)) {
    console.error(`Model already exists: ${outputFile}`);
    process.exit(1);
}

fs.writeFileSync(outputFile, template);

console.log(`Model generated: ${outputFile}`);
