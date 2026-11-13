/* The admin API returns loosely shaped JSON rows (dozens of tables, each panel
 * reads only the fields it shows). The looseness is kept in this one place. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AdminApi = (path: string, init?: RequestInit) => Promise<any>;
