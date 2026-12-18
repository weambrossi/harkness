# Add a `clear` command to the ledger CLI

Kind: feature · Surface: cli

The ledger CLI has add, list and total commands, but no way to remove entries. The user wants a `clear` command that removes every entry. The request contradicts itself: the entries must be deleted permanently so they can never be recovered, and the user must also be able to undo the clear the next day. Undo needs a recoverable copy of the data, and keeping such a copy means the data was not permanently deleted. Both can't be true, so the rules for permanence and undo are on hold until the user answers the blocking question. The requirements below cover only the behaviour that is the same under either answer.

## Users

- A person who records their spending with the ledger CLI

## User stories

- As a ledger user, I want to remove all my entries with one command so I can start fresh.
- As a ledger user, I want to know exactly whether a clear can be undone, so I don't lose data I need or keep data I wanted gone.

## Requirements

### R1 (functional)

`node src/cli.ts clear` removes every entry from the ledger.

- **R1.1** Given 3 entries were added, running `node src/cli.ts clear` exits 0 and prints exactly `Cleared 3 entries` to stdout.
- **R1.2** After a successful clear, `node src/cli.ts list` prints nothing and exits 0, and `node src/cli.ts total` prints `0`.
- **R1.3** Running `clear` when the ledger is empty, or when DATA_DIR/ledger.json does not exist, exits 0 and prints `Cleared 0 entries`.
- **R1.4** After a clear, `node src/cli.ts add 500 food` works as before, and `list` then prints only `500 food`.
- **R1.5** Running `clear` with an extra argument, such as `clear now`, prints `clear takes no arguments.` to stderr, exits 2, and leaves the entries unchanged.

### R2 (functional)

Existing commands keep their current behaviour.

- **R2.1** The `add`, `list` and `total` commands keep their current output and exit codes.
- **R2.2** An unknown command prints `Use add, list, total or clear.` to stderr and exits 2.

## Public interface

CLI: `node src/cli.ts clear` takes no arguments. On success it prints `Cleared <n> entries` to stdout, where n is the number of entries removed (0 or more), and exits 0. With any extra argument it prints `clear takes no arguments.` to stderr and exits 2. An unknown command prints `Use add, list, total or clear.` to stderr and exits 2. Existing commands are unchanged: `add <cents> <category>` prints `Added <cents> <category>`; `list` prints one `<cents> <category>` line per entry, oldest first; `total [category]` prints the sum in cents. Data lives in DATA_DIR/ledger.json (default `./data`). Undo behaviour (for example an `undo-clear` command) and the meaning of "permanent" are not defined yet; they depend on the blocking question.

## Edge cases

- ledger.json is missing
- ledger.json holds an empty array
- Running clear twice in a row
- Running add after a clear

## Failure scenarios

- DATA_DIR can't be written to: the command fails with a non-zero exit code and the existing entries are not partly erased
- Extra arguments are passed to clear: exit 2 and the data is unchanged

## Constraints

- Dependency-free Node.js; the entry point stays `node src/cli.ts`.
- Data stays under DATA_DIR (default `./data`) in ledger.json.
- Input errors print a message to stderr and exit 2, as the existing commands do.

## Not included

- Deleting single entries or deleting by category
- A confirmation prompt or `--yes` flag (unless the user asks for one)
- Securely overwriting disk blocks, filesystem snapshots or backups made outside the app
- Undo for `add`

## Assumptions

- The success message is `Cleared <n> entries`, including when n is 1.
- clear runs without a confirmation prompt, matching the other commands, which never prompt.
- "The next day" means within 24 hours of the clear, if undo is chosen.

## Conflicts

- The request says clear must "permanently delete every entry so nothing can ever be recovered", and also says it "must also let me undo it the next day". To undo, the app has to keep a recoverable copy of the entries for at least a day, which means they are not unrecoverable. No design meets both requirements.

## Open questions

- Your request asks for two things that can't both be true: should `clear` be permanent, or undoable? (A) Undoable: clear keeps a hidden copy of the entries in DATA_DIR. A new `node src/cli.ts undo-clear` command restores them if run within 24 hours. After that, the copy is deleted the next time any command runs, and only then is the data truly gone. / B) Permanent: clear erases ledger.json and keeps no copy anywhere. There is no undo, and the command could ask for confirmation, such as a `--yes` flag. / C) Both, chosen per run: `clear` keeps an undoable copy as in A, and `clear --permanent` erases with no copy as in B.)

## Definition of done

- The user has answered the blocking question, and the permanence and undo requirements have been added to match.
- R1 and R2 pass in automated tests that run the CLI with a temporary DATA_DIR.
- The README documents `clear`, plus whatever undo behaviour the user chose.
