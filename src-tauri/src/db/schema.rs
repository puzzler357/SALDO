//! Applies and repairs the schema on every start.
//!
//! A port of `applySchema` and its helpers from `db/sql/connection.ts`, which
//! the browser build still uses. On desktop it runs here, before any licence
//! mode exists and outside `guard.rs`: applying DDL is a write, and if READ_ONLY
//! had to let it through from the webview it would have to let everything
//! through.
//!
//! The DDL is the same file both builds read, so the two implementations can
//! only disagree in logic, never in the schema they apply.

use std::sync::OnceLock;

use regex::Regex;
use rusqlite::Connection;

use super::DbError;

const SCHEMA_SOURCE: &str = include_str!("../../../db/sql/schema.sql");

/// The DDL with line endings normalised, so a checkout with CRLF parses the
/// same as one with LF.
pub fn schema_sql() -> &'static str {
    static SQL: OnceLock<String> = OnceLock::new();
    SQL.get_or_init(|| SCHEMA_SOURCE.replace("\r\n", "\n"))
}

/// Read from the `-- schema_version: N` marker, the same place the web build
/// reads it from.
pub fn schema_version() -> i64 {
    static VERSION: OnceLock<i64> = OnceLock::new();
    *VERSION.get_or_init(|| {
        let marker = Regex::new(r"(?m)^--\s*schema_version:\s*(\d+)\s*$").unwrap();
        marker
            .captures(schema_sql())
            .and_then(|found| found[1].parse().ok())
            .expect("schema.sql has no \"-- schema_version: N\" marker")
    })
}

#[derive(Debug, Clone, PartialEq)]
pub struct ExpectedColumn {
    pub name: String,
    /// The column definition exactly as it appears in the DDL.
    pub definition: String,
    /// Declared type, upper-cased, for comparison against PRAGMA table_info.
    pub column_type: String,
}

#[derive(Debug, Clone)]
pub struct ExpectedTable {
    pub name: String,
    pub columns: Vec<ExpectedColumn>,
    /// The CREATE statement itself, used when a table has to be rebuilt.
    pub create_sql: String,
}

/// Creates missing tables, repairs the ones in the wrong shape and records the
/// schema version.
///
/// Three phases, in this order: tables, the repair pass, then everything else.
/// An index names its columns, so building indexes before the repair turns a
/// half-built table into a bare "no such column" on startup.
pub fn apply(conn: &Connection) -> Result<(), DbError> {
    let current: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

    let statements = split_statements(schema_sql());
    let is_table = |sql: &str| {
        sql.get(..12)
            .is_some_and(|head| head.eq_ignore_ascii_case("CREATE TABLE"))
    };

    for statement in statements.iter().filter(|sql| is_table(sql)) {
        conn.execute_batch(statement)?;
    }

    verify(conn)?;

    for statement in statements.iter().filter(|sql| !is_table(sql)) {
        conn.execute_batch(statement)?;
    }

    let version = schema_version();
    if current != version {
        // PRAGMA does not accept bound parameters, and the value is our own.
        conn.execute_batch(&format!("PRAGMA user_version = {version}"))?;
    }

    Ok(())
}

/// Brings each table into line with the DDL it was created from.
///
/// CREATE TABLE IF NOT EXISTS is silent when the table exists in the wrong
/// shape. Two repairs, in order of how much they disturb: add the missing
/// columns where SQLite allows it, otherwise rebuild the table around the data
/// it already holds.
fn verify(conn: &Connection) -> Result<(), DbError> {
    for table in parse_tables(schema_sql()) {
        let actual: Vec<(String, String)> = {
            let mut info = conn.prepare(&format!("PRAGMA table_info({})", table.name))?;
            let rows = info.query_map([], |row| {
                Ok((row.get::<_, String>(1)?, row.get::<_, String>(2)?.to_uppercase()))
            })?;
            rows.collect::<Result<_, _>>()?
        };

        if actual.is_empty() {
            // The CREATE in the phase before should have made it.
            eprintln!("[SQLite] Table {} is missing", table.name);
            continue;
        }

        let declared = |name: &str| {
            actual
                .iter()
                .find(|(column, _)| column == name)
                .map(|(_, column_type)| column_type.as_str())
        };

        let missing: Vec<&ExpectedColumn> = table
            .columns
            .iter()
            .filter(|column| declared(&column.name).is_none())
            .collect();

        // A wrong type surfaces later as "datatype mismatch", and no ALTER can
        // change a column's type.
        let mistyped: Vec<&ExpectedColumn> = table
            .columns
            .iter()
            .filter(|column| {
                declared(&column.name)
                    .is_some_and(|found| !column.column_type.is_empty() && found != column.column_type)
            })
            .collect();

        if missing.is_empty() && mistyped.is_empty() {
            continue;
        }

        let unaddable: Vec<&ExpectedColumn> = missing
            .iter()
            .copied()
            .filter(|column| addable_definition(column).is_none())
            .collect();

        if !mistyped.is_empty() || !unaddable.is_empty() {
            let names = |columns: &[&ExpectedColumn]| {
                columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>().join(", ")
            };
            let reason = if !mistyped.is_empty() {
                format!("wrong type on {}", names(&mistyped))
            } else {
                format!("cannot add {} in place", names(&unaddable))
            };
            let actual_names: Vec<String> = actual.into_iter().map(|(name, _)| name).collect();
            rebuild(conn, &table, &actual_names, &reason)?;
            continue;
        }

        for column in missing {
            let definition = addable_definition(column).expect("filtered above");
            conn.execute_batch(&format!("ALTER TABLE {} ADD COLUMN {definition}", table.name))?;
            eprintln!("[SQLite] Repaired {}: added {}", table.name, column.name);
        }
    }

    Ok(())
}

/// Recreates a table with the right shape, carrying over the columns the old
/// and new shapes share.
///
/// Foreign keys are off for the duration: renaming a table normally rewrites
/// the references to it, which would repoint every child table at the
/// temporary name. Unlike the TypeScript version the copy runs in one
/// transaction, so a crash half-way leaves the old table in place instead of a
/// stray `__superseded` one.
fn rebuild(
    conn: &Connection,
    table: &ExpectedTable,
    actual_columns: &[String],
    reason: &str,
) -> Result<(), DbError> {
    let temporary = format!("{}__superseded", table.name);
    let shared: Vec<&str> = table
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .filter(|name| actual_columns.iter().any(|actual| actual == name))
        .collect();

    eprintln!("[SQLite] Rebuilding {} ({reason})", table.name);

    // foreign_keys cannot change inside a transaction, so it is set outside.
    conn.execute_batch("PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;")?;

    let copied = (|| -> Result<(), DbError> {
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(&format!("DROP TABLE IF EXISTS {temporary}"))?;
        tx.execute_batch(&format!("ALTER TABLE {} RENAME TO {temporary}", table.name))?;
        tx.execute_batch(&table.create_sql)?;
        if !shared.is_empty() {
            let columns = shared.join(", ");
            tx.execute_batch(&format!(
                "INSERT INTO {} ({columns}) SELECT {columns} FROM {temporary}",
                table.name
            ))?;
        }
        tx.execute_batch(&format!("DROP TABLE {temporary}"))?;
        tx.commit()?;
        Ok(())
    })();

    conn.execute_batch("PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON;")?;
    copied?;

    eprintln!(
        "[SQLite] Rebuilt {}, kept {} of {} columns",
        table.name,
        shared.len(),
        table.columns.len()
    );
    Ok(())
}

/// Rewrites a column definition into one ALTER TABLE will accept, or reports
/// that it cannot be added at all.
///
/// SQLite refuses to add a primary key or a unique column, and refuses NOT NULL
/// without a default because existing rows would have no value.
fn addable_definition(column: &ExpectedColumn) -> Option<String> {
    let definition = column.definition.split_whitespace().collect::<Vec<_>>().join(" ");
    let upper = definition.to_ascii_uppercase();

    if upper.contains("PRIMARY KEY") || upper.contains("UNIQUE") {
        return None;
    }
    if !upper.contains("NOT NULL") || upper.contains("DEFAULT") {
        return Some(definition);
    }

    static NUMERIC: OnceLock<Regex> = OnceLock::new();
    let numeric = NUMERIC.get_or_init(|| Regex::new(r"(?i)\b(REAL|INTEGER|NUMERIC)\b").unwrap());
    let fallback = if numeric.is_match(&definition) { "0" } else { "''" };
    Some(format!("{definition} DEFAULT {fallback}"))
}

/// Reads the table shapes back out of the DDL, so the check cannot drift away
/// from what it checks.
pub fn parse_tables(sql: &str) -> Vec<ExpectedTable> {
    static TABLE: OnceLock<Regex> = OnceLock::new();
    let pattern = TABLE.get_or_init(|| {
        Regex::new(r"CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\n\);").unwrap()
    });

    pattern
        .captures_iter(sql)
        .map(|found| ExpectedTable {
            name: found[1].to_string(),
            columns: parse_columns(&found[2]),
            // Without the trailing semicolon: statements run one at a time.
            create_sql: found[0].trim_end().trim_end_matches(';').to_string(),
        })
        .collect()
}

fn parse_columns(body: &str) -> Vec<ExpectedColumn> {
    static CLAUSE: OnceLock<Regex> = OnceLock::new();
    let table_clause = CLAUSE.get_or_init(|| {
        Regex::new(r"(?i)^(PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK|CONSTRAINT)\b").unwrap()
    });

    let mut columns = Vec::new();
    let mut current = String::new();
    let mut depth = 0i32;

    let mut flush = |current: &mut String| {
        let definition = current.trim().to_string();
        current.clear();
        if definition.is_empty() || table_clause.is_match(&definition) {
            return;
        }
        let mut words = definition.split_whitespace();
        if let Some(name) = words.next() {
            columns.push(ExpectedColumn {
                name: name.to_string(),
                column_type: words.next().unwrap_or("").to_uppercase(),
                definition: definition.clone(),
            });
        }
    };

    // A `--` comment inside the table body is skipped whole. Without this a
    // comment between two columns was split on its own commas and the fragments
    // became phantom columns, so the repair emitted
    // `ALTER TABLE t ADD COLUMN -- note`, which SQLite rejects.
    let mut chars = body.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '-' && chars.peek() == Some(&'-') {
            for skipped in chars.by_ref() {
                if skipped == '\n' {
                    break;
                }
            }
            continue;
        }

        match ch {
            '(' => depth += 1,
            ')' => depth -= 1,
            // Commas inside a nested list belong to that list.
            ',' if depth == 0 => {
                flush(&mut current);
                continue;
            }
            _ => {}
        }
        current.push(ch);
    }
    flush(&mut current);

    columns
}

/// Splits a DDL script into statements.
///
/// Comments go first: a semicolon inside a comment is not a boundary, and
/// treating it as one once truncated the schema silently.
pub fn split_statements(sql: &str) -> Vec<String> {
    let chars: Vec<char> = sql.chars().collect();
    let mut statements = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut i = 0;

    while i < chars.len() {
        let ch = chars[i];

        if let Some(open) = quote {
            current.push(ch);
            if ch == open {
                // '' and "" are escaped quotes inside a literal.
                if chars.get(i + 1) == Some(&open) {
                    current.push(open);
                    i += 1;
                } else {
                    quote = None;
                }
            }
            i += 1;
            continue;
        }

        if ch == '\'' || ch == '"' {
            quote = Some(ch);
            current.push(ch);
            i += 1;
            continue;
        }

        if ch == '-' && chars.get(i + 1) == Some(&'-') {
            match chars[i..].iter().position(|&c| c == '\n') {
                Some(offset) => {
                    current.push('\n');
                    i += offset + 1;
                    continue;
                }
                None => break,
            }
        }

        if ch == '/' && chars.get(i + 1) == Some(&'*') {
            match chars[i + 2..].windows(2).position(|pair| pair == ['*', '/']) {
                Some(offset) => {
                    i += 2 + offset + 2;
                    continue;
                }
                None => break,
            }
        }

        if ch == ';' {
            statements.push(std::mem::take(&mut current));
        } else {
            current.push(ch);
        }
        i += 1;
    }

    statements.push(current);
    statements
        .into_iter()
        .map(|statement| statement.trim().to_string())
        .filter(|statement| !statement.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn columns(conn: &Connection, table: &str) -> Vec<(String, String)> {
        let mut info = conn.prepare(&format!("PRAGMA table_info({table})")).unwrap();
        info.query_map([], |row| Ok((row.get(1)?, row.get(2)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    }

    fn fresh() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON").unwrap();
        conn
    }

    #[test]
    fn version_marker_is_read() {
        assert!(schema_version() >= 2);
    }

    #[test]
    fn every_create_table_is_parsed() {
        let declared = schema_sql().matches("CREATE TABLE IF NOT EXISTS").count();
        let parsed = parse_tables(schema_sql());
        assert_eq!(parsed.len(), declared);
        assert!(parsed.iter().all(|table| !table.columns.is_empty()));
    }

    #[test]
    fn table_clauses_are_not_columns() {
        let tables = parse_tables(
            "CREATE TABLE IF NOT EXISTS t (\n  a TEXT NOT NULL,\n  b REAL DEFAULT (1, 2),\n  PRIMARY KEY (a, b)\n);",
        );
        let names: Vec<_> = tables[0].columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, ["a", "b"]);
        assert_eq!(tables[0].columns[1].column_type, "REAL");
    }

    #[test]
    fn split_ignores_semicolons_in_comments_and_literals() {
        let parts = split_statements(
            "-- a; comment\nCREATE TABLE a (x TEXT DEFAULT 'p;q');\n/* b; */ CREATE INDEX i ON a (x);",
        );
        assert_eq!(parts.len(), 2);
        assert!(parts[0].contains("'p;q'"));
        assert!(parts[1].starts_with("CREATE INDEX"));
    }

    #[test]
    fn applies_to_an_empty_database_and_is_idempotent() {
        let conn = fresh();
        apply(&conn).unwrap();
        apply(&conn).unwrap();

        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, schema_version());

        for table in parse_tables(schema_sql()) {
            let found: Vec<String> = columns(&conn, &table.name).into_iter().map(|c| c.0).collect();
            let expected: Vec<String> = table.columns.iter().map(|c| c.name.clone()).collect();
            assert_eq!(found, expected, "table {}", table.name);
        }
    }

    // The three cases below are the ones scripts/check-db.ts runs against the
    // TypeScript implementation.

    #[test]
    fn skips_comments_inside_a_table_body() {
        // The comment carries commas and parentheses of its own. Before it was
        // skipped, those split into phantom columns such as "--" and the
        // repair emitted `ALTER TABLE ... ADD COLUMN --`, which SQLite rejects.
        let tables = parse_tables(
            "CREATE TABLE IF NOT EXISTS t (\n  \
               id TEXT PRIMARY KEY,\n  \
               -- A note (with commas, parens) about the column below.\n  \
               document_id TEXT\n);",
        );
        let names: Vec<&str> = tables[0].columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, vec!["id", "document_id"]);
    }

    #[test]
    fn adds_missing_columns_in_place() {
        let conn = fresh();
        conn.execute_batch(
            "CREATE TABLE recurring_templates (
               id TEXT PRIMARY KEY,
               description TEXT NOT NULL DEFAULT '',
               amount REAL NOT NULL DEFAULT 0
             );
             INSERT INTO recurring_templates (id, description) VALUES ('r1', 'kept');",
        )
        .unwrap();

        apply(&conn).unwrap();

        let names: Vec<String> = columns(&conn, "recurring_templates").into_iter().map(|c| c.0).collect();
        for expected in ["next_run_date", "frequency", "active", "description"] {
            assert!(names.iter().any(|n| n == expected), "{expected} missing");
        }
        let kept: String = conn
            .query_row("SELECT description FROM recurring_templates WHERE id = 'r1'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(kept, "kept");
    }

    #[test]
    fn rebuilds_a_table_missing_its_primary_key_and_keeps_data() {
        let conn = fresh();
        conn.execute_batch(
            "CREATE TABLE budgets (amount REAL NOT NULL DEFAULT 0);
             INSERT INTO budgets (amount) VALUES (1234.5);",
        )
        .unwrap();

        apply(&conn).unwrap();

        let names: Vec<String> = columns(&conn, "budgets").into_iter().map(|c| c.0).collect();
        assert!(names.iter().any(|n| n == "account_id"));
        let amount: f64 = conn.query_row("SELECT amount FROM budgets", [], |r| r.get(0)).unwrap();
        assert_eq!(amount, 1234.5);
        let stray: i64 = conn
            .query_row(
                "SELECT count(*) FROM sqlite_master WHERE name LIKE '%__superseded'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(stray, 0);
    }

    #[test]
    fn rebuilds_a_column_of_the_wrong_type() {
        let conn = fresh();
        conn.execute_batch(
            "CREATE TABLE warehouses (
               id INTEGER PRIMARY KEY,
               name TEXT NOT NULL,
               is_default INTEGER NOT NULL DEFAULT 0
             );",
        )
        .unwrap();

        apply(&conn).unwrap();

        let id_type = columns(&conn, "warehouses")
            .into_iter()
            .find(|c| c.0 == "id")
            .unwrap()
            .1;
        assert_eq!(id_type, "TEXT");
        conn.execute("INSERT INTO warehouses (id, name) VALUES ('wh_text_id', 'x')", [])
            .unwrap();

        let fk: i64 = conn.query_row("PRAGMA foreign_keys", [], |r| r.get(0)).unwrap();
        assert_eq!(fk, 1, "foreign keys must be back on after a rebuild");
    }
}
