import * as SQLite from 'expo-sqlite';

import { datatypes } from './datatypes';
import { Op } from './operations';

import logger from './logger/logger';

import { query, run, exec } from './database-client';

import { defineModel } from './model-registry';
import { fn } from './sql-functions';
import { runTasks } from './task-runner';

export class SQLiteORM {
    models = {};
    instance = null;
    #inTransaction = false;
    #queue = Promise.resolve();

    datatypes = Object.freeze(datatypes);
    Op = Object.freeze(Op);

    async connect(name) {
        this.instance = await SQLite.openDatabaseAsync(name);

        // Must run outside any transaction: foreign_keys is a no-op inside one.
        await this.instance.execAsync(
            'PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;',
        );

        logger.active = false;

        this.define('Migrations', {
            name: { type: this.datatypes.STRING },
        });

        this.define('Seeders', {
            name: { type: this.datatypes.STRING },
        });

        await Promise.all([
            this.models.Migrations.init({
                model: this.models.Migrations,
                sqlite: this,
            }),
            this.models.Seeders.init({
                model: this.models.Seeders,
                sqlite: this,
            }),
        ]);

        logger.active = true;
    }

    define(name, attributes, options) {
        return defineModel(this, name, attributes, options);
    }

    fn(...args) {
        return fn(...args);
    }

    query(sql, params) {
        return query(this.instance, sql, params);
    }

    run(sql, params) {
        return run(this.instance, sql, params);
    }

    exec(sql) {
        return exec(this.instance, sql);
    }

    /**
     * Runs callback inside a transaction on the main connection, so every
     * sqlite.instance.* call made by models / queryInterface is part of it.
     * Re-entrant: nested calls join the outer transaction instead of
     * trying to BEGIN again.
     */
    async transaction(callback) {
        if (!this.instance) throw new Error('Database is not connected');
        if (this.#inTransaction) return callback(); // nested call (e.g. from a hook)

        const run = this.#queue.then(async () => {
            let result;
            await this.instance.withTransactionAsync(async () => {
                this.#inTransaction = true;
                try {
                    result = await callback();
                } finally {
                    this.#inTransaction = false;
                }
            });
            return result;
        });

        this.#queue = run.catch(() => {}); // a failure mustn't block later calls
        return run;
    }

    async sync() {
        return this.transaction(async () => {
            // sequential: there is only one connection, so Promise.all gains nothing
            for (const model of Object.values(this.models)) {
                await model.init({ model, sqlite: this });
            }
        });
    }

    migrate(tasks) {
        return this.#runRegistryTasks(
            tasks,
            this.models.Migrations,
            'up',
            'Migration successful!',
        );
    }

    migrateUndo(tasks) {
        return this.#runRegistryTasks(
            tasks,
            this.models.Migrations,
            'down',
            'Migration successful!',
        );
    }

    seed(tasks) {
        return this.#runRegistryTasks(
            tasks,
            this.models.Seeders,
            'up',
            'Seeding successful!',
        );
    }

    seedUndo(tasks) {
        return this.#runRegistryTasks(
            tasks,
            this.models.Seeders,
            'down',
            'Seeding successful!',
        );
    }

    #runRegistryTasks(tasks, registry, direction, successMessage) {
        return runTasks({
            sqlite: this,
            tasks,
            registry,
            direction,
            successMessage,
        });
    }
}

export default () => new SQLiteORM();
