# Move entry-to-text formatting from src/cli.ts into src/core as formatEntry

Kind: refactor · Surface: cli

src/cli.ts builds the text for an entry inline in two places: `Added ${entry.cents} ${entry.category}` for `add` and `${e.cents} ${e.category}` for `list`. Because this logic sits in the CLI script, it cannot be unit tested. It should become a pure exported function in src/core that both commands use, and the CLI's visible behaviour must stay exactly the same.

## Users

- Developers maintaining the ledger CLI who want to unit test formatting
- End users of the ledger CLI, whose experience must not change

## User stories

- As a developer, I can import formatEntry from src/core/ledger.ts and unit test it without running the CLI or touching the file system.
- As a CLI user, add, list and total print exactly what they printed before.

## Requirements

### R1 (functional)

src/core/ledger.ts exports a pure function formatEntry(entry: Entry): string that returns the entry's cents, then one space, then its category.

- **R1.1** formatEntry({ cents: 500, category: "food" }) returns exactly "500 food".
- **R1.2** formatEntry({ cents: 1, category: "eating out" }) returns exactly "1 eating out", with the category kept as given and no trailing newline.
- **R1.3** Importing src/core/ledger.ts does not read or write any file and prints nothing. Calling formatEntry does not change the entry object it is given.
- **R1.4** The repository contains a unit test for formatEntry under test/ that passes with `npm test` (node --test). The existing tests in test/ledger.test.ts still pass.

### R2 (functional)

The `add` and `list` commands in src/cli.ts use formatEntry. Their output, exit codes and stored data are byte-for-byte the same as before.

- **R2.1** With an empty DATA_DIR, `node src/cli.ts add 500 food` prints exactly "Added 500 food\n" to stdout and exits 0.
- **R2.2** `node src/cli.ts add 250 "  bus  "` prints "Added 250 bus\n", because the category is still trimmed before it is stored and printed.
- **R2.3** After those two adds, `node src/cli.ts list` prints exactly "500 food\n250 bus\n", oldest first, and exits 0. With no data file, list prints nothing and exits 0.
- **R2.4** After those two adds, DATA_DIR/ledger.json contains exactly [{"cents":500,"category":"food"},{"cents":250,"category":"bus"}], the same JSON as before the refactor.
- **R2.5** Nothing else changes. `node src/cli.ts total` prints "750". `node src/cli.ts total fo` prints "500" (category prefix match). `node src/cli.ts add -5 food` prints "The amount must be a whole number of cents above 0." to stderr and exits 2. `node src/cli.ts add 5` prints "A category is required." to stderr and exits 2. `node src/cli.ts` and `node src/cli.ts bogus` print "Use add, list or total." to stderr and exit 2. None of the failing commands writes to the data file.

## Public interface

Module API (new): src/core/ledger.ts exports `formatEntry(entry: Entry): string`, where `Entry` is `{ cents: number; category: string }`. It returns `${entry.cents} ${entry.category}`, for example formatEntry({cents:500,category:"food"}) === "500 food". It is pure: no I/O and no changes to its input. The existing exports `parseEntry(cents, category): Entry` (throws RangeError) and `total(entries, category?): number` (category prefix match) are unchanged.

CLI (unchanged): `node src/cli.ts <command> [args]`
- `add <cents> <category>` stores the entry and prints `Added <cents> <category>`. Exit code 0.
- `list` prints one `<cents> <category>` line per entry, oldest first. With no entries it prints nothing. Exit code 0.
- `total [category]` prints the sum in cents as an integer. If a category is given, only entries whose category starts with it are counted. Exit code 0.
- Errors go to stderr with exit code 2:
  - "The amount must be a whole number of cents above 0." when cents is not a positive integer.
  - "A category is required." when the category is missing or blank.
  - "Use add, list or total." when the command is unknown or missing.
- Data is stored as a JSON array of {cents, category} in DATA_DIR/ledger.json. DATA_DIR defaults to ./data relative to the working directory.
- Tests run with `npm test` (node --test).

## Edge cases

- A category with internal spaces, such as "eating out", is printed unchanged.
- A category with surrounding spaces is trimmed by parseEntry before formatting, so add output does not change.
- list with an empty or missing ledger prints nothing.
- Entries already stored in ledger.json are listed in the same format as before.

## Failure scenarios

- Invalid amount or missing category: stderr message, exit 2, no output on stdout, data file unchanged.
- Unknown or missing command: "Use add, list or total." on stderr, exit 2.

## Constraints

- No new runtime or dev dependencies; plain Node.js running .ts files directly, as today.
- The existing exports parseEntry, total and Entry in src/core/ledger.ts keep their names, signatures and behaviour.
- Data location is unchanged: DATA_DIR/ledger.json, with DATA_DIR defaulting to ./data.
- formatEntry must not use the file system, process, or console.

## Not included

- Changing any output text, such as adding currency formatting, decimals or padding.
- Changing total's prefix-matching behaviour for categories.
- Adding new commands, flags or a JSON output mode.
- Refactoring src/store.ts or the error handling in src/cli.ts.
- Moving the "Added " prefix into core (it stays CLI wording, although a helper for it is allowed).

## Assumptions

- formatEntry lives in the existing src/core/ledger.ts next to Entry rather than in a new file, so tests have one known import path.
- Only the shared `<cents> <category>` part moves into core. The CLI keeps adding the "Added " prefix for `add`.
- The new unit test can go in test/ledger.test.ts or a new file in test/.

## Definition of done

- src/core/ledger.ts exports formatEntry, and src/cli.ts uses it for both add and list, with no inline `${...cents} ${...category}` text left in cli.ts.
- A unit test for formatEntry exists, and `npm test` passes.
- Every CLI output, exit code and data-file result in R2 matches the behaviour before the refactor.
