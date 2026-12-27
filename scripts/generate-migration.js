#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const migrationName = process.argv[2];

if (!migrationName) {
    console.error('Usage: sqlite-migration <migration-name>');
    process.exit(1);
}

const projectRoot = process.cwd();

const configFile = path.join(projectRoot, 'config', 'sqlite.conf');

let config = {};

if (fs.existsSync(configFile)) {
    try {
        config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    } catch (error) {
        console.error('Invalid sqlite config:', error.message);
        process.exit(1);
    }
}

// Default: /migrations
const migrationsPath = config.paths?.migrations ?? 'migrations';

const outputDirectory = path.resolve(projectRoot, migrationsPath);

const timestamp = new Date()
    .toISOString()
    .replace(/[-:T.Z]/g, '')
    .slice(0, 14);

const fileName = `${timestamp}-${migrationName}.js`;

const tableName = migrationName
    .replace(/^(create|add|remove)-/, '')
    .replace(/-([a-z])/g, (_, char) => char.toUpperCase());

const capitalizedTable = tableName.charAt(0).toUpperCase() + tableName.slice(1);

const variableName = migrationName.replace(/-([a-z])/g, (_, char) =>
    char.toUpperCase(),
);

const migrationTemplate = `/**
 * @type {import('react-native-sqlite/types').Migration}
 */
const ${variableName} = {
    name: '${timestamp}-${migrationName}',

    /**
     * @param {import('react-native-sqlite/types').QueryInterface} queryInterface
     * @param {import('react-native-sqlite').SQLite} sqlite
     * @returns {Promise<void>}
     */
    up: async (queryInterface, sqlite) => {
        await queryInterface.createTable('${capitalizedTable}', {
            id: {
                type: sqlite.datatypes.UUID,
                primaryKey: true,
                allowNull: false,
            },
            createdAt: {
                type: sqlite.datatypes.DATE,
                defaultValue: sqlite.fn('NOW'),
                allowNull: false,
            },
            updatedAt: {
                type: sqlite.datatypes.DATE,
                defaultValue: sqlite.fn('NOW'),
                allowNull: false,
            },
        });
    },

    /**
     * @param {import('react-native-sqlite/types').QueryInterface} queryInterface
     * @param {import('react-native-sqlite').SQLite} sqlite
     * @returns {Promise<void>}
     */
    down: async (queryInterface, sqlite) => {
        await queryInterface.dropTable('${capitalizedTable}');
    },
};

export default ${variableName};
`;

const outputFile = path.join(outputDirectory, fileName);

fs.mkdirSync(outputDirectory, { recursive: true });

if (fs.existsSync(outputFile)) {
    console.error(`Migration already exists: ${outputFile}`);
    process.exit(1);
}

fs.writeFileSync(outputFile, migrationTemplate);

console.log(`Migration generated: ${outputFile}`);
