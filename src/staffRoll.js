// Who made PsyOps.ai. Read by every staff roll: the Phaser title's STAFF ROLL
// panel, the Phaser ending's roll and the PIXI title's panel, so a name is
// changed in one place. Same list, same wording, as codemonkey.games plays
// (shmupX's SHMUPX_STAFF_ROLL), so an installed copy of this page shows the
// roll the site does.
//
// It replaces staffrollName.gif, a plate with the original April Fool 2019
// team's credits drawn into it. The 2019 game itself (?level=2019...,
// shareLinks.js isPlaying2019) still shows that plate.
export var STAFF_ROLL = [
    [".: ART :.", "AGENT DOM POM, AGENT PRESLAR"],
    [".: GAME TESTING :.", "SEAMUS MCNAMARA"],
    [".: MAKER TESTING :.", "AGENT BASS, AGENT SMITH"],
    [".: MARKETING :.", "JC BUSTILLOS"],
    [".: PROGRAM :.", "CODEMONKEY.GAMES"],
    [".: SOUND :.", "2-D, MYDIFFERENTBEATS, JERREN"],
    [".: STORY :.", "BRANDON, AGENT BENAQUISTA"],
    [".: SPECIAL THANKS :.", "AGENT ALBER, AGENT HAZEY"],
];

// A credit can carry a link (https only), as the 2019 roll's names did: the
// stock link button sits under that name and opens it. The same links as
// shmupX's SHMUPX_STAFF people.
export var STAFF_LINKS = {
    MYDIFFERENTBEATS: "https://www.instagram.com/edwin_robinson_ii/",
    JERREN: "https://linktr.ee/kerndeuce",
};
export var STAFF_LINK_FRAME = "staffrollLinkBtn.gif";
export var STAFF_LINK_SCALE = 0.6;
// The button's top, measured from the role line (the names end at 22).
export var STAFF_LINK_TOP = 24;

// The linked names in one names line, each with the text before it on that
// line, so a renderer can measure where the name sits.
export function staffLinksIn(names) {
    var all = String(names).split(", ");
    var out = [];
    for (var i = 0; i < all.length; i++) {
        var url = STAFF_LINKS[all[i]];
        if (!url || !/^https:\/\//.test(url)) continue;
        out.push({ name: all[i], url: url, before: i ? all.slice(0, i).join(", ") + ", " : "" });
    }
    return out;
}

// athenaFont is pixel-exact at 8 px (one em = one 8 px cell), so both rows
// sit at that size with a 1 px drop shadow rather than an outline, which
// would fill a pixel face's counters in. Declared in phaser-game.html and
// index.html (assets/fonts/athenaFont.ttf); Arial stands in until it loads.
export var STAFF_FONT = "athenaFont, Arial";
export var STAFF_ROLE_COLOR = "#ffff00";
export var STAFF_NAME_COLOR = "#ffffff";
// Role line, then its names 14 px below; each pair is 40 px tall.
export var STAFF_NAME_OFFSET = 14;
export var STAFF_ROW_HEIGHT = 40;
