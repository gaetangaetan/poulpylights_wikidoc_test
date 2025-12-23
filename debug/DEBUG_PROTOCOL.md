# PoulpyLights – Debug Protocol

This document defines **how to debug PoulpyLights** (web console + ESP32 firmware) and how AI assistants (Cursor, ChatGPT, etc.) should help.

The goal is:
- to have a **repeatable method** for debugging,
- to make **AI help more structured and autonomous**,
- to keep the **architecture stable** and avoid unnecessary refactors.

---

## 1. Scope & assumptions

PoulpyLights consists of:

- A **web application** (HTML/JS/CSS) served by the ESP32:
  - DMX console, scenes editor, sequences editor, custom desks, monitor 2D, etc.
  - Logic for virtual dimmers, links, groups, etc.
- An **ESP32 firmware**:
  - HTTP/WebSocket server, DMX in/out, ArtNet, ESP-NOW, etc.

Most bugs involve:
- Data structures (`fixtures`, `scenes`, `sequences`, `virtualDimers`, `store.dmx`, etc.).
- Cross-cutting logic (virtual dimmers, links, scaling, DMX mapping).
- UI behaviour (faders, buttons, editors).

Unless explicitly stated otherwise:

> **Assumption:**  
> For normal bug fixing, the architecture is considered **stable**.  
> Prefer **minimal local fixes** over big refactors.

---

## 2. Terminology (very important)

When debugging, always distinguish:

- **Logical value**  
  The "intended" value of a parameter (e.g. a dimmer at 255 in a scene, a fader position)  
  Example: `fixture.params.BRIGHTNESS = 255`.

- **Final value**  
  The value after all modifiers are applied (virtual dimmers, master, etc.), which is actually sent to DMX / the ESP32.

- **Transported value**  
  The value encoded in WebSocket messages, API calls, or DMX frames.

A frequent source of bugs is mixing up **logical** and **final** values.  
Any debug involving dimmers, scenes, sequences, or VD **must** state explicitly which kind of value is being inspected.

---

## 3. General rules for AI assistants

When an AI (Cursor, ChatGPT, etc.) helps debug this repo, it MUST:

1. **Follow this protocol** step by step, not just partially.
2. Avoid proposing large refactors unless explicitly requested.
3. Prefer:
   - Small, targeted changes.
   - Additional logging and small test harnesses.
4. Always explain:
   - Which files are touched.
   - How the changes affect logical vs final values.
5. Whenever dealing with a cross-cutting concept (e.g. virtual dimmers, links, ArtNet sync, etc.), it MUST:
   - Find **all** call sites.
   - Build a small **map of responsibilities** (who applies what, where).

---

## 4. Standard debug workflow

### Step 0 – Restate the bug

- Restate the bug in your own words.
- Identify **which part of the system** is affected:
  - UI only / JS logic only / firmware / communication.

Example:

> “When recalling a scene with fixtures controlled by a virtual dimmer, the recalled values use the virtual dimmer multiplier and end up at 0 instead of the expected scene values. The problem appears to be on the client side (JS) before values are sent to the ESP32.”

---

### Step 1 – Define a minimal reproducible scenario

Always define **concrete, numbered steps** that the user (or a test harness) can reproduce.

- 3 to 8 steps maximum.
- Include initial state, user actions, and observed result.

Example:

1. Start PoulpyLights with one virtual dimmer VD1 (value 0).
2. Create three fixtures linked to VD1, with `BRIGHTNESS` at 255.
3. Capture a scene “FULL” where all three fixtures are at 255.
4. Recall “FULL”.
5. Observed: all three fixtures output 0 instead of 255.
6. Expected: either 255 (if VD is ignored at recall time) or a clearly defined behaviour.

This scenario MUST be written in a file under `debug/` (see section 6).

---

### Step 2 – Locate data structures and functions

Using repo-wide search:

1. Identify the **data structures** involved:
   - e.g. `virtualDimmers`, `fixtures`, `scenes`, `sequences`, `store.dmx`, etc.
2. List all relevant **functions and modules**:
   - Example for virtual dimmers:
     - `virtual-dimmers-manager.js`: `calculateFinalValue`, etc.
     - `delta-manager.js`: where final DMX values are computed.
     - `scenes-manager.js`: where scene values are recalled.
     - `api.js`: where DMX updates are sent/received.

Produce a short **map** like:

- **virtual-dimmers-manager.js**
  - `calculateFinalValue(logical, fixtureId, paramName)`
  - Applies VD and returns the final value.
- **delta-manager.js**
  - `computeDMXFromStore()`
  - Uses `calculateFinalValue` before sending values to ESP32.
- **scenes-manager.js**
  - `recallScene(sceneId)`
  - Sets **logical values** for fixtures and triggers DMX update.

This map must be included in the debug note for the bug.

---

### Step 3 – Decide where to inspect (logging)

Before changing behaviour, ADD LOGGING at **strategic points**:

- When data is **set** (e.g. recalling a scene, applying a sequence step).
- Just before sending data over WebSocket / DMX.
- When receiving a full DMX state from ESP32 (if relevant).

Guidelines:

- Logging should use short, **recognisable prefixes**:
  - `[SCENE RECALL]`, `[VD CALC]`, `[DMX SEND]`, `[DMX RX]`, etc.
- Prefer logging **only a few channels / fixtures** representative for the bug.
- Make logging **controlled by a debug flag** (e.g. `store.debug.virtualDimmers = true`).

Example (pseudo-code, JS):

```js
if (store.debug.virtualDimmers) {
  console.debug('[VD CALC]', {
    fixtureId,
    paramName,
    logical,
    vdMultiplier,
    final,
  });
}
```

---

### Step 4 – Form hypotheses using logs

After adding logs and reproducing the bug:

1. Analyse the logs to see where the discrepancy appears:
   - Are logical values correct when set?
   - Are they already wrong at recall time?
   - Does the problem appear when applying VD?
2. Formulate **one or two hypotheses** maximum.
3. Make sure hypotheses reference:
   - Specific files / functions.
   - Logical vs final values.

Example:

> “Hypothesis: `calculateFinalValue` is called both at scene recall and when sending DMX, resulting in the VD multiplier being applied twice.”

---

### Step 5 – Plan a **minimal** fix

Before changing any code, write a short plan:

- Which file(s) will be modified.
- What behaviour will change.
- How to avoid regressions on other features.

Example plan:

1. Ensure that in `scenes-manager.js` we only set **logical** values and DO NOT apply virtual dimmers there.
2. Keep virtual dimmers application only in `delta-manager.js` before sending values to ESP32.
3. Add a small test harness in `debug/test-virtual-dimmers.js` to validate the behaviour.

For small/localised changes, the AI is allowed to **implement the fix immediately** after writing the plan.  
For larger or risky changes (many files, architecture change), the AI should propose the plan and wait for user confirmation.

---

### Step 6 – Implement the fix

When implementing:

1. Follow the plan.
2. Keep changes **as small as possible**.
3. Use **clear comments** when touching critical logic (virtual dimmers, DMX mapping, etc.).
4. When showing the result to the user, present it as **unified diffs** or full functions, clearly annotated.

Example (diff):

```diff
- const finalValue = virtualDimmersManager.calculateFinalValue(
-   sceneValue,
-   fixtureId,
-   paramName
- );
- store.dmx[channel] = finalValue;
+ // Scenes should only restore logical values.
+ store.dmx[channel] = sceneValue;
```

---

### Step 7 – Test & regression checks

After applying the fix, define **specific tests to run**:

- Re-run the minimal scenario from Step 1.
- Add 2–3 **smoke tests** to ensure no regression:
  - Example:
    - Single fixture without virtual dimmer: scene recall still works.
    - Multiple fixtures with different virtual dimmers: behaviour remains coherent.
    - Sequence playback does not break.

Write these tests in the bug file under `debug/` (see section 6).

---

### Step 8 – Cleanup

- Remove or comment out noisy logs if they are no longer needed.
- Keep **useful, gated logs** (protected by a debug flag).
- Update the bug file:
  - `Status: fixed`
  - Date
  - Short description of the fix
  - Files touched

---

## 5. Cross-cutting concerns (virtual dimmers, links, etc.)

For features like **virtual dimmers**, **links**, **groups**, **masters**, etc.:

1. Treat them as **cross-cutting concerns**:
   - Never fix them in just one place without checking **all call sites**.
2. For each concept, ALWAYS:
   - List all uses across the repo (files + functions).
   - Decide, for each usage, if the concept SHOULD or SHOULD NOT apply.
3. Apply a **consistent rule**:
   - Example for virtual dimmers:
     - Scenes/Sequences/Editors: manipulate **logical values only**.
     - DMX output path: apply virtual dimmers exactly once before sending.
     - ESP32 firmware: receives already “final” values, does not re-apply virtual dimmers.

The AI MUST verify that the final implementation respects such rules.

---

## 6. Bug files in `debug/`

For each non-trivial bug, create a dedicated file in `debug/`:

- Naming: `bug-YYYYMMDD-short-name.md`  
  Example: `bug-20251203-virtual-dimmers-scenes.md`

Template:

```md
# Bug: <short name>

## Summary
Short description in 3–5 lines.

## Minimal reproduction
1. Step 1
2. Step 2
3. Step N

## Observed behaviour
- What actually happens.

## Expected behaviour
- What should happen.

## Data & functions involved
- Data: ...
- Files & functions:
  - file1.js: functionA()
  - file2.js: functionB()

## Hypotheses
- Hypothesis 1
- (Optional) Hypothesis 2

## Plan
- Step 1: ...
- Step 2: ...
- Step 3: ...

## Fix summary
(To be filled after implementing)
- Files modified:
- Short description of changes:

## Tests
- [ ] Minimal scenario passes
- [ ] Regression test 1
- [ ] Regression test 2

## Status
- Open / Fixed (date, commit hash if available)
```

AI assistants should:
- Create this file if it does not exist.
- Keep it updated during the debugging process.

---

## 7. Temporary debug files & test harnesses

The `debug/` folder can also contain **temporary code**:

- Small scripts to test functions without going through the full UI:
  - e.g. `test-virtual-dimmers.js`
  - e.g. `test-scenes-recall.js`
- These scripts can:
  - Mock minimal data structures.
  - Call internal functions directly.
  - Log logical vs final values.

Guidelines:

- Name them clearly: `test-*.js`, `scratch-*.js`.
- Prefer **simple, focused tests** on one feature at a time.
- It is acceptable to remove them later; they are tools, not product code.

---

## 8. Specific guidelines for Cursor

When used inside Cursor, AI assistance MUST:

1. **Read this file** (`debug/DEBUG_PROTOCOL.md`) before starting a debugging session.
2. Follow the workflow from Step 0 to Step 8.
3. Prefer:
   - Adding logs in a controlled way.
   - Writing or updating bug files in `debug/`.
   - Creating small test harnesses in `debug/`.
4. Avoid:
   - Large refactors.
   - Moving logic between client and firmware (JS ↔ C++) unless explicitly requested.

When asked “be more autonomous”, Cursor should:

- Still show a **plan** before making code changes.
- Then **apply the changes** immediately for small/local fixes.
- Update the relevant `debug/bug-*.md` file with:
  - Summary, plan, fix, tests, and status.

---

End of `DEBUG_PROTOCOL.md`.
