#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const seederName = process.argv[2];

if (!seederName) {
    console.error('Usage: sqlite-seeder <seeder-name>');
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

const seederPath = config.paths?.seeders ?? 'seeders';

const outputDirectory = path.resolve(projectRoot, seederPath);

const timestamp = new Date()
    .toISOString()
    .replace(/[-:T.Z]/g, '')
    .slice(0, 14);

const fileName = `${timestamp}-${seederName}.js`;

const variableName = seederName.replace(/-([a-z])/g, (_, char) =>
    char.toUpperCase(),
);

const template = `/**
 * @type {import('react-native-sqlite/types').Seeder}
 */
const ${variableName} = {
    name: '${timestamp}-${seederName}',

    /**
     * @param {import('react-native-sqlite/types').QueryInterface} queryInterface
     * @param {import('react-native-sqlite').SQLite} sqlite
     * @returns {Promise<void>}
     */
    up: async (queryInterface, sqlite) => {
        // Insert seed data here.
    },

    /**
     * @param {import('react-native-sqlite/types').QueryInterface} queryInterface
     * @param {import('react-native-sqlite').SQLite} sqlite
     * @returns {Promise<void>}
     */
    down: async (queryInterface, sqlite) => {
        // Remove seed data here.
    },
};

export default ${variableName};
`;

const outputFile = path.join(outputDirectory, fileName);

fs.mkdirSync(outputDirectory, { recursive: true });

if (fs.existsSync(outputFile)) {
    console.error(`Seeder already exists: ${outputFile}`);
    process.exit(1);
}

fs.writeFileSync(outputFile, template);

console.log(`Seeder generated: ${outputFile}`);
