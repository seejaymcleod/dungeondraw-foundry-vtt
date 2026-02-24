import * as constants from "./constants.js";
import { Backups } from "./backups.js";

export class RestoreBackupDialog extends Application {
    constructor(options = {}) {
        super(options);
        this.sceneId = canvas.scene?.id;
        this.backups = Backups.getLocalBackups(this.sceneId);
    }

    static get defaultOptions() {
        return foundry.utils.mergeObject(super.defaultOptions, {
            id: "dungeon-draw-restore-backup",
            classes: ["dungeon-draw", "restore-backup-app"],
            title: game.i18n.localize("DD.RestoreBackup"),
            template: "modules/dungeon-draw/templates/restore-backup.html",
            width: 400,
            height: "auto",
            resizable: true,
        });
    }

    getData(options) {
        const data = super.getData(options);
        // Format timestamp
        data.backups = this.backups.map((b, i) => {
            const date = new Date(b.timestamp);
            return {
                index: i,
                time: date.toLocaleString(),
                stateString: b.state
            };
        }).reverse(); // show most recent first
        return data;
    }

    activateListeners(html) {
        super.activateListeners(html);

        html.find(".restore-btn").click(async (ev) => {
            ev.preventDefault();
            const index = $(ev.currentTarget).data("index");
            // we reversed the array in getData, so we need to map the index back
            // actually wait, let's just grab the reversed array element directly from the UI since it has data-index
            const backupToRestore = this.backups[index];

            if (backupToRestore) {
                const conf = await Dialog.confirm({
                    title: game.i18n.localize("DD.RestoreBackup"),
                    content: `<p>Restore map data from this backup? Current unsaved work will be cleared.</p>`,
                });

                if (conf) {
                    await Backups.restoreLocalBackup(backupToRestore.state);
                    ui.notifications.info(game.i18n.localize("DD.RestoreBackupSuccess"));
                    this.close();
                }
            }
        });
    }
}
