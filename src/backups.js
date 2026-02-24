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
            content: `<p>Repair broken Dungeon Draw journal links for this scene? This will find the richest map data and reconnect the scene.</p>`,
        });

        if (!conf) return;

        console.log("Dungeon Draw AntiGravity | Scanning for journal links to repair...");

        // We want to find ALL DD journals that MIGHT belong to this scene.
        // For now, DD journals are named after the scene.
        const candidates = game.journal.contents.filter(j =>
            j.name === canvas.scene.name &&
            j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_VERSION)
        );

        if (candidates.length === 0) {
            ui.notifications.warn("No Dungeon Draw journals found for this scene name.");
            return;
        }

        // Score them by the length of the wkt data in the dungeonState flag
        let bestJournal = null;
        let maxScore = -1;

        for (const j of candidates) {
            const stateStr = j.getFlag(constants.MODULE_NAME, constants.FLAG_DUNGEON_STATE);
            const score = stateStr ? stateStr.length : 0;
            if (score > maxScore) {
                maxScore = score;
                bestJournal = j;
            }
        }

        // Delete the losers
        for (const j of candidates) {
            if (j.id !== bestJournal.id) {
                console.log(`Dungeon Draw AntiGravity | Deleting duplicate DD journal: ${j.id}`);
                await j.delete();
            }
        }

        // Delete any existing DD notes to ensure a clean slate
        const notesToPurge = canvas.scene.notes.filter(n => n.text === "Dungeon Draw").map(n => n.id);
        if (notesToPurge.length) {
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

        ui.notifications.info("Journal links repaired. Reloading canvas...");
        console.log(`Dungeon Draw AntiGravity | Linking scene to best journal: ${bestJournal.id}`);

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
