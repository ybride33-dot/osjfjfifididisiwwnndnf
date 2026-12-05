# Fixed natural-language coding evaluation

Run from the repository root: `node tools/coding-evaluation/run.js` (uses Node, no network).
Eight hand-authored requests and deterministic generated inputs, 60 inputs per request. No examples or reference answers are included in prompts. An independent oracle checks results and input mutation. The score per task requires all 60 to pass. This is a small convenience sample, not representative of programming overall; the prompts and prior project tests are not demonstrably unseen by the existing system.

`baseline.json` records the run at commit `0ea44e0` before changing the missing-positive wording. `after.json` records the same development set after that change: 3/8 to 4/8 complete tasks, 226/480 to 263/480 individual inputs. Since the fix was chosen after viewing the failures, the after score is not a blind evaluation. Four tasks still fail, and examples are retained in the JSON. The separately written regression test `tests/missing-positive-new-wording.test.js` uses a different seed and wording; it tests the same task family, not novel problem solving.

The evaluation runs generated code locally using Node's `vm` with timeout. `vm` is not a security sandbox and must not be used to execute arbitrary untrusted code. The prompts are fixed by this script; app-side repair instead uses its restricted AST interpreter, not this runner. The evaluation has no real browser, Python-only benchmark, project-editing tasks, or independently sampled public dataset.
