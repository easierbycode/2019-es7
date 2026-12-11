// src/phaser/AttractScoresScene.js
//
// The HI SCORE page of the attract loop (see AttractMode.js): the boards the
// title only has room to alternate, shown together, then back to the title.
// Any input returns to the title early.

import { GAME_DIMENSIONS } from "../constants.js";
import { gameState, normalizeScore } from "../gameState.js";
import {
    getDailyBestLabel,
    getDailyHighScore,
    getDisplayedHighScore,
    getWorldBestLabel,
} from "../highScoreUi.js";
import { BigNumberDisplay } from "./ui/BigNumberDisplay.js";
import {
    addPressStart,
    attractTimings,
    bindAttractExit,
    pollAttractExit,
    returnToTitle,
} from "./AttractMode.js";

var GW = GAME_DIMENSIONS.WIDTH;
var GH = GAME_DIMENSIONS.HEIGHT;
var GCX = GAME_DIMENSIONS.CENTER_X;

var KEY = "PhaserAttractScoresScene";

export class PhaserAttractScoresScene extends Phaser.Scene {
    constructor() {
        super({ key: KEY });
    }

    create() {
        this._attractLeaving = false;

        var bg = this.add.tileSprite(0, 0, GW, GH, "title_bg");
        bg.setOrigin(0, 0);
        this.bg = bg;
        var shade = this.add.rectangle(GCX, GH / 2, GW, GH, 0x000000, 0.55);
        shade.setOrigin(0.5);

        this.addLogo();

        // HI SCORE heading, arcade size
        var heading = this.add.sprite(GCX, 168, "game_ui", "hiScoreTxt.gif");
        heading.setOrigin(0.5);
        heading.setScale(2);

        var rows = [
            { label: getWorldBestLabel(), value: getDisplayedHighScore(), color: "#ffe066" },
        ];
        var daily = getDailyHighScore();
        if (daily > 0) rows.push({ label: getDailyBestLabel(), value: daily, color: "#9be37f" });
        rows.push({
            label: "YOUR BEST",
            value: normalizeScore(gameState.localHighScore),
            color: "#8fd3ff",
        });

        var y = 200;
        var panel = this.add.rectangle(GCX, y - 8 + rows.length * 23, GW - 24, rows.length * 46 + 8, 0x000000, 0.6);
        panel.setOrigin(0.5);
        panel.setStrokeStyle(1, 0xffffff, 0.35);
        for (var i = 0; i < rows.length; i++) {
            this.addRow(rows[i], y + i * 46, i);
        }

        addPressStart(this, GH - 92);

        var copyright = this.add.sprite(0, 0, "game_ui", "titleCopyright.gif");
        copyright.setOrigin(0, 0);
        copyright.y = GH - copyright.height - 6;
        if (this.isDezaImport()) copyright.setVisible(false);

        this.cameras.main.fadeIn(400, 0, 0, 0);

        bindAttractExit(this, KEY);
        var self = this;
        this.time.delayedCall(attractTimings().scores, function () {
            self.cameras.main.fade(400, 0, 0, 0, false, function (cam, progress) {
                if (progress >= 1) returnToTitle(self, KEY);
            });
        });
    }

    isDezaImport() {
        var recipe = gameState._phaserRecipe;
        var deza = recipe && recipe.dezaemonTitle;
        return !!(deza && (deza.title1 || deza.title2 || deza.credit));
    }

    addLogo() {
        var recipe = gameState._phaserRecipe;
        var deza = recipe && recipe.dezaemonTitle;
        var atlas = this.textures.get("game_asset");
        var dezaLogo = deza && atlas ? [deza.title1, deza.title2].filter(function (f) {
            return f && atlas.has(f);
        })[0] : null;
        var logo;
        if (dezaLogo) {
            logo = this.add.sprite(GCX, 70, "game_asset", dezaLogo);
        } else if (this.isDezaImport()) {
            return;
        } else if (this.textures.exists("custom_logo")) {
            logo = this.add.sprite(GCX, 70, "custom_logo");
        } else {
            logo = this.add.sprite(GCX, 70, "game_ui", "logo.gif");
        }
        logo.setOrigin(0.5);
        var maxW = GW - 24;
        if (logo.width > maxW) logo.setScale(maxW / logo.width);
        logo.setAlpha(0);
        this.tweens.add({ targets: logo, alpha: 1, duration: 500 });
    }

    addRow(row, y, index) {
        var label = this.add.text(22, y, String(row.label), {
            fontFamily: "Arial",
            fontSize: "11px",
            fontStyle: "bold",
            color: row.color,
            stroke: "#000000",
            strokeThickness: 2,
        });
        label.setOrigin(0, 0);

        var num = new BigNumberDisplay(this, 10);
        num.container.x = GW - 22 - 10 * 11;
        num.container.y = y + 14;
        num.setValue(normalizeScore(row.value));

        // Rows slide in one after another, like a cabinet ranking.
        var parts = [label, num.container];
        for (var i = 0; i < parts.length; i++) {
            parts[i].setAlpha(0);
            parts[i].x -= 30;
        }
        this.tweens.add({
            targets: parts,
            alpha: 1,
            x: "+=30",
            duration: 300,
            delay: 300 + index * 250,
            ease: "Quad.easeOut",
        });
    }

    update(time, delta) {
        if (this.bg) this.bg.tilePositionX -= 0.25 * (delta / 8.333);
        pollAttractExit(this);
    }
}

export default PhaserAttractScoresScene;
