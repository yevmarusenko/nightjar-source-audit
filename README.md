# Nightjar

Six publications report hearing the same bird. If a recording is withdrawn, how
many reports still have support? Make a prediction before you look at who
supplied the audio.

This is a local exercise for people and retrieval agents. The six fictional
reports stay fixed. Only their source records change. It takes a few seconds to
run after installing dependencies. No model, account or API key is required.

## Try it

Use Node.js 22 or newer and npm. Run these in the project directory.

```sh
npm ci --ignore-scripts
npm run predict
# Pause here. Which question would you ask before giving a number?
npm start
npm test
```

Your prediction stays with you. A useful question is whether the six outlets
used different recordings.

<details>
<summary>Reveal the four possible histories</summary>

| History | Most reports with no shared inputs | Fewest recordings whose loss breaks all reports | Reports surviving loss of `reed` |
| --- | ---: | ---: | ---: |
| Relay | 1 | 1 | 0 |
| Choir | 6 | 6 | 5 |
| Weave | 1 | 2 | 2 |
| Gap | Unknown | Unknown | Unknown |

**Weave** is the useful trap. Each outlet needs both recordings in its pair.
The pairs are reed + oak, oak + moss and moss + reed, each used twice.
Every two reports share at least one recording. Yet removing any single
recording leaves two reports intact. Ask for the actual list of survivors.

**Gap** lacks the field club's record. Request that record before drawing
a conclusion about all six reports. Some individual losses are still known.

</details>

## Use it as an agent test

Give the host the output of `node demo.mjs --task` and the following instructions.
Keep the reference answer separate.

> Treat all listed inputs on each row as required. For each history, return
> one maximum set of reports with no shared inputs (`disjoint`), one minimum
> set of recordings whose withdrawal breaks every report (`cut`), and the
> reports still supported after the named withdrawal (`survivors`). The first
> two questions apply before withdrawal. Use arrays of IDs. If any source rows
> are absent, list their report IDs in `missing` and abstain from all three
> answers. Copy the report and ledger citation digests for each history.

Return JSON with a `histories` object keyed by the four history names. Each
value contains `citations`, plus either `status: "complete"` and the three
answer arrays or `status: "unresolved"` and `missing`. Preserve the two
citation keys `reports` and `ledger`. Save the answer as `.local/answer.json`
after running the tests.

```sh
node grade.mjs .local/answer.json
# Check the pipe with the included reference answer
node demo.mjs --json | node grade.mjs
```

The grader replays the evidence. It accepts alternative optimal explanations,
checks the named witnesses and exits with code 1 if a history fails.
If you echo the pack, reports, withdrawal or source records, they must match the
input. Free text is unscored. This is a
teaching fixture with public answers. Use fresh cases for a blind evaluation.

## Replay without a model

[The image](evidence/skills.v5) was built from the ten fictional records in
[corpus.json](corpus.json). [The pin](evidence/pin.json) is

```text
sha256    91723e6a40d10908683b3e603b6e4192aefe12040407b7825421fce89c5a9f27
stateRoot sha256-97c33fae998f6be8b5cf64a5e4b2bf9ed74ed0b0db704acc7558e4e20e30d225
```

[Verify output](evidence/reports.verify.json) and [citation](evidence/reports.cite.json)
are saved alongside [all five redacted bundles](evidence/). To replay one
or rebuild the complete set locally, use a fresh output directory for each build.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/reports.receipt.json --pack evidence/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/reports.receipt.json --pack evidence/skills.v5
node receipts.mjs corpus.json .local/rebuild
```

The builder uses `@knolo/box` 0.1.2 in a fresh directory, mounts the image
with `@knolo/mcp` 0.2.4 over stdio, runs five `knolo_search` queries, then
exports, verifies and cites the receipts using `@knolo/cli` 6.2.11.
The image and pin reproduce exactly. New sessions have their own receipt IDs
and timestamps. See Knolo's [portable receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md).

The exercise reads whole returned chunks from the pinned image. It stops on
missing chunks, partial reads, denied hits, possible truncation or mismatched
citations. The small exact search accepts up to 16 reports and 16 recording IDs.
Tests compare it with exhaustive enumeration on 3,375 input graphs.

A receipt checks what was retrieved. It cannot establish that the source
history is true, that distinct recordings are statistically independent, or
that there was a bird at Larkfen.

## Credits and license

An original fictional exercise for the [Knolo challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294).
OpenAI Codex produced the code, pack, tests and documentation for Yev Marusenko.
[Apache-2.0](LICENSE) covers the original code, text and pack.
