# Dungeon Draw Core Fork — Feature Roadmap

This document outlines the tasks required to integrate the "Antigravity Backup & Repair Utility" features natively into a fork of the `mcglincy/dungeondraw-foundry-vtt` repository.

## Phase 1: Native Data Export & Import (JSON)

- [x] Explore `dungeon.js` and `dungeonstate.js` to understand how `saveToJournalEntry()` and `loadFromJournalEntry()` operate natively.
- [x] Add a **Copy JSON** method to the `Dungeon` class that calls `dungeonState.toString()` rather than scraping journal flags manually.
- [x] Add a **Paste JSON** method to the `Dungeon` class that accepts a valid `wkt` JSON text block, clears the current state, and parses the new state.
- [x] Integrate an "Import/Export Data" UI in the Dungeon Draw config settings or tools menu.

## Phase 2: Reliable Surgical Purge

- [x] Hook into the `Dungeon` class to execute a surgical purge of the active scene map.
- [x] Replace our manual `canvas.scene.deleteEmbeddedDocuments("Wall", ...)` logic with native calls like `dungeon.clearAll()` or by invoking the module's own wall/note cleanup routines.
- [x] Ensure purging correctly disconnects the `dungeonVersion` flag from the active scene's note without throwing a rendering error in Foundry.

## Phase 3: The "Repair DD Links" Tool

- [x] Integrate the `_isDungeonDrawJournal()` helper logic natively into `dungeonlayer.js`.
- [x] Create a "Repair Journal Links" operator in `DungeonLayer` that globally scans `game.journal.contents`, scores by geometry/walls, and forces a correct link to `canvas.scene`.
- [x] Automate the journal deduplication process (deleting losers and restoring the richest journal entry) seamlessly inside the module.
- [x] Eliminate the need for `window.location.reload()` entirely by programmatically triggering a canvas re-render or calling `canvas.dungeon.refresh()` after a repair.

## Phase 4: Embedded Backup Cache System

- [x] Integrate a background cache system (e.g., `game.settings.set(...)` or `game.user.setFlag(...)`) to store the last 10 map versions natively.
- [x] Implement an **Auto-save** trigger that caches the `DungeonState` every time the user draws or erases significantly.
- [x] Build a "Restore Local Backup" UI modal that reads from the natively stored cache array and injects the backup directly into `this.dungeon.loadFromState()`.

## Phase 5: UI & Tool Integration

- [x] Modify `dungeonlayer.js` (or related config UI class) to add a new "Data Protection" toolgroup in the left-hand Scene Controls toolbar.
- [x] Build a native Foundry `Application` window (or `FormApplication`) instead of our custom `Dialog` window to ensure it uses Foundry's native V12/V13 design language.
- [x] Add tooltips and localized strings (via `en.json`) for: "Create Backup", "Restore Backup", "Import/Export JSON", "Surgical Purge", and "Repair Links".

## Rules of Engagement for the Fork

- Only modify actual Dungeon Draw internals (`src/dungeon.js`, `src/dungeonlayer.js`, etc.) when absolutely necessary.
- Build our features in a **new utility class** (e.g., `src/Backups.js`), so pulling downstream updates from `mcglincy/dungeondraw-foundry-vtt` later won't result in nightmare merge conflicts.
- Leverage the `DungeonState` object heavily. It is the real source of truth.

## TESTING
