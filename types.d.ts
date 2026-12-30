import type { ReactNode, ReactElement } from 'react';
import type { SQLiteDatabase, SQLiteRunResult } from 'expo-sqlite';

/* ───────────────────────── Data types & operators ───────────────────────── */

export interface DataTypes {
    readonly STRING: 'TEXT';
    readonly INTEGER: 'INTEGER';
    readonly BOOLEAN: 'BOOLEAN';
    readonly FLOAT: 'REAL';
    readonly DATE: 'TEXT';
    readonly UUID: 'TEXT';
}
export type DataType = DataTypes[keyof DataTypes];

export interface Operators {
    readonly EQ: '=';
    readonly NE: '!=';
    readonly GT: '>';
    readonly GTE: '>=';
    readonly LT: '<';
    readonly LTE: '<=';
    readonly IN: 'IN';
    readonly NOT_IN: 'NOT IN';
    readonly OR: 'OR';
    readonly AND: 'AND';
    readonly IS: 'IS';
}

export type SqlFunction =
    | 'NOW'
    | 'COUNT'
    | 'SUM'
    | 'AVG'
    | 'MAX'
    | 'MIN'
    | 'UPPER'
    | 'LOWER'
    | 'LENGTH'
    | 'DATE'
    | 'TIME'
    | 'STRFTIME';

/* ───────────────────────── Models ───────────────────────── */

export interface AttributeDefinition {
    type: DataType;
    primaryKey?: boolean;
    /** Only applied to INTEGER columns. */
    autoIncrement?: boolean;
    allowNull?: boolean;
    unique?: boolean;
    /** Allowed values, enforced with a CHECK constraint. */
    check?: readonly string[];
    /** Raw SQL, e.g. `sqlite.fn('NOW')`, `0` or `"'text'"`. */
    defaultValue?: string | number;
}
export type Attributes = Record<string, AttributeDefinition>;

export interface ModelOptions<Row = any, Insert = any> {
    /** One callback per hook; use `addHook` to register more. */
    hooks?: DefineHooks<Row, Insert>;
    /** Adds `createdAt` / `updatedAt`. Default: true. */
    timestamps?: boolean;
    /** Timestamps use local time instead of UTC. Default: false. */
    localtime?: boolean;
    /** Adds `deletedAt` for soft deletes. Default: false. */
    paranoid?: boolean;
}

type Simplify<T> = { [K in keyof T]: T[K] } & {};

/** Value as read back from SQLite (booleans come back as 0 / 1). */
type ColumnValue<T extends DataType> = T extends 'TEXT' ? string : number;

type Column<A extends AttributeDefinition> = A extends
    | { allowNull: false }
    | { primaryKey: true }
    ? ColumnValue<A['type']>
    : ColumnValue<A['type']> | null;

type HasPrimaryKey<A extends Attributes> = 'id' extends keyof A
    ? true
    : true extends {
            [K in keyof A]: A[K] extends { primaryKey: true } ? true : false;
        }[keyof A]
      ? true
      : false;

/** Row shape inferred from the arguments of `define`. */
export type InferRow<
    A extends Attributes,
    O extends ModelOptions = {},
> = Simplify<
    { -readonly [K in keyof A]: Column<A[K]> } & (HasPrimaryKey<A> extends true
        ? {}
        : { id: number }) &
        (O extends { timestamps: false }
            ? {}
            : { createdAt: string; updatedAt: string }) &
        (O extends { paranoid: true } ? { deletedAt: string | null } : {})
>;

/** A raw SQL expression, inserted into the query unescaped. */
export interface RawSql {
    sql: string;
}

/** Booleans are bound as 0 / 1, Dates as UTC 'YYYY-MM-DD HH:MM:SS.mmm'. */
type Bindable<T> =
    | T
    | (number extends T ? boolean : never)
    | (string extends T ? Date : never);

type InputValue<T> = Bindable<T> | RawSql;

type RequiredKeys<A extends Attributes> = {
    [K in keyof A]: A[K] extends { allowNull: false }
        ? A[K] extends
              | { defaultValue: {} }
              | { autoIncrement: true }
              | { primaryKey: true }
            ? never
            : K
        : never;
}[keyof A];

/** Data accepted by `create` / `bulkCreate`. */
export type InferInsert<
    A extends Attributes,
    O extends ModelOptions = {},
> = Simplify<
    { [K in RequiredKeys<A>]: InputValue<Column<A[K]>> } & {
        [K in Exclude<keyof InferRow<A, O>, RequiredKeys<A>>]?: InputValue<
            InferRow<A, O>[K]
        >;
    }
>;

/** Extracts the row type: `type User = RowOf<typeof UserModel>`. */
export type RowOf<M> = M extends Model<infer Row, any> ? Row : never;

/* ───────────────────────── Query options ───────────────────────── */

type ColumnName<Row> = Extract<keyof Row, string>;
/** Suggests known columns but still accepts any string. */
type ColumnRef<Row> = ColumnName<Row> | (string & {});
export interface OperatorCondition<T> {
    '='?: InputValue<T> | null;
    '!='?: InputValue<T> | null;
    '>'?: InputValue<NonNullable<T>>;
    '>='?: InputValue<NonNullable<T>>;
    '<'?: InputValue<NonNullable<T>>;
    '<='?: InputValue<NonNullable<T>>;
    IN?: ReadonlyArray<InputValue<NonNullable<T>>>;
    'NOT IN'?: ReadonlyArray<InputValue<NonNullable<T>>>;
    IS?: null;
}

export type WhereOptions<Row = any> = {
    [K in keyof Row]?:
        | InputValue<Row[K]>
        | null
        | ReadonlyArray<InputValue<NonNullable<Row[K]>>>
        | OperatorCondition<Row[K]>;
} & {
    OR?: WhereOptions<Row>[];
    AND?: WhereOptions<Row>[];
};

/** A column / expression, or `[expression, alias]`. */
export type AttributeSelection<Row = any> =
    | ColumnRef<Row>
    | [expression: string, alias: string];

export interface IncludeOptions {
    /** Association alias (preferred). Set one of `association`, `as` or `model`. */
    association?: string;
    /** Also selects the association by alias; it does not rename it. */
    as?: string;
    /** Target model or table name, if it has only one association. */
    model?: string | Model<any, any>;
    attributes?: AttributeSelection[];
    /** INNER JOIN instead of the default LEFT JOIN. */
    required?: boolean;
    /** Overrides `required`. */
    type?: 'INNER' | 'LEFT' | 'inner' | 'left';
    /** Overrides the association's columns: `[parentColumn, joinedColumn]`. */
    on?: [parentColumn: string, joinedColumn: string];
    include?: Include;
}

/** An alias, a model or table name, a model, or an options object. */
export type IncludeEntry = string | Model<any, any> | IncludeOptions;
export type Include = IncludeEntry | IncludeEntry[];

export type OrderDirection = 'ASC' | 'DESC' | 'asc' | 'desc';

export interface FindOptions<Row = any> {
    where?: WhereOptions<Row>;
    attributes?: AttributeSelection<Row>[];
    include?: Include;
    order?: Array<[column: ColumnName<Row>, direction?: OrderDirection]>;
    limit?: number;
    offset?: number;
}

/** Includes only filter here (use `required: true`); results are not nested. */
export interface FindAndCountOptions<Row = any> extends Omit<
    FindOptions<Row>,
    'attributes'
> {
    /** Raw column expressions; `[expression, alias]` pairs are not supported. */
    attributes?: ColumnRef<Row>[];
    /** Name of the count column. Default: 'count'. */
    as?: string;
    groupBy?: ColumnName<Row>[];
}

export interface CountOptions<Row = any> {
    where?: WhereOptions<Row>;
    /** Name of the count column. Default: 'count'. */
    as?: string;
    groupBy?: ColumnName<Row>[];
}

/* ───────────────────────── Hooks ───────────────────────── */

/**
 * Extra values your hooks read from the options of `create`, `update` and
 * `destroy`. Augment it to type them:
 *
 * declare module 'react-native-sqlite' {
 *     interface HookContext { userId?: number }
 * }
 */
export interface HookContext {}

export type CreateOptions = HookContext;

export interface UpdateOptions<Row = any> extends HookContext {
    where: WhereOptions<Row>;
}

export interface DestroyOptions<Row = any> extends HookContext {
    where?: WhereOptions<Row>;
}

export type UpdateData<Row = any> = { [K in keyof Row]?: InputValue<Row[K]> };

type HookResult = void | Promise<unknown>;

/**
 * Callback signature of each hook. Hooks run in registration order, are
 * awaited, and share the operation's transaction: throwing rolls it back.
 * `bulkCreate` and `upsert` do not run hooks.
 */
export interface ModelHooks<Row = any, Insert = Partial<Row>> {
    /** Changes made to `data` are inserted. */
    beforeCreate(data: Insert, options: CreateOptions): HookResult;
    afterCreate(row: Row, options: CreateOptions): HookResult;
    /** Changes made to `data` are written. */
    beforeUpdate(
        data: UpdateData<Row>,
        options: UpdateOptions<Row>,
    ): HookResult;
    /** Runs once for each updated row. */
    afterUpdate(row: Row, options: UpdateOptions<Row>): HookResult;
    /** Receives only the `destroy` options. */
    beforeDestroy(options: DestroyOptions<Row>): HookResult;
    /** Runs once for each deleted (or soft-deleted) row. */
    afterDestroy(row: Row, options: DestroyOptions<Row>): HookResult;
}

export type HookName = keyof ModelHooks;

/** The `hooks` option of `define`. */
export type DefineHooks<Row = any, Insert = Partial<Row>> = Partial<
    ModelHooks<Row, Insert>
>;

/* ───────────────────────── Associations ───────────────────────── */

export interface AssociationOptions {
    /** Key of the nested result. Default: target table name, lowercased. */
    as?: string;
    /**
     * Column name. Default: `<tablename>Id`, lowercased, taken from the target
     * for `belongsTo` and from the source for `hasOne` / `hasMany`.
     */
    foreignKey?: string | { name: string };
}

export interface ManyToManyOptions {
    /** Join model, which must already be defined. */
    through: string | Model<any, any>;
    /** Column in the join table pointing at the source. */
    foreignKey?: string;
    /** Column in the join table pointing at the target. */
    otherKey?: string;
    /** Alias of the join model on the source. */
    throughAs?: string;
    /** Alias of the join model on the target. */
    inverseThroughAs?: string;
}

/* ───────────────────────── Model ───────────────────────── */

export interface Model<Row = any, Insert = Partial<Row>> {
    readonly modelName: string;
    readonly attributes: Attributes;
    readonly associations: Record<string, unknown>;
    readonly timestamps: boolean;
    readonly localtime: boolean;
    readonly paranoid: boolean;
    readonly hooks: Partial<Record<HookName, Function[]>>;

    /** Creates the table if it does not exist. */
    init(...args: unknown[]): Promise<void>;
    drop(): Promise<void>;

    create(data: Insert, options?: CreateOptions): Promise<Row | null>;
    bulkCreate(data: Insert[]): Promise<void>;

    /** Pass `R` to describe custom or joined result columns. */
    findAll<R = Row>(options?: FindOptions<Row>): Promise<R[]>;
    findOne<R = Row>(options?: FindOptions<Row>): Promise<R | null>;
    findByPk<R = Row>(
        pk: string | number,
        options?: FindOptions<Row>,
    ): Promise<R | null>;
    findAndCountAll<R = Row, As extends string = 'count'>(
        options?: FindAndCountOptions<Row> & { as?: As },
    ): Promise<Array<R & Record<As, number>>>;
    count(options?: CountOptions<Row>): Promise<number>;

    /** Resolves to the first updated row. */
    update(
        data: UpdateData<Row>,
        options: UpdateOptions<Row>,
    ): Promise<Row | null>;
    upsert(data: Insert): Promise<void>;
    /** Resolves to the number of deleted (or soft-deleted) rows. */
    destroy(options: DestroyOptions<Row>): Promise<number>;

    /* Hook registration resolves to the model. */
    addHook<N extends HookName>(
        hookName: N,
        callback: ModelHooks<Row, Insert>[N],
    ): Promise<this>;
    /** Without `callback`, removes every callback of that hook. */
    removeHook<N extends HookName>(
        hookName: N,
        callback?: ModelHooks<Row, Insert>[N],
    ): Promise<this>;
    beforeCreate(
        callback: ModelHooks<Row, Insert>['beforeCreate'],
    ): Promise<this>;
    afterCreate(
        callback: ModelHooks<Row, Insert>['afterCreate'],
    ): Promise<this>;
    beforeUpdate(
        callback: ModelHooks<Row, Insert>['beforeUpdate'],
    ): Promise<this>;
    afterUpdate(
        callback: ModelHooks<Row, Insert>['afterUpdate'],
    ): Promise<this>;
    beforeDestroy(
        callback: ModelHooks<Row, Insert>['beforeDestroy'],
    ): Promise<this>;
    afterDestroy(
        callback: ModelHooks<Row, Insert>['afterDestroy'],
    ): Promise<this>;

    /* Foreign key columns are not added for you: declare them in `define`. */
    belongsTo(
        target: string | Model<any, any>,
        options?: AssociationOptions,
    ): Promise<void>;
    hasOne(
        target: string | Model<any, any>,
        options?: AssociationOptions,
    ): Promise<void>;
    hasMany(
        target: string | Model<any, any>,
        options?: AssociationOptions,
    ): Promise<void>;
    belongsToMany(
        target: string | Model<any, any>,
        options: ManyToManyOptions,
    ): Promise<void>;
}

/* ───────────────────────── Migrations & seeders ───────────────────────── */

export interface QueryInterface {
    createTable(tableName: string, attributes: Attributes): Promise<void>;
    dropTable(tableName: string): Promise<void>;
    renameTable(tableName: string, newName: string): Promise<void>;
    addColumn(
        tableName: string,
        columnName: string,
        definition: AttributeDefinition,
    ): Promise<void>;
    dropColumn(tableName: string, columnName: string): Promise<void>;
    renameColumn(
        tableName: string,
        columnName: string,
        newName: string,
    ): Promise<void>;
    bulkCreate(
        tableName: string,
        records: Array<Record<string, unknown>>,
    ): Promise<void>;
    bulkDestroy(
        tableName: string,
        options?: { where?: WhereOptions },
    ): Promise<void>;

    /** @deprecated Not implemented: always throws. */
    updateColumn(
        tableName: string,
        columnName: string,
        definition: AttributeDefinition,
    ): Promise<never>;
    /** @deprecated Not implemented: always throws. */
    addConstraint(
        tableName: string,
        constraintName: string,
        options?: unknown,
    ): Promise<never>;
    /** @deprecated Not implemented: always throws. */
    dropConstraint(tableName: string, constraintName: string): Promise<never>;
    /** @deprecated Not implemented: always throws. */
    bulkUpdate(
        tableName: string,
        records: unknown[],
        where?: WhereOptions,
    ): Promise<never>;
}

/** A migration or a seeder. They run in `name` order. */
export interface Migration {
    name: string;
    up(queryInterface: QueryInterface, sqlite: Sqlite): Promise<void>;
    down(queryInterface: QueryInterface, sqlite: Sqlite): Promise<void>;
}
export type Seeder = Migration;

/* ───────────────────────── Sqlite instance ───────────────────────── */

/**
 * Augment this to get autocompletion on `sqlite.models`:
 *
 * declare module 'react-native-sqlite' {
 *     interface Models { User: Model<{ id: number; username: string }> }
 * }
 */
export interface Models {}

export interface Sqlite {
    models: Models & Record<string, Model<any, any>>;
    /** The underlying expo-sqlite database; null before `connect`. */
    instance: SQLiteDatabase | null;
    readonly datatypes: DataTypes;
    readonly Op: Operators;

    connect(name: string): Promise<void>;
    define<
        const A extends Attributes,
        // inferred one by one so that hook parameters can be typed from them
        const Timestamps extends boolean = true,
        const Paranoid extends boolean = false,
    >(
        modelName: string,
        attributes: A,
        options?: {
            timestamps?: Timestamps;
            localtime?: boolean;
            paranoid?: Paranoid;
            hooks?: DefineHooks<
                InferRow<A, { timestamps: Timestamps; paranoid: Paranoid }>,
                InferInsert<A, { timestamps: Timestamps; paranoid: Paranoid }>
            >;
        },
    ): Model<
        InferRow<A, { timestamps: Timestamps; paranoid: Paranoid }>,
        InferInsert<A, { timestamps: Timestamps; paranoid: Paranoid }>
    >;
    fn(
        funcName: SqlFunction | Lowercase<SqlFunction>,
        ...args: Array<string | number>
    ): string;

    sync(): Promise<void>;
    /** Nested calls join the outer transaction. Rejects if not connected. */
    transaction<T>(callback: () => Promise<T>): Promise<T>;
    /* query / exec / run return undefined if not connected. */
    query<R = any>(sql: string, params?: BindParam[]): Promise<R[]> | undefined;
    exec(sql: string): Promise<void> | undefined;
    run(
        sql: string,
        params?: BindParam[],
    ): Promise<SQLiteRunResult> | undefined;
    /* Each run is one transaction; task names must be unique. */
    migrate(migrations?: Migration[]): Promise<void>;
    migrateUndo(migrations?: Migration[]): Promise<void>;
    seed(seeders?: Seeder[]): Promise<void>;
    seedUndo(seeders?: Seeder[]): Promise<void>;
}

export type BindParam = string | number | boolean | null | Uint8Array;

export function createSqlite(): Sqlite;

/* ───────────────────────── React ───────────────────────── */

export interface DbProviderProps {
    createDatabase: () => Promise<Sqlite>;
    fallback?: ((props: { message: string }) => ReactNode) | ReactNode;
    children?: ReactNode;
}

export function DbProvider(props: DbProviderProps): ReactElement | null;
export function useDb(): Sqlite;
