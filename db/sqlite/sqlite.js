import * as SQLite from 'expo-sqlite';
import { datatypes } from './datatypes';
import logger from './logger/logger';
import { defineModel } from './model-registry';
import { Op } from './operations';
import { fn } from './sql-functions';
import { runTasks } from './task-runner';

const sqlite = {
    models: {},
    instance: null,
    _inTransaction: false,
    withLogs: true,
    datatypes: Object.freeze(datatypes),
    Op: Object.freeze(Op),
    connect: async function (name) {
        this.instance = await SQLite.openDatabaseAsync(name);

        // Must run outside any transaction: foreign_keys is a no-op inside one.
        await this.instance.execAsync(
            `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`,
        );

        logger.active = false;

        this.define('Migrations', {
            name: {
                type: this.datatypes.STRING,
            },
        });
        this.define('Seeders', {
            name: {
                type: this.datatypes.STRING,
            },
        });

        await this.models.Migrations.init({
            model: this.models.Migrations,
            sqlite: this,
        });
        await this.models.Seeders.init({
            model: this.models.Seeders,
            sqlite: this,
        });

        logger.active = this.withLogs;
    },
    fn: function (funcName, ...args) {
        return fn(funcName, args);
    },
    define: function (model, attributes, options = {}) {
        return defineModel(this, model, attributes, options);
    },
    sync: function () {
        return this.transaction(async () => {
            // sequential: there is only one connection, so Promise.all gains nothing
            for (const model of Object.values(this.models)) {
                await model.init({ model, sqlite: this });
            }
        });
    },
    /**
     * Runs func inside a transaction on the main connection, so every
     * sqlite.instance.* call made by models / queryInterface is part of it.
     * Re-entrant: nested calls join the outer transaction instead of
     * trying to BEGIN again.
     */
    transaction: async function (func) {
        if (!this.instance) throw new Error('Database is not connected');
        if (this._inTransaction) return func();

        let result;
        await this.instance.withTransactionAsync(async () => {
            this._inTransaction = true;
            try {
                result = await func();
            } finally {
                this._inTransaction = false;
            }
        });
        return result;
    },
    query: function (sql, params = []) {
        return this.instance?.getAllAsync(sql, params);
    },
    exec: function (sql) {
        return this.instance?.execAsync(sql);
    },
    run: function (sql, params = []) {
        return this.instance?.runAsync(sql, params);
    },
    migrate: function (migrations) {
        return runTasks(this, {
            items: migrations,
            tracker: this.models.Migrations,
            kind: 'migration',
            direction: 'up',
        });
    },
    migrateUndo: function (migrations) {
        return runTasks(this, {
            items: migrations,
            tracker: this.models.Migrations,
            kind: 'migration',
            direction: 'down',
        });
    },
    seed: function (seeders) {
        return runTasks(this, {
            items: seeders,
            tracker: this.models.Seeders,
            kind: 'seeder',
            direction: 'up',
        });
    },
    seedUndo: function (seeders) {
        return runTasks(this, {
            items: seeders,
            tracker: this.models.Seeders,
            kind: 'seeder',
            direction: 'down',
        });
    },
};

const createSqlite = ({ withLogs }) => {
    // fresh models/state per instance (a plain spread would share `models`)
    return {
        ...sqlite,
        models: {},
        instance: null,
        _inTransaction: false,
        withLogs,
    };
};

export default createSqlite;
