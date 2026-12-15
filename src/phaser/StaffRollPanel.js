import { GAME_DIMENSIONS } from "../constants.js";
import { gameState } from "../gameState.js";
import { isPlaying2019 } from "./shareLinks.js";
import { STAFF_ROLL, STAFF_FONT, STAFF_ROLE_COLOR, STAFF_NAME_COLOR, STAFF_NAME_OFFSET, STAFF_ROW_HEIGHT, STAFF_LINK_FRAME, STAFF_LINK_SCALE, STAFF_LINK_TOP, staffLinksIn } from "../staffRoll.js";

function openExternalUrl(url) {
    if (!url) {
        return;
    }

    try {
        window.open(url, "_blank");
    } catch (e) {}
}

// The credits an import's staff roll can actually show: the community table's
// title / developer / genre, each in both languages where known (dezaemonCredits
// rides the recipe from the level editor), falling back to the title the cart
// itself carries (meta.sourceTitle). Returns null when none of it is present —
// TitleScene hides the STAFF ROLL button then, instead of opening an empty card.
export function dezaStaffCredits(recipe) {
    var credits = recipe && recipe.dezaemonCredits ? recipe.dezaemonCredits : null;
    if (!credits && recipe && recipe.dezaemonTitle) {
        var meta = recipe.meta || {};
        var sourceTitle = meta.sourceTitle || meta.sourceComment || "";
        credits = sourceTitle ? { title: sourceTitle } : null;
    }
    if (!credits) return null;
    var fields = ["title", "titleJa", "developer", "developerJa", "genre", "genreJa"];
    for (var i = 0; i < fields.length; i++) {
        var v = credits[fields[i]];
        if (typeof v === "string" && v.trim()) return credits;
    }
    return null;
}

// Sets STAFF_ROLL as role / name pairs centred down the screen from y, into
// container (a Phaser Container). Returns the Text objects; its relayout()
// puts each link button back under its name once the font is in.
export function addStaffRollText(scene, container, y) {
    var shadow = { offsetX: 1, offsetY: 1, color: "#000000", blur: 0, stroke: false, fill: true };
    var roleStyle = { fontSize: "8px", fontFamily: STAFF_FONT, fill: STAFF_ROLE_COLOR, align: "center", shadow: shadow, resolution: 1 };
    var nameStyle = { fontSize: "8px", fontFamily: STAFF_FONT, fill: STAFF_NAME_COLOR, align: "center", shadow: shadow, resolution: 1 };
    var cx = GAME_DIMENSIONS.CENTER_X;
    var lines = [];
    var placers = [];
    for (var i = 0; i < STAFF_ROLL.length; i++) {
        var role = scene.add.text(cx, y, STAFF_ROLL[i][0], roleStyle);
        role.setOrigin(0.5, 0);
        container.add(role);
        var name = scene.add.text(cx, y + STAFF_NAME_OFFSET, STAFF_ROLL[i][1], nameStyle);
        name.setOrigin(0.5, 0);
        container.add(name);
        lines.push(role, name);
        addStaffLinks(scene, container, name, nameStyle, y + STAFF_LINK_TOP, lines, placers);
        y += STAFF_ROW_HEIGHT;
    }
    lines.relayout = function () {
        placers.forEach(function (place) { place(); });
    };
    return lines;
}

// A link button under each linked name on one names line. The name's place
// is measured with hidden copies of the text before it and of the name, so
// it is right in whatever font the line is set in.
function addStaffLinks(scene, container, line, style, top, lines, placers) {
    var ui = scene.textures.get("game_ui");
    if (!ui || !ui.has || !ui.has(STAFF_LINK_FRAME)) return;
    staffLinksIn(line.text).forEach(function (link) {
        var before = scene.add.text(0, 0, link.before, style).setVisible(false);
        var name = scene.add.text(0, 0, link.name, style).setVisible(false);
        container.add([before, name]);
        lines.push(before, name);
        var button = scene.add.sprite(0, top, "game_ui", STAFF_LINK_FRAME);
        button.setOrigin(0.5, 0);
        button.setScale(STAFF_LINK_SCALE);
        button.setInteractive({ useHandCursor: true });
        button.on("pointerup", function () {
            openExternalUrl(link.url);
        });
        container.add(button);
        var place = function () {
            var left = line.x - line.width / 2;
            button.x = Math.round(left + (link.before ? before.width : 0) + name.width / 2);
        };
        place();
        placers.push(place);
    });
}

export class StaffRollPanel extends Phaser.GameObjects.Container {
    constructor(scene) {
        super(scene, 0, 0);

        this.scene = scene;
        this.GW = GAME_DIMENSIONS.WIDTH;
        this.GH = GAME_DIMENSIONS.HEIGHT;
        this.GCX = GAME_DIMENSIONS.CENTER_X;

        this.bg = scene.add.rectangle(this.GCX, this.GH / 2, this.GW, this.GH, 0x000000, 0.9);
        this.add(this.bg);

        this.panelBg = scene.add.graphics();
        this.panelBg.fillStyle(0x464646, 0.8);
        this.panelBg.fillRoundedRect(12, 72, this.GW - 24, this.GH - 120, 8);
        this.add(this.panelBg);
        this.panelBg.setScale(1, 0);

        this.wakingG = scene.add.sprite(this.GCX, 55, "game_ui", "staffrollG0.gif");
        this.wakingG.setOrigin(0.5);
        this.add(this.wakingG);

        if (!scene.anims.exists("staffroll_waking")) {
            scene.anims.create({
                key: "staffroll_waking",
                frames: scene.anims.generateFrameNames("game_ui", {
                    prefix: "staffrollG",
                    start: 0,
                    end: 7,
                    suffix: ".gif",
                }),
                frameRate: 8,
                repeat: -1,
            });
        }
        this.wakingG.play("staffroll_waking");

        this.closeBtn = scene.add.sprite(this.GW - 12, 102, "game_ui", "staffrollCloseBtn.gif");
        this.closeBtn.setOrigin(1, 0.5);
        this.closeBtn.setInteractive({ useHandCursor: true });
        this.closeBtn.on("pointerup", this.close, this);
        this.add(this.closeBtn);

        // A Dezaemon import's staff roll credits the SAVE's makers, not
        // PsyOps.ai's: title, developer and genre, each in both languages where
        // known (see dezaStaffCredits above for where they come from).
        var recipe = gameState._phaserRecipe;
        var dezaCredits = dezaStaffCredits(recipe);
        this.namePanel = null;
        if (dezaCredits) {
            this.wakingG.setVisible(false);
            this._addDezaCredits(dezaCredits);
        } else if (recipe && recipe.dezaemonTitle) {
            // An import with nothing to credit: the button is hidden on the
            // title screen, so this is only a guard — show the empty card
            // rather than the stock PsyOps.ai staff sheet, which would credit
            // the wrong game.
            this.wakingG.setVisible(false);
        } else if (!isPlaying2019()) {
            // PsyOps.ai's own roll, set as text (src/staffRoll.js). The plate
            // below has the 2019 team's credits drawn into it, and the atlas
            // an exported or installed copy loads may still carry the stock
            // one, so the plate never decides who is credited here.
            this.bringToTop(this.closeBtn);
            this.staffLines = addStaffRollText(scene, this, 108);
        } else {
            this.namePanel = scene.add.sprite(15, 90, "game_ui", "staffrollName.gif");
            this.namePanel.setOrigin(0, 0);
            this.add(this.namePanel);
            // re-add above the name sheet so the close button stays on top
            this.bringToTop(this.closeBtn);

            // Sits just right of the EASIERBYCODE.COM line on the name sheet.
            this.addLinkButton("staffrollLinkBtn.gif", 153, 331, "https://easierbycode.com");

            var thanksLabelStyle = { fontSize: "8px", fontFamily: "Orbitron, Arial", fill: "#ffff00", align: "center", stroke: "#000000", strokeThickness: 2, resolution: 4 };
            var thanksNameStyle = { fontSize: "7px", fontFamily: "Orbitron, Arial", fill: "#ffffff", align: "center", stroke: "#000000", strokeThickness: 2, resolution: 4 };
            this.thanksLabel = scene.add.text(this.GCX, 393, "SPECIAL THANKS", thanksLabelStyle);
            this.thanksLabel.setOrigin(0.5, 0);
            this.add(this.thanksLabel);
            this.thanksName = scene.add.text(this.GCX, 405, "SEAMUS MCNAMARA", thanksNameStyle);
            this.thanksName.setOrigin(0.5, 0);
            this.add(this.thanksName);
        }

        this.setSize(this.GW, this.GH);
        this.setInteractive(new Phaser.Geom.Rectangle(0, 0, this.GW, this.GH), Phaser.Geom.Rectangle.Contains);
        this.on("pointerup", function () {});

        scene.add.existing(this);
        this.showWithAnimation();

        // Canvas text never fetches a CSS font itself: redraw the roll once
        // athenaFont is in, in case it was set in the Arial fallback.
        if (this.staffLines && document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => {
                if (!this.active || !this.staffLines) return;
                this.staffLines.forEach(function (t) { if (t.updateText) t.updateText(); });
                if (this.staffLines.relayout) this.staffLines.relayout();
            });
        }
    }

    // The import's credits card: title and developer, English and Japanese.
    _addDezaCredits(credits) {
        var scene = this.scene;
        var y = 140;
        var addLine = (text, style) => {
            if (!text) return null;
            var t = scene.add.text(this.GCX, y, text, style);
            t.setOrigin(0.5, 0);
            this.add(t);
            y += t.height + 6;
            return t;
        };
        var base = { fontFamily: "Orbitron, Arial, sans-serif", align: "center", stroke: "#000000", strokeThickness: 2, resolution: 4, wordWrap: { width: this.GW - 44 } };
        addLine(credits.title, { ...base, fontSize: "14px", fill: "#ffd700" });
        if (credits.titleJa && credits.titleJa !== credits.title) {
            addLine(credits.titleJa, { ...base, fontSize: "11px", fill: "#ffffff" });
        }
        if (credits.developer) {
            y += 24;
            addLine("DEVELOPER", { ...base, fontSize: "8px", fill: "#ffff00" });
            addLine(credits.developer, { ...base, fontSize: "12px", fill: "#ffffff" });
            if (credits.developerJa && credits.developerJa !== credits.developer) {
                addLine(credits.developerJa, { ...base, fontSize: "10px", fill: "#cccccc" });
            }
        }
        if (credits.genre || credits.genreJa) {
            y += 24;
            addLine("GENRE", { ...base, fontSize: "8px", fill: "#ffff00" });
            if (credits.genre) {
                addLine(credits.genre.toUpperCase(), { ...base, fontSize: "10px", fill: "#9be37f" });
            }
            if (credits.genreJa && credits.genreJa !== credits.genre) {
                addLine(credits.genreJa, { ...base, fontSize: "9px", fill: "#9be37f" });
            }
        }
    }

    addLinkButton(frameName, x, y, url) {
        var button = this.scene.add.sprite(x, y, "game_ui", frameName);
        button.setOrigin(0, 0);
        button.setInteractive({ useHandCursor: true });
        button.on("pointerup", function () {
            openExternalUrl(url);
        });
        this.add(button);
    }

    showWithAnimation() {
        this.bg.setAlpha(0);
        this.wakingG.setY(-100);
        if (this.namePanel) this.namePanel.setY(90 + this.namePanel.height);
        this.closeBtn.setAlpha(0);
        this.closeBtn.setRotation(Math.PI * 2);
        this.closeBtn.setScale(2);

        this.scene.tweens.add({
            targets: this.bg,
            alpha: 0.9,
            duration: 200,
        });

        this.scene.tweens.add({
            targets: this.panelBg,
            scaleY: 1,
            duration: 1000,
            ease: "Elastic.easeOut",
        });

        this.scene.tweens.add({
            targets: this.wakingG,
            y: 55,
            duration: 600,
            ease: "Back.easeOut",
        });

        if (this.namePanel) {
            this.scene.tweens.add({
                targets: this.namePanel,
                y: 90,
                duration: 1000,
                ease: "Quint.easeOut",
                delay: 200,
            });
        }

        this.scene.tweens.add({
            targets: this.closeBtn,
            alpha: 1,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            duration: 600,
            delay: 500,
        });
    }

    close() {
        if (this.namePanel) {
            this.scene.tweens.add({
                targets: this.namePanel,
                y: 90 + this.namePanel.height,
                duration: 400,
                ease: "Quint.easeIn",
            });
        }
        this.scene.tweens.add({
            targets: this.panelBg,
            scaleY: 0,
            duration: 500,
            ease: "Quint.easeOut",
            delay: 200,
        });
        this.scene.tweens.add({
            targets: this.bg,
            alpha: 0,
            duration: 200,
            delay: 300,
            onComplete: () => this.destroy(),
        });
    }
}

export default StaffRollPanel;
