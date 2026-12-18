# Add `export` command that prints the ledger as CSV

Kind: feature · Surface: cli

The ledger CLI can add, list and total entries, but it has no machine-readable output. Users want to print every entry as CSV, with fields quoted the RFC 4180 way, so they can open or process the ledger in other tools.

## Users

- A person who tracks spending with the ledger CLI and wants to move the data into a spreadsheet or script

## User stories

- As a ledger user, I run `node src/cli.ts export > ledger.csv` and get a valid CSV file with every entry, oldest first.
- As a ledger user with categories that contain commas, quotes or line breaks, I still get CSV that a standard parser reads back to the exact category text.

## Requirements

### R1 (functional)

`node src/cli.ts export` prints the header line `cents,category`, then one CSV record per stored entry in stored order (oldest first), and exits 0.

- **R1.1** With an empty DATA_DIR (no ledger.json), `export` prints exactly `cents,category\n` to stdout, prints nothing to stderr, and exits 0.
- **R1.2** After `add 500 food` then `add 250 bus`, `export` prints exactly `cents,category\n500,food\n250,bus\n` and exits 0.
- **R1.3** The cents field is the stored integer in plain decimal digits, with no sign, thousands separator, decimal point or quotes. For example, `add 1234567 rent` exports as `1234567,rent`.
- **R1.4** `export` does not change `DATA_DIR/ledger.json`. Its bytes are identical before and after the command.
- **R1.5** Arguments after `export` are ignored. `export foo` gives the same output and exit code as `export`.

### R2 (business rule)

The category field is quoted the RFC 4180 way only when it needs it.

- **R2.1** A category with no comma, double quote, CR or LF is written as-is. For example, `add 300 coffee shop` (category `coffee shop`) exports the line `300,coffee shop`.
- **R2.2** A category containing a comma is enclosed in double quotes. Category `food,drink` with 100 cents exports the line `100,"food,drink"`.
- **R2.3** A category containing a double quote is enclosed in double quotes, and each inner double quote is doubled. Category `5" pizza` with 100 cents exports `100,"5"" pizza"`.
- **R2.4** A category containing LF or CR is enclosed in double quotes, and the line break is kept verbatim inside the quotes. Category `a\nb` with 100 cents exports `100,"a\nb"\n` as that record.
- **R2.5** Parsing the complete output of `export` with an RFC 4180 parser gives the header row `["cents","category"]`, then for each entry the row `[String(cents), category]`, where category is exactly the stored text.

### R3 (functional)

Existing commands keep their behaviour, and the usage message names the new command.

- **R3.1** `add`, `list` and `total` give the same stdout, stderr and exit codes as before. For example, `add -5 food` still prints `The amount must be a whole number of cents above 0.` to stderr and exits 2, and `list` still prints `500 food` lines.
- **R3.2** An unknown or missing command prints `Use add, list, total or export.` to stderr, prints nothing to stdout, and exits 2.

## Public interface

CLI: `node src/cli.ts <command> [args]`, with data in `$DATA_DIR/ledger.json` (default `./data/ledger.json`).

New command: `node src/cli.ts export`
- stdout: the line `cents,category`, then one line per entry in stored order (oldest first): `<cents>,<category-field>`. Each line ends with `\n` (LF), including the last. An empty ledger prints only `cents,category\n`.
- `<cents>`: the integer amount in plain decimal digits, never quoted.
- `<category-field>`: the stored category written verbatim if it contains none of `,`, `"`, CR or LF. Otherwise it is wrapped in `"` and every `"` inside it is doubled (`"` becomes `""`). Line breaks inside a quoted field are kept as they are.
- stderr: empty. Exit code: 0. Extra arguments are ignored. The data file is not modified.

Example: after `add 500 food`, `add 100 'food,drink'`, `add 100 '5" pizza'`, `export` prints:
```
cents,category
500,food
100,"food,drink"
100,"5"" pizza"
```

Unchanged commands:
- `add <cents> <category>` prints `Added <cents> <category>`. Bad input prints a message to stderr and exits 2.
- `list` prints one `<cents> <category>` line per entry.
- `total [category]` prints the sum in cents.

Changed message: an unknown or missing command prints `Use add, list, total or export.` to stderr and exits 2.

## Edge cases

- No ledger file exists: header only
- A category contains a comma, a double quote, or several double quotes
- A category contains an embedded newline (possible via a quoted shell argument)
- A category contains non-ASCII text such as `café` or emoji: written as UTF-8 and not quoted unless other rules require it
- A category starts with `=` or `+`: written as-is, with no spreadsheet-formula escaping
- A large number of entries: all are printed, in order

## Failure scenarios

- If ledger.json holds invalid JSON, `export` fails in the same way `list` does today (an uncaught error with a non-zero exit). No new handling is required.
- Output is written only to stdout, so a failure part-way through never leaves a partial file behind

## Constraints

- Node.js with no dependencies, run as `node src/cli.ts` (TypeScript type stripping), the same as the existing code
- Data is read from `DATA_DIR/ledger.json`, defaulting to `./data/ledger.json`, using the existing store module
- Records are separated by LF (`\n`), and the output ends with a single trailing `\n`

## Not included

- CRLF line endings
- Filtering export by category or date
- Writing to a file (users redirect stdout instead)
- CSV import
- Other formats such as JSON or TSV
- Changing how `total` matches categories by prefix
- Adding fields such as dates or ids to entries

## Assumptions

- LF line endings are used rather than RFC 4180's CRLF, to match the CLI's other output. The request asked for RFC 4180 quoting, not RFC 4180 line endings.
- The header is always `cents,category` and is never quoted.
- The usage message for unknown commands is updated to mention `export`.
- Categories are already trimmed at `add` time, so leading or trailing spaces never trigger quoting.
- The README is updated to document `export`.

## Definition of done

- `node src/cli.ts export` meets R1–R2 for the example ledgers above
- The existing `add`/`list`/`total` behaviour is unchanged (R3.1), and the unknown-command message is `Use add, list, total or export.`
- Unit tests cover CSV field quoting (plain text, comma, quote, newline) and pass with `npm test`
- The README documents the `export` command
