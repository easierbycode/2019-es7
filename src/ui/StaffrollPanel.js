import { BaseCast } from "../game-objects/BaseCast.js";
import { GAME_DIMENSIONS } from "../constants.js";
import { StaffrollCloseButton } from "./StaffrollCloseButton.js";
import { ExternalLinkButton } from "./ExternalLinkButton.js";
import { isPlaying2019 } from "../phaser/shareLinks.js";
import { STAFF_ROLL, STAFF_FONT, STAFF_ROLE_COLOR, STAFF_NAME_COLOR, STAFF_NAME_OFFSET, STAFF_ROW_HEIGHT, STAFF_LINK_FRAME, STAFF_LINK_SCALE, STAFF_LINK_TOP, staffLinksIn } from "../staffRoll.js";

export class StaffrollPanel extends BaseCast {
    constructor() {
        super();

        this.interactive = true;

        this.bg = new PIXI.Graphics();
        this.bg.beginFill(0x000000, 0.9);
        this.bg.drawRect(0, 0, GAME_DIMENSIONS.WIDTH, GAME_DIMENSIONS.HEIGHT);
        this.bg.endFill();
        this.addChild(this.bg);

        this.panelBg = new PIXI.Graphics();
        this.panelBg.beginFill(0x464646, 0.8);
        this.panelBg.drawRoundedRect(12, 72, GAME_DIMENSIONS.WIDTH - 24, GAME_DIMENSIONS.HEIGHT - 120, 8);
        this.panelBg.endFill();
        this.addChild(this.panelBg);

        // PsyOps.ai's own roll, set as text (src/staffRoll.js), on an empty
        // container that slides in where the plate did. The plate has the
        // 2019 team's credits drawn into it: only the 2019 game shows it.
        var use2019Plate = isPlaying2019();
        if (use2019Plate) {
            this.panel = new PIXI.Sprite(PIXI.Texture.fromFrame("staffrollName.gif"));
        } else {
            this.panel = new PIXI.Container();
            this.addStaffRollText();
        }
        this.panel.x = 15;
        this.panel.y = 90;
        this.addChild(this.panel);

        this.closeBtn = new StaffrollCloseButton();
        this.closeBtn.x = GAME_DIMENSIONS.WIDTH - this.closeBtn.width / 2 - 12;
        this.closeBtn.y = 102;
        this.addChild(this.closeBtn);
        this._onCloseUp = this.close.bind(this);
        this.closeBtn.on("pointerup", this._onCloseUp);

        if (use2019Plate) {
            this.addLinkButton("staffrollTwitterBtn.gif", 165, 118, "https://twitter.com/takaNakayama");
            this.addLinkButton("staffrollTwitterBtn.gif", 131, 276, "https://twitter.com/bengasu");
            this.addLinkButton("staffrollTwitterBtn.gif", 178, 304, "https://twitter.com/rereibara");
            this.addLinkButton("staffrollLinkBtn.gif", 153, 329, "https://magazine.jp.square-enix.com/biggangan/introduction/highscoregirl/");
            this.addLinkButton("staffrollLinkBtn.gif", 161, 355, "http://hi-score-girl.com/");

            const thanksLabel = new PIXI.Text("SPECIAL THANKS", { fontSize: 8, fontFamily: "Orbitron, Arial", fill: 0xffff00, align: "center", stroke: 0x000000, strokeThickness: 2 });
            thanksLabel.resolution = 4;
            thanksLabel.anchor.set(0.5, 0);
            thanksLabel.x = GAME_DIMENSIONS.CENTER_X - 15;
            thanksLabel.y = 303;
            this.panel.addChild(thanksLabel);

            const thanksName = new PIXI.Text("SEAMUS MCNAMARA", { fontSize: 7, fontFamily: "Orbitron, Arial", fill: 0xffffff, align: "center", stroke: 0x000000, strokeThickness: 2 });
            thanksName.resolution = 4;
            thanksName.anchor.set(0.5, 0);
            thanksName.x = GAME_DIMENSIONS.CENTER_X - 15;
            thanksName.y = 315;
            this.panel.addChild(thanksName);
        }

        this.tl = null;
    }

    // STAFF_ROLL as role / name pairs, centred on the screen. Panel-local
    // coordinates: the panel sits at (15, 90), so y 18 is the screen's 108,
    // where the Phaser panel starts its roll.
    addStaffRollText() {
        var cx = GAME_DIMENSIONS.CENTER_X - 15;
        var y = 18;
        var placers = [];
        for (var i = 0; i < STAFF_ROLL.length; i++) {
            this.addStaffLine(STAFF_ROLL[i][0], STAFF_ROLE_COLOR, cx, y);
            var line = this.addStaffLine(STAFF_ROLL[i][1], STAFF_NAME_COLOR, cx, y + STAFF_NAME_OFFSET);
            this.addStaffLinks(line, y + STAFF_LINK_TOP, placers);
            y += STAFF_ROW_HEIGHT;
        }
        // Set the buttons again once athenaFont is in, in case the names
        // were measured in Arial.
        if (placers.length && typeof document !== "undefined" && document.fonts && document.fonts.ready) {
            document.fonts.ready.then(function () {
                placers.forEach(function (place) { place(); });
            });
        }
    }

    // A link button under each linked name on one names line, placed by
    // measuring the text before the name and the name in the line's style.
    addStaffLinks(line, top, placers) {
        var links = staffLinksIn(line.text);
        if (!links.length || !PIXI.utils.TextureCache[STAFF_LINK_FRAME]) return;
        links.forEach((link) => {
            var button = new ExternalLinkButton(STAFF_LINK_FRAME, link.url);
            button.anchor.set(0.5, 0);
            button.scale.set(STAFF_LINK_SCALE);
            button.y = top;
            this.panel.addChild(button);
            var place = function () {
                var before = link.before ? new PIXI.Text(link.before, line.style) : null;
                var name = new PIXI.Text(link.name, line.style);
                line.dirty = true;
                var left = line.x - line.width / 2;
                button.x = Math.round(left + (before ? before.width : 0) + name.width / 2);
                if (before) before.destroy(true);
                name.destroy(true);
            };
            place();
            placers.push(place);
        });
    }

    addStaffLine(text, color, x, y) {
        var t = new PIXI.Text(text, {
            fontSize: 8,
            fontFamily: STAFF_FONT,
            fill: color,
            align: "center",
            dropShadow: true,
            dropShadowColor: "#000000",
            dropShadowDistance: 1,
            dropShadowAngle: Math.PI / 4,
            dropShadowBlur: 0,
        });
        t.anchor.set(0.5, 0);
        t.x = x;
        t.y = y;
        this.panel.addChild(t);
        return t;
    }

    addLinkButton(frameName, x, y, url) {
        const button = new ExternalLinkButton(frameName, url);
        button.x = x;
        button.y = y;
        this.panel.addChild(button);
    }

    open() {
        if (this.tl) {
            this.tl.kill();
        }

        this.bg.alpha = 0;
        this.panelBg.scale.y = 0;
        this.panel.y = this.panelBg.y + this.panel.height;
        this.closeBtn.alpha = 0;
        this.closeBtn.rotation = Math.PI * 2;
        this.closeBtn.scale.set(2, 2);

        this.tl = new TimelineMax();
        this.tl.to(this.bg, 0.2, { alpha: 1 });
        this.tl.to(this.panelBg.scale, 1.0, {
            y: 1,
            ease: Elastic.easeOut,
        }, "-=0.05");
        this.tl.to(this.panel, 1.0, {
            y: 90,
            ease: Quint.easeOut,
        }, "-=0.8");
        this.tl.to(this.closeBtn, 0.6, {
            rotation: 0,
            alpha: 1,
        }, "-=0.5");
        this.tl.to(this.closeBtn.scale, 0.6, {
            x: 1,
            y: 1,
        }, "-=0.6");
    }

    close() {
        if (this.tl) {
            this.tl.kill();
        }

        this.tl = new TimelineMax({
            onComplete: () => {
                if (this.parent) {
                    this.parent.removeChild(this);
                }
            },
        });

        this.tl.to(this.panel, 0.4, {
            y: this.panelBg.y + this.panel.height,
            ease: Quint.easeIn,
        });
        this.tl.to(this.panelBg.scale, 0.5, {
            y: 0,
            ease: Quint.easeOut,
        }, "-=0.15");
        this.tl.to(this.bg, 0.2, {
            alpha: 0,
        }, "-=0.2");
    }

    castRemoved() {
        if (this.closeBtn) {
            this.closeBtn.off("pointerup", this._onCloseUp);
        }

        if (this.tl) {
            this.tl.kill();
            this.tl = null;
        }
    }
}

export default StaffrollPanel;
