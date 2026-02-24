import { ConfigSheet } from "./configsheet.js";
import { DungeonLayer } from "./dungeonlayer.js";
import * as constants from "./constants.js";
import { GeneratorSheet } from "./generatorsheet.js";
import { Keybindings } from "./keybindings";
import { Settings } from "./settings";
import { DungeonDrawToolbar } from "./toolbar";
import { Backups } from "./backups.js";
import { RestoreBackupDialog } from "./restorebackupdialog.js";

export const toolbar = new DungeonDrawToolbar();

export class DungeonDraw {
  static init() {
    Settings.register();
    Keybindings.register();

    game.activeDungeonDrawTool = "rectangle";
    game.activeDungeonDrawMode = "add";
  }

  static ready() { }

  static controlsVisible() {
    if (game.user.isGM) {
      return true;
    }
    const allowTrustedPlayer = game.settings.get(
      constants.MODULE_NAME,
      constants.SETTING_ALLOW_TRUSTED_PLAYER
    );
    return allowTrustedPlayer && game.user.isTrusted;
  }

  static getSceneControlButtons(controls) {
    CONFIG.Canvas.layers[DungeonLayer.LAYER_NAME] = {
      layerClass: DungeonLayer,
      group: "primary",
    };
    CONFIG.Dungeon = {
      layerClass: DungeonLayer,
    };

    controls.dungeondraw = {
      name: "dungeondraw",
      title: "DD.SceneControlTitle",
      layer: DungeonLayer.LAYER_NAME,
      icon: "fas fa-dungeon",
      visible: DungeonDraw.controlsVisible(),
      tools: {
        drawmap: {
          name: "drawmap",
          title: "DD.ButtonTitleDrawMap",
          icon: "fas fa-dungeon",
        },
        undo: {
          name: "undo",
          title: "DD.ButtonTitleUndo",
          icon: "fas fa-undo",
          onClick: async () => {
            await canvas.dungeon.dungeon.undo();
          },
          button: true,
        },
        redo: {
          name: "redo",
          title: "DD.ButtonTitleRedo",
          icon: "fas fa-redo",
          onClick: async () => {
            await canvas.dungeon.dungeon.redo();
          },
          button: true,
        },
        generate: {
          name: "generate",
          title: "DD.ButtonTitleGenerate",
          icon: "fas fa-magic",
          onClick: async () => new GeneratorSheet().render(true),
          button: true,
        },
        config: {
          name: "config",
          title: "DD.ButtonTitleConfig",
          icon: "fas fa-cog",
          onClick: () => new ConfigSheet().render(true),
          button: true,
        },
        savetoscene: {
          name: "savetoscene",
          title: "DD.ButtonTitleSaveToSceneBackground",
          icon: "fas fa-sign-out-alt",
          visible: game.user.isGM,
          onClick: async () => {
            await canvas.dungeon.dungeon.saveToSceneBackground();
          },
          button: true,
        },
        clear: {
          name: "clear",
          title: "DD.ButtonTitleClearAll",
          icon: "fas fa-trash",
          visible: game.user.isGM,
          onClick: () => canvas.dungeon.deleteAll(),
          button: true,
        },
        surgicalpurge: {
          name: "surgicalpurge",
          title: "DD.SurgicalPurge",
          icon: "fas fa-skull-crossbones",
          visible: game.user.isGM,
          onClick: async () => {
            await Backups.surgicalPurge();
          },
          button: true,
        },
        repairlinks: {
          name: "repairlinks",
          title: "DD.RepairLinks",
          icon: "fas fa-link",
          visible: game.user.isGM,
          onClick: async () => {
            await Backups.repairLinks();
          },
          button: true,
        },
        createbackup: {
          name: "createbackup",
          title: "DD.CreateBackup",
          icon: "fas fa-save",
          visible: game.user.isGM,
          onClick: async () => {
            if (canvas.dungeon?.dungeon) {
              await Backups.autoSave(canvas.dungeon.dungeon.state());
              ui.notifications.info("Backup created manually.");
            }
          },
          button: true,
        },
        restorebackup: {
          name: "restorebackup",
          title: "DD.RestoreBackup",
          icon: "fas fa-window-restore",
          visible: game.user.isGM,
          onClick: async () => {
            new RestoreBackupDialog().render(true);
          },
          button: true,
        },
      },
      activeTool: "drawmap",
      // eslint-disable-next-line no-unused-vars
      onChange: (event, active) => {
        if (active) canvas.dungeon.activate();
      },
      onToolChange: () => { },
    };
  }

  static async canvasReady(canvas) {
    await canvas.dungeon.loadDungeon();
  }

  static async updateJournalEntry(document, change, options, userId) {
    if (game.user.id !== userId) {
      // if somebody else changed the backing JournalEntry, we need to refresh
      await canvas.dungeon.dungeon?.maybeRefresh(document);
    }
  }

  static async renderSceneControls(controls) {
    if (controls.control.name !== "dungeondraw") {
      // TODO: not found?
      await toolbar.close();
      return;
    }
    toolbar.render(true);
  }

  static async activateSceneControls() {
    // Append to body so it floats freely and is draggable
    $("body").append(toolbar.element);
    // Only set initial position once; preserve position after drag
    if (!toolbar._hasInitialPosition) {
      toolbar._hasInitialPosition = true;
      toolbar.element.css({
        position: "absolute",
        left: "120px",
        top: "80px",
        zIndex: 100
      });
    } else {
      toolbar.element.css({
        position: "absolute",
        zIndex: 100
      });
    }
    toolbar.element.addClass("active");
  }
}

Hooks.on("init", DungeonDraw.init);
Hooks.on("ready", DungeonDraw.ready);
Hooks.on("getSceneControlButtons", DungeonDraw.getSceneControlButtons);
Hooks.on("canvasReady", DungeonDraw.canvasReady);
Hooks.on("updateJournalEntry", DungeonDraw.updateJournalEntry);
Hooks.on("renderSceneControls", DungeonDraw.renderSceneControls);
Hooks.on("renderDungeonDrawToolbar", DungeonDraw.activateSceneControls);
