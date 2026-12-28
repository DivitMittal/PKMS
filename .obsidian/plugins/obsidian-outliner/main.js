'use strict';

var obsidian = require('obsidian');
var view = require('@codemirror/view');
var language = require('@codemirror/language');
var state = require('@codemirror/state');

class MoveCursorToPreviousUnfoldedLine {
    constructor(root, getLineEnd) {
        this.root = root;
        this.getLineEnd = getLineEnd;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        const list = this.root.getListUnderCursor();
        const cursor = this.root.getCursor();
        const lines = list.getLinesInfo();
        const lineNo = lines.findIndex((l, i) => {
            // Only the item's first line has the checkbox; note lines start at their text
            const contentStart = l.from.ch + (i === 0 ? list.getCheckboxLength() : 0);
            return cursor.ch === contentStart && cursor.line === l.from.line;
        });
        if (lineNo === 0) {
            this.moveCursorToPreviousUnfoldedItem(root, cursor);
        }
        else if (lineNo > 0) {
            this.moveCursorToPreviousNoteLine(root, lines, lineNo);
        }
    }
    moveCursorToPreviousNoteLine(root, lines, lineNo) {
        this.stopPropagation = true;
        this.updated = true;
        root.replaceCursor(lines[lineNo - 1].to);
    }
    moveCursorToPreviousUnfoldedItem(root, cursor) {
        const prev = root.getListUnderLine(cursor.line - 1);
        if (!prev) {
            // The first item of a list has no previous item: leave the list.
            if (this.getLineEnd && cursor.line > 0) {
                this.stopPropagation = true;
                this.updated = true;
                root.replaceCursor(this.getLineEnd(cursor.line - 1));
            }
            return;
        }
        this.stopPropagation = true;
        this.updated = true;
        if (prev.isFolded()) {
            const foldRoot = prev.getTopFoldRoot();
            const firstLineEnd = foldRoot.getLinesInfo()[0].to;
            root.replaceCursor(firstLineEnd);
        }
        else {
            root.replaceCursor(prev.getLastLineContentEnd());
        }
    }
}

function getEditorFromState(state) {
    const { editor } = state.field(obsidian.editorInfoField);
    if (!editor) {
        return null;
    }
    return new MyEditor(editor);
}
function foldInside(view, from, to) {
    let found = null;
    language.foldedRanges(view.state).between(from, to, (from, to) => {
        if (!found || found.from > from)
            found = { from, to };
    });
    return found;
}
class MyEditor {
    constructor(e) {
        this.e = e;
        this.view = this.e.cm;
    }
    getCursor() {
        return this.e.getCursor();
    }
    getLine(n) {
        return this.e.getLine(n);
    }
    lastLine() {
        return this.e.lastLine();
    }
    listSelections() {
        return this.e.listSelections();
    }
    getRange(from, to) {
        return this.e.getRange(from, to);
    }
    replaceRange(replacement, from, to) {
        return this.e.replaceRange(replacement, from, to);
    }
    setSelections(selections) {
        this.e.setSelections(selections);
    }
    setValue(text) {
        this.e.setValue(text);
    }
    getValue() {
        return this.e.getValue();
    }
    offsetToPos(offset) {
        return this.e.offsetToPos(offset);
    }
    posToOffset(pos) {
        return this.e.posToOffset(pos);
    }
    fold(n) {
        const { view } = this;
        const l = view.lineBlockAt(view.state.doc.line(n + 1).from);
        const range = language.foldable(view.state, l.from, l.to);
        if (!range || range.from === range.to) {
            return;
        }
        view.dispatch({ effects: [language.foldEffect.of(range)] });
    }
    unfold(n) {
        const { view } = this;
        const l = view.lineBlockAt(view.state.doc.line(n + 1).from);
        const range = foldInside(view, l.from, l.to);
        if (!range) {
            return;
        }
        view.dispatch({ effects: [language.unfoldEffect.of(range)] });
    }
    getAllFoldedLines() {
        const c = language.foldedRanges(this.view.state).iter();
        const res = [];
        while (c.value) {
            res.push(this.offsetToPos(c.from).line);
            c.next();
        }
        return res;
    }
    isEventFromEditor(event) {
        const content = this.view.contentDOM;
        const target = event.target;
        // Obsidian relays pop-out events through the main window, preserving the
        // original target but not composedPath(). Avoid cross-window instanceof.
        return (event.composedPath().includes(content) ||
            (!!target &&
                typeof target.nodeType === "number" &&
                content.contains(target)));
    }
    triggerOnKeyDown(e) {
        view.runScopeHandlers(this.view, e, "editor");
    }
    isImageEmbedSelected() {
        var _a, _b;
        const viewDom = (_a = this.view) === null || _a === void 0 ? void 0 : _a.dom;
        if (!viewDom) {
            return false;
        }
        if ((_b = viewDom.parentElement) === null || _b === void 0 ? void 0 : _b.classList.contains("mod-image-selected")) {
            return true;
        }
        const contentDom = this.view.contentDOM;
        return Array.from(contentDom.querySelectorAll(".image-embed.is-selected")).some((selected) => selected.closest(".cm-content") === contentDom);
    }
    getZoomRange() {
        if (!window.ObsidianZoomPlugin) {
            return null;
        }
        return window.ObsidianZoomPlugin.getZoomRange(this.e);
    }
    zoomOut() {
        if (!window.ObsidianZoomPlugin) {
            return;
        }
        window.ObsidianZoomPlugin.zoomOut(this.e);
    }
    zoomIn(line) {
        if (!window.ObsidianZoomPlugin) {
            return;
        }
        window.ObsidianZoomPlugin.zoomIn(this.e, line);
    }
    tryRefreshZoom(line) {
        if (!window.ObsidianZoomPlugin) {
            return;
        }
        if (window.ObsidianZoomPlugin.refreshZoom) {
            window.ObsidianZoomPlugin.refreshZoom(this.e);
        }
        else {
            window.ObsidianZoomPlugin.zoomIn(this.e, line);
        }
    }
}

function createKeymapRunCallback(config) {
    const check = config.check || (() => true);
    const { run } = config;
    return (view) => {
        const editor = getEditorFromState(view.state);
        if (!check(editor)) {
            return false;
        }
        const { shouldUpdate, shouldStopPropagation } = run(editor);
        return shouldUpdate || shouldStopPropagation;
    };
}

class ArrowLeftAndCtrlArrowLeftBehaviourOverride {
    constructor(plugin, settings, imeDetector, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.imeDetector = imeDetector;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return (this.settings.keepCursorWithinContent !== "never" &&
                !this.imeDetector.isOpened());
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new MoveCursorToPreviousUnfoldedLine(root, (line) => ({
                line,
                ch: editor.getLine(line).length,
            })), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(view.keymap.of([
            {
                key: "ArrowLeft",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
            {
                win: "c-ArrowLeft",
                linux: "c-ArrowLeft",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ]));
    }
    async unload() { }
}

function cmpPos(a, b) {
    return a.line - b.line || a.ch - b.ch;
}
function maxPos(a, b) {
    return cmpPos(a, b) < 0 ? b : a;
}
function minPos(a, b) {
    return cmpPos(a, b) < 0 ? a : b;
}
function isRangesIntersects(a, b) {
    return cmpPos(a[1], b[0]) >= 0 && cmpPos(a[0], b[1]) <= 0;
}
function recalculateNumericBullets(root) {
    const mode = root.getOrderedListRenumbering();
    if (mode === "disabled") {
        return;
    }
    const selections = root.getSelections();
    const positionsByLine = new Map();
    for (const { anchor, head } of selections) {
        for (const pos of [anchor, head]) {
            const positions = positionsByLine.get(pos.line) || [];
            positions.push(pos);
            positionsByLine.set(pos.line, positions);
        }
    }
    function renumber(list, bullet, line) {
        const oldBullet = list.getBullet();
        const diff = bullet.length - oldBullet.length;
        list.replateBullet(bullet);
        if (diff === 0) {
            return;
        }
        const bulletStart = list.getFirstLineIndent().length;
        const oldBulletEnd = bulletStart + oldBullet.length;
        const newBulletEnd = bulletStart + bullet.length;
        for (const pos of positionsByLine.get(line) || []) {
            if (pos.ch >= oldBulletEnd) {
                // Keep the marker's right boundary and its following text together.
                pos.ch += diff;
            }
            else if (pos.ch > bulletStart) {
                // Positions inside a shortened marker must not move into the text.
                pos.ch = Math.min(pos.ch, newBulletEnd);
            }
        }
    }
    let line = root.getContentStart().line;
    function visit(parent) {
        let index = mode === "keep-first-number" ? parent.getOrderedStart() : 1;
        for (const child of parent.getChildren()) {
            if (/\d+\./.test(child.getBullet())) {
                if (index === null) {
                    index = parseInt(/\d+/.exec(child.getBullet())[0], 10);
                }
                renumber(child, `${index++}.`, line);
            }
            line += child.getLineCount();
            visit(child);
        }
    }
    visit(root);
    root.replaceSelections(selections);
}
let idSeq = 0;
class List {
    constructor(root, indent, bullet, optionalCheckbox, spaceAfterBullet, firstLine, foldRoot) {
        this.root = root;
        this.indent = indent;
        this.bullet = bullet;
        this.optionalCheckbox = optionalCheckbox;
        this.spaceAfterBullet = spaceAfterBullet;
        this.foldRoot = foldRoot;
        this.parent = null;
        this.children = [];
        this.notesIndent = null;
        this.lines = [];
        this.id = idSeq++;
        this.lines.push(firstLine);
    }
    getID() {
        return this.id;
    }
    getOrderedStart() {
        if (this.orderedStart === undefined) {
            const first = this.children.find((child) => /\d+\./.test(child.bullet));
            this.orderedStart = first
                ? parseInt(/\d+/.exec(first.bullet)[0], 10)
                : null;
        }
        return this.orderedStart;
    }
    setOrderedStart(start) {
        this.orderedStart = start;
    }
    preserveOrderedStart() {
        // Reordering must not change a level's start before its first lazy read.
        if (this.root.getOrderedListRenumbering() === "keep-first-number") {
            this.getOrderedStart();
        }
    }
    getNotesIndent() {
        return this.notesIndent;
    }
    setNotesIndent(notesIndent) {
        if (this.notesIndent !== null) {
            throw new Error(`Notes indent already provided`);
        }
        this.notesIndent = notesIndent;
    }
    addLine(text) {
        if (this.notesIndent === null) {
            throw new Error(`Unable to add line, notes indent should be provided first`);
        }
        this.lines.push(text);
    }
    replaceLines(lines) {
        if (lines.length > 1 && this.notesIndent === null) {
            throw new Error(`Unable to add line, notes indent should be provided first`);
        }
        this.lines = lines;
    }
    getLineCount() {
        return this.lines.length;
    }
    getRoot() {
        return this.root;
    }
    getChildren() {
        return this.children.concat();
    }
    getLinesInfo() {
        const startLine = this.root.getContentLinesRangeOf(this)[0];
        return this.lines.map((row, i) => {
            const line = startLine + i;
            const startCh = i === 0 ? this.getContentStartCh() : this.notesIndent.length;
            const endCh = startCh + row.length;
            return {
                text: row,
                from: { line, ch: startCh },
                to: { line, ch: endCh },
            };
        });
    }
    getLines() {
        return this.lines.concat();
    }
    getFirstLineContentStart() {
        const startLine = this.root.getContentLinesRangeOf(this)[0];
        return {
            line: startLine,
            ch: this.getContentStartCh(),
        };
    }
    getFirstLineContentStartAfterCheckbox() {
        const startLine = this.root.getContentLinesRangeOf(this)[0];
        return {
            line: startLine,
            ch: this.getContentStartCh() + this.getCheckboxLength(),
        };
    }
    getLastLineContentEnd() {
        const endLine = this.root.getContentLinesRangeOf(this)[1];
        const endCh = this.lines.length === 1
            ? this.getContentStartCh() + this.lines[0].length
            : this.notesIndent.length + this.lines[this.lines.length - 1].length;
        return {
            line: endLine,
            ch: endCh,
        };
    }
    getContentEndIncludingChildren() {
        return this.getLastChild().getLastLineContentEnd();
    }
    getLastChild() {
        if (this.isEmpty()) {
            return this;
        }
        let lastChild = this.children.last();
        while (!lastChild.isEmpty()) {
            lastChild = lastChild.getChildren().last();
        }
        return lastChild;
    }
    getContentStartCh() {
        return this.indent.length + this.bullet.length + 1;
    }
    isFolded() {
        if (this.foldRoot) {
            return true;
        }
        if (this.parent) {
            return this.parent.isFolded();
        }
        return false;
    }
    isFoldRoot() {
        return this.foldRoot;
    }
    getTopFoldRoot() {
        let tmp = this.parent;
        let foldRoot = this.isFoldRoot() ? this : null;
        while (tmp) {
            if (tmp.isFoldRoot()) {
                foldRoot = tmp;
            }
            tmp = tmp.parent;
        }
        return foldRoot;
    }
    getLevel() {
        if (!this.parent) {
            return 0;
        }
        return this.parent.getLevel() + 1;
    }
    unindentContent(from, till) {
        this.indent = this.indent.slice(0, from) + this.indent.slice(till);
        if (this.notesIndent !== null) {
            this.notesIndent =
                this.notesIndent.slice(0, from) + this.notesIndent.slice(till);
        }
        for (const child of this.children) {
            child.unindentContent(from, till);
        }
    }
    indentContent(indentPos, indentChars) {
        this.indent =
            this.indent.slice(0, indentPos) +
                indentChars +
                this.indent.slice(indentPos);
        if (this.notesIndent !== null) {
            this.notesIndent =
                this.notesIndent.slice(0, indentPos) +
                    indentChars +
                    this.notesIndent.slice(indentPos);
        }
        for (const child of this.children) {
            child.indentContent(indentPos, indentChars);
        }
    }
    getFirstLineIndent() {
        return this.indent;
    }
    getBullet() {
        return this.bullet;
    }
    getSpaceAfterBullet() {
        return this.spaceAfterBullet;
    }
    getCheckboxLength() {
        return this.optionalCheckbox.length;
    }
    replateBullet(bullet) {
        this.bullet = bullet;
    }
    getParent() {
        return this.parent;
    }
    addBeforeAll(list) {
        this.preserveOrderedStart();
        this.children.unshift(list);
        list.parent = this;
    }
    addAfterAll(list) {
        this.children.push(list);
        list.parent = this;
    }
    removeChild(list) {
        this.preserveOrderedStart();
        const i = this.children.indexOf(list);
        this.children.splice(i, 1);
        list.parent = null;
    }
    addBefore(before, list) {
        this.preserveOrderedStart();
        const i = this.children.indexOf(before);
        this.children.splice(i, 0, list);
        list.parent = this;
    }
    addAfter(before, list) {
        this.preserveOrderedStart();
        const i = this.children.indexOf(before);
        this.children.splice(i + 1, 0, list);
        list.parent = this;
    }
    getPrevSiblingOf(list) {
        const i = this.children.indexOf(list);
        return i > 0 ? this.children[i - 1] : null;
    }
    getNextSiblingOf(list) {
        const i = this.children.indexOf(list);
        return i >= 0 && i < this.children.length ? this.children[i + 1] : null;
    }
    isEmpty() {
        return this.children.length === 0;
    }
    print() {
        let res = "";
        for (let i = 0; i < this.lines.length; i++) {
            res +=
                i === 0
                    ? this.indent + this.bullet + this.spaceAfterBullet
                    : this.notesIndent;
            res += this.lines[i];
            res += "\n";
        }
        for (const child of this.children) {
            res += child.print();
        }
        return res;
    }
    clone(newRoot) {
        const clone = new List(newRoot, this.indent, this.bullet, this.optionalCheckbox, this.spaceAfterBullet, "", this.foldRoot);
        clone.id = this.id;
        clone.lines = this.lines.concat();
        clone.notesIndent = this.notesIndent;
        clone.orderedStart = this.orderedStart;
        for (const child of this.children) {
            clone.addAfterAll(child.clone(newRoot));
        }
        return clone;
    }
}
class Root {
    constructor(start, end, selections, orderedListRenumbering = "start-from-1") {
        this.start = start;
        this.end = end;
        this.orderedListRenumbering = orderedListRenumbering;
        this.rootList = new List(this, "", "", "", "", "", false);
        this.selections = [];
        this.replaceSelections(selections);
    }
    getOrderedListRenumbering() {
        return this.orderedListRenumbering;
    }
    getOrderedStart() {
        return this.rootList.getOrderedStart();
    }
    getRootList() {
        return this.rootList;
    }
    getContentRange() {
        return [this.getContentStart(), this.getContentEnd()];
    }
    getContentStart() {
        return { ...this.start };
    }
    getContentEnd() {
        return { ...this.end };
    }
    getSelections() {
        return this.selections.map((s) => ({
            anchor: { ...s.anchor },
            head: { ...s.head },
        }));
    }
    hasSingleCursor() {
        if (!this.hasSingleSelection()) {
            return false;
        }
        const selection = this.selections[0];
        return (selection.anchor.line === selection.head.line &&
            selection.anchor.ch === selection.head.ch);
    }
    hasSingleSelection() {
        return this.selections.length === 1;
    }
    getSelection() {
        const selection = this.selections[this.selections.length - 1];
        const from = selection.anchor.ch > selection.head.ch
            ? selection.head.ch
            : selection.anchor.ch;
        const to = selection.anchor.ch > selection.head.ch
            ? selection.anchor.ch
            : selection.head.ch;
        return {
            ...selection,
            from,
            to,
        };
    }
    getCursor() {
        return { ...this.selections[this.selections.length - 1].head };
    }
    replaceCursor(cursor) {
        this.selections = [{ anchor: cursor, head: cursor }];
    }
    replaceSelections(selections) {
        if (selections.length < 1) {
            throw new Error(`Unable to create Root without selections`);
        }
        this.selections = selections;
    }
    getListUnderCursor() {
        return this.getListUnderLine(this.getCursor().line);
    }
    getListUnderLine(line) {
        if (line < this.start.line || line > this.end.line) {
            return;
        }
        let result = null;
        let index = this.start.line;
        const visitArr = (ll) => {
            for (const l of ll) {
                const listFromLine = index;
                const listTillLine = listFromLine + l.getLineCount() - 1;
                if (line >= listFromLine && line <= listTillLine) {
                    result = l;
                }
                else {
                    index = listTillLine + 1;
                    visitArr(l.getChildren());
                }
                if (result !== null) {
                    return;
                }
            }
        };
        visitArr(this.rootList.getChildren());
        return result;
    }
    getContentLinesRangeOf(list) {
        let result = null;
        let line = this.start.line;
        const visitArr = (ll) => {
            for (const l of ll) {
                const listFromLine = line;
                const listTillLine = listFromLine + l.getLineCount() - 1;
                if (l === list) {
                    result = [listFromLine, listTillLine];
                }
                else {
                    line = listTillLine + 1;
                    visitArr(l.getChildren());
                }
                if (result !== null) {
                    return;
                }
            }
        };
        visitArr(this.rootList.getChildren());
        return result;
    }
    getChildren() {
        return this.rootList.getChildren();
    }
    print() {
        let res = "";
        for (const child of this.rootList.getChildren()) {
            res += child.print();
        }
        return res.replace(/\n$/, "");
    }
    clone() {
        const clone = new Root({ ...this.start }, { ...this.end }, this.getSelections(), this.orderedListRenumbering);
        clone.rootList = this.rootList.clone(clone);
        return clone;
    }
}

class DeleteTillPreviousLineContentEnd {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        const list = root.getListUnderCursor();
        const cursor = root.getCursor();
        const lines = list.getLinesInfo();
        const lineNo = lines.findIndex((l) => cursor.ch === l.from.ch && cursor.line === l.from.line);
        if (lineNo === 0) {
            this.mergeWithPreviousItem(root, cursor, list);
        }
        else if (lineNo > 0) {
            this.mergeNotes(root, cursor, list, lines, lineNo);
        }
    }
    mergeNotes(root, cursor, list, lines, lineNo) {
        this.stopPropagation = true;
        this.updated = true;
        const prevLineNo = lineNo - 1;
        root.replaceCursor({
            line: cursor.line - 1,
            ch: lines[prevLineNo].text.length + lines[prevLineNo].from.ch,
        });
        lines[prevLineNo].text += lines[lineNo].text;
        lines.splice(lineNo, 1);
        list.replaceLines(lines.map((l) => l.text));
    }
    mergeWithPreviousItem(root, cursor, list) {
        if (root.getChildren()[0] === list && list.isEmpty()) {
            return;
        }
        this.stopPropagation = true;
        const prev = root.getListUnderLine(cursor.line - 1);
        if (!prev) {
            return;
        }
        const bothAreEmpty = prev.isEmpty() && list.isEmpty();
        const prevIsEmptyAndSameLevel = prev.isEmpty() && !list.isEmpty() && prev.getLevel() === list.getLevel();
        const listIsEmptyAndPrevIsParent = list.isEmpty() && prev.getLevel() === list.getLevel() - 1;
        if (bothAreEmpty || prevIsEmptyAndSameLevel || listIsEmptyAndPrevIsParent) {
            this.updated = true;
            const parent = list.getParent();
            const prevEnd = prev.getLastLineContentEnd();
            if (!prev.getNotesIndent() && list.getNotesIndent()) {
                prev.setNotesIndent(prev.getFirstLineIndent() +
                    list.getNotesIndent().slice(list.getFirstLineIndent().length));
            }
            const oldLines = prev.getLines();
            const newLines = list.getLines();
            oldLines[oldLines.length - 1] += newLines[0];
            const resultLines = oldLines.concat(newLines.slice(1));
            prev.replaceLines(resultLines);
            parent.removeChild(list);
            for (const c of list.getChildren()) {
                list.removeChild(c);
                prev.addAfterAll(c);
            }
            root.replaceCursor(prevEnd);
            recalculateNumericBullets(root);
        }
    }
}

class BackspaceBehaviourOverride {
    constructor(plugin, settings, imeDetector, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.imeDetector = imeDetector;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return (this.settings.keepCursorWithinContent !== "never" &&
                !this.imeDetector.isOpened());
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new DeleteTillPreviousLineContentEnd(root), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(view.keymap.of([
            {
                key: "Backspace",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ]));
    }
    async unload() { }
}

const BETTER_LISTS_BODY_CLASS = "outliner-plugin-better-lists";
class BetterListsStyles {
    constructor(settings, obsidianSettings) {
        this.settings = settings;
        this.obsidianSettings = obsidianSettings;
        this.updateBodyClass = () => {
            const shouldExists = this.obsidianSettings.isDefaultThemeEnabled() &&
                this.settings.betterListsStyles;
            const exists = document.body.classList.contains(BETTER_LISTS_BODY_CLASS);
            if (shouldExists && !exists) {
                document.body.classList.add(BETTER_LISTS_BODY_CLASS);
            }
            if (!shouldExists && exists) {
                document.body.classList.remove(BETTER_LISTS_BODY_CLASS);
            }
        };
    }
    async load() {
        this.updateBodyClass();
        this.updateBodyClassInterval = window.setInterval(() => {
            this.updateBodyClass();
        }, 1000);
    }
    async unload() {
        window.clearInterval(this.updateBodyClassInterval);
        document.body.classList.remove(BETTER_LISTS_BODY_CLASS);
    }
}

class SelectAllContent {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        this.stopPropagation = false;
        this.updated = false;
        const { root } = this;
        if (!root.hasSingleSelection()) {
            return false;
        }
        const { anchor, head } = root.getSelection();
        const from = minPos(anchor, head);
        const to = maxPos(anchor, head);
        const [rootStart, rootEnd] = root.getContentRange();
        if (cmpPos(from, rootStart) < 0 || cmpPos(to, rootEnd) > 0) {
            return false;
        }
        let list = root.getListUnderLine(from.line);
        if (!list) {
            return false;
        }
        const ranges = [
            [
                list.getFirstLineContentStartAfterCheckbox(),
                list.getLastLineContentEnd(),
            ],
        ];
        // Ancestors also cover selections spanning several items. The synthetic
        // root has no List coordinates; its range comes from Root instead.
        while (list && list !== root.getRootList()) {
            ranges.push([
                list.getFirstLineContentStartAfterCheckbox(),
                list.getContentEndIncludingChildren(),
            ]);
            list = list.getParent();
        }
        ranges.push([rootStart, rootEnd]);
        // Skip equal or non-containing ranges, including those that would discard
        // an already selected bullet, indentation or checkbox.
        const nextRange = ranges.find(([start, end]) => cmpPos(start, from) <= 0 &&
            cmpPos(to, end) <= 0 &&
            (cmpPos(start, from) < 0 || cmpPos(to, end) < 0));
        if (!nextRange) {
            return false;
        }
        root.replaceSelections([{ anchor: nextRange[0], head: nextRange[1] }]);
        this.stopPropagation = true;
        this.updated = true;
        return true;
    }
}

class CtrlAAndCmdABehaviourOverride {
    constructor(plugin, settings, imeDetector, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.imeDetector = imeDetector;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return (this.settings.overrideSelectAllBehaviour && !this.imeDetector.isOpened());
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new SelectAllContent(root), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(view.keymap.of([
            {
                key: "c-a",
                mac: "m-a",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ]));
    }
    async unload() { }
}

class DeleteTillNextLineContentStart {
    constructor(root) {
        this.root = root;
        this.deleteTillPreviousLineContentEnd =
            new DeleteTillPreviousLineContentEnd(root);
    }
    shouldStopPropagation() {
        return this.deleteTillPreviousLineContentEnd.shouldStopPropagation();
    }
    shouldUpdate() {
        return this.deleteTillPreviousLineContentEnd.shouldUpdate();
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        const list = root.getListUnderCursor();
        const cursor = root.getCursor();
        const lines = list.getLinesInfo();
        const lineNo = lines.findIndex((l) => cursor.ch === l.to.ch && cursor.line === l.to.line);
        if (lineNo === lines.length - 1) {
            const nextLine = lines[lineNo].to.line + 1;
            const nextList = root.getListUnderLine(nextLine);
            if (!nextList) {
                return;
            }
            root.replaceCursor(nextList.getFirstLineContentStart());
            this.deleteTillPreviousLineContentEnd.perform();
        }
        else if (lineNo >= 0) {
            root.replaceCursor(lines[lineNo + 1].from);
            this.deleteTillPreviousLineContentEnd.perform();
        }
    }
}

class DeleteBehaviourOverride {
    constructor(plugin, settings, imeDetector, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.imeDetector = imeDetector;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return (this.settings.keepCursorWithinContent !== "never" &&
                !this.imeDetector.isOpened());
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new DeleteTillNextLineContentStart(root), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(view.keymap.of([
            {
                key: "Delete",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ]));
    }
    async unload() { }
}

class MoveListToDifferentPosition {
    constructor(root, listToMove, placeToMove, whereToMove, defaultIndentChars) {
        this.root = root;
        this.listToMove = listToMove;
        this.placeToMove = placeToMove;
        this.whereToMove = whereToMove;
        this.defaultIndentChars = defaultIndentChars;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        if (this.listToMove === this.placeToMove) {
            return;
        }
        this.stopPropagation = true;
        this.updated = true;
        const cursorAnchor = this.calculateCursorAnchor();
        this.moveList();
        this.changeIndent();
        this.restoreCursor(cursorAnchor);
        recalculateNumericBullets(this.root);
    }
    calculateCursorAnchor() {
        const cursorLine = this.root.getCursor().line;
        const lines = [
            this.listToMove.getFirstLineContentStart().line,
            this.listToMove.getLastLineContentEnd().line,
            this.placeToMove.getFirstLineContentStart().line,
            this.placeToMove.getLastLineContentEnd().line,
        ];
        const listStartLine = Math.min(...lines);
        const listEndLine = Math.max(...lines);
        if (cursorLine < listStartLine || cursorLine > listEndLine) {
            return null;
        }
        const cursor = this.root.getCursor();
        const cursorList = this.root.getListUnderLine(cursor.line);
        const cursorListStart = cursorList.getFirstLineContentStart();
        const lineDiff = cursor.line - cursorListStart.line;
        const chDiff = cursor.ch - cursorListStart.ch;
        return { cursorList, lineDiff, chDiff };
    }
    moveList() {
        this.listToMove.getParent().removeChild(this.listToMove);
        switch (this.whereToMove) {
            case "before":
                this.placeToMove
                    .getParent()
                    .addBefore(this.placeToMove, this.listToMove);
                break;
            case "after":
                this.placeToMove
                    .getParent()
                    .addAfter(this.placeToMove, this.listToMove);
                break;
            case "inside":
                this.placeToMove.addBeforeAll(this.listToMove);
                break;
        }
    }
    changeIndent() {
        const oldIndent = this.listToMove.getFirstLineIndent();
        const newIndent = this.whereToMove === "inside"
            ? this.placeToMove.getFirstLineIndent() + this.defaultIndentChars
            : this.placeToMove.getFirstLineIndent();
        this.listToMove.unindentContent(0, oldIndent.length);
        this.listToMove.indentContent(0, newIndent);
    }
    restoreCursor(cursorAnchor) {
        if (cursorAnchor) {
            const cursorListStart = cursorAnchor.cursorList.getFirstLineContentStart();
            this.root.replaceCursor({
                line: cursorListStart.line + cursorAnchor.lineDiff,
                ch: cursorListStart.ch + cursorAnchor.chDiff,
            });
        }
        else {
            // When you move a list, the screen scrolls to the cursor.
            // It is better to move the cursor into the viewport than let the screen scroll.
            this.root.replaceCursor(this.listToMove.getLastLineContentEnd());
        }
    }
}

const BODY_CLASS = "outliner-plugin-dnd";
class DragAndDrop {
    constructor(plugin, settings, obisidian, parser, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.obisidian = obisidian;
        this.parser = parser;
        this.operationPerformer = operationPerformer;
        this.contextsByDocument = new Map();
        this.preStart = null;
        this.state = null;
        // Escape cancels the move, but the gesture's release must still not click
        // its handle. Only arm click suppression once that same document gets mouseup.
        this.clickGesture = null;
        this.handleSettingsChange = () => {
            try {
                if (!this.settings.dragAndDrop) {
                    this.cancelDragging();
                }
            }
            finally {
                for (const context of this.contextsByDocument.values()) {
                    this.updateBodyClass(context);
                }
            }
        };
        this.handleMouseDown = (e) => {
            // A new gesture must never overwrite another document's drag owner.
            this.cancelDragging();
            if (!isFeatureSupported() ||
                !this.settings.dragAndDrop ||
                e.button !== 0 ||
                !isClickOnBullet(e)) {
                return;
            }
            const view = getEditorViewFromHTMLElement(e.target);
            if (!view) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            const context = this.getContextByView(view);
            if (!context) {
                return;
            }
            this.preStart = {
                x: e.clientX,
                y: e.clientY,
                view,
                document: context.document,
            };
        };
        this.handleMouseMove = (e) => {
            const eventDocument = getEventDocument(e);
            if ((e.buttons & 1) === 0) {
                this.cancelDragging();
                return;
            }
            if (this.preStart && eventDocument === this.preStart.document) {
                this.startDragging();
            }
            if (this.state && eventDocument === this.state.context.document) {
                this.detectAndDrawDropZone(e.clientX, e.clientY);
            }
        };
        this.handleMouseUp = (e) => {
            var _a;
            this.preStart = null;
            const gesture = this.clickGesture;
            if (e.button === 0 && (gesture === null || gesture === void 0 ? void 0 : gesture.document) === getEventDocument(e)) {
                gesture.released = true;
                // Native click is dispatched with mouseup, before the next timer task.
                // If there is no click, don't leave suppression armed for later input.
                gesture.timeout = (_a = gesture.document.defaultView) === null || _a === void 0 ? void 0 : _a.setTimeout(() => {
                    if (this.clickGesture === gesture) {
                        this.clearClickGesture();
                    }
                }, 0);
            }
            else {
                this.clearClickGesture();
            }
            if (this.state && getEventDocument(e) === this.state.context.document) {
                this.stopDragging();
            }
            else {
                // Releasing in another window cancels; it is not a cross-window drop.
                // An Escape-cancelled gesture still needs its matching click suppressed.
                this.cancelDragging(true);
            }
        };
        this.handleClick = (e) => {
            var _a;
            if (!((_a = this.clickGesture) === null || _a === void 0 ? void 0 : _a.released) ||
                this.clickGesture.document !== getEventDocument(e) ||
                !e.isTrusted ||
                e.button !== 0 ||
                e.detail === 0) {
                return;
            }
            this.clearClickGesture();
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        this.handleKeyDown = (e) => {
            if (e.code === "Escape") {
                this.cancelDragging(true);
            }
        };
        this.handleWindowBlur = (e) => {
            var _a, _b, _c;
            const owner = ((_a = this.state) === null || _a === void 0 ? void 0 : _a.context.document) ||
                ((_b = this.preStart) === null || _b === void 0 ? void 0 : _b.document) ||
                ((_c = this.clickGesture) === null || _c === void 0 ? void 0 : _c.document);
            if ((owner === null || owner === void 0 ? void 0 : owner.defaultView) === e.currentTarget) {
                this.cancelDragging();
            }
        };
    }
    async load() {
        this.plugin.registerEditorExtension([
            draggingLinesStateField,
            droppingLinesStateField,
        ]);
        this.plugin.registerEvent(this.plugin.app.workspace.on("window-open", (workspaceWindow, window) => {
            this.registerDocument(workspaceWindow.doc || window.document);
        }));
        this.plugin.registerEvent(this.plugin.app.workspace.on("window-close", (workspaceWindow, window) => {
            this.unregisterDocument(workspaceWindow.doc || window.document);
        }));
        this.registerExistingDocuments();
        this.enableFeatureToggle();
    }
    async unload() {
        try {
            this.cancelDragging();
        }
        finally {
            for (const doc of Array.from(this.contextsByDocument.keys())) {
                this.unregisterDocument(doc);
            }
            this.disableFeatureToggle();
        }
    }
    enableFeatureToggle() {
        this.settings.onChange(this.handleSettingsChange);
        this.handleSettingsChange();
    }
    disableFeatureToggle() {
        this.settings.removeCallback(this.handleSettingsChange);
    }
    registerExistingDocuments() {
        const docs = new Set();
        docs.add(this.plugin.app.workspace.containerEl.ownerDocument);
        this.plugin.app.workspace.iterateAllLeaves((leaf) => {
            docs.add(leaf.getContainer().doc);
        });
        for (const doc of docs) {
            this.registerDocument(doc);
        }
    }
    registerDocument(doc) {
        var _a;
        if (!doc || this.contextsByDocument.has(doc) || !doc.body) {
            return;
        }
        const dropZone = doc.body.createDiv({ cls: "outliner-plugin-drop-zone" });
        dropZone.hide();
        const dropZonePadding = dropZone.createDiv({
            cls: "outliner-plugin-drop-zone-padding",
        });
        const context = {
            document: doc,
            dropZone,
            dropZonePadding,
        };
        this.contextsByDocument.set(doc, context);
        // Obsidian may copy body classes when creating a new window.
        doc.body.classList.remove("outliner-plugin-dragging");
        this.updateBodyClass(context);
        doc.addEventListener("mousedown", this.handleMouseDown, {
            capture: true,
        });
        doc.addEventListener("click", this.handleClick, { capture: true });
        doc.addEventListener("mousemove", this.handleMouseMove);
        doc.addEventListener("mouseup", this.handleMouseUp, { capture: true });
        doc.addEventListener("keydown", this.handleKeyDown);
        (_a = doc.defaultView) === null || _a === void 0 ? void 0 : _a.addEventListener("blur", this.handleWindowBlur);
    }
    unregisterDocument(doc) {
        var _a, _b, _c, _d;
        if (!doc) {
            return;
        }
        const context = this.contextsByDocument.get(doc);
        if (!context) {
            return;
        }
        try {
            if (((_a = this.preStart) === null || _a === void 0 ? void 0 : _a.document) === doc ||
                ((_b = this.state) === null || _b === void 0 ? void 0 : _b.context.document) === doc ||
                ((_c = this.clickGesture) === null || _c === void 0 ? void 0 : _c.document) === doc) {
                this.cancelDragging();
            }
        }
        finally {
            doc.removeEventListener("mousedown", this.handleMouseDown, {
                capture: true,
            });
            doc.removeEventListener("click", this.handleClick, { capture: true });
            doc.removeEventListener("mousemove", this.handleMouseMove);
            doc.removeEventListener("mouseup", this.handleMouseUp, { capture: true });
            doc.removeEventListener("keydown", this.handleKeyDown);
            (_d = doc.defaultView) === null || _d === void 0 ? void 0 : _d.removeEventListener("blur", this.handleWindowBlur);
            doc.body.classList.remove(BODY_CLASS);
            doc.body.classList.remove("outliner-plugin-dragging");
            context.dropZone.remove();
            this.contextsByDocument.delete(doc);
        }
    }
    getContextByView(view) {
        return this.contextsByDocument.get(view.dom.ownerDocument);
    }
    updateBodyClass(context) {
        if (!isFeatureSupported()) {
            context.document.body.classList.remove(BODY_CLASS);
            return;
        }
        if (this.settings.dragAndDrop) {
            context.document.body.classList.add(BODY_CLASS);
        }
        else {
            context.document.body.classList.remove(BODY_CLASS);
        }
    }
    startDragging() {
        const { x, y, view } = this.preStart;
        this.preStart = null;
        const editor = getEditorFromState(view.state);
        if (!editor) {
            return;
        }
        const dropContext = this.getContextByView(view);
        if (!dropContext) {
            return;
        }
        const posOffset = view.posAtCoords({ x, y });
        if (posOffset === null) {
            return;
        }
        const pos = editor.offsetToPos(posOffset);
        const root = this.parser.parse(editor, pos);
        if (!root) {
            new obsidian.Notice("Outliner cannot drag this list structure. Check indented text or code blocks, or move the item with cut and paste.", 5000);
            return;
        }
        const list = root.getListUnderLine(pos.line);
        if (!list) {
            return;
        }
        const state = new DragAndDropState(dropContext, view, editor, root, list);
        if (!state.hasDropVariants()) {
            return;
        }
        this.state = state;
        this.clickGesture = { document: dropContext.document, released: false };
        this.highlightDraggingLines();
    }
    detectAndDrawDropZone(x, y) {
        this.state.calculateNearestDropVariant(x, y);
        this.drawDropZone();
    }
    clearClickGesture() {
        var _a, _b;
        if (((_a = this.clickGesture) === null || _a === void 0 ? void 0 : _a.timeout) !== undefined) {
            (_b = this.clickGesture.document.defaultView) === null || _b === void 0 ? void 0 : _b.clearTimeout(this.clickGesture.timeout);
        }
        this.clickGesture = null;
    }
    cancelDragging(preserveClickGesture = false) {
        if (!preserveClickGesture) {
            this.clearClickGesture();
        }
        this.stopDragging(false);
    }
    stopDragging(applyChanges = true) {
        const state = this.state;
        this.preStart = null;
        this.state = null;
        if (!state) {
            return;
        }
        // Release ownership and DOM even if dispatch fails on a closing editor.
        state.context.document.body.classList.remove("outliner-plugin-dragging");
        state.context.dropZone.hide();
        state.view.dispatch({ effects: [dndEnded.of()] });
        if (applyChanges) {
            this.applyChanges(state);
        }
    }
    applyChanges(state) {
        const { dropVariant, editor, root, list } = state;
        if (!dropVariant) {
            return;
        }
        const newRoot = this.parser.parse(editor, root.getContentStart());
        if (!newRoot || !isSameRoots(root, newRoot)) {
            new obsidian.Notice(`The item cannot be moved. The page content changed during the move.`, 5000);
            return;
        }
        this.operationPerformer.applyOperation(root, new MoveListToDifferentPosition(root, list, dropVariant.placeToMove, dropVariant.whereToMove, this.obisidian.getDefaultIndentChars()), editor);
    }
    highlightDraggingLines() {
        const { state } = this;
        const { list, editor, view } = state;
        const lines = [];
        const fromLine = list.getFirstLineContentStart().line;
        const tillLine = list.getContentEndIncludingChildren().line;
        for (let i = fromLine; i <= tillLine; i++) {
            lines.push(editor.posToOffset({ line: i, ch: 0 }));
        }
        view.dispatch({
            effects: [dndStarted.of(lines)],
        });
        state.context.document.body.classList.add("outliner-plugin-dragging");
    }
    drawDropZone() {
        const { state } = this;
        const { view, editor, dropVariant } = state;
        const { dropZone, dropZonePadding, document } = state.context;
        const newParent = dropVariant.whereToMove === "inside"
            ? dropVariant.placeToMove
            : dropVariant.placeToMove.getParent();
        const newParentIsRootList = !newParent.getParent();
        {
            const width = Math.round(view.contentDOM.offsetWidth -
                (dropVariant.left - this.state.leftPadding));
            dropZone.show();
            dropZone.setCssStyles({
                top: dropVariant.top + "px",
                left: dropVariant.left + "px",
                width: width + "px",
            });
        }
        {
            const level = newParent.getLevel();
            const indentWidth = this.state.tabWidth;
            const width = indentWidth * level;
            const dashPadding = 3;
            const dashWidth = indentWidth - dashPadding;
            const color = getComputedStyle(document.body).getPropertyValue("--color-accent");
            dropZonePadding.setCssStyles({
                width: `${width}px`,
                marginLeft: `-${width}px`,
                backgroundImage: `url('data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%20${width}%204%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cline%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%22${width}%22%20y2%3D%220%22%20stroke%3D%22${color}%22%20stroke-width%3D%228%22%20stroke-dasharray%3D%22${dashWidth}%20${dashPadding}%22%2F%3E%3C%2Fsvg%3E')`,
            });
        }
        this.state.view.dispatch({
            effects: [
                dndMoved.of(newParentIsRootList
                    ? null
                    : editor.posToOffset({
                        line: newParent.getFirstLineContentStart().line,
                        ch: 0,
                    })),
            ],
        });
    }
}
class DragAndDropState {
    constructor(context, view, editor, root, list) {
        this.context = context;
        this.view = view;
        this.editor = editor;
        this.root = root;
        this.list = list;
        this.dropVariants = new Map();
        this.dropVariant = null;
        this.leftPadding = 0;
        this.tabWidth = 0;
        this.collectDropVariants();
        this.calculateLeftPadding();
        this.calculateTabWidth();
    }
    getDropVariants() {
        return Array.from(this.dropVariants.values());
    }
    hasDropVariants() {
        return this.dropVariants.size > 0;
    }
    calculateNearestDropVariant(x, y) {
        const { view, editor } = this;
        const dropVariants = this.getDropVariants();
        const possibleDropVariants = [];
        for (const v of dropVariants) {
            const { placeToMove } = v;
            const positionAfterList = v.whereToMove === "after" || v.whereToMove === "inside";
            const line = positionAfterList
                ? placeToMove.getContentEndIncludingChildren().line
                : placeToMove.getFirstLineContentStart().line;
            const linePos = editor.posToOffset({
                line,
                ch: 0,
            });
            const coords = view.coordsAtPos(linePos, -1);
            if (!coords) {
                continue;
            }
            v.left = this.leftPadding + (v.level - 1) * this.tabWidth;
            v.top = coords.top;
            if (positionAfterList) {
                v.top += view.lineBlockAt(linePos).height;
            }
            // Better vertical alignment
            v.top -= 8;
            possibleDropVariants.push(v);
        }
        const nearestLineTop = possibleDropVariants
            .sort((a, b) => Math.abs(y - a.top) - Math.abs(y - b.top))
            .first().top;
        const variansOnNearestLine = possibleDropVariants.filter((v) => Math.abs(v.top - nearestLineTop) <= 4);
        this.dropVariant = variansOnNearestLine
            .sort((a, b) => Math.abs(x - a.left) - Math.abs(x - b.left))
            .first();
    }
    addDropVariant(v) {
        this.dropVariants.set(`${v.line} ${v.level}`, v);
    }
    collectDropVariants() {
        const visit = (lists) => {
            for (const placeToMove of lists) {
                const lineBefore = placeToMove.getFirstLineContentStart().line;
                const lineAfter = placeToMove.getContentEndIncludingChildren().line + 1;
                const level = placeToMove.getLevel();
                this.addDropVariant({
                    line: lineBefore,
                    level,
                    left: 0,
                    top: 0,
                    placeToMove,
                    whereToMove: "before",
                });
                this.addDropVariant({
                    line: lineAfter,
                    level,
                    left: 0,
                    top: 0,
                    placeToMove,
                    whereToMove: "after",
                });
                if (placeToMove === this.list) {
                    continue;
                }
                if (placeToMove.isEmpty()) {
                    this.addDropVariant({
                        line: lineAfter,
                        level: level + 1,
                        left: 0,
                        top: 0,
                        placeToMove,
                        whereToMove: "inside",
                    });
                }
                else {
                    visit(placeToMove.getChildren());
                }
            }
        };
        visit(this.root.getChildren());
    }
    calculateLeftPadding() {
        const cmLine = this.view.dom.querySelector("div.cm-line");
        this.leftPadding = cmLine.getBoundingClientRect().left;
    }
    calculateTabWidth() {
        const { view } = this;
        const indentDom = view.dom.querySelector(".cm-indent");
        if (indentDom) {
            this.tabWidth = indentDom.offsetWidth;
            return;
        }
        const singleIndent = language.indentString(view.state, language.getIndentUnit(view.state));
        for (let i = 1; i <= view.state.doc.lines; i++) {
            const line = view.state.doc.line(i);
            if (line.text.startsWith(singleIndent)) {
                const a = view.coordsAtPos(line.from, -1);
                if (!a) {
                    continue;
                }
                const b = view.coordsAtPos(line.from + singleIndent.length, -1);
                if (!b) {
                    continue;
                }
                this.tabWidth = b.left - a.left;
                return;
            }
        }
        this.tabWidth = view.defaultCharacterWidth * language.getIndentUnit(view.state);
    }
}
const dndStarted = state.StateEffect.define({
    map: (lines, change) => lines.map((l) => change.mapPos(l)),
});
const dndMoved = state.StateEffect.define({
    map: (line, change) => (line !== null ? change.mapPos(line) : line),
});
const dndEnded = state.StateEffect.define();
const draggingLineDecoration = view.Decoration.line({
    class: "outliner-plugin-dragging-line",
});
const droppingLineDecoration = view.Decoration.line({
    class: "outliner-plugin-dropping-line",
});
const draggingLinesStateField = state.StateField.define({
    create: () => view.Decoration.none,
    update: (dndState, tr) => {
        dndState = dndState.map(tr.changes);
        for (const e of tr.effects) {
            if (e.is(dndStarted)) {
                dndState = dndState.update({
                    add: e.value.map((l) => draggingLineDecoration.range(l, l)),
                });
            }
            if (e.is(dndEnded)) {
                dndState = view.Decoration.none;
            }
        }
        return dndState;
    },
    provide: (f) => view.EditorView.decorations.from(f),
});
const droppingLinesStateField = state.StateField.define({
    create: () => view.Decoration.none,
    update: (dndDroppingState, tr) => {
        dndDroppingState = dndDroppingState.map(tr.changes);
        for (const e of tr.effects) {
            if (e.is(dndMoved)) {
                dndDroppingState =
                    e.value === null
                        ? view.Decoration.none
                        : view.Decoration.set(droppingLineDecoration.range(e.value, e.value));
            }
            if (e.is(dndEnded)) {
                dndDroppingState = view.Decoration.none;
            }
        }
        return dndDroppingState;
    },
    provide: (f) => view.EditorView.decorations.from(f),
});
function getEditorViewFromHTMLElement(e) {
    while (e && !e.classList.contains("cm-editor")) {
        e = e.parentElement;
    }
    if (!e) {
        return null;
    }
    return view.EditorView.findFromDOM(e);
}
function isClickOnBullet(e) {
    let el = e.target;
    let onHandle = false;
    while (el) {
        // Native folding is a separate action, including its SVG children.
        if (el.classList.contains("cm-fold-indicator")) {
            return false;
        }
        if (el.classList.contains("cm-formatting-list") ||
            el.classList.contains("task-list-item-checkbox") ||
            el.hasAttribute("data-outliner-drag-handle")) {
            onHandle = true;
        }
        el = el.parentElement;
    }
    return onHandle;
}
function getEventDocument(e) {
    const target = e.target;
    if (!target || typeof target !== "object") {
        return null;
    }
    const maybeNode = target;
    if (maybeNode.nodeType === 9) {
        return target;
    }
    if ("ownerDocument" in maybeNode) {
        return maybeNode.ownerDocument || null;
    }
    return null;
}
function isSameRoots(a, b) {
    const [aStart, aEnd] = a.getContentRange();
    const [bStart, bEnd] = b.getContentRange();
    if (cmpPos(aStart, bStart) !== 0 || cmpPos(aEnd, bEnd) !== 0) {
        return false;
    }
    return a.print() === b.print();
}
function isFeatureSupported() {
    return obsidian.Platform.isDesktop;
}

class ExpandSelectionToFullItems {
    constructor(root) {
        this.root = root;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.updated;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        this.updated = false;
        const { root } = this;
        if (!root.hasSingleSelection()) {
            return;
        }
        const { anchor, head } = root.getSelection();
        const from = minPos(anchor, head);
        const to = maxPos(anchor, head);
        const [rootStart, rootEnd] = root.getContentRange();
        if (cmpPos(from, rootStart) < 0 || cmpPos(to, rootEnd) > 0) {
            return;
        }
        // Selection ranges are half-open: column zero does not select that item.
        const lastSelectedLine = to.ch === 0 ? to.line - 1 : to.line;
        if (lastSelectedLine <= from.line) {
            return;
        }
        const first = root.getListUnderLine(from.line);
        const last = root.getListUnderLine(lastSelectedLine);
        if (!first || !last || first === last) {
            return;
        }
        const expandedStart = minPos(from, first.getFirstLineContentStartAfterCheckbox());
        let expandedEnd = maxPos(to, first.getContentEndIncludingChildren());
        // Any intervening item whose subtree extends past the last selected item
        // must be its ancestor. Include it only if its own content was touched.
        for (let item = last; item && item !== root.getRootList(); item = item.getParent()) {
            if (item.getLastLineContentEnd().line < from.line) {
                break;
            }
            expandedEnd = maxPos(expandedEnd, item.getContentEndIncludingChildren());
        }
        if (cmpPos(from, expandedStart) === 0 && cmpPos(to, expandedEnd) === 0) {
            return;
        }
        const forward = cmpPos(anchor, head) <= 0;
        root.replaceSelections([
            forward
                ? { anchor: expandedStart, head: expandedEnd }
                : { anchor: expandedEnd, head: expandedStart },
        ]);
        this.updated = true;
    }
}

class KeepCursorOutsideFoldedLines {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        const cursor = root.getCursor();
        const list = root.getListUnderCursor();
        if (!list.isFolded()) {
            return;
        }
        const foldRoot = list.getTopFoldRoot();
        const firstLineEnd = foldRoot.getLinesInfo()[0].to;
        if (cursor.line > firstLineEnd.line) {
            this.updated = true;
            this.stopPropagation = true;
            root.replaceCursor(firstLineEnd);
        }
    }
}

class KeepCursorWithinListContent {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        const cursor = root.getCursor();
        const list = root.getListUnderCursor();
        const contentStart = list.getFirstLineContentStartAfterCheckbox();
        const linePrefix = contentStart.line === cursor.line
            ? contentStart.ch
            : list.getNotesIndent().length;
        if (cursor.ch < linePrefix) {
            this.updated = true;
            this.stopPropagation = true;
            root.replaceCursor({
                line: cursor.line,
                ch: linePrefix,
            });
        }
    }
}

class EditorSelectionsBehaviourOverride {
    constructor(plugin, settings, parser, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.parser = parser;
        this.operationPerformer = operationPerformer;
        this.movePastFold = (view) => {
            const { selection } = view.state;
            if (view.composing ||
                this.settings.keepCursorWithinContent === "never" ||
                selection.ranges.length !== 1 ||
                !selection.main.empty) {
                return false;
            }
            const editor = getEditorFromState(view.state);
            if (!editor) {
                return false;
            }
            const root = this.parser.parse(editor);
            const list = root === null || root === void 0 ? void 0 : root.getListUnderCursor();
            if (!(list === null || list === void 0 ? void 0 : list.isFoldRoot())) {
                return false;
            }
            // A wrapped folded line can make native Down stop at the hidden fold end.
            // Leave movement within visible visual rows (and out of the fold) native.
            const next = view.moveVertically(selection.main, true);
            const nextLine = editor.offsetToPos(next.head).line;
            const foldEndLine = list.getContentEndIncludingChildren().line;
            if (nextLine <= root.getCursor().line || nextLine > foldEndLine) {
                return false;
            }
            const afterFold = view.moveVertically(next, true);
            if (editor.offsetToPos(afterFold.head).line <= foldEndLine) {
                // There is no following visible row, for example at the document end.
                return false;
            }
            view.dispatch({
                selection: state.EditorSelection.create([afterFold]),
                scrollIntoView: true,
                userEvent: "select",
            });
            return true;
        };
        this.handleSelectionsChanges = (editor) => {
            const root = this.parser.parse(editor);
            if (!root) {
                return;
            }
            if (this.settings.expandSelection) {
                const { shouldStopPropagation } = this.operationPerformer.applyOperation(root, new ExpandSelectionToFullItems(root), editor);
                if (shouldStopPropagation) {
                    return;
                }
            }
            if (this.settings.keepCursorWithinContent === "never") {
                return;
            }
            {
                const { shouldStopPropagation } = this.operationPerformer.applyOperation(root, new KeepCursorOutsideFoldedLines(root), editor);
                if (shouldStopPropagation) {
                    return;
                }
            }
            this.operationPerformer.applyOperation(root, new KeepCursorWithinListContent(root), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(view.ViewPlugin.define((view) => {
            const win = view.dom.win;
            const pending = new Set();
            return {
                update: (update) => {
                    for (const tr of update.transactions) {
                        if (!tr.selection ||
                            (!this.settings.expandSelection &&
                                this.settings.keepCursorWithinContent === "never")) {
                            continue;
                        }
                        const editor = getEditorFromState(tr.startState);
                        const timeout = win.setTimeout(() => {
                            pending.delete(timeout);
                            this.handleSelectionsChanges(editor);
                        }, 0);
                        pending.add(timeout);
                    }
                },
                destroy: () => {
                    for (const timeout of pending) {
                        win.clearTimeout(timeout);
                    }
                    pending.clear();
                },
            };
        }));
        this.plugin.registerEditorExtension(state.Prec.highest(view.keymap.of([{ key: "ArrowDown", run: this.movePastFold }])));
    }
    async unload() { }
}

const checkboxRe = `\\[[^\\[\\]]\\][ \t]`;

function isEmptyLineOrEmptyCheckbox(line) {
    return line === "" || line === "[ ] ";
}

class CreateNewItem {
    constructor(root, defaultIndentChars, getZoomRange, after = true, shouldOutdentEmptyLines = true) {
        this.root = root;
        this.defaultIndentChars = defaultIndentChars;
        this.getZoomRange = getZoomRange;
        this.after = after;
        this.shouldOutdentEmptyLines = shouldOutdentEmptyLines;
        this.stopPropagation = false;
        this.updated = false;
        this.skippedInsideCodeblock = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    wasSkippedInsideCodeblock() {
        return this.skippedInsideCodeblock;
    }
    perform() {
        var _a, _b;
        const { root } = this;
        if (!root.hasSingleSelection()) {
            return;
        }
        const selection = root.getSelection();
        if (!selection || selection.anchor.line !== selection.head.line) {
            return;
        }
        const list = root.getListUnderCursor();
        const lines = list.getLinesInfo();
        // Only skip creation of new items for empty lines if outdenting is enabled
        // When outdenting is disabled, we want to create new items for empty lines
        if (lines.length === 1 &&
            isEmptyLineOrEmptyCheckbox(lines[0].text) &&
            this.shouldOutdentEmptyLines) {
            return;
        }
        const cursor = root.getCursor();
        const lineUnderCursor = lines.find((l) => l.from.line === cursor.line);
        if (cursor.ch < lineUnderCursor.from.ch) {
            return;
        }
        let { oldLines, newLines } = lines.reduce((acc, line) => {
            if (cursor.line > line.from.line) {
                acc.oldLines.push(line.text);
            }
            else if (cursor.line === line.from.line) {
                const left = line.text.slice(0, selection.from - line.from.ch);
                const right = line.text.slice(selection.to - line.from.ch);
                acc.oldLines.push(left);
                acc.newLines.push(right);
            }
            else if (cursor.line < line.from.line) {
                acc.newLines.push(line.text);
            }
            return acc;
        }, {
            oldLines: [],
            newLines: [],
        });
        const codeBlockBacticks = oldLines.join("\n").split("```").length - 1;
        const isInsideCodeblock = codeBlockBacticks > 0 && codeBlockBacticks % 2 !== 0;
        if (isInsideCodeblock) {
            this.skippedInsideCodeblock = true;
            return;
        }
        this.stopPropagation = true;
        this.updated = true;
        const zoomRange = this.getZoomRange.getZoomRange();
        const listIsZoomingRoot = Boolean(zoomRange &&
            list.getFirstLineContentStart().line >= zoomRange.from.line &&
            list.getLastLineContentEnd().line <= zoomRange.from.line);
        const hasChildren = !list.isEmpty();
        const childIsFolded = list.isFoldRoot();
        const endPos = list.getLastLineContentEnd();
        const endOfLine = cursor.line === endPos.line && cursor.ch === endPos.ch;
        const onChildLevel = this.after &&
            (listIsZoomingRoot || (hasChildren && !childIsFolded && endOfLine));
        const indent = onChildLevel
            ? hasChildren
                ? list.getChildren()[0].getFirstLineIndent()
                : list.getFirstLineIndent() + this.defaultIndentChars
            : list.getFirstLineIndent();
        const bullet = onChildLevel && hasChildren
            ? list.getChildren()[0].getBullet()
            : list.getBullet();
        const spaceAfterBullet = onChildLevel && hasChildren
            ? list.getChildren()[0].getSpaceAfterBullet()
            : list.getSpaceAfterBullet();
        const checkbox = (_b = (_a = new RegExp(`^${checkboxRe}`).exec(lines[0].text)) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : "";
        const atContentStart = oldLines[0] === checkbox;
        const afterCheckboxWhitespace = checkbox.length > 0 &&
            oldLines[0].startsWith(checkbox) &&
            /^[ \t]*$/.test(oldLines[0].slice(checkbox.length));
        const insertBefore = this.after &&
            (!zoomRange || lines[0].from.line !== zoomRange.from.line) &&
            !onChildLevel &&
            selection.from === selection.to &&
            cursor.line === lines[0].from.line &&
            (atContentStart || afterCheckboxWhitespace) &&
            newLines.some((line) => line.length > 0);
        // Before any task text, insert above the untouched item, preserving its
        // checkbox, spacing, notes, children and folding state instead of splitting.
        if (insertBefore) {
            oldLines = lines.map((line) => line.text);
            newLines = [""];
        }
        const prefix = new RegExp(`^${checkboxRe}`).test(oldLines[0]) ? "[ ] " : "";
        const newList = new List(list.getRoot(), indent, bullet, prefix, spaceAfterBullet, prefix + newLines.shift(), false);
        if (newLines.length > 0) {
            newList.setNotesIndent(list.getNotesIndent());
            for (const line of newLines) {
                newList.addLine(line);
            }
        }
        if (onChildLevel) {
            list.addBeforeAll(newList);
        }
        else {
            if (this.after && !insertBefore && (!childIsFolded || !endOfLine)) {
                const children = list.getChildren();
                for (const child of children) {
                    list.removeChild(child);
                    newList.addAfterAll(child);
                }
            }
            if (this.after && !insertBefore) {
                list.getParent().addAfter(list, newList);
            }
            else {
                list.getParent().addBefore(list, newList);
            }
        }
        list.replaceLines(oldLines);
        if (/^\d+\./.test(newList.getBullet())) {
            if (onChildLevel && !hasChildren) {
                newList.replateBullet("1.");
            }
            else if (root.getOrderedListRenumbering() === "disabled") {
                const prev = newList.getParent().getPrevSiblingOf(newList);
                const prevNumber = prev && /^(\d+)\./.exec(prev.getBullet());
                if (prevNumber) {
                    newList.replateBullet(`${parseInt(prevNumber[1], 10) + 1}.`);
                }
            }
        }
        // Extra spaces/tabs count as content characters: only offset zero keeps
        // typing above; an offset cursor stays at its original position below.
        const keepCursorOnOriginal = insertBefore && !atContentStart;
        const cursorStart = (keepCursorOnOriginal ? list : newList).getFirstLineContentStart();
        root.replaceCursor({
            line: cursorStart.line,
            ch: cursorStart.ch +
                (keepCursorOnOriginal
                    ? selection.from - lines[0].from.ch
                    : prefix.length),
        });
        recalculateNumericBullets(root);
    }
}

class OutdentList {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        this.stopPropagation = true;
        const list = root.getListUnderCursor();
        const parent = list.getParent();
        const grandParent = parent.getParent();
        if (!grandParent) {
            return;
        }
        this.updated = true;
        const listStartLineBefore = root.getContentLinesRangeOf(list)[0];
        const indentRmFrom = parent.getFirstLineIndent().length;
        const indentRmTill = list.getFirstLineIndent().length;
        parent.removeChild(list);
        grandParent.addAfter(parent, list);
        list.unindentContent(indentRmFrom, indentRmTill);
        const listStartLineAfter = root.getContentLinesRangeOf(list)[0];
        const lineDiff = listStartLineAfter - listStartLineBefore;
        const chDiff = indentRmTill - indentRmFrom;
        const cursor = root.getCursor();
        root.replaceCursor({
            line: cursor.line + lineDiff,
            ch: cursor.ch - chDiff,
        });
        recalculateNumericBullets(root);
    }
}

class OutdentListIfItsEmpty {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
        this.outdentList = new OutdentList(root);
    }
    shouldStopPropagation() {
        return this.stopPropagation || this.outdentList.shouldStopPropagation();
    }
    shouldUpdate() {
        return this.updated || this.outdentList.shouldUpdate();
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        const list = root.getListUnderCursor();
        const lines = list.getLines();
        if (lines.length > 1 || !isEmptyLineOrEmptyCheckbox(lines[0])) {
            return;
        }
        if (list.getLevel() === 1) {
            this.deleteListIfItIsTheLastAndHasNoChildren(list);
            return;
        }
        this.outdentList.perform();
    }
    deleteListIfItIsTheLastAndHasNoChildren(list) {
        const { root } = this;
        const parent = list.getParent();
        const siblings = parent.getChildren();
        const cursor = root.getCursor();
        if (!list.isEmpty() ||
            siblings[siblings.length - 1] !== list ||
            cursor.ch !== list.getLastLineContentEnd().ch) {
            return;
        }
        this.stopPropagation = true;
        this.updated = true;
        parent.removeChild(list);
        // Closing the list leaves an empty line behind. Root.print() strips
        // a single trailing newline, so an empty list item is needed to
        // represent that remaining empty line in the model.
        parent.addAfterAll(new List(root, "", "", "", "", "", false));
        root.replaceCursor({ line: cursor.line, ch: 0 });
    }
}

class EnterBehaviourOverride {
    constructor(plugin, settings, imeDetector, obsidianSettings, parser, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.imeDetector = imeDetector;
        this.obsidianSettings = obsidianSettings;
        this.parser = parser;
        this.operationPerformer = operationPerformer;
        this.check = (editor) => {
            return (Boolean(editor) &&
                this.settings.overrideEnterBehaviour &&
                !this.imeDetector.isOpened() &&
                !editor.isImageEmbedSelected());
        };
        this.run = (editor) => {
            const root = this.parser.parse(editor);
            if (!root) {
                return {
                    shouldUpdate: false,
                    shouldStopPropagation: false,
                };
            }
            if (this.settings.enterOutdentsEmptyListItem) {
                const res = this.operationPerformer.applyOperation(root, new OutdentListIfItsEmpty(root), editor);
                if (res.shouldStopPropagation) {
                    return res;
                }
            }
            {
                const defaultIndentChars = this.obsidianSettings.getDefaultIndentChars();
                const zoomRange = editor.getZoomRange();
                const getZoomRange = {
                    getZoomRange: () => zoomRange,
                };
                const res = this.operationPerformer.applyOperation(root, new CreateNewItem(root, defaultIndentChars, getZoomRange, true, this.settings.enterOutdentsEmptyListItem), editor);
                if (res.shouldUpdate && zoomRange) {
                    editor.tryRefreshZoom(zoomRange.from.line);
                }
                return res;
            }
        };
    }
    async load() {
        this.plugin.registerEditorExtension(state.Prec.highest(view.keymap.of([
            {
                key: "Enter",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ])));
    }
    async unload() { }
}

const handledEvents = new WeakSet();
function createEditorCallback(cb) {
    return (editor) => {
        const myEditor = new MyEditor(editor);
        const event = window.event;
        const fallbackEvent = (event === null || event === void 0 ? void 0 : event.type) === "keydown" &&
            !handledEvents.has(event) &&
            myEditor.isEventFromEditor(event)
            ? event
            : null;
        // Consume before running the operation so nested commands cannot replay it.
        if (fallbackEvent)
            handledEvents.add(fallbackEvent);
        const shouldStopPropagation = cb(myEditor);
        if (!shouldStopPropagation && fallbackEvent) {
            myEditor.triggerOnKeyDown(fallbackEvent);
        }
    };
}

class ListsFoldingCommands {
    constructor(plugin, obsidianSettings) {
        this.plugin = plugin;
        this.obsidianSettings = obsidianSettings;
        this.fold = (editor) => {
            return this.setFold(editor, "fold");
        };
        this.unfold = (editor) => {
            return this.setFold(editor, "unfold");
        };
    }
    async load() {
        this.plugin.addCommand({
            id: "fold",
            icon: "chevrons-down-up",
            name: "Fold the list",
            editorCallback: createEditorCallback(this.fold),
            hotkeys: [
                {
                    modifiers: ["Mod"],
                    key: "ArrowUp",
                },
            ],
        });
        this.plugin.addCommand({
            id: "unfold",
            icon: "chevrons-up-down",
            name: "Unfold the list",
            editorCallback: createEditorCallback(this.unfold),
            hotkeys: [
                {
                    modifiers: ["Mod"],
                    key: "ArrowDown",
                },
            ],
        });
    }
    async unload() { }
    setFold(editor, type) {
        if (!this.obsidianSettings.getFoldSettings().foldIndent) {
            new obsidian.Notice(`Unable to ${type} because folding is disabled. Please enable "Fold indent" in Obsidian settings.`, 5000);
            return true;
        }
        const cursor = editor.getCursor();
        if (type === "fold") {
            editor.fold(cursor.line);
        }
        else {
            editor.unfold(cursor.line);
        }
        return true;
    }
}

class IndentList {
    constructor(root, defaultIndentChars) {
        this.root = root;
        this.defaultIndentChars = defaultIndentChars;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        this.stopPropagation = true;
        const list = root.getListUnderCursor();
        const parent = list.getParent();
        const prev = parent.getPrevSiblingOf(list);
        if (!prev) {
            return;
        }
        this.updated = true;
        const listStartLineBefore = root.getContentLinesRangeOf(list)[0];
        const indentPos = list.getFirstLineIndent().length;
        let indentChars = "";
        if (indentChars === "" && !prev.isEmpty()) {
            indentChars = prev
                .getChildren()[0]
                .getFirstLineIndent()
                .slice(prev.getFirstLineIndent().length);
        }
        if (indentChars === "" && parent.getParent()) {
            indentChars = list
                .getFirstLineIndent()
                .slice(parent.getFirstLineIndent().length);
        }
        if (indentChars === "" && !list.isEmpty()) {
            indentChars = list
                .getChildren()[0]
                .getFirstLineIndent()
                .slice(list.getFirstLineIndent().length);
        }
        if (indentChars === "") {
            indentChars = this.defaultIndentChars;
        }
        const startsNewSublist = prev.isEmpty();
        parent.removeChild(list);
        prev.addAfterAll(list);
        if (startsNewSublist &&
            root.getOrderedListRenumbering() === "keep-first-number" &&
            /^\d+\./.test(list.getBullet())) {
            // Renumber below so the original marker width still maps the cursor.
            prev.setOrderedStart(1);
        }
        list.indentContent(indentPos, indentChars);
        const listStartLineAfter = root.getContentLinesRangeOf(list)[0];
        const lineDiff = listStartLineAfter - listStartLineBefore;
        const cursor = root.getCursor();
        root.replaceCursor({
            line: cursor.line + lineDiff,
            ch: cursor.ch + indentChars.length,
        });
        recalculateNumericBullets(root);
    }
}

class MoveListDown {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        var _a, _b;
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        this.stopPropagation = true;
        const list = root.getListUnderCursor();
        const parent = list.getParent();
        const grandParent = parent.getParent();
        const next = parent.getNextSiblingOf(list);
        const listStartLineBefore = root.getContentLinesRangeOf(list)[0];
        let indentDiff = 0;
        if (!next && grandParent) {
            const newParent = grandParent.getNextSiblingOf(parent);
            if (newParent) {
                const oldIndent = list.getFirstLineIndent();
                const newIndent = (_b = (_a = newParent.getChildren()[0]) === null || _a === void 0 ? void 0 : _a.getFirstLineIndent()) !== null && _b !== void 0 ? _b : newParent.getFirstLineIndent() +
                    oldIndent.slice(parent.getFirstLineIndent().length);
                this.updated = true;
                parent.removeChild(list);
                newParent.addBeforeAll(list);
                list.unindentContent(0, oldIndent.length);
                list.indentContent(0, newIndent);
                indentDiff = newIndent.length - oldIndent.length;
            }
        }
        else if (next) {
            this.updated = true;
            parent.removeChild(list);
            parent.addAfter(next, list);
        }
        if (!this.updated) {
            return;
        }
        const listStartLineAfter = root.getContentLinesRangeOf(list)[0];
        const lineDiff = listStartLineAfter - listStartLineBefore;
        const cursor = root.getCursor();
        root.replaceCursor({
            line: cursor.line + lineDiff,
            ch: cursor.ch + indentDiff,
        });
        recalculateNumericBullets(root);
    }
}

class MoveListUp {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        var _a, _b;
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        this.stopPropagation = true;
        const list = root.getListUnderCursor();
        const parent = list.getParent();
        const grandParent = parent.getParent();
        const prev = parent.getPrevSiblingOf(list);
        const listStartLineBefore = root.getContentLinesRangeOf(list)[0];
        let indentDiff = 0;
        if (!prev && grandParent) {
            const newParent = grandParent.getPrevSiblingOf(parent);
            if (newParent) {
                const oldIndent = list.getFirstLineIndent();
                const newIndent = (_b = (_a = newParent.getChildren().last()) === null || _a === void 0 ? void 0 : _a.getFirstLineIndent()) !== null && _b !== void 0 ? _b : newParent.getFirstLineIndent() +
                    oldIndent.slice(parent.getFirstLineIndent().length);
                this.updated = true;
                parent.removeChild(list);
                newParent.addAfterAll(list);
                list.unindentContent(0, oldIndent.length);
                list.indentContent(0, newIndent);
                indentDiff = newIndent.length - oldIndent.length;
            }
        }
        else if (prev) {
            this.updated = true;
            parent.removeChild(list);
            parent.addBefore(prev, list);
        }
        if (!this.updated) {
            return;
        }
        const listStartLineAfter = root.getContentLinesRangeOf(list)[0];
        const lineDiff = listStartLineAfter - listStartLineBefore;
        const cursor = root.getCursor();
        root.replaceCursor({
            line: cursor.line + lineDiff,
            ch: cursor.ch + indentDiff,
        });
        recalculateNumericBullets(root);
    }
}

class ListsMovementCommands {
    constructor(plugin, obsidianSettings, operationPerformer) {
        this.plugin = plugin;
        this.obsidianSettings = obsidianSettings;
        this.operationPerformer = operationPerformer;
        this.moveListDown = (editor) => {
            const { shouldStopPropagation } = this.operationPerformer.perform((root) => new MoveListDown(root), editor);
            return shouldStopPropagation;
        };
        this.moveListUp = (editor) => {
            const { shouldStopPropagation } = this.operationPerformer.perform((root) => new MoveListUp(root), editor);
            return shouldStopPropagation;
        };
        this.indentList = (editor) => {
            const { shouldStopPropagation } = this.operationPerformer.perform((root) => new IndentList(root, this.obsidianSettings.getDefaultIndentChars()), editor);
            return shouldStopPropagation;
        };
        this.outdentList = (editor) => {
            const { shouldStopPropagation } = this.operationPerformer.perform((root) => new OutdentList(root), editor);
            return shouldStopPropagation;
        };
    }
    async load() {
        this.plugin.addCommand({
            id: "move-list-item-up",
            icon: "arrow-up",
            name: "Move list and sublists up",
            editorCallback: createEditorCallback(this.moveListUp),
            hotkeys: [
                {
                    modifiers: ["Mod", "Shift"],
                    key: "ArrowUp",
                },
            ],
        });
        this.plugin.addCommand({
            id: "move-list-item-down",
            icon: "arrow-down",
            name: "Move list and sublists down",
            editorCallback: createEditorCallback(this.moveListDown),
            hotkeys: [
                {
                    modifiers: ["Mod", "Shift"],
                    key: "ArrowDown",
                },
            ],
        });
        this.plugin.addCommand({
            id: "indent-list",
            icon: "indent",
            name: "Indent the list and sublists",
            editorCallback: createEditorCallback(this.indentList),
        });
        this.plugin.addCommand({
            id: "outdent-list",
            icon: "outdent",
            name: "Outdent the list and sublists",
            editorCallback: createEditorCallback(this.outdentList),
        });
    }
    async unload() { }
}

class DeleteTillCurrentLineContentStart {
    constructor(root) {
        this.root = root;
        this.stopPropagation = false;
        this.updated = false;
    }
    shouldStopPropagation() {
        return this.stopPropagation;
    }
    shouldUpdate() {
        return this.updated;
    }
    perform() {
        const { root } = this;
        if (!root.hasSingleCursor()) {
            return;
        }
        this.stopPropagation = true;
        this.updated = true;
        const cursor = root.getCursor();
        const list = root.getListUnderCursor();
        const lines = list.getLinesInfo();
        const lineNo = lines.findIndex((l) => l.from.line === cursor.line);
        lines[lineNo].text = lines[lineNo].text.slice(cursor.ch - lines[lineNo].from.ch);
        list.replaceLines(lines.map((l) => l.text));
        root.replaceCursor(lines[lineNo].from);
    }
}

class MetaBackspaceBehaviourOverride {
    constructor(plugin, settings, imeDetector, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.imeDetector = imeDetector;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return (this.settings.keepCursorWithinContent !== "never" &&
                !this.imeDetector.isOpened());
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new DeleteTillCurrentLineContentStart(root), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(view.keymap.of([
            {
                mac: "m-Backspace",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ]));
    }
    async unload() { }
}

class ObsidianOutlinerPluginSettingTab extends obsidian.PluginSettingTab {
    constructor(app, plugin, settings) {
        super(app, plugin);
        this.settings = settings;
    }
    getSettingDefinitions() {
        const definitions = [
            {
                name: "Stick the cursor to the content",
                desc: "Don't let the cursor move to the bullet position.",
                render: (setting) => {
                    setting.addDropdown((dropdown) => {
                        dropdown
                            .addOptions({
                            never: "Never",
                            "bullet-only": "Stick cursor out of bullets",
                            "bullet-and-checkbox": "Stick cursor out of bullets and checkboxes",
                        })
                            .setValue(this.settings.keepCursorWithinContent)
                            .onChange(async (value) => {
                            this.settings.keepCursorWithinContent = value;
                            await this.settings.save();
                        });
                    });
                },
            },
            {
                name: "Enhance the Tab key",
                desc: "Make Tab and Shift-Tab behave the same as other outliners.",
                render: (setting) => {
                    setting.addToggle((toggle) => {
                        toggle
                            .setValue(this.settings.overrideTabBehaviour)
                            .onChange(async (value) => {
                            this.settings.overrideTabBehaviour = value;
                            await this.settings.save();
                        });
                    });
                },
            },
            {
                name: "Enhance the Enter key",
                desc: "Make the Enter key behave the same as other outliners.",
                render: (setting) => {
                    setting.addToggle((toggle) => {
                        toggle
                            .setValue(this.settings.overrideEnterBehaviour)
                            .onChange(async (value) => {
                            this.settings.overrideEnterBehaviour = value;
                            await this.settings.save();
                            this.update(); // Refresh definitions and search indexing.
                        });
                    });
                },
            },
        ];
        // Only include the outdent setting if Enter enhancement is enabled.
        if (this.settings.overrideEnterBehaviour) {
            definitions.push({
                name: "Outdent empty items with Enter",
                desc: "When enabled, Enter outdents empty items or exits the list at the top level. When disabled, Enter keeps empty bullets and checkboxes and continues the list.",
                render: (setting) => {
                    setting.addToggle((toggle) => {
                        toggle
                            .setValue(this.settings.enterOutdentsEmptyListItem)
                            .onChange(async (value) => {
                            this.settings.enterOutdentsEmptyListItem = value;
                            await this.settings.save();
                        });
                    });
                },
            });
        }
        definitions.push({
            name: "Vim-mode o/O inserts bullets",
            desc: "Create a bullet when pressing o or O in Vim mode.",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle
                        .setValue(this.settings.overrideVimOBehaviour)
                        .onChange(async (value) => {
                        this.settings.overrideVimOBehaviour = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Enhance the Ctrl+A or Cmd+A behavior",
            desc: "Press the hotkey once to select the current list item. Press the hotkey twice to select the entire list.",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle
                        .setValue(this.settings.overrideSelectAllBehaviour)
                        .onChange(async (value) => {
                        this.settings.overrideSelectAllBehaviour = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Auto-expand selection to full list items",
            desc: "When selecting across multiple list items, include their full content and children. Selections within one item stay unchanged.",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle
                        .setValue(this.settings.expandSelection)
                        .onChange(async (value) => {
                        this.settings.expandSelection = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Improve the style of your lists",
            desc: "Styles are only compatible with built-in Obsidian themes and may not be compatible with other themes.",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle
                        .setValue(this.settings.betterListsStyles)
                        .onChange(async (value) => {
                        this.settings.betterListsStyles = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Draw vertical indentation lines",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle
                        .setValue(this.settings.verticalLines)
                        .onChange(async (value) => {
                        this.settings.verticalLines = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Vertical indentation line click action",
            render: (setting) => {
                setting.addDropdown((dropdown) => {
                    dropdown
                        .addOptions({
                        none: "None",
                        "zoom-in": "Zoom In",
                        "toggle-folding": "Toggle Folding",
                    })
                        .setValue(this.settings.verticalLinesAction)
                        .onChange(async (value) => {
                        this.settings.verticalLinesAction = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Drag-and-Drop",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle
                        .setValue(this.settings.dragAndDrop)
                        .onChange(async (value) => {
                        this.settings.dragAndDrop = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Ordered list renumbering",
            desc: "Choose how Outliner renumbers ordered lists when items are added, moved or indented. This does not disable Obsidian’s own Smart lists behavior.",
            render: (setting) => {
                setting.addDropdown((dropdown) => {
                    dropdown
                        .addOptions({
                        "start-from-1": "Always start from 1",
                        "keep-first-number": "Start from the first item's number",
                        disabled: "Don't renumber automatically",
                    })
                        .setValue(this.settings.orderedListRenumbering)
                        .onChange(async (value) => {
                        this.settings.orderedListRenumbering = value;
                        await this.settings.save();
                    });
                });
            },
        }, {
            name: "Debug mode",
            desc: "Open DevTools (Command+Option+I or Control+Shift+I) to copy the debug logs.",
            render: (setting) => {
                setting.addToggle((toggle) => {
                    toggle.setValue(this.settings.debug).onChange(async (value) => {
                        this.settings.debug = value;
                        await this.settings.save();
                    });
                });
            },
        });
        return definitions;
    }
}
class SettingsTab {
    constructor(plugin, settings) {
        this.plugin = plugin;
        this.settings = settings;
    }
    async load() {
        this.plugin.addSettingTab(new ObsidianOutlinerPluginSettingTab(this.plugin.app, this.plugin, this.settings));
    }
    async unload() { }
}

class ShiftTabBehaviourOverride {
    constructor(plugin, imeDetector, settings, operationPerformer) {
        this.plugin = plugin;
        this.imeDetector = imeDetector;
        this.settings = settings;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return this.settings.overrideTabBehaviour && !this.imeDetector.isOpened();
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new OutdentList(root), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(state.Prec.highest(view.keymap.of([
            {
                key: "s-Tab",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ])));
    }
    async unload() { }
}

class SystemInfoModal extends obsidian.Modal {
    constructor(app, settings) {
        super(app);
        this.settings = settings;
    }
    onOpen() {
        this.titleEl.setText("System Information");
        const app = this.app;
        const data = {
            process: {
                arch: process.arch,
                platform: process.platform,
            },
            app: {
                internalPlugins: {
                    config: app.internalPlugins.config,
                },
                isMobile: app.isMobile,
                plugins: {
                    enabledPlugins: Array.from(app.plugins.enabledPlugins),
                    manifests: Object.keys(app.plugins.manifests).reduce((acc, key) => {
                        acc[key] = {
                            version: app.plugins.manifests[key].version,
                        };
                        return acc;
                    }, {}),
                },
                vault: {
                    config: app.vault.config,
                },
            },
            plugin: {
                settings: { values: this.settings.getValues() },
            },
        };
        const text = JSON.stringify(data, null, 2);
        const label = this.contentEl.createEl("label", {
            text: "Press Cmd+C (macOS) or Ctrl+C to copy.",
        });
        const textarea = label.createEl("textarea", {
            cls: "outliner-system-info",
        });
        textarea.value = "```json\n" + text + "\n```";
        textarea.readOnly = true;
        textarea.spellcheck = false;
        textarea.focus();
        textarea.select();
    }
}
class SystemInfo {
    constructor(plugin, settings) {
        this.plugin = plugin;
        this.settings = settings;
        this.callback = () => {
            const modal = new SystemInfoModal(this.plugin.app, this.settings);
            modal.open();
        };
    }
    async load() {
        this.plugin.addCommand({
            id: "system-info",
            name: "Show System Info",
            callback: this.callback,
        });
    }
    async unload() { }
}

class TabBehaviourOverride {
    constructor(plugin, imeDetector, obsidianSettings, settings, operationPerformer) {
        this.plugin = plugin;
        this.imeDetector = imeDetector;
        this.obsidianSettings = obsidianSettings;
        this.settings = settings;
        this.operationPerformer = operationPerformer;
        this.check = () => {
            return this.settings.overrideTabBehaviour && !this.imeDetector.isOpened();
        };
        this.run = (editor) => {
            return this.operationPerformer.perform((root) => new IndentList(root, this.obsidianSettings.getDefaultIndentChars()), editor);
        };
    }
    async load() {
        this.plugin.registerEditorExtension(state.Prec.highest(view.keymap.of([
            {
                key: "Tab",
                run: createKeymapRunCallback({
                    check: this.check,
                    run: this.run,
                }),
            },
        ])));
    }
    async unload() { }
}

const VERTICAL_LINES_BODY_CLASS = "outliner-plugin-vertical-lines";
class VerticalLinesPluginValue {
    constructor(settings, obsidianSettings, parser, view) {
        this.settings = settings;
        this.obsidianSettings = obsidianSettings;
        this.parser = parser;
        this.view = view;
        this.lineElements = [];
        this.markerMargin = null;
        this.waitForEditor = () => {
            const editor = getEditorFromState(this.view.state);
            if (!editor) {
                this.editorWait = this.view.dom.win.setTimeout(this.waitForEditor, 0);
                return;
            }
            this.editor = editor;
            this.scheduleRecalculate();
        };
        this.onScroll = (e) => {
            const { scrollLeft, scrollTop } = e.target;
            this.scroller.scrollTo(scrollLeft, scrollTop);
        };
        this.scheduleRecalculate = () => {
            this.view.dom.win.clearTimeout(this.scheduled);
            this.scheduled = this.view.dom.win.setTimeout(this.calculate, 0);
        };
        this.calculate = () => {
            this.lines = [];
            if (this.settings.verticalLines &&
                this.obsidianSettings.isDefaultThemeEnabled() &&
                this.view.viewportLineBlocks.length > 0 &&
                this.view.visibleRanges.length > 0) {
                const fromLine = this.editor.offsetToPos(this.view.viewport.from).line;
                const toLine = this.editor.offsetToPos(this.view.viewport.to).line;
                const lists = this.parser.parseRange(this.editor, fromLine, toLine);
                for (const list of lists) {
                    this.lastLine = list.getContentEnd().line;
                    for (const c of list.getChildren()) {
                        this.recursive(c);
                    }
                }
                this.lines.sort((a, b) => a.top === b.top ? a.left - b.left : a.top - b.top);
            }
            this.updateDom();
        };
        this.onClick = (e) => {
            e.preventDefault();
            const line = this.lines[Number(e.target.dataset.index)];
            switch (this.settings.verticalLinesAction) {
                case "zoom-in":
                    this.zoomIn(line);
                    break;
                case "toggle-folding":
                    this.toggleFolding(line);
                    break;
            }
        };
        this.view.scrollDOM.addEventListener("scroll", this.onScroll);
        this.settings.onChange(this.scheduleRecalculate);
        this.prepareDom();
        this.waitForEditor();
    }
    prepareDom() {
        this.scroller = this.view.dom.createDiv({
            cls: "outliner-plugin-list-lines-scroller",
        });
        this.contentContainer = this.scroller.createDiv({
            cls: "outliner-plugin-list-lines-content-container",
        });
    }
    update(update) {
        if (update.docChanged ||
            update.viewportChanged ||
            update.geometryChanged ||
            (update.selectionSet && this.markerMargin === null) ||
            update.transactions.some((tr) => tr.reconfigured)) {
            this.scheduleRecalculate();
        }
    }
    getNextSibling(list) {
        let listTmp = list;
        let p = listTmp.getParent();
        while (p) {
            const nextSibling = p.getNextSiblingOf(listTmp);
            if (nextSibling) {
                return nextSibling;
            }
            listTmp = p;
            p = listTmp.getParent();
        }
        return null;
    }
    getRenderedIndent(indent, rootIndent, renderedFrom, renderedTo) {
        var _a;
        if (!indent.startsWith(rootIndent)) {
            return null;
        }
        for (const range of this.view.visibleRanges) {
            const from = Math.max(renderedFrom, range.from);
            const to = Math.min(renderedTo, range.to);
            if (from > to) {
                continue;
            }
            const firstLine = this.editor.offsetToPos(from).line;
            const lastLine = this.editor.offsetToPos(to).line;
            for (let line = firstLine; line <= lastLine; line++) {
                const originOffset = this.editor.posToOffset({
                    line,
                    ch: rootIndent.length,
                });
                const edgeOffset = this.editor.posToOffset({ line, ch: indent.length });
                if (originOffset < from ||
                    edgeOffset > to ||
                    !this.editor.getLine(line).startsWith(indent)) {
                    continue;
                }
                // A line gap can hide the first row's prefix. Try subsequent rendered
                // rows in this branch, measuring both boundaries on the same row.
                const origin = this.view.coordsAtPos(originOffset, -1);
                const edge = this.view.coordsAtPos(edgeOffset, -1);
                if (origin && edge) {
                    // Obsidian can pad an indent unit beyond its last space. When the
                    // indent ends with such a unit, measure the unit's box instead.
                    const { node, offset } = this.view.domAtPos(edgeOffset, -1);
                    const unit = (_a = node.parentElement) === null || _a === void 0 ? void 0 : _a.closest(".cm-indent");
                    const right = unit && offset === node.textContent.length
                        ? unit.getBoundingClientRect().right
                        : edge.right;
                    return right - origin.left;
                }
            }
        }
        return null;
    }
    recursive(list, parentCtx) {
        const children = list.getChildren();
        // Continuation lines also need a guide, even without nested bullets.
        if (children.length === 0 && list.getLineCount() === 1) {
            return;
        }
        const indent = list.getFirstLineIndent();
        const fromOffset = this.editor.posToOffset({
            line: list.getFirstLineContentStart().line,
            ch: indent.length,
        });
        const nextSibling = this.getNextSibling(list);
        const tillLine = nextSibling
            ? nextSibling.getFirstLineContentStart().line - 1
            : this.lastLine;
        const tillOffset = this.editor.posToOffset({ line: tillLine, ch: 0 });
        let visibleFrom = this.view.visibleRanges[0].from;
        let visibleTo = this.view.visibleRanges[this.view.visibleRanges.length - 1].to;
        const zoomRange = this.editor.getZoomRange();
        if (zoomRange) {
            visibleFrom = Math.max(visibleFrom, this.editor.posToOffset(zoomRange.from));
            visibleTo = Math.min(visibleTo, this.editor.posToOffset(zoomRange.to));
        }
        if (fromOffset > visibleTo || tillOffset < visibleFrom) {
            return;
        }
        const coords = this.view.coordsAtPos(fromOffset, 1);
        // A selected ancestor can be retained in a separate rendered range, with
        // an unrendered gap before the viewport. Only reject missing coordinates
        // inside a rendered range; ancestors in a gap can use visible children.
        if (!coords &&
            fromOffset >= visibleFrom &&
            this.view.visibleRanges.some(({ from, to }) => fromOffset >= from && fromOffset <= to)) {
            return;
        }
        const context = parentCtx !== null && parentCtx !== void 0 ? parentCtx : { rootIndent: indent, rootLeft: coords === null || coords === void 0 ? void 0 : coords.left };
        // A root guide uses the root as its own horizontal origin.
        const offset = coords && context.rootLeft !== undefined
            ? coords.right - context.rootLeft
            : parentCtx
                ? this.getRenderedIndent(indent, context.rootIndent, coords ? fromOffset : visibleFrom, Math.min(visibleTo, this.editor.posToOffset({
                    line: tillLine,
                    ch: this.editor.getLine(tillLine).length,
                })))
                : 0;
        if (offset === null) {
            return;
        }
        const left = Math.floor(offset);
        const top = visibleFrom > 0 && fromOffset < visibleFrom
            ? -20
            : this.view.lineBlockAt(fromOffset).top;
        const bottom = tillOffset > visibleTo
            ? this.view.lineBlockAt(visibleTo - 1).bottom
            : this.view.lineBlockAt(tillOffset).bottom;
        const height = bottom - top;
        if (height > 0 && !list.isFolded()) {
            const nextSibling = list.getParent().getNextSiblingOf(list);
            const hasNextSibling = !!nextSibling &&
                this.editor.posToOffset(nextSibling.getFirstLineContentStart()) <=
                    visibleTo;
            this.lines.push({
                top,
                left,
                height: `calc(${height}px ${hasNextSibling ? "- 1.5em" : "- 2em"})`,
                list,
            });
        }
        for (const child of children) {
            if (!child.isEmpty() || child.getLineCount() > 1) {
                this.recursive(child, context);
            }
        }
    }
    zoomIn(line) {
        const editor = getEditorFromState(this.view.state);
        editor.zoomIn(line.list.getFirstLineContentStart().line);
    }
    toggleFolding(line) {
        const { list } = line;
        if (list.isEmpty()) {
            return;
        }
        let needToUnfold = true;
        const linesToToggle = [];
        for (const c of list.getChildren()) {
            if (c.isEmpty()) {
                continue;
            }
            if (!c.isFolded()) {
                needToUnfold = false;
            }
            linesToToggle.push(c.getFirstLineContentStart().line);
        }
        const editor = getEditorFromState(this.view.state);
        for (const l of linesToToggle) {
            if (needToUnfold) {
                editor.unfold(l);
            }
            else {
                editor.fold(l);
            }
        }
    }
    updateDom() {
        const cmScroll = this.view.scrollDOM;
        const cmContent = this.view.contentDOM;
        const cmContentContainer = cmContent.parentElement;
        const cmSizer = cmContentContainer.parentElement;
        if (!this.view.dom.closest(".is-live-preview")) {
            this.markerMargin = null;
        }
        else {
            const bullet = cmContent.querySelector(".cm-formatting-list .list-bullet");
            const marker = bullet === null || bullet === void 0 ? void 0 : bullet.closest(".cm-formatting-list");
            if (marker) {
                const rect = bullet.getBoundingClientRect();
                // Match native marker padding and glyph width, not an assumed ch width.
                // Center the existing 5px click target (and its 1px stroke at x=2px).
                this.markerMargin =
                    rect.left +
                        rect.width / 2 -
                        marker.getBoundingClientRect().left -
                        2.5;
            }
            // Keep the last measurement when scrolling past all rendered bullets.
        }
        /**
         * Obsidian can add additional elements into Content Manager.
         * The most obvious case is the 'embedded-backlinks' core plugin that adds a menu inside a Content Manager.
         * We must take heights of all of these elements into account
         * to be able to calculate the correct size of lines' container.
         */
        let cmSizerChildrenSumHeight = 0;
        for (let i = 0; i < cmSizer.children.length; i++) {
            cmSizerChildrenSumHeight += cmSizer.children[i].clientHeight;
        }
        this.scroller.setCssStyles({ top: cmScroll.offsetTop + "px" });
        this.contentContainer.setCssStyles({
            height: cmSizerChildrenSumHeight + "px",
            marginLeft: cmContentContainer.offsetLeft + "px",
            marginTop: cmContent.firstElementChild.offsetTop - 24 + "px",
        });
        for (let i = 0; i < this.lines.length; i++) {
            if (this.lineElements.length === i) {
                const e = this.contentContainer.createDiv({
                    cls: "outliner-plugin-list-line",
                });
                e.dataset.index = String(i);
                e.addEventListener("mousedown", this.onClick);
                this.lineElements.push(e);
            }
            const l = this.lines[i];
            const e = this.lineElements[i];
            e.setCssStyles({
                top: l.top + "px",
                left: l.left + "px",
                marginLeft: this.markerMargin === null ? "" : this.markerMargin + "px",
                height: l.height,
            });
            e.show();
        }
        for (let i = this.lines.length; i < this.lineElements.length; i++) {
            const e = this.lineElements[i];
            e.hide();
        }
    }
    destroy() {
        this.settings.removeCallback(this.scheduleRecalculate);
        this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
        this.view.dom.removeChild(this.scroller);
        this.view.dom.win.clearTimeout(this.scheduled);
        this.view.dom.win.clearTimeout(this.editorWait);
    }
}
class VerticalLines {
    constructor(plugin, settings, obsidianSettings, parser) {
        this.plugin = plugin;
        this.settings = settings;
        this.obsidianSettings = obsidianSettings;
        this.parser = parser;
        this.updateBodyClass = () => {
            const shouldExists = this.obsidianSettings.isDefaultThemeEnabled() &&
                this.settings.verticalLines;
            const exists = document.body.classList.contains(VERTICAL_LINES_BODY_CLASS);
            if (shouldExists && !exists) {
                document.body.classList.add(VERTICAL_LINES_BODY_CLASS);
            }
            if (!shouldExists && exists) {
                document.body.classList.remove(VERTICAL_LINES_BODY_CLASS);
            }
        };
    }
    async load() {
        this.updateBodyClass();
        this.updateBodyClassInterval = window.setInterval(() => {
            this.updateBodyClass();
        }, 1000);
        this.plugin.registerEditorExtension(view.ViewPlugin.define((view) => new VerticalLinesPluginValue(this.settings, this.obsidianSettings, this.parser, view)));
    }
    async unload() {
        window.clearInterval(this.updateBodyClassInterval);
        document.body.classList.remove(VERTICAL_LINES_BODY_CLASS);
    }
}

class VimOBehaviourOverride {
    constructor(plugin, settings, obsidianSettings, parser, operationPerformer) {
        this.plugin = plugin;
        this.settings = settings;
        this.obsidianSettings = obsidianSettings;
        this.parser = parser;
        this.operationPerformer = operationPerformer;
        this.inited = false;
        this.handleSettingsChange = () => {
            if (this.inited || !this.settings.overrideVimOBehaviour) {
                return;
            }
            if (!window.CodeMirrorAdapter || !window.CodeMirrorAdapter.Vim) {
                console.error("Vim adapter not found");
                return;
            }
            const vim = window.CodeMirrorAdapter.Vim;
            const plugin = this.plugin;
            const parser = this.parser;
            const obsidianSettings = this.obsidianSettings;
            const operationPerformer = this.operationPerformer;
            const settings = this.settings;
            vim.defineAction("insertLineAfterBullet", (cm, operatorArgs) => {
                const view = plugin.app.workspace.getActiveViewOfType(obsidian.MarkdownView);
                const obsidianEditor = view === null || view === void 0 ? void 0 : view.editor;
                if (!obsidianEditor) {
                    vim.enterInsertMode(cm);
                    return;
                }
                this.moveCursorToLineEnd(obsidianEditor);
                if (!settings.overrideVimOBehaviour) {
                    this.openPlainLine(obsidianEditor, operatorArgs.after);
                    vim.enterInsertMode(cm);
                    return;
                }
                const editor = new MyEditor(obsidianEditor);
                const root = parser.parse(editor);
                if (!root) {
                    this.openPlainLine(obsidianEditor, operatorArgs.after);
                    vim.enterInsertMode(cm);
                    return;
                }
                const defaultIndentChars = obsidianSettings.getDefaultIndentChars();
                const zoomRange = editor.getZoomRange();
                const getZoomRange = {
                    getZoomRange: () => zoomRange,
                };
                const op = new CreateNewItem(root, defaultIndentChars, getZoomRange, operatorArgs.after, true);
                const res = operationPerformer.applyOperation(root, op, editor);
                if (op.wasSkippedInsideCodeblock()) {
                    // Code blocks inside list items get no new bullet; open a plain
                    // line instead, as Vim would. Other no-op cases (e.g. an empty
                    // item) intentionally leave the text unchanged.
                    this.openPlainLine(obsidianEditor, operatorArgs.after);
                }
                else if (res.shouldUpdate && zoomRange) {
                    editor.tryRefreshZoom(zoomRange.from.line);
                }
                // Ensure the editor is always left in insert mode
                vim.enterInsertMode(cm);
            });
            vim.mapCommand("o", "action", "insertLineAfterBullet", {}, {
                isEdit: true,
                context: "normal",
                interlaceInsertRepeat: true,
                actionArgs: { after: true },
            });
            vim.mapCommand("O", "action", "insertLineAfterBullet", {}, {
                isEdit: true,
                context: "normal",
                interlaceInsertRepeat: true,
                actionArgs: { after: false },
            });
            this.inited = true;
        };
    }
    async load() {
        this.settings.onChange(this.handleSettingsChange);
        this.handleSettingsChange();
    }
    moveCursorToLineEnd(editor) {
        const cursor = editor.getCursor();
        editor.setCursor({
            line: cursor.line,
            ch: editor.getLine(cursor.line).length,
        });
    }
    getLineIndent(line) {
        return line.match(/^[ \t]*/)[0];
    }
    openPlainLine(editor, after) {
        const cursor = editor.getCursor();
        const line = editor.getLine(cursor.line);
        const indent = this.getLineIndent(line);
        if (after) {
            const insertAt = { line: cursor.line, ch: line.length };
            editor.replaceRange(`\n${indent}`, insertAt, insertAt);
            editor.setCursor({ line: cursor.line + 1, ch: indent.length });
        }
        else {
            const insertAt = { line: cursor.line, ch: 0 };
            editor.replaceRange(`${indent}\n`, insertAt, insertAt);
            editor.setCursor({ line: cursor.line, ch: indent.length });
        }
    }
    async unload() {
        if (!this.inited) {
            return;
        }
        new obsidian.Notice(`To fully unload obsidian-outliner plugin, please restart the app`, 5000);
    }
}

class ChangesApplicator {
    apply(editor, prevRoot, newRoot) {
        const changes = this.calculateChanges(editor, prevRoot, newRoot);
        if (changes) {
            const { replacement, changeFrom, changeTo } = changes;
            const { unfold, fold } = this.calculateFoldingOprations(prevRoot, newRoot, changeFrom, changeTo);
            for (const line of unfold) {
                editor.unfold(line);
            }
            editor.replaceRange(replacement, changeFrom, changeTo);
            for (const line of fold) {
                editor.fold(line);
            }
        }
        editor.setSelections(newRoot.getSelections());
    }
    calculateChanges(editor, prevRoot, newRoot) {
        const rootRange = prevRoot.getContentRange();
        const oldString = editor.getRange(rootRange[0], rootRange[1]);
        const newString = newRoot.print();
        const changeFrom = { ...rootRange[0] };
        const changeTo = { ...rootRange[1] };
        let oldTmp = oldString;
        let newTmp = newString;
        while (true) {
            const nlIndex = oldTmp.lastIndexOf("\n");
            if (nlIndex < 0) {
                break;
            }
            const oldLine = oldTmp.slice(nlIndex);
            const newLine = newTmp.slice(-oldLine.length);
            if (oldLine !== newLine) {
                break;
            }
            oldTmp = oldTmp.slice(0, -oldLine.length);
            newTmp = newTmp.slice(0, -oldLine.length);
            const nlIndex2 = oldTmp.lastIndexOf("\n");
            changeTo.ch =
                nlIndex2 >= 0 ? oldTmp.length - nlIndex2 - 1 : oldTmp.length;
            changeTo.line--;
        }
        while (true) {
            const nlIndex = oldTmp.indexOf("\n");
            if (nlIndex < 0) {
                break;
            }
            const oldLine = oldTmp.slice(0, nlIndex + 1);
            const newLine = newTmp.slice(0, oldLine.length);
            if (oldLine !== newLine) {
                break;
            }
            changeFrom.line++;
            oldTmp = oldTmp.slice(oldLine.length);
            newTmp = newTmp.slice(oldLine.length);
        }
        if (oldTmp === newTmp) {
            return null;
        }
        // Keep unchanged text out of the replacement, including the last line of
        // a folded subtree. Otherwise undo maps the fold's end to the start of
        // that replaced line and leaves the restored child visible after it.
        let prefix = 0;
        while (prefix < oldTmp.length && oldTmp[prefix] === newTmp[prefix]) {
            prefix++;
        }
        changeFrom.ch += prefix;
        newTmp = newTmp.slice(prefix);
        return {
            replacement: newTmp,
            changeFrom,
            changeTo,
        };
    }
    calculateFoldingOprations(prevRoot, newRoot, changeFrom, changeTo) {
        const changedRange = [changeFrom, changeTo];
        const prevLists = getAllChildren(prevRoot);
        const newLists = getAllChildren(newRoot);
        const unfold = [];
        const fold = [];
        for (const prevList of prevLists.values()) {
            if (!prevList.isFoldRoot()) {
                continue;
            }
            const newList = newLists.get(prevList.getID());
            if (!newList) {
                continue;
            }
            const prevListRange = [
                prevList.getFirstLineContentStart(),
                prevList.getContentEndIncludingChildren(),
            ];
            if (isRangesIntersects(prevListRange, changedRange)) {
                unfold.push(prevList.getFirstLineContentStart().line);
                fold.push(newList.getFirstLineContentStart().line);
            }
        }
        unfold.sort((a, b) => b - a);
        fold.sort((a, b) => b - a);
        return { unfold, fold };
    }
}
function getAllChildrenReduceFn(acc, child) {
    acc.set(child.getID(), child);
    child.getChildren().reduce(getAllChildrenReduceFn, acc);
    return acc;
}
function getAllChildren(root) {
    return root.getChildren().reduce(getAllChildrenReduceFn, new Map());
}

class IMEDetector {
    constructor() {
        this.composition = false;
        this.onCompositionStart = () => {
            this.composition = true;
        };
        this.onCompositionEnd = () => {
            this.composition = false;
        };
    }
    async load() {
        document.addEventListener("compositionstart", this.onCompositionStart);
        document.addEventListener("compositionend", this.onCompositionEnd);
    }
    async unload() {
        document.removeEventListener("compositionend", this.onCompositionEnd);
        document.removeEventListener("compositionstart", this.onCompositionStart);
    }
    isOpened() {
        return this.composition && obsidian.Platform.isDesktop;
    }
}

class Logger {
    constructor(settings) {
        this.settings = settings;
    }
    log(method, ...args) {
        if (!this.settings.debug) {
            return;
        }
        console.debug(method, ...args);
    }
    bind(method) {
        return (...args) => this.log(method, ...args);
    }
}

function getHiddenObsidianConfig(app) {
    return app.vault.config;
}
class ObsidianSettings {
    constructor(app) {
        this.app = app;
    }
    isLegacyEditorEnabled() {
        const config = {
            legacyEditor: false,
            ...getHiddenObsidianConfig(this.app),
        };
        return config.legacyEditor;
    }
    isDefaultThemeEnabled() {
        const config = {
            cssTheme: "",
            ...getHiddenObsidianConfig(this.app),
        };
        return config.cssTheme === "";
    }
    getTabsSettings() {
        return {
            useTab: true,
            tabSize: 4,
            ...getHiddenObsidianConfig(this.app),
        };
    }
    getFoldSettings() {
        return {
            foldIndent: true,
            ...getHiddenObsidianConfig(this.app),
        };
    }
    getDefaultIndentChars() {
        const { useTab, tabSize } = this.getTabsSettings();
        return useTab ? "\t" : new Array(tabSize).fill(" ").join("");
    }
}

class OperationPerformer {
    constructor(parser, changesApplicator) {
        this.parser = parser;
        this.changesApplicator = changesApplicator;
    }
    applyOperation(root, op, editor) {
        const prevRoot = root.clone();
        op.perform();
        if (op.shouldUpdate()) {
            this.changesApplicator.apply(editor, prevRoot, root);
        }
        return {
            shouldUpdate: op.shouldUpdate(),
            shouldStopPropagation: op.shouldStopPropagation(),
        };
    }
    perform(cb, editor, cursor = editor.getCursor()) {
        const root = this.parser.parse(editor, cursor);
        if (!root) {
            return { shouldUpdate: false, shouldStopPropagation: false };
        }
        const op = cb(root);
        return this.applyOperation(root, op, editor);
    }
}

const bulletSignRe = `(?:[-*+]|\\d+\\.)`;
const optionalCheckboxRe = `(?:${checkboxRe})?`;
const listItemWithoutSpacesRe = new RegExp(`^${bulletSignRe}( |\t)`);
const topLevelListItemRe = new RegExp(`^ {0,3}${bulletSignRe}( |\t)`);
const listItemRe = new RegExp(`^[ \t]*${bulletSignRe}( |\t)`);
const stringWithSpacesRe = new RegExp(`^[ \t]+`);
const parseListItemRe = new RegExp(`^([ \t]*)(${bulletSignRe})( |\t)(${optionalCheckboxRe})(.*)$`);
class Parser {
    constructor(logger, settings) {
        this.logger = logger;
        this.settings = settings;
    }
    parseRange(editor, fromLine = 0, toLine = editor.lastLine()) {
        const lists = [];
        for (let i = fromLine; i <= toLine; i++) {
            const line = editor.getLine(i);
            if (i === fromLine || this.isListItem(line)) {
                const list = this.parseWithLimits(editor, i, fromLine, toLine);
                if (list) {
                    lists.push(list);
                    i = list.getContentEnd().line;
                }
            }
        }
        return lists;
    }
    parse(editor, cursor = editor.getCursor()) {
        return this.parseWithLimits(editor, cursor.line, 0, editor.lastLine());
    }
    parseWithLimits(editor, parsingStartLine, limitFrom, limitTo) {
        const d = this.logger.bind("parseList");
        const error = (msg) => {
            d(msg);
            return null;
        };
        const line = editor.getLine(parsingStartLine);
        let listLookingPos = null;
        if (this.isListItem(line)) {
            listLookingPos = parsingStartLine;
        }
        else if (this.isLineWithIndent(line)) {
            let listLookingPosSearch = parsingStartLine - 1;
            while (listLookingPosSearch >= 0) {
                const line = editor.getLine(listLookingPosSearch);
                if (this.isListItem(line)) {
                    listLookingPos = listLookingPosSearch;
                    break;
                }
                else if (this.isLineWithIndent(line)) {
                    listLookingPosSearch--;
                }
                else {
                    break;
                }
            }
        }
        if (listLookingPos === null) {
            return null;
        }
        let listStartLine = null;
        let listStartLineLookup = listLookingPos;
        while (listStartLineLookup >= 0) {
            const line = editor.getLine(listStartLineLookup);
            if (!this.isListItem(line) && !this.isLineWithIndent(line)) {
                break;
            }
            if (this.isTopLevelListItem(line)) {
                listStartLine = listStartLineLookup;
                if (this.isListItemWithoutSpaces(line) &&
                    listStartLineLookup <= limitFrom) {
                    break;
                }
            }
            listStartLineLookup--;
        }
        if (listStartLine === null) {
            return null;
        }
        let listEndLine = listLookingPos;
        let listEndLineLookup = listLookingPos;
        while (listEndLineLookup <= editor.lastLine()) {
            const line = editor.getLine(listEndLineLookup);
            if (!this.isListItem(line) && !this.isLineWithIndent(line)) {
                break;
            }
            if (!this.isEmptyLine(line)) {
                listEndLine = listEndLineLookup;
            }
            if (listEndLineLookup >= limitTo) {
                listEndLine = limitTo;
                break;
            }
            listEndLineLookup++;
        }
        // Whitespace that cannot be represented as a note separates lists. Resolve
        // both boundaries before building the model, regardless of cursor position.
        for (const boundary of this.findWhitespaceBoundaries(editor, listStartLine, listEndLine)) {
            if (boundary === parsingStartLine) {
                return null;
            }
            if (boundary < parsingStartLine) {
                listStartLine = boundary + 1;
            }
            else {
                listEndLine = boundary - 1;
                break;
            }
        }
        const rootIndent = this.findRootIndent(editor, listStartLine, listEndLine);
        if (rootIndent === null) {
            return null;
        }
        // A segment must start with a top-level item, not orphaned notes/children.
        while (listStartLine <= parsingStartLine &&
            this.getListItemIndent(editor.getLine(listStartLine)) !== rootIndent) {
            listStartLine++;
        }
        if (listStartLine > parsingStartLine || listEndLine < parsingStartLine) {
            return null;
        }
        const root = new Root({ line: listStartLine, ch: 0 }, { line: listEndLine, ch: editor.getLine(listEndLine).length }, editor.listSelections().map((r) => ({
            anchor: { line: r.anchor.line, ch: r.anchor.ch },
            head: { line: r.head.line, ch: r.head.ch },
        })), this.settings.orderedListRenumbering);
        let currentParent = root.getRootList();
        let currentList = null;
        let currentIndent = rootIndent;
        const foldedLines = editor.getAllFoldedLines();
        for (let l = listStartLine; l <= listEndLine; l++) {
            const line = editor.getLine(l);
            const matches = parseListItemRe.exec(line);
            if (matches) {
                const [, indent, bullet, spaceAfterBullet] = matches;
                let [, , , , optionalCheckbox, content] = matches;
                content = optionalCheckbox + content;
                if (this.settings.keepCursorWithinContent !== "bullet-and-checkbox") {
                    optionalCheckbox = "";
                }
                const compareLength = Math.min(currentIndent.length, indent.length);
                const indentSlice = indent.slice(0, compareLength);
                const currentIndentSlice = currentIndent.slice(0, compareLength);
                if (indentSlice !== currentIndentSlice) {
                    const expected = currentIndentSlice
                        .replace(/ /g, "S")
                        .replace(/\t/g, "T");
                    const got = indentSlice.replace(/ /g, "S").replace(/\t/g, "T");
                    return error(`Unable to parse list: expected indent "${expected}", got "${got}"`);
                }
                if (indent.length > currentIndent.length) {
                    currentParent = currentList;
                    currentIndent = indent;
                }
                else if (indent.length < currentIndent.length) {
                    while (currentParent.getFirstLineIndent().length >= indent.length &&
                        currentParent.getParent()) {
                        currentParent = currentParent.getParent();
                    }
                    currentIndent = indent;
                }
                const foldRoot = foldedLines.includes(l);
                currentList = new List(root, indent, bullet, optionalCheckbox, spaceAfterBullet, content, foldRoot);
                currentParent.addAfterAll(currentList);
            }
            else if (this.isLineWithIndent(line)) {
                if (!currentList) {
                    return error(`Unable to parse list: expected list item, got empty line`);
                }
                const indentToCheck = currentList.getNotesIndent() || currentIndent;
                if (line.indexOf(indentToCheck) !== 0) {
                    const expected = indentToCheck.replace(/ /g, "S").replace(/\t/g, "T");
                    const got = line
                        .match(/^[ \t]*/)[0]
                        .replace(/ /g, "S")
                        .replace(/\t/g, "T");
                    return error(`Unable to parse list: expected indent "${expected}", got "${got}"`);
                }
                if (!currentList.getNotesIndent()) {
                    const matches = line.match(/^[ \t]+/);
                    if (!matches || matches[0].length <= currentIndent.length) {
                        // Skipping a line would desynchronize the model and editor ranges.
                        return error(`Unable to parse list: expected some indent, got no indent`);
                    }
                    currentList.setNotesIndent(matches[0]);
                }
                currentList.addLine(line.slice(currentList.getNotesIndent().length));
            }
            else {
                return error(`Unable to parse list: expected list item or note, got "${line}"`);
            }
        }
        return root;
    }
    findWhitespaceBoundaries(editor, fromLine, toLine) {
        const boundaries = [];
        let itemIndent = "";
        let notesIndent = null;
        for (let l = fromLine; l <= toLine; l++) {
            const line = editor.getLine(l);
            const item = parseListItemRe.exec(line);
            if (item) {
                itemIndent = item[1];
                notesIndent = null;
            }
            else if (this.isLineWithIndent(line)) {
                const indent = line.match(/^[ \t]+/)[0];
                if (/^\s+$/.test(line) &&
                    (!line.startsWith(notesIndent !== null && notesIndent !== void 0 ? notesIndent : itemIndent) ||
                        (notesIndent === null && indent.length <= itemIndent.length))) {
                    boundaries.push(l);
                    itemIndent = "";
                    notesIndent = null;
                }
                else if (notesIndent === null) {
                    notesIndent = indent;
                }
            }
        }
        return boundaries;
    }
    findRootIndent(editor, fromLine, toLine) {
        let minIndent = null;
        for (let l = fromLine; l <= toLine; l++) {
            const line = editor.getLine(l);
            if (!this.isTopLevelListItem(line)) {
                continue;
            }
            const indent = this.getListItemIndent(line);
            if (minIndent === null || indent.length < minIndent.length) {
                minIndent = indent;
                if (minIndent.length === 0) {
                    break;
                }
            }
        }
        return minIndent;
    }
    getListItemIndent(line) {
        const match = parseListItemRe.exec(line);
        return match ? match[1] : null;
    }
    isEmptyLine(line) {
        return line.length === 0;
    }
    isLineWithIndent(line) {
        return stringWithSpacesRe.test(line);
    }
    isListItem(line) {
        return listItemRe.test(line);
    }
    isListItemWithoutSpaces(line) {
        return listItemWithoutSpacesRe.test(line);
    }
    isTopLevelListItem(line) {
        return topLevelListItemRe.test(line);
    }
}

const DEFAULT_SETTINGS = {
    styleLists: true,
    debug: false,
    stickCursor: "bullet-and-checkbox",
    betterEnter: true,
    betterEnterOutdent: true,
    betterVimO: true,
    betterTab: true,
    selectAll: true,
    expandSelection: false,
    orderedListRenumbering: "start-from-1",
    listLines: false,
    listLineAction: "toggle-folding",
    dnd: true,
    previousRelease: null,
};
class Settings {
    constructor(storage) {
        this.storage = storage;
        this.callbacks = new Set();
    }
    get keepCursorWithinContent() {
        // Adaptor for users migrating from older version of the plugin.
        if (this.values.stickCursor === true) {
            return "bullet-and-checkbox";
        }
        else if (this.values.stickCursor === false) {
            return "never";
        }
        return this.values.stickCursor;
    }
    set keepCursorWithinContent(value) {
        this.set("stickCursor", value);
    }
    get overrideTabBehaviour() {
        return this.values.betterTab;
    }
    set overrideTabBehaviour(value) {
        this.set("betterTab", value);
    }
    get overrideEnterBehaviour() {
        return this.values.betterEnter;
    }
    set overrideEnterBehaviour(value) {
        this.set("betterEnter", value);
    }
    get enterOutdentsEmptyListItem() {
        return this.values.betterEnterOutdent;
    }
    set enterOutdentsEmptyListItem(value) {
        this.set("betterEnterOutdent", value);
    }
    get overrideVimOBehaviour() {
        return this.values.betterVimO;
    }
    set overrideVimOBehaviour(value) {
        this.set("betterVimO", value);
    }
    get overrideSelectAllBehaviour() {
        return this.values.selectAll;
    }
    set overrideSelectAllBehaviour(value) {
        this.set("selectAll", value);
    }
    get expandSelection() {
        return this.values.expandSelection;
    }
    set expandSelection(value) {
        this.set("expandSelection", value);
    }
    get betterListsStyles() {
        return this.values.styleLists;
    }
    set betterListsStyles(value) {
        this.set("styleLists", value);
    }
    get orderedListRenumbering() {
        return this.values.orderedListRenumbering;
    }
    set orderedListRenumbering(value) {
        this.set("orderedListRenumbering", value);
    }
    get verticalLines() {
        return this.values.listLines;
    }
    set verticalLines(value) {
        this.set("listLines", value);
    }
    get verticalLinesAction() {
        return this.values.listLineAction;
    }
    set verticalLinesAction(value) {
        this.set("listLineAction", value);
    }
    get dragAndDrop() {
        return this.values.dnd;
    }
    set dragAndDrop(value) {
        this.set("dnd", value);
    }
    get debug() {
        return this.values.debug;
    }
    set debug(value) {
        this.set("debug", value);
    }
    get previousRelease() {
        return this.values.previousRelease;
    }
    set previousRelease(value) {
        this.set("previousRelease", value);
    }
    onChange(cb) {
        this.callbacks.add(cb);
    }
    removeCallback(cb) {
        this.callbacks.delete(cb);
    }
    reset() {
        for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
            this.set(k, v);
        }
    }
    async load() {
        this.values = Object.assign({}, DEFAULT_SETTINGS, await this.storage.loadData());
    }
    async save() {
        await this.storage.saveData(this.values);
    }
    getValues() {
        return { ...this.values };
    }
    set(key, value) {
        this.values[key] = value;
        for (const cb of this.callbacks) {
            cb();
        }
    }
}

class ObsidianOutlinerPlugin extends obsidian.Plugin {
    async onload() {
        await this.prepareSettings();
        this.obsidianSettings = new ObsidianSettings(this.app);
        this.logger = new Logger(this.settings);
        this.parser = new Parser(this.logger, this.settings);
        this.changesApplicator = new ChangesApplicator();
        this.operationPerformer = new OperationPerformer(this.parser, this.changesApplicator);
        this.imeDetector = new IMEDetector();
        await this.imeDetector.load();
        this.features = [
            // service features
            // new ReleaseNotesAnnouncement(this, this.settings),
            new SettingsTab(this, this.settings),
            new SystemInfo(this, this.settings),
            // general features
            new ListsMovementCommands(this, this.obsidianSettings, this.operationPerformer),
            new ListsFoldingCommands(this, this.obsidianSettings),
            // features based on settings.keepCursorWithinContent
            new EditorSelectionsBehaviourOverride(this, this.settings, this.parser, this.operationPerformer),
            new ArrowLeftAndCtrlArrowLeftBehaviourOverride(this, this.settings, this.imeDetector, this.operationPerformer),
            new BackspaceBehaviourOverride(this, this.settings, this.imeDetector, this.operationPerformer),
            new MetaBackspaceBehaviourOverride(this, this.settings, this.imeDetector, this.operationPerformer),
            new DeleteBehaviourOverride(this, this.settings, this.imeDetector, this.operationPerformer),
            // features based on settings.overrideTabBehaviour
            new TabBehaviourOverride(this, this.imeDetector, this.obsidianSettings, this.settings, this.operationPerformer),
            new ShiftTabBehaviourOverride(this, this.imeDetector, this.settings, this.operationPerformer),
            // features based on settings.overrideEnterBehaviour
            new EnterBehaviourOverride(this, this.settings, this.imeDetector, this.obsidianSettings, this.parser, this.operationPerformer),
            // features based on settings.overrideVimOBehaviour
            new VimOBehaviourOverride(this, this.settings, this.obsidianSettings, this.parser, this.operationPerformer),
            // features based on settings.overrideSelectAllBehaviour
            new CtrlAAndCmdABehaviourOverride(this, this.settings, this.imeDetector, this.operationPerformer),
            // features based on settings.betterListsStyles
            new BetterListsStyles(this.settings, this.obsidianSettings),
            // features based on settings.verticalLines
            new VerticalLines(this, this.settings, this.obsidianSettings, this.parser),
            // features based on settings.dragAndDrop
            new DragAndDrop(this, this.settings, this.obsidianSettings, this.parser, this.operationPerformer),
        ];
        for (const feature of this.features) {
            await feature.load();
        }
    }
    onunload() {
        var _a;
        // Obsidian does not await onunload. Start every cleanup synchronously so
        // one asynchronous failure cannot prevent the remaining features unloading.
        if (this.imeDetector) {
            void this.imeDetector.unload().catch((error) => {
                console.error("Failed to unload Outliner IME detector", error);
            });
        }
        for (const feature of (_a = this.features) !== null && _a !== void 0 ? _a : []) {
            void feature.unload().catch((error) => {
                console.error("Failed to unload Outliner feature", error);
            });
        }
    }
    async prepareSettings() {
        this.settings = new Settings(this);
        await this.settings.load();
    }
}

module.exports = ObsidianOutlinerPlugin;


/* nosourcemap */