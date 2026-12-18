# `total <category>` should only count entries whose category matches exactly

Kind: bug · Surface: cli

`node src/cli.ts total <category>` filters entries with `e.category.startsWith(category)` in src/core/ledger.ts, so `total food` also adds entries in `foodstuff`, `food-court`, and so on. It should add only the entries whose category is exactly the one typed.

## Users

- A person recording their spending with the ledger CLI

## User stories

- As a ledger user, when I run `total food` I want the sum for the `food` category only, not for every category whose name starts with `food`.

## Requirements

### R1 (functional)

`total <category>` adds up only the entries whose stored category is exactly equal to the given category (case-sensitive, compared after trimming the argument).

- **R1.1** With an empty DATA_DIR, after `add 500 food`, `add 300 foodstuff`, `add 200 food-court`, running `total food` prints exactly `500` on stdout and exits 0.
- **R1.2** With the same data, `total foodstuff` prints `300` and `total food-court` prints `200`, each exiting 0.
- **R1.3** With an empty DATA_DIR, after `add 300 foodstuff` only, `total food` prints `0` and exits 0.
- **R1.4** With an empty DATA_DIR, after `add 500 food`, `total foo` prints `0` (a prefix of a category does not match) and exits 0.
- **R1.5** With an empty DATA_DIR, after `add 500 food`, `total Food` prints `0` (matching is case-sensitive, as it was before) and exits 0.
- **R1.6** With an empty DATA_DIR, after `add 500 food` and `add 250 food`, `total food` prints `750`.
- **R1.7** With an empty DATA_DIR, after `add 500 food`, `total " food "` (argument with surrounding spaces) prints `500`, because stored categories are trimmed the same way.

### R2 (functional)

Everything else about the CLI works as before.

- **R2.1** With an empty DATA_DIR, after `add 500 food`, `add 300 foodstuff`, `add 250 bus`, running `total` with no category prints `1050` and exits 0.
- **R2.2** `total` with an empty DATA_DIR (no ledger file) prints `0` and exits 0.
- **R2.3** `add 500 food` prints `Added 500 food` and exits 0. `list` prints one `<cents> <category>` line per entry, oldest first.
- **R2.4** `add -5 food` and `add 1.5 food` print `The amount must be a whole number of cents above 0.` to stderr and exit 2. `add 5` prints `A category is required.` to stderr and exits 2. An unknown command prints `Use add, list or total.` to stderr and exits 2.

## Public interface

CLI, run as `node src/cli.ts <command> [args]`. Data is stored in `$DATA_DIR/ledger.json`; DATA_DIR defaults to `./data`.
- `add <cents> <category>`: stores an entry with the category trimmed. Prints `Added <cents> <category>` and exits 0. If cents is not an integer above 0, prints `The amount must be a whole number of cents above 0.` to stderr and exits 2. If the category is missing or blank, prints `A category is required.` to stderr and exits 2.
- `list`: prints one line per entry, `<cents> <category>`, oldest first. Exits 0.
- `total [category]`: prints a single integer, the sum in cents, followed by a newline. Exits 0. With no category (or an empty string), it sums all entries. With a category, it sums only entries whose stored category equals the trimmed argument exactly (case-sensitive; no prefix matching). If nothing matches, it prints `0`.
- Any other command prints `Use add, list or total.` to stderr and exits 2.

## Edge cases

- A category that is a prefix of another (food vs foodstuff vs food-court)
- A category typed in different letter case (Food vs food)
- A category argument with surrounding whitespace
- A category with no matching entries gives 0
- No category argument, or an empty one, gives the sum of all entries
- No ledger file yet

## Failure scenarios

- The fix still uses startsWith or includes, so `foodstuff` is still counted in `food`.
- The fix breaks `total` with no argument, so it no longer sums every entry.
- The fix makes an unknown category exit non-zero instead of printing 0.

## Constraints

- Keep the existing dependency-free Node.js TypeScript CLI (`node src/cli.ts`) and the storage format in DATA_DIR/ledger.json (default ./data).
- Make the fix in the `total` function in src/core/ledger.ts. Its signature `total(entries, category?)` stays the same.
- Add a unit test in test/ledger.test.ts showing that `foodstuff` is not counted in `food`. The existing tests must still pass.

## Not included

- Case-insensitive category matching
- Prefix, wildcard or hierarchical category queries
- Normalising or migrating categories that are already stored
- New commands or output formats

## Assumptions

- Matching stays case-sensitive, as it is today. The bug is only about prefix matching.
- The category argument to `total` is trimmed before comparing, to match how `add` stores categories.
- A category with no matching entries prints 0 and exits 0. It is not treated as an error.

## Definition of done

- All of R1 and R2 hold when the CLI is run with a temporary DATA_DIR.
- `node --test` passes, including a new test that `total` for `food` does not count `foodstuff`.
- The README's description of `total [category]` is still accurate. It may also say that the match is exact.
