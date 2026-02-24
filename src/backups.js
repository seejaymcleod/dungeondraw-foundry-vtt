import * as constants from "./constants.js";

export class Backups {
    /**
     * Phase 2: Surgical Purge
     * Deletes all DD walls natively, finds and deletes the dungeonVersion note,
     * deletes the backing Journal Entry, and nullifies canvas.dungeon.dungeon.
     */
    static async surgicalPurge() {
        if (!game.user.isGM) {
            ui.notifications.warn(game.i18n.localize("DD.SurgicalPurgeFailPrivs"));
            return;
        }

        const conf = await Dialog.confirm({
            title: game.i18n.localize("DD.SurgicalPurge"),
            content: `<p>${game.i18n.localize("DD.PurgeConfirmation")}</p>`,
        });

        if (!conf) return;

        ui.notifications.info("Purging Dungeon Draw from scene...", {
            permanent: false,
        });
        console.log("Dungeon Draw AntiGravity | Executing Surgical Purge...");

        // 1. Delete all walls natively
        if (canvas.dungeon?.dungeon) {
            try {
                await canvas.dungeon.deleteAll();
            } catch (e) {
                console.error(e);
            }
        }

        // fallback native wall deletion if dungeon is null
        const ddWalls = canvas.scene.getEmbeddedCollection("Wall").filter(w => w.getFlag(constants.MODULE_NAME, "dungeonVersion"));
        if (ddWalls.length) {
            await canvas.scene.deleteEmbeddedDocuments("Wall", ddWalls.map(w => w.id));
        }

        // 2. Find and delete the note and journal entry
        const notesToPurge = [];
        const journalsToPurge = new Set();

        for (const note of canvas.scene.notes) {
            const journalEntry = game.journal.get(note.entryId);
            if (journalEntry) {
                const flag = journalEntry.getFlag(
                    constants.MODULE_NAME,
                    constants.FLAG_DUNGEON_VERSION
                );
                if (flag) {
                    notesToPurge.push(note.id);
                    journalsToPurge.add(journalEntry.id);
                }
            }
        }

        if (notesToPurge.length) {
            await canvas.scene.deleteEmbeddedDocuments("Note", notesToPurge);
        }

        for (const jId of journalsToPurge) {
            await game.journal.get(jId)?.delete();
        }

        // 3. Nullify the dungeon instance
        if (canvas.dungeon) {
            canvas.dungeon.dungeon = null;
        }

        console.log("Dungeon Draw AntiGravity | Surgical Purge complete.");
        ui.notifications.info("Surgical purge complete.");
    }

    /**
     * Phase 3: Repair Links
     * Scans journals for versions, scores them, restores the best link.
     */
    static async repairLinks() {
        if (!game.user.isGM) {
            ui.notifications.warn("Must be GM to repair links.");
            return;
        }

        const conf = await Dialog.confirm({
            title: game.i18n.localize("DD.RepairLinks"),
            content: `<p>Repair broken Dungeon Draw journal links for this scene? This will scan ALL journals, find duplicates, keep the richest data, and reconnect the scene.</p>`,
        });

        if (!conf) return;

        const sceneName = canvas.scene.name;
        console.log(`Dungeon Draw AntiGravity | === REPAIR LINKS START ===`);
        console.log(`Dungeon Draw AntiGravity | Scene: "${sceneName}" (id: ${canvas.scene.id})`);
        console.log(`Dungeon Draw AntiGravity | Total journals in world: ${game.journal.contents.length}`);
        console.log(`Dungeon Draw AntiGravity | Notes on scene: ${canvas.scene.notes.size ?? canvas.scene.notes.length ?? 0}`);

        // Pass 1: Find journals referenced by "Dungeon Draw" notes on this scene
        // These are the STRONGEST signal — DD literally created these notes
        const ddNoteJournalIds = new Set();
        const allNoteJournalIds = new Set();
        for (const note of canvas.scene.notes) {
            const eid = note.entryId ?? note.document?.entryId;
            if (!eid) continue;
            allNoteJournalIds.add(eid);
            const j = game.journal.get(eid);
            const noteText = note.text ?? note.document?.text ?? "";
            console.log(`Dungeon Draw AntiGravity | Note "${noteText}" -> journal "${j?.name ?? 'DELETED'}" (id: ${eid}, exists: ${!!j})`);
            if (noteText === "Dungeon Draw" && j) {
                ddNoteJournalIds.add(eid);
            }
        }

        // Pass 2: Build candidates — scene-scoped only, no cross-scene scanning
        const candidateSet = new Map();
        const normalizedSceneName = sceneName.trim().toLowerCase();

        for (const j of game.journal.contents) {
            const hasVersion = j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION);
            const hasState = j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_STATE);
            const isDDFolder = j.folder?.name === "Dungeon Draw";
            const jName = j.name.trim().toLowerCase();
            const hasAnyDDFlag = !!(hasVersion || hasState);

            const isDDNoteRef = ddNoteJournalIds.has(j.id);
            const isAnyNoteRef = allNoteJournalIds.has(j.id);
            const nameContains = jName.includes(normalizedSceneName) || normalizedSceneName.includes(jName);
            const isExactName = jName === normalizedSceneName;

            let reason = "";

            if (isDDNoteRef) {
                // A "Dungeon Draw" note on THIS scene points to this journal — always a candidate
                reason = "Dungeon Draw note on this scene";
            } else if (isAnyNoteRef && (hasAnyDDFlag || isDDFolder)) {
                reason = "note-referenced + DD flag/folder";
            } else if (hasAnyDDFlag && isExactName) {
                reason = "exact name + DD flag";
            } else if (hasAnyDDFlag && nameContains) {
                reason = "fuzzy name + DD flag";
            } else if (isDDFolder && (nameContains || isExactName)) {
                reason = "name match + DD folder";
            } else {
                continue; // skip — not related to this scene
            }

            const stateStr = j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_STATE);
            const score = stateStr ? stateStr.length : 0;
            candidateSet.set(j.id, { journal: j, score, reason });
            console.log(`Dungeon Draw AntiGravity | CANDIDATE: "${j.name}" (id: ${j.id}) score=${score} reason=${reason}`);
        }

        const candidates = Array.from(candidateSet.values());
        console.log(`Dungeon Draw AntiGravity | Total candidates found: ${candidates.length}`);

        if (candidates.length === 0) {
            // Report orphaned Dungeon Draw notes pointing to deleted journals
            const orphanedIds = [];
            for (const note of canvas.scene.notes) {
                const noteText = note.text ?? note.document?.text ?? "";
                const eid = note.entryId ?? note.document?.entryId;
                if (noteText === "Dungeon Draw" && eid && !game.journal.get(eid)) {
                    orphanedIds.push(eid);
                }
            }
            if (orphanedIds.length > 0) {
                console.log(`Dungeon Draw AntiGravity | Found ${orphanedIds.length} orphaned DD note(s) pointing to DELETED journals:`);
                orphanedIds.forEach(id => console.log(`  - DELETED journal ID: ${id}`));
                console.log(`Dungeon Draw AntiGravity | These journals were previously deleted. Restore your Foundry world backup to recover them.`);
                ui.notifications.warn(`The Dungeon Draw journals for "${sceneName}" have been deleted (${orphanedIds.length} orphaned note(s)). Restore a Foundry world backup to recover them.`);
            } else {
                // Also show what DD journals DO exist in the world for context
                const allDD = game.journal.contents.filter(j =>
                    j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION) ||
                    j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_STATE)
                );
                if (allDD.length > 0) {
                    console.log(`Dungeon Draw AntiGravity | No candidates matched this scene. DD journals that exist (for other scenes):`);
                    allDD.forEach(j => console.log(`  - "${j.name}" (id: ${j.id})`));
                }
                ui.notifications.warn(`No Dungeon Draw journals found for scene "${sceneName}".`);
            }
            return;
        }

        // Pick the best journal by score
        candidates.sort((a, b) => b.score - a.score);

        // If the best candidate has no actual map data, don't link to it
        if (candidates[0].score === 0) {
            console.log(`Dungeon Draw AntiGravity | Best candidate has no map data (score=0). Cleaning up spurious flags.`);
            for (const c of candidates) {
                if (c.score === 0 && c.journal.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION) && !c.journal.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_STATE)) {
                    console.log(`Dungeon Draw AntiGravity | Removing spurious dungeonVersion flag from "${c.journal.name}"`);
                    await c.journal.unsetFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION);
                }
            }
            ui.notifications.warn(`Found ${candidates.length} candidate journal(s), but none contain actual map data.`);
            return;
        }

        // Build a selection dialog so the user can pick which journal to keep
        const listItems = candidates.map((c, i) => {
            const sizeKB = (c.score / 1024).toFixed(1);
            const recommended = i === 0 ? ' ⭐ RECOMMENDED' : '';
            return `<label style="display:block; margin:6px 0; padding:6px; border:1px solid #444; border-radius:4px; cursor:pointer;">
                <input type="radio" name="dd-repair-choice" value="${c.journal.id}" ${i === 0 ? 'checked' : ''} style="margin-right:8px;">
                <strong>${c.journal.name}</strong> (${sizeKB} KB)${recommended}
                <br><small style="color:#aaa; margin-left:24px;">ID: ${c.journal.id} | Match: ${c.reason}</small>
            </label>`;
        }).join("");

        const deleteOrphans = `<hr><label style="display:block; margin-top:8px;">
            <input type="checkbox" name="dd-delete-others" checked style="margin-right:8px;">
            Delete unchosen duplicate journals
        </label>`;

        const dialogContent = `<p>Found <strong>${candidates.length}</strong> candidate journal(s). Pick the one to link to this scene:</p>${listItems}${deleteOrphans}`;

        const chosenId = await new Promise((resolve) => {
            new Dialog({
                title: "Repair Links — Choose Journal",
                content: dialogContent,
                buttons: {
                    ok: {
                        icon: '<i class="fas fa-check"></i>',
                        label: "Link Selected",
                        callback: (html) => {
                            const selected = html.find('input[name="dd-repair-choice"]:checked').val();
                            const doDelete = html.find('input[name="dd-delete-others"]').is(':checked');
                            resolve({ id: selected, deleteOthers: doDelete });
                        }
                    },
                    cancel: {
                        icon: '<i class="fas fa-times"></i>',
                        label: "Cancel",
                        callback: () => resolve(null)
                    }
                },
                default: "ok",
                close: () => resolve(null)
            }).render(true);
        });

        if (!chosenId) {
            console.log(`Dungeon Draw AntiGravity | User cancelled repair.`);
            return;
        }

        const chosen = candidates.find(c => c.journal.id === chosenId.id);
        if (!chosen) {
            ui.notifications.error("Selected journal not found.");
            return;
        }

        const bestJournal = chosen.journal;
        console.log(`Dungeon Draw AntiGravity | User selected: "${bestJournal.name}" (id: ${bestJournal.id}) score=${chosen.score}`);

        // Delete the others only if the user opted in
        if (chosenId.deleteOthers) {
            for (const c of candidates) {
                if (c.journal.id !== bestJournal.id) {
                    console.log(`Dungeon Draw AntiGravity | Deleting duplicate: "${c.journal.name}" (id: ${c.journal.id}) score=${c.score}`);
                    await c.journal.delete();
                }
            }
        }

        // Delete any existing DD notes to ensure a clean slate
        const notesToPurge = [];
        for (const n of canvas.scene.notes) {
            if (n.text === "Dungeon Draw" || allNoteJournalIds.has(n.entryId ?? n.document?.entryId)) {
                notesToPurge.push(n.id);
            }
        }
        if (notesToPurge.length) {
            console.log(`Dungeon Draw AntiGravity | Deleting ${notesToPurge.length} stale notes`);
            await canvas.scene.deleteEmbeddedDocuments("Note", notesToPurge);
        }

        // Recreate the proper note
        await canvas.scene.createEmbeddedDocuments("Note", [
            {
                entryId: bestJournal.id,
                fontSize: 20,
                icon: "icons/svg/cave.svg",
                iconSize: 32,
                textAnchor: 1,
                textColor: "#FFFFFF",
                x: 50,
                y: 50,
                iconTint: "",
                text: "Dungeon Draw",
                flags: {},
            },
        ]);

        ui.notifications.info(`Repaired! Linked to "${bestJournal.name}" (score: ${chosen.score}). Reloading...`);
        console.log(`Dungeon Draw AntiGravity | === REPAIR LINKS COMPLETE ===`);

        // Ensure the best journal has the dungeonVersion flag so DD recognizes it
        if (!bestJournal.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION)) {
            console.log(`Dungeon Draw AntiGravity | Setting missing dungeonVersion flag on journal`);
            await bestJournal.setFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION, constants.DUNGEON_VERSION);
        }

        // Refresh the canvas layer
        await canvas.dungeon.loadDungeon();
    }

    /**
     * Phase 4: Embedded Backup Cache System
     */
    static async autoSave(dungeonState) {
        if (!game.user.isGM || !canvas.scene) return;

        const stateString = dungeonState.toString();
        const sceneId = canvas.scene.id;
        const timestamp = Date.now();

        console.log(`Dungeon Draw AntiGravity | Auto-saving backup for scene ${sceneId}`);

        // We store backups in a hidden world setting "dungeonDrawBackups"
        // Structure: { [sceneId]: [ { timestamp, state: "..." }, ... ] }
        let cache = game.settings.get(constants.MODULE_NAME, "dungeonDrawBackups") || {};

        if (!cache[sceneId]) {
            cache[sceneId] = [];
        }

        // Append new backup
        cache[sceneId].push({
            timestamp,
            state: stateString
        });

        // Keep only the last 10 backups per scene
        if (cache[sceneId].length > 10) {
            cache[sceneId] = cache[sceneId].slice(-10);
        }

        await game.settings.set(constants.MODULE_NAME, "dungeonDrawBackups", cache);
    }

    static getLocalBackups(sceneId) {
        const cache = game.settings.get(constants.MODULE_NAME, "dungeonDrawBackups") || {};
        return cache[sceneId] || [];
    }

    static async restoreLocalBackup(stateString) {
        if (!canvas.dungeon) {
            ui.notifications.error("Dungeon layer is missing.");
            return;
        }

        if (!canvas.dungeon.dungeon) {
            console.log("Dungeon Draw AntiGravity | No active dungeon found, creating a new one to restore into...");
            await canvas.dungeon.createNewDungeon();
        }

        if (!canvas.dungeon.dungeon) {
            ui.notifications.error("Failed to recover a dungeon instance to restore into.");
            return;
        }

        console.log("Dungeon Draw AntiGravity | Restoring backup state...");

        // Paste the requested JSON state
        await canvas.dungeon.dungeon.pasteJSON(stateString);
        ui.notifications.info(game.i18n.localize("DD.RestoreBackupSuccess"));
    }
}
