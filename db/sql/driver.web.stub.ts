/**
 * Stands in for the web driver in desktop builds.
 *
 * The bundle picks its driver at runtime, so both drivers normally end up in
 * the same `dist/`. That means a desktop installer carries a complete, working
 * browser copy of SALDO - the wasm driver, its worker and the sqlite payload -
 * and extracting `dist/` from the installer and serving it statically runs the
 * whole application with no Rust behind it, and therefore no licence check.
 *
 * `vite.config.ts` aliases './driver.web' to this file whenever SALDO_TARGET is
 * 'desktop', which drops that subtree from the output. Nothing should reach
 * the code below: the desktop shell always resolves to the Tauri driver.
 */

import type { SqlDriver } from './driver';

export class WebSqlDriver {
  static open(_filename: string): Promise<SqlDriver> {
    return Promise.reject(
      new Error('[SQLite] The web driver is not part of a desktop build')
    );
  }
}
