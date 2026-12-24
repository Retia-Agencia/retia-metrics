import type { Db } from "./tipos";

type Transaccional = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

/** `Db` es la unión de dos drivers y su `transaction` no tiene una firma común: aquí se resuelve una vez. */
export const enTransaccion = <T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> => (db as unknown as Transaccional).transaction(fn);
