# Flat expense splitter: people, equal-split expenses, balances and the fewest settle-up payments

Kind: new_app · Surface: mixed

People sharing a flat need one place to record who paid for what, split each cost equally between the people it was for, see what each person is owed or owes, and get the smallest list of payments that clears every debt. The data must still be there after the server restarts.

## Users

- Flatmates who share costs, using one shared web page on the flat's network

## User stories

- As a flatmate, I add each person in the flat by name so they can be chosen as payers and participants.
- As a flatmate, I record an expense with who paid, how much, what it was for, and which people share it equally.
- As a flatmate, I see each person's balance so I know who is owed money and who owes it.
- As a flatmate, I see the fewest payments that would settle everyone, so we can square up with little effort.
- As a flatmate, I restart the server and find all people and expenses still there.

## Requirements

### R1 (functional)

People can be added and listed.

- **R1.1** POST /api/people with body {"name":"Alice"} returns 201 and {"id":1,"name":"Alice"} when the store is empty. Later people get ids 2, 3, … in creation order.
- **R1.2** The name is trimmed before storing: {"name":"  Bob  "} is stored and returned as "Bob".
- **R1.3** GET /api/people returns 200 and a JSON array of {id,name} objects in creation order. It returns [] when no one has been added.
- **R1.4** If name is missing, is not a string, is empty after trimming, or is longer than 50 characters after trimming, the response is 400 {"error":"Name must be 1-50 characters"} and nothing is stored.
- **R1.5** If the trimmed name matches an existing name ignoring case (for example "alice" when "Alice" exists), the response is 409 {"error":"A person with that name already exists"} and nothing is stored.

### R2 (functional)

Expenses can be recorded with an equal split between the chosen people, and listed.

- **R2.1** POST /api/expenses with {"paidBy":1,"amountCents":3000,"description":"Groceries","splitBetween":[1,2,3]} returns 201 and {"id":1,"paidBy":1,"amountCents":3000,"description":"Groceries","splitBetween":[1,2,3],"shares":{"1":1000,"2":1000,"3":1000},"createdAt":"<ISO 8601 timestamp>"}. Expense ids start at 1 and go up by 1.
- **R2.2** Remainder rule: when amountCents is not evenly divisible, each participant gets floor(amountCents / count) cents. The leftover cents go one each to participants in ascending person-id order. Example: amountCents 1000 split between [3,1,2] gives shares {"1":334,"2":333,"3":333}. Shares always add up to amountCents.
- **R2.3** splitBetween is stored and returned sorted by ascending id with duplicates removed. [2,1,2] is returned as [1,2].
- **R2.4** The payer does not have to be in splitBetween. With paidBy 1 and splitBetween [2], person 2 owes the whole amount.
- **R2.5** GET /api/expenses returns 200 and an array of expense objects in the same shape as R2.1, in creation order.
- **R2.6** Validation is checked in this order and the first failure is returned with status 400. Nothing is stored on failure. (a) paidBy is not the id of an existing person: {"error":"paidBy must be an existing person"}. (b) amountCents is not an integer from 1 to 100000000: {"error":"amountCents must be an integer between 1 and 100000000"}. (c) description is not a string, or is empty or longer than 100 characters after trimming: {"error":"Description must be 1-100 characters"}. (d) splitBetween is not a non-empty array of existing person ids: {"error":"splitBetween must be a non-empty list of existing people"}.
- **R2.7** The description is trimmed before storing.

### R3 (functional)

Each person's balance is shown.

- **R3.1** GET /api/balances returns 200 and an array of {"personId":n,"name":"…","balanceCents":n}, with one entry for every person in creation order. People with no expenses are included with balanceCents 0.
- **R3.2** balanceCents = (sum of amountCents of expenses this person paid) − (sum of this person's shares across all expenses). Positive means the person is owed money. Negative means the person owes money.
- **R3.3** The balanceCents values always add up to 0. Example: people 1,2,3, and person 1 pays 3000 split between [1,2,3]. Balances are 1:+2000, 2:−1000, 3:−1000.

### R4 (business rule)

Return the fewest payments that settle all balances.

- **R4.1** GET /api/settlements returns 200 and an array of {"from":id,"fromName":"…","to":id,"toName":"…","amountCents":n}. Every amountCents is a positive integer.
- **R4.2** After applying every payment (from's balance goes up by amountCents, to's balance goes down by amountCents), every person's balance is exactly 0.
- **R4.3** The number of payments is the true minimum. That minimum equals N − G, where N is the number of people with a non-zero balance and G is the largest number of disjoint, non-empty groups the non-zero balances can be split into so that each group adds up to 0. Example: balances A:+500, B:+300, C:−500, D:−300 give exactly 2 payments (C→A 500, D→B 300). This holds for any state with up to 12 people who have a non-zero balance.
- **R4.4** No person is both a payer and a receiver in the result. A payer always has a negative balance and a receiver always has a positive balance.
- **R4.5** Payments are sorted by fromName and then toName, both ascending. When all balances are 0 the response is [].

### R5 (reliability)

Data survives a restart.

- **R5.1** After people and expenses are added, stopping the server and starting it again with the same DATA_DIR gives identical results from GET /api/people, /api/expenses, /api/balances and /api/settlements. New ids continue from the highest existing id.
- **R5.2** Data is stored in DATA_DIR/data.json. When DATA_DIR is not set it defaults to ./data relative to the process working directory. The directory is created if it is missing. A missing file means an empty store.
- **R5.3** Every successful POST is written to disk before the response is sent. Writes go to a temporary file that is then renamed over data.json, so a crash never leaves a partly written file.
- **R5.4** If data.json exists but is not valid JSON, the server does not start. It prints a message containing "Cannot read data file" to stderr, exits with code 1, and does not overwrite the file.

### R6 (functional)

A web page at / lets people use every feature.

- **R6.1** GET / returns 200 with Content-Type text/html. The page has these sections, each with a heading: "People", "Add expense", "Expenses", "Balances", "Settle up".
- **R6.2** People section: a text input labelled "Name" and a button "Add person". Submitting adds the person, clears the input, and updates the people list, the expense form choices and the balances without a full page reload.
- **R6.3** Add expense section has: a select labelled "Paid by" listing every person; a text input labelled "Amount" that takes a decimal amount such as 12.50 (positive, at most 2 decimal places) and is sent as integer cents; a text input labelled "What for"; a fieldset with legend "Split between" holding one checkbox per person, labelled with the person's name and checked by default; and a button "Add expense". After a successful add the Amount and What for inputs are cleared and the Expenses, Balances and Settle up sections update.
- **R6.4** If the Amount is not a positive number with at most 2 decimal places, the page shows "Enter an amount like 12.50" and sends no request. Any API error message is shown as text. Both appear in an element with role="alert".
- **R6.5** Expenses section lists each expense as "<description> — <payer name> paid <amount>", with the amount formatted with 2 decimals (for example "Groceries — Alice paid 30.00").
- **R6.6** Balances section shows one line per person: "<name>: +12.50" when positive, "<name>: -12.50" when negative, and "<name>: 0.00" when zero.
- **R6.7** Settle up section shows one line per payment, "<fromName> pays <toName> <amount>" (for example "Bob pays Alice 10.00"). When there are no payments it shows "Everyone is settled up."
- **R6.8** Every input has an associated <label>. Every control can be reached and used with the keyboard alone. Pressing Enter in the Name input submits the Add person form.

### R7 (reliability)

Errors at the HTTP level are consistent.

- **R7.1** A POST body that is not valid JSON returns 400 {"error":"Invalid JSON"}.
- **R7.2** Any unknown path or unsupported method returns 404 {"error":"Not found"}.
- **R7.3** All /api responses have Content-Type application/json.

## Public interface

Run: `node server.js` (also `npm start`). Environment: PORT (default 3000), HOST (default 127.0.0.1), DATA_DIR (default ./data; file DATA_DIR/data.json). If data.json is not valid JSON, the server exits with code 1 and prints a message containing "Cannot read data file" to stderr.

HTTP API. Request and response bodies are JSON, and responses use Content-Type application/json. Errors are returned as {"error":"<message>"}.
- GET /api/people → 200 [{"id":int,"name":string}] in creation order.
- POST /api/people {"name":string} → 201 {"id","name"} (name trimmed). Errors: 400 "Name must be 1-50 characters"; 409 "A person with that name already exists" (comparison ignores case).
- GET /api/expenses → 200 [Expense] in creation order.
- POST /api/expenses {"paidBy":int,"amountCents":int,"description":string,"splitBetween":[int]} → 201 Expense. Expense = {"id":int,"paidBy":int,"amountCents":int,"description":string,"splitBetween":[int sorted asc, deduplicated],"shares":{"<personId>":int cents},"createdAt":ISO string}. Shares: each participant gets floor(amount/count); the leftover cents go one each to participants in ascending id order. Errors (400), checked in this order: "paidBy must be an existing person"; "amountCents must be an integer between 1 and 100000000"; "Description must be 1-100 characters"; "splitBetween must be a non-empty list of existing people".
- GET /api/balances → 200 [{"personId":int,"name":string,"balanceCents":int}] for every person in creation order. Balance = amount paid − sum of own shares; positive means the person is owed money.
- GET /api/settlements → 200 [{"from":int,"fromName":string,"to":int,"toName":string,"amountCents":int>0}]. This is the minimum number of payments that brings every balance to 0. Payers have negative balances and receivers have positive balances. Sorted by fromName, then toName. Returns [] when everyone is settled.
- Invalid JSON body → 400 "Invalid JSON". Unknown route or method → 404 "Not found".

Web UI at GET / (text/html). Section headings: "People", "Add expense", "Expenses", "Balances", "Settle up".
- People: input labelled "Name", button "Add person".
- Add expense: select labelled "Paid by"; input labelled "Amount" (decimal such as 12.50); input labelled "What for"; fieldset with legend "Split between" containing one checkbox per person, labelled with their name and checked by default; button "Add expense".
- Client-side amount error: "Enter an amount like 12.50". This and API errors are shown in an element with role="alert".
- Expense line: "<description> — <payer> paid <x.xx>".
- Balance line: "<name>: +x.xx" / "<name>: -x.xx" / "<name>: 0.00".
- Settlement line: "<from> pays <to> <x.xx>". When there are no payments: "Everyone is settled up."

## Edge cases

- The payer is not among the people sharing the expense
- An expense with only one participant who is also the payer: no balance changes
- An amount that is not divisible by the number of participants (remainder cents)
- splitBetween with duplicate ids
- Names that differ only in case or in surrounding whitespace
- No people or no expenses: empty arrays, all balances 0, settlements []
- Balances that split into separate zero-sum groups, where the minimum count is below N−1
- Expenses page form when no people exist yet

## Failure scenarios

- Corrupt data.json: refuse to start with exit code 1 and leave the file untouched
- Server killed while writing: the atomic rename keeps the previous valid data.json
- A request refers to a person id that does not exist: 400 with the matching message
- Malformed JSON body: 400 Invalid JSON

## Constraints

- Node.js with no third-party runtime dependencies. Start with `node server.js` or `npm start`.
- Listen on the PORT environment variable (default 3000) and bind HOST (default 127.0.0.1).
- Store persistent data in DATA_DIR/data.json. DATA_DIR defaults to ./data.
- All money is handled as integer cents. Floating-point arithmetic on money is not allowed.
- The UI is served by the same server and uses no external CDN.

## Not included

- Editing or deleting people or expenses
- Unequal or percentage splits
- Recording payments that have been made (settlement is display only)
- Multiple currencies or currency symbols
- User accounts, login, or multiple separate flats/groups
- Expense categories, dates chosen by the user, receipts, or export

## Assumptions

- Amounts are in a single unnamed currency with 2 decimal places, and the API carries them as integer cents (amountCents).
- Names are unique ignoring case, so payers and participants are never ambiguous.
- "Fewest payments" means the exact minimum. This is guaranteed for up to 12 people with a non-zero balance, which covers any realistic flat.
- Settling up is display only. Recording that a payment was made is not requested.
- All Split between checkboxes are checked by default, because most flat costs are shared by everyone.
- The app has no authentication. It is meant for a trusted local network and binds 127.0.0.1 by default.
- Default PORT is 3000.

## Definition of done

- All criteria R1–R7 pass against a server started with a temporary DATA_DIR.
- A restart test shows identical API output before and after the restart (R5.1).
- Settlement tests with zero-sum subgroups show the exact minimum number of payments (R4.3).
- The UI can add a person, add an expense and show updated balances and settlements using the exact labels in publicInterface.
- There are no third-party runtime dependencies in package.json.
