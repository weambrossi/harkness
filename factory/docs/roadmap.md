# Limits and roadmap

## Known limits

- **macOS only.** On another system the factory stops rather than run without its sandbox.
- **Plan limits are the real ceiling.** A run pauses when Claude's limit is reached. Claude's cost figures are API list prices, not a bill, and Codex reports no cost.
- **Scenario quality decides everything.** Code checks coverage and behaviour on the old code. It cannot tell whether a scenario tests the right thing. Criteria nobody can observe are listed for you before you accept a plan.
- **Scenarios reach a product through a command line, HTTP or Chrome.** Mobile apps, desktop apps, email and third-party services are not covered.
- **No visual comparison, load testing or property-based testing.** Screenshots are saved for you to look at. Accessibility covers names, labels, titles, language and landmarks, not contrast or screen-reader use.
- **Gates read text.** They are tuned for JavaScript and TypeScript, with light Python support.
- **Workspaces share ports and the machine.** Nothing limits a product's CPU or memory beyond its time limit.
- **Small samples.** A handful of live runs shows that it works, not how often.

## Next, in order

1. **Use it on three real changes** and read every report. Real failures should choose what comes after this.
2. **Run more live benchmarks, three times each,** to measure reliability and compare models per role.
3. **Codex check of pull requests made in Actions,** run from your Mac, so CI runs get a second vendor too.
4. **Second kind of evaluation for screens:** compare screenshots against an approved set.
5. **Linux sandbox** (bubblewrap), if you want cheaper or faster runners.
6. **Copies of third-party services** for products that depend on them.
